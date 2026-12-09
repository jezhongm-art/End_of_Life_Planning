import {
  AI_LIMITS,
  GEMINI_MODEL,
  buildGeminiEndpoint,
  buildServerModeGeminiRequest,
  classifyGeminiError
} from '../src/shared/utils/geminiConfig.js'
import {
  checkRateLimit,
  isOriginAllowed,
  jsonResponse,
  readBoundedJson
} from './httpUtils.js'

export async function handleAiApiRequest(request, env, fetchFn = globalThis.fetch) {
  const url = new URL(request.url)

  if (url.pathname === '/api/ai/status') {
    if (request.method !== 'GET') {
      return jsonResponse({ ok: false, error: '許可されていないメソッドです。' }, 405, {
        Allow: 'GET'
      })
    }
    const available = Boolean(String(env?.GEMINI_API_KEY || '').trim())
    const model = String(env?.GEMINI_MODEL || '').trim() || GEMINI_MODEL
    return jsonResponse({
      ok: true,
      available,
      mode: 'server',
      model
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

  const rlRes = await checkRateLimit(env?.AI_RATE_LIMITER, request, 'ai_proxy_rate_limited')
  if (rlRes) return rlRes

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

  const model = String(env?.GEMINI_MODEL || '').trim() || GEMINI_MODEL
  const endpoint = buildGeminiEndpoint(model)

  let upstreamRes
  try {
    const signal =
      typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function'
        ? AbortSignal.timeout(15000)
        : undefined
    upstreamRes = await fetchFn(endpoint, {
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
