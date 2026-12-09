import { jsonResponse } from './httpUtils.js'

const RECOVERY_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
const SHARE_ALPHABET = 'abcdefghjkmnpqrstuvwxyz23456789'
const PBKDF2_ITERATIONS = 100000
const OWNER_SESSION_TTL_MS = 180 * 24 * 60 * 60 * 1000
const FAMILY_SESSION_TTL_MS = 90 * 24 * 60 * 60 * 1000
const SESSION_TOUCH_INTERVAL_MS = 60 * 60 * 1000

const encoder = new TextEncoder()

function bytesToHex(bytes) {
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('')
}

function hexToBytes(hex) {
  if (typeof hex !== 'string' || hex.length % 2 !== 0 || !/^[0-9a-fA-F]+$/.test(hex)) {
    return null
  }
  const out = new Uint8Array(hex.length / 2)
  for (let i = 0; i < out.length; i += 1) {
    out[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16)
  }
  return out
}

function randomFromAlphabet(alphabet, length) {
  const bytes = new Uint8Array(length * 2)
  let out = ''
  while (out.length < length) {
    crypto.getRandomValues(bytes)
    for (let i = 0; i < bytes.length && out.length < length; i += 1) {
      const limit = 256 - (256 % alphabet.length)
      if (bytes[i] < limit) {
        out += alphabet[bytes[i] % alphabet.length]
      }
    }
  }
  return out
}

export function generateRecoveryCode() {
  const raw = randomFromAlphabet(RECOVERY_ALPHABET, 8)
  return `${raw.slice(0, 4)}-${raw.slice(4, 8)}`
}

export function normalizeRecoveryCode(input) {
  const cleaned = String(input || '')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
  if (cleaned.length !== 8) {
    return null
  }
  return `${cleaned.slice(0, 4)}-${cleaned.slice(4, 8)}`
}

export function generateShareCode() {
  return randomFromAlphabet(SHARE_ALPHABET, 12)
}

export function generateSessionToken() {
  const bytes = new Uint8Array(32)
  crypto.getRandomValues(bytes)
  return bytesToHex(bytes)
}

export function isValidPin(pin) {
  return /^\d{4,6}$/.test(String(pin || '').trim())
}

export async function sha256Hex(text) {
  const digest = await crypto.subtle.digest('SHA-256', encoder.encode(String(text || '')))
  return bytesToHex(new Uint8Array(digest))
}

function constantTimeEquals(aBytes, bBytes) {
  if (!aBytes || !bBytes || aBytes.byteLength !== bBytes.byteLength) {
    return false
  }
  if (typeof crypto?.subtle?.timingSafeEqual === 'function') {
    return crypto.subtle.timingSafeEqual(aBytes, bBytes)
  }
  let diff = 0
  for (let i = 0; i < aBytes.byteLength; i += 1) {
    diff |= aBytes[i] ^ bBytes[i]
  }
  return diff === 0
}

export async function hashPin(pin, existingSaltHex = null) {
  const normalized = String(pin || '').trim()
  if (!isValidPin(normalized)) {
    throw new Error('暗証番号は4〜6桁の数字で入力してください。')
  }

  let saltBytes
  if (existingSaltHex) {
    saltBytes = hexToBytes(existingSaltHex)
    if (!saltBytes) {
      throw new Error('Salt format is invalid')
    }
  } else {
    saltBytes = new Uint8Array(16)
    crypto.getRandomValues(saltBytes)
  }

  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    encoder.encode(normalized),
    { name: 'PBKDF2' },
    false,
    ['deriveBits']
  )
  const bits = await crypto.subtle.deriveBits(
    {
      name: 'PBKDF2',
      salt: saltBytes,
      iterations: PBKDF2_ITERATIONS,
      hash: 'SHA-256'
    },
    keyMaterial,
    256
  )

  return {
    hashHex: bytesToHex(new Uint8Array(bits)),
    saltHex: bytesToHex(saltBytes)
  }
}

export async function verifyPin(pin, saltHex, expectedHashHex) {
  const normalized = String(pin || '').trim()
  if (!isValidPin(normalized) || !saltHex || !expectedHashHex) {
    return false
  }
  const expectedBytes = hexToBytes(expectedHashHex)
  if (!expectedBytes) {
    return false
  }
  const { hashHex } = await hashPin(normalized, saltHex)
  const actualBytes = hexToBytes(hashHex)
  return constantTimeEquals(actualBytes, expectedBytes)
}

