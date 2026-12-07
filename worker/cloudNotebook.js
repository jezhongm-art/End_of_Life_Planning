import {
  authenticateSession,
  createSessionRecord,
  generateRecoveryCode,
  hashPin,
  isValidPin,
  normalizeRecoveryCode,
  verifyPin
} from './cryptoAuth.js'
import {
  checkRateLimit,
  jsonResponse,
  readBoundedJson,
  validateJsonMutationRequest
} from './httpUtils.js'
import { defaultState, normalizeLoadedState } from '../src/shared/utils/appLogic.js'

export const DEFAULT_SHARED_SCOPES = {
  items: true,
  analysis: false,
  wishes: true,
  memos: true,
  talkLogs: false
}

const MAX_STATE_BYTES = 256 * 1024
const MAX_INIT_BODY_BYTES = 1536 * 1024
const MAX_PHOTO_BYTES = 250 * 1024
const MAX_PHOTOS_PER_NOTEBOOK = 50
const MAX_FAILED_ATTEMPTS = 5
const LOCKOUT_MS = 15 * 60 * 1000

export function normalizeSharedScopes(raw) {
  let obj = raw
  if (typeof raw === 'string') {
    try {
      obj = JSON.parse(raw)
    } catch {
      obj = {}
    }
  }
  if (!obj || typeof obj !== 'object') {
    obj = {}
  }
  return {
    items: obj.items !== undefined ? Boolean(obj.items) : true,
    analysis: Boolean(obj.analysis),
    wishes: obj.wishes !== undefined ? Boolean(obj.wishes) : true,
    memos: obj.memos !== undefined ? Boolean(obj.memos) : true,
    talkLogs: Boolean(obj.talkLogs)
  }
}

export function formatShareSettings(notebookRow) {
  return {
    shareEnabled: Number(notebookRow?.share_enabled) === 1,
    shareCode: notebookRow?.share_code || null,
    hasPasscode: Boolean(notebookRow?.share_passcode_hash),
    sharedScopes: normalizeSharedScopes(notebookRow?.shared_scopes_json)
  }
}

export function stripPhotosFromState(rawState) {
  const normalized = normalizeLoadedState(rawState || defaultState())
  const extractedPhotos = []
  const cleanedMemos = (normalized.memos || []).map((memo) => {
    const img = typeof memo?.image === 'string' && memo.image.startsWith('data:image/') ? memo.image : null
    if (img && memo?.id) {
      extractedPhotos.push({ memoId: String(memo.id), dataUrl: img })
    }
    return {
      ...memo,
      image: null
    }
  })

  return {
    cleanState: {
      ...normalized,
      memos: cleanedMemos
    },
    extractedPhotos
  }
}

export function hydratePhotosIntoState(rawState, photoRows = []) {
  const normalized = normalizeLoadedState(rawState || defaultState())
  const photoMap = new Map()
  for (const row of photoRows || []) {
    if (row?.memo_id && row?.data_url) {
      photoMap.set(String(row.memo_id), row.data_url)
    }
  }
  return {
    ...normalized,
    memos: (normalized.memos || []).map((memo) => ({
      ...memo,
      image: photoMap.get(String(memo.id)) || null
    }))
  }
}

export async function loadNotebookStateWithPhotos(db, notebookRow) {
  let parsedState = defaultState()
  try {
    parsedState = JSON.parse(notebookRow.state_json)
  } catch {
    parsedState = defaultState()
  }
  const photosRes = await db
    .prepare('SELECT memo_id, data_url FROM memo_photos WHERE notebook_id = ?')
    .bind(notebookRow.id)
    .all()
  return hydratePhotosIntoState(parsedState, photosRes?.results || [])
}

