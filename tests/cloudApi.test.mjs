import test from 'node:test'
import assert from 'node:assert/strict'
import worker from '../worker/index.js'

const APP_ORIGIN = 'https://end-of-life-planning.it252095.workers.dev'

function createMockD1() {
  const tables = {
    notebooks: new Map(),
    notebook_sessions: new Map(),
    memo_photos: new Map(),
    consult_cards: new Map(),
    consult_replies: new Map()
  }

  function execStatement(sql, params) {
    const norm = sql.replace(/\s+/g, ' ').trim()

    if (norm.startsWith('SELECT id FROM notebooks WHERE recovery_code = ?')) {
      for (const n of tables.notebooks.values()) {
        if (n.recovery_code === params[0]) return { results: [{ id: n.id }] }
      }
      return { results: [] }
    }

    if (norm.startsWith('SELECT * FROM notebooks WHERE recovery_code = ?')) {
      for (const n of tables.notebooks.values()) {
        if (n.recovery_code === params[0]) return { results: [{ ...n }] }
      }
      return { results: [] }
    }

    if (norm.startsWith('SELECT id FROM notebooks WHERE share_code = ?')) {
      for (const n of tables.notebooks.values()) {
        if (n.share_code === params[0]) return { results: [{ id: n.id }] }
      }
      return { results: [] }
    }

    if (norm.startsWith('SELECT * FROM notebooks WHERE share_code = ?')) {
      for (const n of tables.notebooks.values()) {
        if (n.share_code === params[0]) return { results: [{ ...n }] }
      }
      return { results: [] }
    }

    if (norm.startsWith('SELECT * FROM notebooks WHERE id = ?')) {
      const n = tables.notebooks.get(params[0])
      return { results: n ? [{ ...n }] : [] }
    }

    if (norm.startsWith('INSERT INTO notebooks')) {
      const [id, recovery_code, pin_hash, pin_salt, state_json, shared_scopes_json, created_at, updated_at] = params
      tables.notebooks.set(id, {
        id,
        recovery_code,
        pin_hash,
        pin_salt,
        pin_failed_attempts: 0,
        pin_locked_until: null,
        state_json,
        revision: 1,
        share_enabled: 0,
        share_code: null,
        share_passcode_hash: null,
        share_passcode_salt: null,
        share_failed_attempts: 0,
        share_locked_until: null,
        shared_scopes_json,
        created_at,
        updated_at
      })
      return { success: true, meta: { changes: 1 } }
    }

    if (norm.startsWith('UPDATE notebooks SET pin_failed_attempts = 0, pin_locked_until = NULL WHERE id = ?')) {
      const n = tables.notebooks.get(params[0])
      if (!n) return { success: true, meta: { changes: 0 } }
      n.pin_failed_attempts = 0
      n.pin_locked_until = null
      return { success: true, meta: { changes: 1 } }
    }

    if (norm.startsWith('UPDATE notebooks SET pin_failed_attempts = 0, pin_locked_until = ? WHERE id = ?')) {
      const n = tables.notebooks.get(params[1])
      if (!n) return { success: true, meta: { changes: 0 } }
      n.pin_failed_attempts = 0
      n.pin_locked_until = params[0]
      return { success: true, meta: { changes: 1 } }
    }

    if (norm.startsWith('UPDATE notebooks SET pin_failed_attempts = ? WHERE id = ?')) {
      const n = tables.notebooks.get(params[1])
      if (!n) return { success: true, meta: { changes: 0 } }
      n.pin_failed_attempts = params[0]
      return { success: true, meta: { changes: 1 } }
    }

    if (norm.startsWith('UPDATE notebooks SET state_json = ?, revision = revision + 1, updated_at = ? WHERE id = ? AND revision = ?')) {
      const [state_json, updated_at, id, expectedRevision] = params
      const n = tables.notebooks.get(id)
      if (!n || n.revision !== expectedRevision) {
        return { success: true, meta: { changes: 0 } }
      }
      n.state_json = state_json
      n.revision += 1
      n.updated_at = updated_at
      return { success: true, meta: { changes: 1 } }
    }

    if (norm.startsWith('UPDATE notebooks SET pin_hash = ?, pin_salt = ?, updated_at = ? WHERE id = ?')) {
      const [pin_hash, pin_salt, updated_at, id] = params
      const n = tables.notebooks.get(id)
      if (!n) return { success: true, meta: { changes: 0 } }
      n.pin_hash = pin_hash
      n.pin_salt = pin_salt
      n.updated_at = updated_at
      return { success: true, meta: { changes: 1 } }
    }

    if (norm.startsWith('UPDATE notebooks SET share_enabled = ?')) {
      const [
        share_enabled,
        share_code,
        share_passcode_hash,
        share_passcode_salt,
        shared_scopes_json,
        updated_at,
        id
      ] = params
      const n = tables.notebooks.get(id)
      if (!n) return { success: true, meta: { changes: 0 } }
      n.share_enabled = share_enabled
      n.share_code = share_code
      n.share_passcode_hash = share_passcode_hash
      n.share_passcode_salt = share_passcode_salt
      n.share_failed_attempts = 0
      n.share_locked_until = null
      n.shared_scopes_json = shared_scopes_json
      n.updated_at = updated_at
      return { success: true, meta: { changes: 1 } }
    }

    if (norm.startsWith('UPDATE notebooks SET share_failed_attempts = 0, share_locked_until = NULL WHERE id = ?')) {
      const n = tables.notebooks.get(params[0])
      if (!n) return { success: true, meta: { changes: 0 } }
      n.share_failed_attempts = 0
      n.share_locked_until = null
      return { success: true, meta: { changes: 1 } }
    }

    if (norm.startsWith('UPDATE notebooks SET share_failed_attempts = 0, share_locked_until = ? WHERE id = ?')) {
      const n = tables.notebooks.get(params[1])
      if (!n) return { success: true, meta: { changes: 0 } }
      n.share_failed_attempts = 0
      n.share_locked_until = params[0]
      return { success: true, meta: { changes: 1 } }
    }

    if (norm.startsWith('UPDATE notebooks SET share_failed_attempts = ? WHERE id = ?')) {
      const n = tables.notebooks.get(params[1])
      if (!n) return { success: true, meta: { changes: 0 } }
      n.share_failed_attempts = params[0]
      return { success: true, meta: { changes: 1 } }
    }

    if (norm.startsWith('DELETE FROM notebooks WHERE id = ?')) {
      const id = params[0]
      const existed = tables.notebooks.delete(id)
      for (const [k, v] of tables.notebook_sessions.entries()) {
        if (v.notebook_id === id) tables.notebook_sessions.delete(k)
      }
      for (const [k, v] of tables.memo_photos.entries()) {
        if (v.notebook_id === id) tables.memo_photos.delete(k)
      }
      for (const [k, v] of tables.consult_cards.entries()) {
        if (v.notebook_id === id) tables.consult_cards.delete(k)
      }
      for (const [k, v] of tables.consult_replies.entries()) {
        if (v.notebook_id === id) tables.consult_replies.delete(k)
      }
      return { success: true, meta: { changes: existed ? 1 : 0 } }
    }

    if (norm.startsWith('INSERT INTO notebook_sessions')) {
      const [token_hash, notebook_id, role, member_name, share_code_version, expires_at, created_at, last_used_at] = params
      tables.notebook_sessions.set(token_hash, {
        token_hash,
        notebook_id,
        role,
        member_name,
        share_code_version,
        expires_at,
        created_at,
        last_used_at
      })
      return { success: true, meta: { changes: 1 } }
    }

    if (norm.includes('FROM notebook_sessions s JOIN notebooks n ON n.id = s.notebook_id WHERE s.token_hash = ?')) {
      const s = tables.notebook_sessions.get(params[0])
      if (!s) return { results: [] }
      const n = tables.notebooks.get(s.notebook_id)
      if (!n) return { results: [] }
      return {
        results: [
          {
            ...n,
            ...s,
            n_id: n.id,
            n_created_at: n.created_at,
            n_updated_at: n.updated_at
          }
        ]
      }
    }

    if (norm.startsWith('DELETE FROM notebook_sessions WHERE token_hash = ?')) {
      const existed = tables.notebook_sessions.delete(params[0])
      return { success: true, meta: { changes: existed ? 1 : 0 } }
    }

    if (norm.startsWith("DELETE FROM notebook_sessions WHERE notebook_id = ? AND role = 'family'")) {
      let count = 0
      for (const [k, v] of tables.notebook_sessions.entries()) {
        if (v.notebook_id === params[0] && v.role === 'family') {
          tables.notebook_sessions.delete(k)
          count += 1
        }
      }
      return { success: true, meta: { changes: count } }
    }

    if (norm.startsWith("DELETE FROM notebook_sessions WHERE notebook_id = ? AND role = 'owner' AND token_hash != ?")) {
      let count = 0
      for (const [k, v] of tables.notebook_sessions.entries()) {
        if (v.notebook_id === params[0] && v.role === 'owner' && v.token_hash !== params[1]) {
          tables.notebook_sessions.delete(k)
          count += 1
        }
      }
      return { success: true, meta: { changes: count } }
    }

    if (norm.startsWith('DELETE FROM notebook_sessions WHERE expires_at <= ?')) {
      let count = 0
      for (const [k, v] of tables.notebook_sessions.entries()) {
        if (Number(v.expires_at) <= Number(params[0])) {
          tables.notebook_sessions.delete(k)
          count += 1
        }
      }
      return { success: true, meta: { changes: count } }
    }

    if (norm.startsWith('UPDATE notebook_sessions SET last_used_at = ?, expires_at = ? WHERE token_hash = ?')) {
      const s = tables.notebook_sessions.get(params[2])
      if (!s) return { success: true, meta: { changes: 0 } }
      s.last_used_at = params[0]
      s.expires_at = params[1]
      return { success: true, meta: { changes: 1 } }
    }

    if (norm.startsWith('INSERT INTO memo_photos')) {
      const [notebook_id, memo_id, data_url, byte_length, updated_at] = params
      tables.memo_photos.set(`${notebook_id}:${memo_id}`, {
        notebook_id,
        memo_id,
        data_url,
        byte_length,
        updated_at
      })
      return { success: true, meta: { changes: 1 } }
    }

    if (norm.startsWith('SELECT memo_id, data_url FROM memo_photos WHERE notebook_id = ?')) {
      const out = []
      for (const p of tables.memo_photos.values()) {
        if (p.notebook_id === params[0]) out.push({ memo_id: p.memo_id, data_url: p.data_url })
      }
      return { results: out }
    }

    if (norm.startsWith('SELECT memo_id FROM memo_photos WHERE notebook_id = ? AND memo_id = ?')) {
      const p = tables.memo_photos.get(`${params[0]}:${params[1]}`)
      return { results: p ? [{ memo_id: p.memo_id }] : [] }
    }

    if (norm.startsWith('SELECT COUNT(*) AS cnt FROM memo_photos WHERE notebook_id = ?')) {
      let cnt = 0
      for (const p of tables.memo_photos.values()) {
        if (p.notebook_id === params[0]) cnt += 1
      }
      return { results: [{ cnt }] }
    }

    if (norm.startsWith('DELETE FROM memo_photos WHERE notebook_id = ? AND memo_id = ?')) {
      const existed = tables.memo_photos.delete(`${params[0]}:${params[1]}`)
      return { success: true, meta: { changes: existed ? 1 : 0 } }
    }

    if (norm.startsWith('DELETE FROM memo_photos WHERE notebook_id = ? AND memo_id NOT IN')) {
      const notebookId = params[0]
      const keep = new Set(params.slice(1))
      let count = 0
      for (const [k, v] of tables.memo_photos.entries()) {
        if (v.notebook_id === notebookId && !keep.has(v.memo_id)) {
          tables.memo_photos.delete(k)
          count += 1
        }
      }
      return { success: true, meta: { changes: count } }
    }

    if (norm === 'DELETE FROM memo_photos WHERE notebook_id = ?') {
      let count = 0
      for (const [k, v] of tables.memo_photos.entries()) {
        if (v.notebook_id === params[0]) {
          tables.memo_photos.delete(k)
          count += 1
        }
      }
      return { success: true, meta: { changes: count } }
    }

    if (norm.startsWith('INSERT INTO consult_cards')) {
      const [id, notebook_id, topic_tag, title, body, author_role, author_name, created_at, updated_at] = params
      tables.consult_cards.set(id, {
        id,
        notebook_id,
        topic_tag,
        title,
        body,
        author_role,
        author_name,
        status: 'open',
        created_at,
        updated_at
      })
      return { success: true, meta: { changes: 1 } }
    }

    if (norm.startsWith('SELECT id FROM consult_cards WHERE id = ? AND notebook_id = ?')) {
      const c = tables.consult_cards.get(params[0])
      return { results: c && c.notebook_id === params[1] ? [{ id: c.id }] : [] }
    }

    if (norm.startsWith('SELECT id, topic_tag, title, body, author_role, author_name, status, created_at, updated_at FROM consult_cards WHERE notebook_id = ?')) {
      const list = Array.from(tables.consult_cards.values())
        .filter((c) => c.notebook_id === params[0])
        .sort((a, b) => (b.updated_at > a.updated_at ? 1 : -1))
      return { results: list.map((c) => ({ ...c })) }
    }

    if (norm.startsWith('UPDATE consult_cards SET updated_at = ? WHERE id = ? AND notebook_id = ?')) {
      const c = tables.consult_cards.get(params[1])
      if (!c || c.notebook_id !== params[2]) return { success: true, meta: { changes: 0 } }
      c.updated_at = params[0]
      return { success: true, meta: { changes: 1 } }
    }

    if (norm.startsWith('UPDATE consult_cards SET status = ?, updated_at = ? WHERE id = ? AND notebook_id = ?')) {
      const c = tables.consult_cards.get(params[2])
      if (!c || c.notebook_id !== params[3]) return { success: true, meta: { changes: 0 } }
      c.status = params[0]
      c.updated_at = params[1]
      return { success: true, meta: { changes: 1 } }
    }

    if (norm.startsWith('DELETE FROM consult_cards WHERE id = ? AND notebook_id = ?')) {
      const c = tables.consult_cards.get(params[0])
      if (!c || c.notebook_id !== params[1]) return { success: true, meta: { changes: 0 } }
      tables.consult_cards.delete(params[0])
      for (const [k, r] of tables.consult_replies.entries()) {
        if (r.card_id === params[0]) tables.consult_replies.delete(k)
      }
      return { success: true, meta: { changes: 1 } }
    }

    if (norm.startsWith('INSERT INTO consult_replies')) {
      const [id, card_id, notebook_id, author_role, author_name, body, created_at] = params
      tables.consult_replies.set(id, {
        id,
        card_id,
        notebook_id,
        author_role,
        author_name,
        body,
        created_at
      })
      return { success: true, meta: { changes: 1 } }
    }

    if (norm.startsWith('SELECT id, card_id, author_role, author_name, body, created_at FROM consult_replies WHERE notebook_id = ?')) {
      const list = Array.from(tables.consult_replies.values())
        .filter((r) => r.notebook_id === params[0])
        .sort((a, b) => (a.created_at > b.created_at ? 1 : -1))
      return { results: list.map((r) => ({ ...r })) }
    }

    throw new Error(`Unhandled SQL in mock D1: ${norm}`)
  }

  return {
    prepare(sql) {
      let bound = []
      return {
        bind(...args) {
          bound = args
          return this
        },
        async first() {
          const res = execStatement(sql, bound)
          return res.results?.[0] || null
        },
        async all() {
          return execStatement(sql, bound)
        },
        async run() {
          return execStatement(sql, bound)
        },
        _exec() {
          return execStatement(sql, bound)
        }
      }
    },
    async batch(stmts) {
      return stmts.map((s) => s._exec())
    }
  }
}