export function extractBearerToken(request) {
  const auth = request.headers.get('authorization') || ''
  const match = auth.match(/^Bearer\s+([A-Za-z0-9._-]+)$/i)
  return match ? match[1] : null
}

export async function createSessionRecord(db, { notebookId, role, memberName = '', shareCodeVersion = null }) {
  const rawToken = generateSessionToken()
  const tokenHash = await sha256Hex(rawToken)
  const now = Date.now()
  const ttl = role === 'owner' ? OWNER_SESSION_TTL_MS : FAMILY_SESSION_TTL_MS
  const nowIso = new Date(now).toISOString()

  await db
    .prepare(
      `INSERT INTO notebook_sessions (
        token_hash, notebook_id, role, member_name, share_code_version, expires_at, created_at, last_used_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .bind(tokenHash, notebookId, role, memberName, shareCodeVersion, now + ttl, nowIso, nowIso)
    .run()

  return { rawToken, tokenHash }
}

export async function authenticateSession(request, env, allowedRoles = ['owner']) {
  const rawToken = extractBearerToken(request)
  if (!rawToken) {
    return {
      ok: false,
      response: jsonResponse({ ok: false, error: '認証情報が見つかりません。もう一度開き直してください。' }, 401)
    }
  }

  if (!env?.DB) {
    return {
      ok: false,
      response: jsonResponse({ ok: false, error: 'クラウドデータベースの設定が見つかりません。' }, 503)
    }
  }

  const tokenHash = await sha256Hex(rawToken)
  const row = await env.DB
    .prepare(
      `SELECT
        s.token_hash,
        s.notebook_id,
        s.role,
        s.member_name,
        s.share_code_version,
        s.expires_at,
        s.last_used_at,
        n.id AS n_id,
        n.recovery_code,
        n.pin_hash,
        n.pin_salt,
        n.state_json,
        n.revision,
        n.share_enabled,
        n.share_code,
        n.share_passcode_hash,
        n.shared_scopes_json,
        n.created_at AS n_created_at,
        n.updated_at AS n_updated_at
      FROM notebook_sessions s
      JOIN notebooks n ON n.id = s.notebook_id
      WHERE s.token_hash = ?`
    )
    .bind(tokenHash)
    .first()

  if (!row) {
    return {
      ok: false,
      response: jsonResponse({ ok: false, error: '接続期限が切れたか無効です。控えIDまたは招待リンクから入り直してください。' }, 401)
    }
  }

  const now = Date.now()
  if (Number(row.expires_at) <= now) {
    await env.DB.prepare('DELETE FROM notebook_sessions WHERE token_hash = ?').bind(tokenHash).run()
    return {
      ok: false,
      response: jsonResponse({ ok: false, error: '接続の有効期限が切れました。もう一度入り直してください。' }, 401)
    }
  }

  if (!allowedRoles.includes(row.role)) {
    return {
      ok: false,
      response: jsonResponse({ ok: false, error: 'この操作を行う権限がありません。' }, 403)
    }
  }

  if (row.role === 'family') {
    if (Number(row.share_enabled) !== 1 || !row.share_code || row.share_code_version !== row.share_code) {
      return {
        ok: false,
        response: jsonResponse(
          { ok: false, error: '家族ルームの公開が停止されたか、招待リンクが新しくなりました。最新の案内をご確認ください。' },
          401
        )
      }
    }
  }

  const lastUsedMs = row.last_used_at ? Date.parse(row.last_used_at) : NaN
  const needsTouch = !Number.isFinite(lastUsedMs) || now - lastUsedMs >= SESSION_TOUCH_INTERVAL_MS
  if (needsTouch) {
    const nextTtl = row.role === 'owner' ? OWNER_SESSION_TTL_MS : FAMILY_SESSION_TTL_MS
    const nowIso = new Date(now).toISOString()
    await env.DB
      .prepare('UPDATE notebook_sessions SET last_used_at = ?, expires_at = ? WHERE token_hash = ?')
      .bind(nowIso, now + nextTtl, tokenHash)
      .run()
    // 1時間ごとのセッション延長タイミングで期限切れレコードも間引き掃除する
    await env.DB
      .prepare('DELETE FROM notebook_sessions WHERE expires_at <= ?')
      .bind(now)
      .run()
      .catch(() => {})
  }

  return {
    ok: true,
    session: {
      tokenHash,
      notebookId: row.notebook_id,
      role: row.role,
      memberName: row.member_name || '',
      shareCodeVersion: row.share_code_version || null
    },
    notebook: row
  }
}
