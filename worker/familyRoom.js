import {
  authenticateSession,
  createSessionRecord,
  generateShareCode,
  hashPin,
  isValidPin,
  verifyPin
} from './cryptoAuth.js'
import {
  checkRateLimit,
  jsonResponse,
  readBoundedJson,
  validateJsonMutationRequest
} from './httpUtils.js'
import {
  formatShareSettings,
  loadConsultCardsWithReplies,
  loadNotebookStateWithPhotos,
  normalizeSharedScopes
} from './cloudNotebook.js'

const MAX_FAILED_ATTEMPTS = 5
const LOCKOUT_MS = 15 * 60 * 1000

async function allocateUniqueShareCode(db) {
  for (let i = 0; i < 6; i += 1) {
    const code = generateShareCode()
    const existing = await db
      .prepare('SELECT id FROM notebooks WHERE share_code = ?')
      .bind(code)
      .first()
    if (!existing) {
      return code
    }
  }
  throw new Error('招待コードの発行に失敗しました。もう一度お試しください。')
}

async function buildFamilyRoomView(db, notebookRow) {
  const scopes = normalizeSharedScopes(notebookRow.shared_scopes_json)
  const [fullState, consultCards] = await Promise.all([
    loadNotebookStateWithPhotos(db, {
      ...notebookRow,
      id: notebookRow.notebook_id || notebookRow.id
    }),
    loadConsultCardsWithReplies(db, notebookRow.notebook_id || notebookRow.id)
  ])

  const roomData = {
    ownerName: fullState.name || 'ご家族',
    sharedScopes: scopes,
    updatedAt: notebookRow.n_updated_at || notebookRow.updated_at,
    consultCards
  }

  if (scopes.items) {
    roomData.items = fullState.items
    roomData.priority = fullState.priority
  }
  if (scopes.analysis) {
    // 回答の詳細（quizAnswers）は送らず、提案サマリー（analysis）のみ返す
    roomData.analysis = fullState.analysis || null
    roomData.quizDone = Boolean(fullState.quizDone)
  }
  if (scopes.wishes) {
    roomData.wishes = fullState.wishes || []
    roomData.rewardWishId = fullState.rewardWishId || null
  }
  if (scopes.memos) {
    roomData.memos = fullState.memos || []
  }
  if (scopes.talkLogs) {
    roomData.talkLogs = fullState.talkLogs || []
  }

  return roomData
}

async function handleUpdateShare(request, env) {
  const auth = await authenticateSession(request, env, ['owner'])
  if (!auth.ok) return auth.response

  const bodyRes = await readBoundedJson(request, 8192)
  if (!bodyRes.ok) {
    return jsonResponse({ ok: false, error: bodyRes.error }, bodyRes.status)
  }

  const row = auth.notebook
  const { shareEnabled, sharedScopes, passcode, regenerateCode } = bodyRes.data
  const nextEnabled =
    typeof shareEnabled === 'boolean' ? shareEnabled : Number(row.share_enabled) === 1
  const nextScopes = sharedScopes
    ? normalizeSharedScopes(sharedScopes)
    : normalizeSharedScopes(row.shared_scopes_json)

  let nextPassHash = row.share_passcode_hash || null
  let nextPassSalt = row.share_passcode_salt || null

  if (passcode !== undefined && passcode !== null && String(passcode).trim() !== '') {
    if (!isValidPin(passcode)) {
      return jsonResponse({ ok: false, error: '家族ルームの合言葉は4〜6桁の数字で入力してください。' }, 400)
    }
    const hashed = await hashPin(passcode)
    nextPassHash = hashed.hashHex
    nextPassSalt = hashed.saltHex
  }

  if (nextEnabled && !nextPassHash) {
    return jsonResponse(
      { ok: false, error: '家族ルームを公開するには、4〜6桁の合言葉を設定してください。' },
      400
    )
  }

  let nextShareCode = row.share_code || null
  if (!nextShareCode || regenerateCode === true) {
    nextShareCode = await allocateUniqueShareCode(env.DB)
  }

  const nowIso = new Date().toISOString()
  await env.DB
    .prepare(
      `UPDATE notebooks
       SET share_enabled = ?,
           share_code = ?,
           share_passcode_hash = ?,
           share_passcode_salt = ?,
           share_failed_attempts = 0,
           share_locked_until = NULL,
           shared_scopes_json = ?,
           updated_at = ?
       WHERE id = ?`
    )
    .bind(
      nextEnabled ? 1 : 0,
      nextShareCode,
      nextPassHash,
      nextPassSalt,
      JSON.stringify(nextScopes),
      nowIso,
      auth.session.notebookId
    )
    .run()

  // 招待コード再発行・公開停止時は既存の家族セッションを整理
  if (regenerateCode === true || !nextEnabled) {
    await env.DB
      .prepare("DELETE FROM notebook_sessions WHERE notebook_id = ? AND role = 'family'")
      .bind(auth.session.notebookId)
      .run()
  }

  return jsonResponse({
    ok: true,
    shareSettings: formatShareSettings({
      share_enabled: nextEnabled ? 1 : 0,
      share_code: nextShareCode,
      share_passcode_hash: nextPassHash,
      shared_scopes_json: JSON.stringify(nextScopes)
    }),
    updatedAt: nowIso
  })
}