function makeReq(path, { method = 'POST', token, headers = {}, body } = {}) {
  const init = {
    method,
    headers: {
      Origin: APP_ORIGIN,
      ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...headers
    }
  }
  if (body !== undefined) {
    init.body = typeof body === 'string' ? body : JSON.stringify(body)
  }
  return new Request(`${APP_ORIGIN}${path}`, init)
}

test('クラウドノート作成・更新・楽観ロック競合・控えID復元・PIN変更・完全削除', async () => {
  const env = { DB: createMockD1() }

  // 1. Init with initial state & photo
  const initRes = await worker.fetch(
    makeReq('/api/cloud/init', {
      body: {
        pin: '1234',
        name: '花子',
        textSize: '3',
        initialState: {
          name: '花子',
          wishes: [{ id: 'w1', text: '温泉に行く', done: false }],
          memos: [
            {
              id: 'm1',
              cat: '子どもの頃',
              title: '夏祭り',
              text: '浴衣を着た',
              image: 'data:image/jpeg;base64,/9j/4AAQSkZJRg==',
              date: '2026年12月2日',
              tag: ''
            }
          ]
        }
      }
    }),
    env
  )
  assert.equal(initRes.status, 201)
  const initData = await initRes.json()
  assert.equal(initData.ok, true)
  assert.match(initData.recoveryCode, /^[A-Z0-9]{4}-[A-Z0-9]{4}$/)
  assert.equal(initData.revision, 1)
  // /api/cloud/init はテキスト状態のみ登録する
  assert.equal(initData.state.memos[0].image, null)

  const ownerToken = initData.ownerToken

  // 1b. Upload photo separately via PUT /api/cloud/photos/:memoId
  const photoPutRes = await worker.fetch(
    makeReq('/api/cloud/photos/m1', {
      method: 'PUT',
      token: ownerToken,
      body: { dataUrl: 'data:image/jpeg;base64,/9j/4AAQSkZJRg==' }
    }),
    env
  )
  assert.equal(photoPutRes.status, 200)

  // 2. Update notebook state (revision 1 -> 2)
  const nextState = {
    ...initData.state,
    wishes: [{ id: 'w1', text: '温泉に行く', done: true }]
  }
  const putRes = await worker.fetch(
    makeReq('/api/cloud/notebook', {
      method: 'PUT',
      token: ownerToken,
      body: { expectedRevision: 1, state: nextState }
    }),
    env
  )
  assert.equal(putRes.status, 200)
  const putData = await putRes.json()
  assert.equal(putData.revision, 2)

  // 3. Stale expectedRevision returns 409 Conflict
  const conflictRes = await worker.fetch(
    makeReq('/api/cloud/notebook', {
      method: 'PUT',
      token: ownerToken,
      body: { expectedRevision: 1, state: nextState }
    }),
    env
  )
  assert.equal(conflictRes.status, 409)
  const conflictData = await conflictRes.json()
  assert.equal(conflictData.code, 'CONFLICT')
  assert.equal(conflictData.revision, 2)

  // 4. Recover on another device
  const recoverRes = await worker.fetch(
    makeReq('/api/cloud/recover', {
      body: { recoveryCode: initData.recoveryCode.toLowerCase(), pin: '1234' }
    }),
    env
  )
  assert.equal(recoverRes.status, 200)
  const recoverData = await recoverRes.json()
  assert.equal(recoverData.state.wishes[0].done, true)
  assert.equal(recoverData.state.memos[0].image, 'data:image/jpeg;base64,/9j/4AAQSkZJRg==')

  // 5. Change PIN & verify old PIN and other owner sessions stop working
  const pinRes = await worker.fetch(
    makeReq('/api/cloud/pin', {
      token: recoverData.ownerToken,
      body: { currentPin: '1234', newPin: '567890' }
    }),
    env
  )
  assert.equal(pinRes.status, 200)

  // 他端末の ownerToken は失効し、PIN変更を実行した端末のトークンは有効のまま
  const revokedOtherDevice = await worker.fetch(
    makeReq('/api/cloud/notebook', { method: 'GET', token: ownerToken }),
    env
  )
  assert.equal(revokedOtherDevice.status, 401)

  const currentDeviceStillValid = await worker.fetch(
    makeReq('/api/cloud/notebook', { method: 'GET', token: recoverData.ownerToken }),
    env
  )
  assert.equal(currentDeviceStillValid.status, 200)

  // 5b. Orphaned photo cleanup when memo is removed on PUT /api/cloud/notebook
  const removeMemoRes = await worker.fetch(
    makeReq('/api/cloud/notebook', {
      method: 'PUT',
      token: recoverData.ownerToken,
      body: { expectedRevision: 2, state: { ...nextState, memos: [] } }
    }),
    env
  )
  assert.equal(removeMemoRes.status, 200)
  const afterOrphanCleanup = await (
    await worker.fetch(
      makeReq('/api/cloud/notebook', { method: 'GET', token: recoverData.ownerToken }),
      env
    )
  ).json()
  assert.equal(afterOrphanCleanup.state.memos.length, 0)
  const remainingPhotos = await env.DB.prepare('SELECT memo_id, data_url FROM memo_photos WHERE notebook_id = ?')
    .bind(initData.notebookId)
    .all()
  assert.equal(remainingPhotos.results.length, 0)

  const oldPinFail = await worker.fetch(
    makeReq('/api/cloud/recover', {
      body: { recoveryCode: initData.recoveryCode, pin: '1234' }
    }),
    env
  )
  assert.equal(oldPinFail.status, 401)

  // 6. Delete notebook cascades everything
  const delRes = await worker.fetch(
    makeReq('/api/cloud/notebook', {
      method: 'DELETE',
      token: recoverData.ownerToken,
      body: {}
    }),
    env
  )
  assert.equal(delRes.status, 200)

  const afterDelGet = await worker.fetch(
    makeReq('/api/cloud/notebook', { method: 'GET', token: recoverData.ownerToken }),
    env
  )
  assert.equal(afterDelGet.status, 401)
})