export async function loadConsultCardsWithReplies(db, notebookId) {
  const cardsRes = await db
    .prepare(
      `SELECT id, topic_tag, title, body, author_role, author_name, status, created_at, updated_at
       FROM consult_cards
       WHERE notebook_id = ?
       ORDER BY updated_at DESC, created_at DESC`
    )
    .bind(notebookId)
    .all()

  const repliesRes = await db
    .prepare(
      `SELECT id, card_id, author_role, author_name, body, created_at
       FROM consult_replies
       WHERE notebook_id = ?
       ORDER BY created_at ASC`
    )
    .bind(notebookId)
    .all()

  const repliesByCard = new Map()
  for (const r of repliesRes?.results || []) {
    const list = repliesByCard.get(r.card_id) || []
    list.push({
      id: r.id,
      cardId: r.card_id,
      authorRole: r.author_role,
      authorName: r.author_name,
      body: r.body,
      createdAt: r.created_at
    })
    repliesByCard.set(r.card_id, list)
  }

  return (cardsRes?.results || []).map((c) => ({
    id: c.id,
    topicTag: c.topic_tag,
    title: c.title,
    body: c.body,
    authorRole: c.author_role,
    authorName: c.author_name,
    status: c.status,
    createdAt: c.created_at,
    updatedAt: c.updated_at,
    replies: repliesByCard.get(c.id) || []
  }))
}

function validatePhotoDataUrl(dataUrl) {
  if (typeof dataUrl !== 'string') {
    return { ok: false, status: 400, error: '画像データの形式が正しくありません。' }
  }
  if (!/^data:image\/(jpeg|jpg|png|webp);base64,/i.test(dataUrl)) {
    return { ok: false, status: 400, error: '対応している画像形式（JPEG / PNG / WebP）ではありません。' }
  }
  const byteLength = new TextEncoder().encode(dataUrl).byteLength
  if (byteLength > MAX_PHOTO_BYTES) {
    return {
      ok: false,
      status: 413,
      error: '写真データが大きすぎます（1枚あたり250KB以下にしてください）。'
    }
  }
  return { ok: true, byteLength }
}

function validateStateSize(cleanState) {
  const json = JSON.stringify(cleanState)
  const bytes = new TextEncoder().encode(json).byteLength
  if (bytes > MAX_STATE_BYTES) {
    return { ok: false, error: '保存データが上限サイズを超えています。' }
  }
  return { ok: true, json }
}

async function allocateUniqueRecoveryCode(db) {
  for (let i = 0; i < 6; i += 1) {
    const code = generateRecoveryCode()
    const existing = await db
      .prepare('SELECT id FROM notebooks WHERE recovery_code = ?')
      .bind(code)
      .first()
    if (!existing) {
      return code
    }
  }
  throw new Error('控えIDの発行に失敗しました。もう一度お試しください。')
}

