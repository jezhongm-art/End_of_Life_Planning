import { handleAiApiRequest } from './aiProxy.js'

export default {
  async fetch(request, env) {
    const url = new URL(request.url)

    if (url.pathname.startsWith('/api/')) {
      try {
        return await handleAiApiRequest(request, env)
      } catch (err) {
        console.error(
          JSON.stringify({
            event: 'worker_unhandled_error',
            path: url.pathname,
            error: err instanceof Error ? err.message : 'unknown'
          })
        )
        return new Response(
          JSON.stringify({
            ok: false,
            error: 'サーバーで予期しないエラーが発生しました。時間をおいて再度お試しください。'
          }),
          {
            status: 500,
            headers: {
              'Content-Type': 'application/json; charset=utf-8',
              'Cache-Control': 'no-store',
              'X-Content-Type-Options': 'nosniff'
            }
          }
        )
      }
    }

    if (env?.ASSETS && typeof env.ASSETS.fetch === 'function') {
      return env.ASSETS.fetch(request)
    }

    return new Response('Not Found', { status: 404 })
  }
}