test('暗証番号5回誤入力による15分ロックアウトとレート制限429・写真250KB上限413', async () => {
  const env = { DB: createMockD1() }
  const initRes = await worker.fetch(
    makeReq('/api/cloud/init', { body: { pin: '2468' } }),
    env
  )
  const { recoveryCode, ownerToken } = await initRes.json()

  for (let i = 1; i <= 4; i += 1) {
    const res = await worker.fetch(
      makeReq('/api/cloud/recover', { body: { recoveryCode, pin: '0000' } }),
      env
    )
    assert.equal(res.status, 401)
  }

  // 5th failure locks the notebook
  const fifthRes = await worker.fetch(
    makeReq('/api/cloud/recover', { body: { recoveryCode, pin: '0000' } }),
    env
  )
  assert.equal(fifthRes.status, 429)

  // Even the right PIN is blocked while locked
  const lockedRightPin = await worker.fetch(
    makeReq('/api/cloud/recover', { body: { recoveryCode, pin: '2468' } }),
    env
  )
  assert.equal(lockedRightPin.status, 429)

  // Auth rate limiter check
  const rateLimitedEnv = {
    DB: env.DB,
    AUTH_RATE_LIMITER: { limit: async () => ({ success: false }) }
  }
  const rlRes = await worker.fetch(
    makeReq('/api/cloud/recover', { body: { recoveryCode, pin: '2468' } }),
    rateLimitedEnv
  )
  assert.equal(rlRes.status, 429)

  // Photo > 250KB rejected with 413
  const oversizedPhoto = `data:image/jpeg;base64,${'A'.repeat(260 * 1024)}`
  const photoRes = await worker.fetch(
    makeReq('/api/cloud/photos/m_big', {
      method: 'PUT',
      token: ownerToken,
      body: { dataUrl: oversizedPhoto }
    }),
    env
  )
  assert.equal(photoRes.status, 413)
})

