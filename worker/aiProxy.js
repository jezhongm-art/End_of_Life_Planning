import {
  AI_LIMITS,
  GEMINI_ENDPOINT,
  GEMINI_MODEL,
  buildServerModeGeminiRequest,
  classifyGeminiError
} from '../src/shared/utils/geminiConfig.js'

const SECURITY_HEADERS = {
  'Content-Type': 'application/json; charset=utf-8',
  'Cache-Control': 'no-store',
  'X-Content-Type-Options': 'nosniff'
}

function jsonResponse(payload, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: {
      ...SECURITY_HEADERS,
      ...extraHeaders
    }
  })
}

function parseAllowedOrigins(requestUrl, env) {
  const allowed = new Set([requestUrl.origin])
  const extra = String(env?.ALLOWED_ORIGINS || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)
  extra.forEach((origin) => allowed.add(origin))
  return allowed
}

function isOriginAllowed(request, requestUrl, env) {
  const fetchSite = (request.headers.get('sec-fetch-site') || '').toLowerCase()
  if (fetchSite === 'cross-site') {
    return false
  }
  const origin = request.headers.get('origin')
  if (!origin) {
    // POSTリクエストにはブラウザから必ずOriginが付与されるため、外部スクリプト直叩きを防ぐ
    return false
  }
  const allowedOrigins = parseAllowedOrigins(requestUrl, env)
  return allowedOrigins.has(origin)
}

async function readBoundedJson(request, maxBytes) {
  const contentLengthHeader = request.headers.get('content-length')
  if (contentLengthHeader) {
    const declaredLength = Number(contentLengthHeader)
    if (Number.isFinite(declaredLength) && declaredLength > maxBytes) {
      return { ok: false, status: 413, error: '送信データが大きすぎます。文章を短くしてお試しください。' }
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
        return { ok: false, status: 413, error: '送信データが大きすぎます。文章を短くしてお試しください。' }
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

export async function handleAiApiRequest(request, env, fetchFn = globalThis.fetch) {
  const url = new URL(request.url)

  if (url.pathname === '/api/ai/status') {
    if (request.method !== 'GET') {
      return jsonResponse({ ok: false, error: '許可されていないメソッドです。' }, 405, {
        Allow: 'GET'
      })
    }
    const available = Boolean(String(env?.GEMINI_API_KEY || '').trim())
    return jsonResponse({
      ok: true,
      available,
      mode: 'server',
      model: GEMINI_MODEL
    })
  }

  if (url.pathname !== '/api/ai/generate') {
    return jsonResponse({ ok: false, error: '指定されたAPIが見つかりません。' }, 404)
  }

  if (request.method !== 'POST') {
    return jsonResponse({ ok: false, error: '許可されていないメソッドです。' }, 405, {
      Allow: 'POST'
    })
  }

  if (!isOriginAllowed(request, url, env)) {
    console.warn(JSON.stringify({ event: 'ai_proxy_forbidden', path: url.pathname }))
    return jsonResponse({ ok: false, error: '許可されていないアクセス元からのリクエストです。' }, 403)
  }

  const contentType = (request.headers.get('content-type') || '').toLowerCase()
  if (!contentType.includes('application/json')) {
    return jsonResponse({ ok: false, error: 'Content-Type は application/json が必要です。' }, 415)
  }

  if (env?.AI_RATE_LIMITER && typeof env.AI_RATE_LIMITER.limit === 'function') {
    const clientIp = request.headers.get('cf-connecting-ip') || 'unknown'
    try {
      const { success } = await env.AI_RATE_LIMITER.limit({ key: clientIp })
      if (!success) {
        console.warn(JSON.stringify({ event: 'ai_proxy_rate_limited' }))
        return jsonResponse(
          { ok: false, error: '利用が集中しています。1分ほど待ってからもう一度お試しください。' },
          429
        )
      }
    } catch (err) {
      console.error(
        JSON.stringify({
          event: 'ai_proxy_ratelimit_error',
          error: err instanceof Error ? err.message : 'unknown'
        })
      )
    }
  }

  const apiKey = String(env?.GEMINI_API_KEY || '').trim()
  if (!apiKey) {
    return jsonResponse(
      {
        ok: false,
        error: '現在サーバー側のAI機能が設定されていません。基本設定から個人のAPIキーをご入力ください。'
      },
      503
    )
  }

  const bodyResult = await readBoundedJson(request, AI_LIMITS.maxBodyBytes)
  if (!bodyResult.ok) {
    return jsonResponse({ ok: false, error: bodyResult.error }, bodyResult.status)
  }

  const { mode, ...input } = bodyResult.data
  const built = buildServerModeGeminiRequest(mode, input)
  if (!built.ok) {
    return jsonResponse({ ok: false, error: built.error }, 400)
  }

  let upstreamRes
  try {
    const signal =
      typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function'
        ? AbortSignal.timeout(15000)
        : undefined
    upstreamRes = await fetchFn(GEMINI_ENDPOINT, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': apiKey
      },
      body: JSON.stringify(built.body),
      signal
    })
  } catch (err) {
    console.error(
      JSON.stringify({
        event: 'ai_proxy_upstream_network_error',
        mode,
        error: err instanceof Error ? err.name : 'network_error'
      })
    )
    return jsonResponse(
      { ok: false, error: 'AIサービスとの通信がタイムアウトまたは中断しました。もう一度お試しください。' },
      504
    )
  }

  let upstreamJson = null
  try {
    upstreamJson = await upstreamRes.json()
  } catch {
    upstreamJson = null
  }

  if (!upstreamRes.ok) {
    // セキュリティ上、上流エラーメッセージやヘッダはそのまま露出せず日本語案内へ変換する
    console.error(
      JSON.stringify({
        event: 'ai_proxy_upstream_error',
        mode,
        status: upstreamRes.status
      })
    )
    const safeClientStatus = upstreamRes.status === 429 ? 429 : upstreamRes.status >= 500 ? 502 : 502
    const userMessage =
      upstreamRes.status === 400 || upstreamRes.status === 401 || upstreamRes.status === 403
        ? 'サーバー側のAI接続設定を確認中です。しばらくしてからもう一度お試しください。'
        : classifyGeminiError(upstreamRes.status)
    return jsonResponse({ ok: false, error: userMessage }, safeClientStatus)
  }

  const text = (upstreamJson?.candidates?.[0]?.content?.parts || [])
    .map((p) => p.text || '')
    .join('')
    .trim()

  if (!text) {
    return jsonResponse(
      { ok: false, error: 'AIからの返答が空でした。別の言葉でもう一度お試しください。' },
      502
    )
  }

  console.log(JSON.stringify({ event: 'ai_proxy_success', mode, status: 200 }))
  return jsonResponse({ ok: true, text }, 200)
}