async function handleInit(request, env) {
  const bodyRes = await readBoundedJson(request, MAX_INIT_BODY_BYTES)
  if (!bodyRes.ok) {
    return jsonResponse({ ok: false, error: bodyRes.error }, bodyRes.status)
  }

  const { pin, name, textSize, initialState, photos } = bodyRes.data
  if (!isValidPin(pin)) {
    return jsonResponse({ ok: false, error: '暗証番号は4〜6桁の数字で入力してください。' }, 400)
  }

  const baseState = initialState && typeof initialState === 'object' ? initialState : defaultState()
  const { cleanState, extractedPhotos } = stripPhotosFromState({
    ...baseState,
    name: typeof name === 'string' ? name.trim().slice(0, 40) : baseState.name || '',
    textSize: ['1', '2', '3'].includes(textSize) ? textSize : baseState.textSize || '2',
    seenGuide: true
  })

  const stateCheck = validateStateSize(cleanState)
  if (!stateCheck.ok) {
    return jsonResponse({ ok: false, error: stateCheck.error }, 413)
  }

  // explicit photos array overrides or supplements extracted ones
  const photoMap = new Map()
  for (const p of extractedPhotos) {
    photoMap.set(p.memoId, p.dataUrl)
  }
  if (Array.isArray(photos)) {
    for (const p of photos) {
      if (p?.memoId && typeof p?.dataUrl === 'string') {
        photoMap.set(String(p.memoId), p.dataUrl)
      }
    }
  }

  if (photoMap.size > MAX_PHOTOS_PER_NOTEBOOK) {
    return jsonResponse(
      { ok: false, error: `写真は1冊につき最大${MAX_PHOTOS_PER_NOTEBOOK}枚まで保存できます。` },
      400
    )
  }

  const validatedPhotos = []
  for (const [memoId, dataUrl] of photoMap.entries()) {
    const v = validatePhotoDataUrl(dataUrl)
    if (!v.ok) {
      return jsonResponse({ ok: false, error: v.error }, v.status)
    }
    validatedPhotos.push({ memoId, dataUrl, byteLength: v.byteLength })
  }

  const notebookId = crypto.randomUUID()
  const recoveryCode = await allocateUniqueRecoveryCode(env.DB)
  const { hashHex, saltHex } = await hashPin(pin)
  const nowIso = new Date().toISOString()

  const statements = [
    env.DB
      .prepare(
        `INSERT INTO notebooks (
          id, recovery_code, pin_hash, pin_salt, state_json, revision,
          share_enabled, shared_scopes_json, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, 1, 0, ?, ?, ?)`
      )
      .bind(
        notebookId,
        recoveryCode,
        hashHex,
        saltHex,
        stateCheck.json,
        JSON.stringify(DEFAULT_SHARED_SCOPES),
        nowIso,
        nowIso
      )
  ]

  for (const vp of validatedPhotos) {
    statements.push(
      env.DB
        .prepare(
          `INSERT INTO memo_photos (notebook_id, memo_id, data_url, byte_length, updated_at)
           VALUES (?, ?, ?, ?, ?)`
        )
        .bind(notebookId, vp.memoId, vp.dataUrl, vp.byteLength, nowIso)
    )
  }

  await env.DB.batch(statements)
  const { rawToken } = await createSessionRecord(env.DB, {
    notebookId,
    role: 'owner',
    memberName: cleanState.name || 'ご本人'
  })

  const hydratedState = hydratePhotosIntoState(
    cleanState,
    validatedPhotos.map((p) => ({ memo_id: p.memoId, data_url: p.dataUrl }))
  )

  return jsonResponse(
    {
      ok: true,
      notebookId,
      recoveryCode,
      ownerToken: rawToken,
      revision: 1,
      state: hydratedState,
      shareSettings: {
        shareEnabled: false,
        shareCode: null,
        hasPasscode: false,
        sharedScopes: { ...DEFAULT_SHARED_SCOPES }
      },
      consultCards: [],
      updatedAt: nowIso
    },
    201
  )
}

