export const SECURITY_HEADERS = {
  'Content-Type': 'application/json; charset=utf-8',
  'Cache-Control': 'no-store',
  'X-Content-Type-Options': 'nosniff'
}

export function jsonResponse(payload, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: {
      ...SECURITY_HEADERS,
      ...extraHeaders
    }
  })
}

export function parseAllowedOrigins(requestUrl, env) {
  const allowed = new Set([requestUrl.origin])
  const extra = String(env?.ALLOWED_ORIGINS || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)
  extra.forEach((origin) => allowed.add(origin))
  return allowed
}

export function isOriginAllowed(request, requestUrl, env) {
  const fetchSite = (request.headers.get('sec-fetch-site') || '').toLowerCase()
  if (fetchSite === 'cross-site') {
    return false
  }
  const origin = request.headers.get('origin')
  if (!origin) {
    // 変更系リクエストにはブラウザから必ずOriginが付与されるため、外部スクリプト直叩きを防ぐ
    return false
  }
  const allowedOrigins = parseAllowedOrigins(requestUrl, env)
  return allowedOrigins.has(origin)
}

export async function readBoundedJson(request, maxBytes) {
  const contentLengthHeader = request.headers.get('content-length')
  if (contentLengthHeader) {
    const declaredLength = Number(contentLengthHeader)
    if (Number.isFinite(declaredLength) && declaredLength > maxBytes) {
      return { ok: false, status: 413, error: '送信データが大きすぎます。内容を短くしてお試しください。' }
    }
  }

  if (!request.body) {
    return { ok: false, status: 400, error: 'リクエスト内容が空です。' }
  }

  const reader = request.body.getReader()
  const chunks = []
  let totalBytes = 0

  try {
    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      totalBytes += value.byteLength
      if (totalBytes > maxBytes) {
        await reader.cancel().catch(() => {})
        return { ok: false, status: 413, error: '送信データが大きすぎます。内容を短くしてお試しください。' }
      }
      chunks.push(value)
    }
  } catch {
    return { ok: false, status: 400, error: 'リクエストの読み込みに失敗しました。' }
  }

  const combined = new Uint8Array(totalBytes)
  let offset = 0
  for (const chunk of chunks) {
    combined.set(chunk, offset)
    offset += chunk.byteLength
  }

  try {
    const decoded = new TextDecoder().decode(combined)
    const parsed = JSON.parse(decoded)
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return { ok: false, status: 400, error: 'リクエスト形式が正しくありません。' }
    }
    return { ok: true, data: parsed }
  } catch {
    return { ok: false, status: 400, error: 'JSON形式が正しくありません。' }
  }
}

export async function checkRateLimit(limiter, request, eventName = 'rate_limited') {
  if (!limiter || typeof limiter.limit !== 'function') {
    return null
  }
  const clientIp = request.headers.get('cf-connecting-ip') || 'unknown'
  try {
    const { success } = await limiter.limit({ key: clientIp })
    if (!success) {
      console.warn(JSON.stringify({ event: eventName }))
      return jsonResponse(
        { ok: false, error: '利用が集中しています。1分ほど待ってからもう一度お試しください。' },
        429
      )
    }
  } catch (err) {
    console.error(
      JSON.stringify({
        event: `${eventName}_error`,
        error: err instanceof Error ? err.message : 'unknown'
      })
    )
  }
  return null
}

export function validateJsonMutationRequest(request, url, env) {
  if (!isOriginAllowed(request, url, env)) {
    return jsonResponse({ ok: false, error: '許可されていないアクセス元からのリクエストです。' }, 403)
  }
  const contentType = (request.headers.get('content-type') || '').toLowerCase()
  if (!contentType.includes('application/json')) {
    return jsonResponse({ ok: false, error: 'Content-Type は application/json が必要です。' }, 415)
  }
  return null
}