async function handleJoinFamilyRoom(request, env) {
  const rlRes = await checkRateLimit(env?.AUTH_RATE_LIMITER, request, 'family_join_rate_limited')
  if (rlRes) return rlRes

  const bodyRes = await readBoundedJson(request, 8192)
  if (!bodyRes.ok) {
    return jsonResponse({ ok: false, error: bodyRes.error }, bodyRes.status)
  }

  const shareCode = String(bodyRes.data.shareCode || '')
    .trim()
    .toLowerCase()
  const passcode = String(bodyRes.data.passcode || '').trim()
  const memberName = String(bodyRes.data.memberName || '').trim()

  if (!shareCode || shareCode.length > 40) {
    return jsonResponse({ ok: false, error: '招待コードが正しくありません。' }, 400)
  }
  if (!isValidPin(passcode)) {
    return jsonResponse({ ok: false, error: '合言葉は4〜6桁の数字で入力してください。' }, 400)
  }
  if (!memberName || memberName.length > 40) {
    return jsonResponse({ ok: false, error: 'あなたのお名前（1〜40文字）を入力してください。' }, 400)
  }

  const row = await env.DB
    .prepare('SELECT * FROM notebooks WHERE share_code = ?')
    .bind(shareCode)
    .first()

  if (!row || Number(row.share_enabled) !== 1 || !row.share_passcode_hash) {
    return jsonResponse(
      { ok: false, error: '招待コードまたは合言葉が正しくありません。' },
      401
    )
  }

  const now = Date.now()
  if (row.share_locked_until && Number(row.share_locked_until) > now) {
    const mins = Math.max(1, Math.ceil((Number(row.share_locked_until) - now) / 60000))
    return jsonResponse(
      {
        ok: false,
        error: `合言葉の入力間違いが続いたため、あと約${mins}分間ロックされています。しばらくしてからお試しください。`
      },
      429
    )
  }

  const valid = await verifyPin(passcode, row.share_passcode_salt, row.share_passcode_hash)
  if (!valid) {
    const nextAttempts = (Number(row.share_failed_attempts) || 0) + 1
    if (nextAttempts >= MAX_FAILED_ATTEMPTS) {
      await env.DB
        .prepare('UPDATE notebooks SET share_failed_attempts = 0, share_locked_until = ? WHERE id = ?')
        .bind(now + LOCKOUT_MS, row.id)
        .run()
      return jsonResponse(
        {
          ok: false,
          error: '合言葉を5回続けて間違えたため、安全のため15分間ロックしました。'
        },
        429
      )
    }

    await env.DB
      .prepare('UPDATE notebooks SET share_failed_attempts = ? WHERE id = ?')
      .bind(nextAttempts, row.id)
      .run()
    return jsonResponse(
      {
        ok: false,
        error: '招待コードまたは合言葉が正しくありません。'
      },
      401
    )
  }

  await env.DB
    .prepare('UPDATE notebooks SET share_failed_attempts = 0, share_locked_until = NULL WHERE id = ?')
    .bind(row.id)
    .run()

  const { rawToken } = await createSessionRecord(env.DB, {
    notebookId: row.id,
    role: 'family',
    memberName,
    shareCodeVersion: row.share_code
  })

  const roomData = await buildFamilyRoomView(env.DB, row)
  return jsonResponse({
    ok: true,
    familyToken: rawToken,
    memberName,
    roomData
  })
}

async function handleGetFamilyRoomView(request, env) {
  const auth = await authenticateSession(request, env, ['family', 'owner'])
  if (!auth.ok) return auth.response

  const roomData = await buildFamilyRoomView(env.DB, auth.notebook)
  return jsonResponse({
    ok: true,
    role: auth.session.role,
    memberName: auth.session.memberName,
    roomData
  })
}