async function handleRecover(request, env) {
  const rlRes = await checkRateLimit(env?.AUTH_RATE_LIMITER, request, 'cloud_recover_rate_limited')
  if (rlRes) return rlRes

  const bodyRes = await readBoundedJson(request, 8192)
  if (!bodyRes.ok) {
    return jsonResponse({ ok: false, error: bodyRes.error }, bodyRes.status)
  }

  const recoveryCode = normalizeRecoveryCode(bodyRes.data.recoveryCode)
  const pin = String(bodyRes.data.pin || '').trim()

  if (!recoveryCode || !isValidPin(pin)) {
    return jsonResponse(
      { ok: false, error: '控えID（8文字）と暗証番号（4〜6桁の数字）を正しく入力してください。' },
      400
    )
  }

  const row = await env.DB
    .prepare('SELECT * FROM notebooks WHERE recovery_code = ?')
    .bind(recoveryCode)
    .first()

  if (!row) {
    return jsonResponse({ ok: false, error: '控えIDまたは暗証番号が正しくありません。' }, 401)
  }

  const now = Date.now()
  if (row.pin_locked_until && Number(row.pin_locked_until) > now) {
    const mins = Math.max(1, Math.ceil((Number(row.pin_locked_until) - now) / 60000))
    return jsonResponse(
      {
        ok: false,
        error: `暗証番号の入力間違いが続いたため、あと約${mins}分間ロックされています。しばらくしてからお試しください。`
      },
      429
    )
  }

  const valid = await verifyPin(pin, row.pin_salt, row.pin_hash)
  if (!valid) {
    const nextAttempts = (Number(row.pin_failed_attempts) || 0) + 1
    if (nextAttempts >= MAX_FAILED_ATTEMPTS) {
      await env.DB
        .prepare('UPDATE notebooks SET pin_failed_attempts = 0, pin_locked_until = ? WHERE id = ?')
        .bind(now + LOCKOUT_MS, row.id)
        .run()
      return jsonResponse(
        {
          ok: false,
          error: '暗証番号を5回続けて間違えたため、安全のため15分間ロックしました。'
        },
        429
      )
    }

    await env.DB
      .prepare('UPDATE notebooks SET pin_failed_attempts = ? WHERE id = ?')
      .bind(nextAttempts, row.id)
      .run()
    return jsonResponse(
      {
        ok: false,
        error: `控えIDまたは暗証番号が正しくありません。（あと${MAX_FAILED_ATTEMPTS - nextAttempts}回間違えると15分間ロックされます）`
      },
      401
    )
  }

  await env.DB
    .prepare('UPDATE notebooks SET pin_failed_attempts = 0, pin_locked_until = NULL WHERE id = ?')
    .bind(row.id)
    .run()

  const [state, consultCards] = await Promise.all([
    loadNotebookStateWithPhotos(env.DB, row),
    loadConsultCardsWithReplies(env.DB, row.id)
  ])

  const { rawToken } = await createSessionRecord(env.DB, {
    notebookId: row.id,
    role: 'owner',
    memberName: state.name || 'ご本人'
  })

  return jsonResponse({
    ok: true,
    notebookId: row.id,
    recoveryCode: row.recovery_code,
    ownerToken: rawToken,
    revision: Number(row.revision) || 1,
    state,
    shareSettings: formatShareSettings(row),
    consultCards,
    updatedAt: row.updated_at
  })
}

async function handleGetNotebook(request, env) {
  const auth = await authenticateSession(request, env, ['owner'])
  if (!auth.ok) return auth.response

  const row = auth.notebook
  const [state, consultCards] = await Promise.all([
    loadNotebookStateWithPhotos(env.DB, { ...row, id: auth.session.notebookId }),
    loadConsultCardsWithReplies(env.DB, auth.session.notebookId)
  ])

  return jsonResponse({
    ok: true,
    notebookId: auth.session.notebookId,
    recoveryCode: row.recovery_code,
    revision: Number(row.revision) || 1,
    state,
    shareSettings: formatShareSettings(row),
    consultCards,
    updatedAt: row.n_updated_at || row.updated_at
  })
}

async function handlePutNotebook(request, env) {
  const auth = await authenticateSession(request, env, ['owner'])
  if (!auth.ok) return auth.response

  const bodyRes = await readBoundedJson(request, MAX_STATE_BYTES + 16384)
  if (!bodyRes.ok) {
    return jsonResponse({ ok: false, error: bodyRes.error }, bodyRes.status)
  }

  const { expectedRevision, state } = bodyRes.data
  if (!Number.isInteger(expectedRevision) || expectedRevision < 1) {
    return jsonResponse({ ok: false, error: '保存バージョンの指定が正しくありません。' }, 400)
  }
  if (!state || typeof state !== 'object') {
    return jsonResponse({ ok: false, error: '保存データが正しくありません。' }, 400)
  }

  const { cleanState } = stripPhotosFromState(state)
  const stateCheck = validateStateSize(cleanState)
  if (!stateCheck.ok) {
    return jsonResponse({ ok: false, error: stateCheck.error }, 413)
  }

  const nowIso = new Date().toISOString()
  const result = await env.DB
    .prepare(
      `UPDATE notebooks
       SET state_json = ?, revision = revision + 1, updated_at = ?
       WHERE id = ? AND revision = ?`
    )
    .bind(stateCheck.json, nowIso, auth.session.notebookId, expectedRevision)
    .run()

  if (!result?.meta?.changes) {
    const latestRow = await env.DB
      .prepare('SELECT * FROM notebooks WHERE id = ?')
      .bind(auth.session.notebookId)
      .first()
    if (!latestRow) {
      return jsonResponse({ ok: false, error: 'ノートが見つかりませんでした。' }, 404)
    }
    const latestState = await loadNotebookStateWithPhotos(env.DB, latestRow)
    return jsonResponse(
      {
        ok: false,
        code: 'CONFLICT',
        error: '別の端末でデータが更新されています。どちらの内容を残すかお選びください。',
        revision: Number(latestRow.revision) || 1,
        state: latestState,
        updatedAt: latestRow.updated_at
      },
      409
    )
  }

  return jsonResponse({
    ok: true,
    revision: expectedRevision + 1,
    updatedAt: nowIso
  })
}