test('家族ルーム共有の公開範囲フィルタリング・双方向相談カード・権限境界・リンク再発行による即時失効', async () => {
  const env = { DB: createMockD1() }
  const initRes = await worker.fetch(
    makeReq('/api/cloud/init', {
      body: {
        pin: '1111',
        name: '太郎',
        initialState: {
          name: '太郎',
          quizAnswers: { q_money_1: 'secret_answer' },
          quizDone: true,
          analysis: { newly: [{ id: 'money', reason: '確認推奨', weight: 2, score: 80 }] },
          wishes: [{ id: 'w1', text: '孫と遊園地', done: false }],
          memos: [{ id: 'm1', cat: '仕事・趣味', title: '登山', text: '富士山に登った', image: null }],
          talkLogs: [{ id: 't1', date: '2026年12月1日', partner: '長男', decided: '連絡先確認', pending: '', memo: '非公開メモ' }]
        }
      }
    }),
    env
  )
  const { ownerToken } = await initRes.json()

  // Enable family room with ONLY wishes and memos enabled (items, analysis, talkLogs are OFF)
  const shareRes = await worker.fetch(
    makeReq('/api/cloud/share', {
      method: 'PUT',
      token: ownerToken,
      body: {
        shareEnabled: true,
        passcode: '9876',
        sharedScopes: {
          items: false,
          analysis: false,
          wishes: true,
          memos: true,
          talkLogs: false
        }
      }
    }),
    env
  )
  assert.equal(shareRes.status, 200)
  const { shareSettings } = await shareRes.json()
  assert.equal(shareSettings.shareEnabled, true)
  assert.ok(shareSettings.shareCode)

  // Family joins
  const joinRes = await worker.fetch(
    makeReq('/api/family-room/join', {
      body: {
        shareCode: shareSettings.shareCode,
        passcode: '9876',
        memberName: '長女・結子'
      }
    }),
    env
  )
  assert.equal(joinRes.status, 200)
  const joinData = await joinRes.json()
  const familyToken = joinData.familyToken

  // Verify strict scope filtering: wishes & memos present; items, analysis, talkLogs, quizAnswers absent
  assert.equal(joinData.roomData.ownerName, '太郎')
  assert.equal(joinData.roomData.wishes.length, 1)
  assert.equal(joinData.roomData.memos.length, 1)
  assert.equal(joinData.roomData.items, undefined)
  assert.equal(joinData.roomData.analysis, undefined)
  assert.equal(joinData.roomData.talkLogs, undefined)
  assert.equal(joinData.roomData.quizAnswers, undefined)

  // Even when analysis is enabled, raw quizAnswers must never be exposed
  await worker.fetch(
    makeReq('/api/cloud/share', {
      method: 'PUT',
      token: ownerToken,
      body: {
        sharedScopes: { items: false, analysis: true, wishes: false, memos: false, talkLogs: false }
      }
    }),
    env
  )
  const viewWithAnalysis = await worker.fetch(
    makeReq('/api/family-room/view', { method: 'GET', token: familyToken }),
    env
  )
  const viewData = await viewWithAnalysis.json()
  assert.ok(viewData.roomData.analysis)
  assert.equal(viewData.roomData.quizAnswers, undefined)
  assert.equal(viewData.roomData.wishes, undefined)

  // Bidirectional consultation cards: owner creates -> family replies -> family creates -> owner resolves
  const ownerCardRes = await worker.fetch(
    makeReq('/api/consult-cards', {
      token: ownerToken,
      body: { topicTag: 'ごほうび目標', title: '遊園地の日程', body: '来月行けそう？' }
    }),
    env
  )
  assert.equal(ownerCardRes.status, 201)
  const { card: ownerCard } = await ownerCardRes.json()

  const familyReplyRes = await worker.fetch(
    makeReq(`/api/consult-cards/${ownerCard.id}/replies`, {
      token: familyToken,
      body: { body: '来月の第2土曜日にしましょう！' }
    }),
    env
  )
  assert.equal(familyReplyRes.status, 201)

  const familyCardRes = await worker.fetch(
    makeReq('/api/consult-cards', {
      token: familyToken,
      body: { topicTag: '帰省・予定の相談', title: 'お正月の予定', body: '1月2日に伺ってもいいですか？' }
    }),
    env
  )
  assert.equal(familyCardRes.status, 201)
  const { card: familyCard } = await familyCardRes.json()
  assert.equal(familyCard.authorRole, 'family')
  assert.equal(familyCard.authorName, '長女・結子')

  // Family cannot edit owner notebook, resolve cards, or delete cards (403)
  const forbiddenNotebookPut = await worker.fetch(
    makeReq('/api/cloud/notebook', {
      method: 'PUT',
      token: familyToken,
      body: { expectedRevision: 1, state: {} }
    }),
    env
  )
  assert.equal(forbiddenNotebookPut.status, 403)

  const forbiddenResolve = await worker.fetch(
    makeReq(`/api/consult-cards/${ownerCard.id}`, {
      method: 'PATCH',
      token: familyToken,
      body: { status: 'resolved' }
    }),
    env
  )
  assert.equal(forbiddenResolve.status, 403)

  const forbiddenDelete = await worker.fetch(
    makeReq(`/api/consult-cards/${ownerCard.id}`, {
      method: 'DELETE',
      token: familyToken,
      body: {}
    }),
    env
  )
  assert.equal(forbiddenDelete.status, 403)

  // Owner can resolve card
  const ownerResolve = await worker.fetch(
    makeReq(`/api/consult-cards/${ownerCard.id}`, {
      method: 'PATCH',
      token: ownerToken,
      body: { status: 'resolved' }
    }),
    env
  )
  assert.equal(ownerResolve.status, 200)

  // Regenerating share code immediately invalidates existing family token (401)
  await worker.fetch(
    makeReq('/api/cloud/share', {
      method: 'PUT',
      token: ownerToken,
      body: { regenerateCode: true }
    }),
    env
  )
  const revokedView = await worker.fetch(
    makeReq('/api/family-room/view', { method: 'GET', token: familyToken }),
    env
  )
  assert.equal(revokedView.status, 401)
})

