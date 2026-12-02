import { handleAiApiRequest } from './aiProxy.js'
import { handleCloudNotebookRequest } from './cloudNotebook.js'
import { handleFamilyRoomRequest } from './familyRoom.js'
import { jsonResponse } from './httpUtils.js'

export default {
  async fetch(request, env) {
    const url = new URL(request.url)

    if (url.pathname.startsWith('/api/')) {
      try {
        if (url.pathname.startsWith('/api/ai/')) {
          return await handleAiApiRequest(request, env)
        }
        if (
          url.pathname === '/api/cloud/share' ||
          url.pathname.startsWith('/api/family-room/') ||
          url.pathname === '/api/consult-cards' ||
          url.pathname.startsWith('/api/consult-cards/')
        ) {
          return await handleFamilyRoomRequest(request, env)
        }
        if (url.pathname.startsWith('/api/cloud/')) {
          return await handleCloudNotebookRequest(request, env)
        }
        return jsonResponse({ ok: false, error: '指定されたAPIが見つかりません。' }, 404)
      } catch (err) {
        console.error(
          JSON.stringify({
            event: 'worker_unhandled_error',
            path: url.pathname,
            error: err instanceof Error ? err.message : 'unknown'
          })
        )
        return jsonResponse(
          {
            ok: false,
            error: 'サーバーで予期しないエラーが発生しました。時間をおいて再度お試しください。'
          },
          500
        )
      }
    }

    if (env?.ASSETS && typeof env.ASSETS.fetch === 'function') {
      return env.ASSETS.fetch(request)
    }

    return new Response('Not Found', { status: 404 })
  }
}