async function handleUpsertPhoto(request, env, memoId) {
  const auth = await authenticateSession(request, env, ['owner'])
  if (!auth.ok) return auth.response

  if (!memoId || memoId.length > 80) {
    return jsonResponse({ ok: false, error: '思い出IDが正しくありません。' }, 400)
  }

  const bodyRes = await readBoundedJson(request, MAX_PHOTO_BYTES + 4096)
  if (!bodyRes.ok) {
    return jsonResponse({ ok: false, error: bodyRes.error }, bodyRes.status)
  }

  const { dataUrl } = bodyRes.data
  const v = validatePhotoDataUrl(dataUrl)
  if (!v.ok) {
    return jsonResponse({ ok: false, error: v.error }, v.status)
  }

  const existing = await env.DB
    .prepare('SELECT memo_id FROM memo_photos WHERE notebook_id = ? AND memo_id = ?')
    .bind(auth.session.notebookId, memoId)
    .first()

  if (!existing) {
    const countRow = await env.DB
      .prepare('SELECT COUNT(*) AS cnt FROM memo_photos WHERE notebook_id = ?')
      .bind(auth.session.notebookId)
      .first()
    if (Number(countRow?.cnt || 0) >= MAX_PHOTOS_PER_NOTEBOOK) {
      return jsonResponse(
        { ok: false, error: `写真は1冊につき最大${MAX_PHOTOS_PER_NOTEBOOK}枚まで保存できます。` },
        400
      )
    }
  }

  const nowIso = new Date().toISOString()
  await env.DB
    .prepare(
      `INSERT INTO memo_photos (notebook_id, memo_id, data_url, byte_length, updated_at)
       VALUES (?, ?, ?, ?, ?)
       ON CONFLICT(notebook_id, memo_id)
       DO UPDATE SET data_url = excluded.data_url, byte_length = excluded.byte_length, updated_at = excluded.updated_at`
    )
    .bind(auth.session.notebookId, memoId, dataUrl, v.byteLength, nowIso)
    .run()

  return jsonResponse({ ok: true, memoId, updatedAt: nowIso })
}

async function handleDeletePhoto(request, env, memoId) {
  const auth = await authenticateSession(request, env, ['owner'])
  if (!auth.ok) return auth.response

  await env.DB
    .prepare('DELETE FROM memo_photos WHERE notebook_id = ? AND memo_id = ?')
    .bind(auth.session.notebookId, memoId)
    .run()

  return jsonResponse({ ok: true, memoId })
}