test('クラウド状態確認API・列挙対策401統一・書き込み系レート制限429', async () => {
  // 1. /api/cloud/status
  const noDbRes = await worker.fetch(makeReq('/api/cloud/status', { method: 'GET' }), {})
  assert.equal(noDbRes.status, 200)
  assert.equal((await noDbRes.json()).available, false)

  const env = { DB: createMockD1() }
  const withDbRes = await worker.fetch(makeReq('/api/cloud/status', { method: 'GET' }), env)
  assert.equal(withDbRes.status, 200)
  assert.equal((await withDbRes.json()).available, true)

  // 2. Enumeration defense: non-existent vs wrong PIN / wrong passcode return identical 401 + message
  const initData = await (
    await worker.fetch(
      makeReq('/api/cloud/init', { body: { pin: '1234', name: '花子', initialState: {} } }),
      env
    )
  ).json()

  const recoverMissing = await worker.fetch(
    makeReq('/api/cloud/recover', { body: { recoveryCode: 'ZZZZ-ZZZZ', pin: '9999' } }),
    env
  )
  const recoverWrongPin = await worker.fetch(
    makeReq('/api/cloud/recover', { body: { recoveryCode: initData.recoveryCode, pin: '9999' } }),
    env
  )
  assert.equal(recoverMissing.status, 401)
  assert.equal(recoverWrongPin.status, 401)
  assert.equal((await recoverMissing.json()).error, (await recoverWrongPin.json()).error)

  const shareData = await (
    await worker.fetch(
      makeReq('/api/cloud/share', {
        method: 'PUT',
        token: initData.ownerToken,
        body: { shareEnabled: true, passcode: '4321' }
      }),
      env
    )
  ).json()

  const joinMissing = await worker.fetch(
    makeReq('/api/family-room/join', {
      body: { shareCode: 'nonexistent12', passcode: '0000', memberName: '結子' }
    }),
    env
  )
  const joinWrongPass = await worker.fetch(
    makeReq('/api/family-room/join', {
      body: { shareCode: shareData.shareSettings.shareCode, passcode: '0000', memberName: '結子' }
    }),
    env
  )
  assert.equal(joinMissing.status, 401)
  assert.equal(joinWrongPass.status, 401)
  assert.equal((await joinMissing.json()).error, (await joinWrongPass.json()).error)

  // 3. WRITE_RATE_LIMITER blocks init, photo upload, consult card, reply with 429
  const limitedEnv = {
    DB: env.DB,
    WRITE_RATE_LIMITER: { limit: async () => ({ success: false }) }
  }
  const rlInit = await worker.fetch(
    makeReq('/api/cloud/init', { body: { pin: '1234', name: 'テスト', initialState: {} } }),
    limitedEnv
  )
  assert.equal(rlInit.status, 429)

  const rlPhoto = await worker.fetch(
    makeReq('/api/cloud/photos/m1', {
      method: 'PUT',
      token: initData.ownerToken,
      body: { dataUrl: 'data:image/jpeg;base64,/9j/4AAQSkZJRg==' }
    }),
    limitedEnv
  )
  assert.equal(rlPhoto.status, 429)

  const rlCard = await worker.fetch(
    makeReq('/api/consult-cards', {
      token: initData.ownerToken,
      body: { topicTag: '相談', title: 'テスト', body: '本文' }
    }),
    limitedEnv
  )
  assert.equal(rlCard.status, 429)

  const rlReply = await worker.fetch(
    makeReq('/api/consult-cards/card-1/replies', {
      token: initData.ownerToken,
      body: { body: '返信' }
    }),
    limitedEnv
  )
  assert.equal(rlReply.status, 429)
})