async function handleCreateConsultCard(request, env) {
  const rlRes = await checkRateLimit(env?.WRITE_RATE_LIMITER, request, 'consult_card_rate_limited')
  if (rlRes) return rlRes

  const auth = await authenticateSession(request, env, ['owner', 'family'])
  if (!auth.ok) return auth.response

  const bodyRes = await readBoundedJson(request, 8192)
  if (!bodyRes.ok) {
    return jsonResponse({ ok: false, error: bodyRes.error }, bodyRes.status)
  }

  const topicTag = String(bodyRes.data.topicTag || '相談').trim().slice(0, 30) || '相談'
  const title = String(bodyRes.data.title || '').trim()
  const body = String(bodyRes.data.body || '').trim()

  if (!title || title.length > 80) {
    return jsonResponse({ ok: false, error: '相談のタイトル（1〜80文字）を入力してください。' }, 400)
  }
  if (!body || body.length > 1000) {
    return jsonResponse({ ok: false, error: '相談内容（1〜1000文字）を入力してください。' }, 400)
  }

  let ownerDisplayName = 'ご本人'
  try {
    const parsed = JSON.parse(auth.notebook.state_json)
    if (parsed?.name && String(parsed.name).trim()) {
      ownerDisplayName = String(parsed.name).trim().slice(0, 40)
    }
  } catch {
    // ignore
  }

  const authorRole = auth.session.role
  const authorName =
    authorRole === 'owner' ? ownerDisplayName : auth.session.memberName || 'ご家族'
  const cardId = crypto.randomUUID()
  const nowIso = new Date().toISOString()

  await env.DB
    .prepare(
      `INSERT INTO consult_cards (
        id, notebook_id, topic_tag, title, body, author_role, author_name, status, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, 'open', ?, ?)`
    )
    .bind(
      cardId,
      auth.session.notebookId,
      topicTag,
      title,
      body,
      authorRole,
      authorName,
      nowIso,
      nowIso
    )
    .run()

  return jsonResponse(
    {
      ok: true,
      card: {
        id: cardId,
        topicTag,
        title,
        body,
        authorRole,
        authorName,
        status: 'open',
        createdAt: nowIso,
        updatedAt: nowIso,
        replies: []
      }
    },
    201
  )
}

async function handleCreateReply(request, env, cardId) {
  const rlRes = await checkRateLimit(env?.WRITE_RATE_LIMITER, request, 'consult_reply_rate_limited')
  if (rlRes) return rlRes

  const auth = await authenticateSession(request, env, ['owner', 'family'])
  if (!auth.ok) return auth.response

  const cardRow = await env.DB
    .prepare('SELECT id FROM consult_cards WHERE id = ? AND notebook_id = ?')
    .bind(cardId, auth.session.notebookId)
    .first()
  if (!cardRow) {
    return jsonResponse({ ok: false, error: '相談カードが見つかりませんでした。' }, 404)
  }

  const bodyRes = await readBoundedJson(request, 8192)
  if (!bodyRes.ok) {
    return jsonResponse({ ok: false, error: bodyRes.error }, bodyRes.status)
  }

  const body = String(bodyRes.data.body || '').trim()
  if (!body || body.length > 1000) {
    return jsonResponse({ ok: false, error: 'お返事の内容（1〜1000文字）を入力してください。' }, 400)
  }

  let ownerDisplayName = 'ご本人'
  try {
    const parsed = JSON.parse(auth.notebook.state_json)
    if (parsed?.name && String(parsed.name).trim()) {
      ownerDisplayName = String(parsed.name).trim().slice(0, 40)
    }
  } catch {
    // ignore
  }

  const authorRole = auth.session.role
  const authorName =
    authorRole === 'owner' ? ownerDisplayName : auth.session.memberName || 'ご家族'
  const replyId = crypto.randomUUID()
  const nowIso = new Date().toISOString()

  await env.DB.batch([
    env.DB
      .prepare(
        `INSERT INTO consult_replies (
          id, card_id, notebook_id, author_role, author_name, body, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?)`
      )
      .bind(replyId, cardId, auth.session.notebookId, authorRole, authorName, body, nowIso),
    env.DB
      .prepare('UPDATE consult_cards SET updated_at = ? WHERE id = ? AND notebook_id = ?')
      .bind(nowIso, cardId, auth.session.notebookId)
  ])

  return jsonResponse(
    {
      ok: true,
      reply: {
        id: replyId,
        cardId,
        authorRole,
        authorName,
        body,
        createdAt: nowIso
      },
      updatedAt: nowIso
    },
    201
  )
}