async function handleChangePin(request, env) {
  const auth = await authenticateSession(request, env, ['owner'])
  if (!auth.ok) return auth.response

  const bodyRes = await readBoundedJson(request, 4096)
  if (!bodyRes.ok) {
    return jsonResponse({ ok: false, error: bodyRes.error }, bodyRes.status)
  }

  const currentPin = String(bodyRes.data.currentPin || '').trim()
  const newPin = String(bodyRes.data.newPin || '').trim()

  if (!isValidPin(currentPin) || !isValidPin(newPin)) {
    return jsonResponse({ ok: false, error: '暗証番号は4〜6桁の数字で入力してください。' }, 400)
  }

  const row = auth.notebook
  const valid = await verifyPin(currentPin, row.pin_salt, row.pin_hash)
  if (!valid) {
    return jsonResponse({ ok: false, error: '現在の暗証番号が正しくありません。' }, 401)
  }

  const { hashHex, saltHex } = await hashPin(newPin)
  const nowIso = new Date().toISOString()
  await env.DB
    .prepare('UPDATE notebooks SET pin_hash = ?, pin_salt = ?, updated_at = ? WHERE id = ?')
    .bind(hashHex, saltHex, nowIso, auth.session.notebookId)
    .run()

  return jsonResponse({ ok: true, updatedAt: nowIso })
}

async function handleDeleteNotebook(request, env) {
  const auth = await authenticateSession(request, env, ['owner'])
  if (!auth.ok) return auth.response

  await env.DB
    .prepare('DELETE FROM notebooks WHERE id = ?')
    .bind(auth.session.notebookId)
    .run()

  return jsonResponse({ ok: true })
}

export async function handleCloudNotebookRequest(request, env) {
  const url = new URL(request.url)
  const path = url.pathname

  if (!env?.DB) {
    return jsonResponse({ ok: false, error: 'クラウドデータベースの設定がまだ完了していません。' }, 503)
  }

  if (path === '/api/cloud/init') {
    if (request.method !== 'POST') {
      return jsonResponse({ ok: false, error: '許可されていないメソッドです。' }, 405, { Allow: 'POST' })
    }
    const errRes = validateJsonMutationRequest(request, url, env)
    if (errRes) return errRes
    return handleInit(request, env)
  }

  if (path === '/api/cloud/recover') {
    if (request.method !== 'POST') {
      return jsonResponse({ ok: false, error: '許可されていないメソッドです。' }, 405, { Allow: 'POST' })
    }
    const errRes = validateJsonMutationRequest(request, url, env)
    if (errRes) return errRes
    return handleRecover(request, env)
  }

  if (path === '/api/cloud/notebook') {
    if (request.method === 'GET') {
      return handleGetNotebook(request, env)
    }
    if (request.method === 'PUT') {
      const errRes = validateJsonMutationRequest(request, url, env)
      if (errRes) return errRes
      return handlePutNotebook(request, env)
    }
    if (request.method === 'DELETE') {
      const errRes = validateJsonMutationRequest(request, url, env)
      if (errRes) return errRes
      return handleDeleteNotebook(request, env)
    }
    return jsonResponse({ ok: false, error: '許可されていないメソッドです。' }, 405, {
      Allow: 'GET, PUT, DELETE'
    })
  }

  if (path === '/api/cloud/pin') {
    if (request.method !== 'POST') {
      return jsonResponse({ ok: false, error: '許可されていないメソッドです。' }, 405, { Allow: 'POST' })
    }
    const errRes = validateJsonMutationRequest(request, url, env)
    if (errRes) return errRes
    return handleChangePin(request, env)
  }

  const photoMatch = path.match(/^\/api\/cloud\/photos\/([^/]+)$/)
  if (photoMatch) {
    const memoId = decodeURIComponent(photoMatch[1])
    if (request.method === 'PUT') {
      const errRes = validateJsonMutationRequest(request, url, env)
      if (errRes) return errRes
      return handleUpsertPhoto(request, env, memoId)
    }
    if (request.method === 'DELETE') {
      const errRes = validateJsonMutationRequest(request, url, env)
      if (errRes) return errRes
      return handleDeletePhoto(request, env, memoId)
    }
    return jsonResponse({ ok: false, error: '許可されていないメソッドです。' }, 405, {
      Allow: 'PUT, DELETE'
    })
  }

  return jsonResponse({ ok: false, error: '指定されたAPIが見つかりません。' }, 404)
}