async function handlePatchConsultCard(request, env, cardId) {
  const auth = await authenticateSession(request, env, ['owner'])
  if (!auth.ok) return auth.response

  const bodyRes = await readBoundedJson(request, 4096)
  if (!bodyRes.ok) {
    return jsonResponse({ ok: false, error: bodyRes.error }, bodyRes.status)
  }

  const status = bodyRes.data.status
  if (!['open', 'resolved'].includes(status)) {
    return jsonResponse({ ok: false, error: 'ステータスが正しくありません。' }, 400)
  }

  const nowIso = new Date().toISOString()
  const result = await env.DB
    .prepare(
      'UPDATE consult_cards SET status = ?, updated_at = ? WHERE id = ? AND notebook_id = ?'
    )
    .bind(status, nowIso, cardId, auth.session.notebookId)
    .run()

  if (!result?.meta?.changes) {
    return jsonResponse({ ok: false, error: '相談カードが見つかりませんでした。' }, 404)
  }

  return jsonResponse({ ok: true, id: cardId, status, updatedAt: nowIso })
}

async function handleDeleteConsultCard(request, env, cardId) {
  const auth = await authenticateSession(request, env, ['owner'])
  if (!auth.ok) return auth.response

  const result = await env.DB
    .prepare('DELETE FROM consult_cards WHERE id = ? AND notebook_id = ?')
    .bind(cardId, auth.session.notebookId)
    .run()

  if (!result?.meta?.changes) {
    return jsonResponse({ ok: false, error: '相談カードが見つかりませんでした。' }, 404)
  }

  return jsonResponse({ ok: true, id: cardId })
}

export async function handleFamilyRoomRequest(request, env) {
  const url = new URL(request.url)
  const path = url.pathname

  if (!env?.DB) {
    return jsonResponse({ ok: false, error: 'クラウドデータベースの設定がまだ完了していません。' }, 503)
  }

  if (path === '/api/cloud/share') {
    if (request.method !== 'PUT') {
      return jsonResponse({ ok: false, error: '許可されていないメソッドです。' }, 405, { Allow: 'PUT' })
    }
    const errRes = validateJsonMutationRequest(request, url, env)
    if (errRes) return errRes
    return handleUpdateShare(request, env)
  }

  if (path === '/api/family-room/join') {
    if (request.method !== 'POST') {
      return jsonResponse({ ok: false, error: '許可されていないメソッドです。' }, 405, { Allow: 'POST' })
    }
    const errRes = validateJsonMutationRequest(request, url, env)
    if (errRes) return errRes
    return handleJoinFamilyRoom(request, env)
  }

  if (path === '/api/family-room/view') {
    if (request.method !== 'GET') {
      return jsonResponse({ ok: false, error: '許可されていないメソッドです。' }, 405, { Allow: 'GET' })
    }
    return handleGetFamilyRoomView(request, env)
  }

  if (path === '/api/consult-cards') {
    if (request.method !== 'POST') {
      return jsonResponse({ ok: false, error: '許可されていないメソッドです。' }, 405, { Allow: 'POST' })
    }
    const errRes = validateJsonMutationRequest(request, url, env)
    if (errRes) return errRes
    return handleCreateConsultCard(request, env)
  }

  const replyMatch = path.match(/^\/api\/consult-cards\/([^/]+)\/replies$/)
  if (replyMatch) {
    if (request.method !== 'POST') {
      return jsonResponse({ ok: false, error: '許可されていないメソッドです。' }, 405, { Allow: 'POST' })
    }
    const errRes = validateJsonMutationRequest(request, url, env)
    if (errRes) return errRes
    return handleCreateReply(request, env, decodeURIComponent(replyMatch[1]))
  }

  const cardMatch = path.match(/^\/api\/consult-cards\/([^/]+)$/)
  if (cardMatch) {
    const cardId = decodeURIComponent(cardMatch[1])
    if (request.method === 'PATCH') {
      const errRes = validateJsonMutationRequest(request, url, env)
      if (errRes) return errRes
      return handlePatchConsultCard(request, env, cardId)
    }
    if (request.method === 'DELETE') {
      const errRes = validateJsonMutationRequest(request, url, env)
      if (errRes) return errRes
      return handleDeleteConsultCard(request, env, cardId)
    }
    return jsonResponse({ ok: false, error: '許可されていないメソッドです。' }, 405, {
      Allow: 'PATCH, DELETE'
    })
  }

  return jsonResponse({ ok: false, error: '指定されたAPIが見つかりません。' }, 404)
}
