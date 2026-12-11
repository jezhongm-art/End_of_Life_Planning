import test from 'node:test'
import assert from 'node:assert/strict'
import {
  AI_CHAT_HISTORY_MAX_MESSAGES,
  AI_CHAT_HISTORY_STORAGE_KEY,
  AI_PROXY_GENERATE_ENDPOINT,
  AI_PROXY_STATUS_ENDPOINT,
  API_KEY_STORAGE_KEY,
  GEMINI_ENDPOINT,
  GEMINI_MODEL,
  askGeminiSupport,
  buildGeminiRequestBody,
  checkServerAiStatus,
  classifyGeminiError,
  clearAiChatHistory,
  clearStoredApiKey,
  draftMemoryFromNote,
  getScreenSupportContext,
  getStoredApiKey,
  loadAiChatHistory,
  normalizeConversationHistory,
  saveAiChatHistory,
  saveStoredApiKey,
  summarizeFamilyTalkNote
} from '../src/shared/utils/geminiClient.js'

test('Gemini モデルとエンドポイントが gemini-3.5-flash-lite を指している', () => {
  assert.equal(GEMINI_MODEL, 'gemini-3.5-flash-lite')
  assert.equal(
    GEMINI_ENDPOINT,
    'https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent'
  )
})

test('リクエスト本文に非推奨パラメータが含まれず、APIキーがヘッダーで送信される', async () => {
  const body = buildGeminiRequestBody({
    systemInstruction: 'やさしく答えてください',
    promptText: '通帳の整理について教えて'
  })
  assert.equal(body.generationConfig, undefined)
  assert.equal(body.temperature, undefined)
  assert.equal(body.top_p, undefined)
  assert.equal(body.contents.at(-1).role, 'user')

  let capturedUrl = ''
  let capturedOptions = null
  const fakeFetch = async (url, options) => {
    capturedUrl = url
    capturedOptions = options
    return {
      ok: true,
      json: async () => ({
        candidates: [{ content: { parts: [{ text: 'まずはよく使う通帳1冊から場所をメモしてみましょう。' }] } }]
      })
    }
  }

  const answer = await askGeminiSupport({
    apiKey: 'AIzaTestKey123',
    question: 'どこから始めればいいですか？',
    contextSummary: '財産・口座の整理',
    fetchFn: fakeFetch
  })

  assert.equal(capturedUrl, GEMINI_ENDPOINT)
  assert.ok(!capturedUrl.includes('key='), 'URLクエリにAPIキーを含めてはいけない')
  assert.equal(capturedOptions.headers['x-goog-api-key'], 'AIzaTestKey123')
  assert.ok(answer.includes('通帳1冊'))
})

test('HTTPエラーステータスに応じたわかりやすい日本語エラーが返る', () => {
  assert.ok(classifyGeminiError(403).includes('APIキー'))
  assert.ok(classifyGeminiError(429).includes('上限'))
  assert.ok(classifyGeminiError(503).includes('混み合って'))
})

test('画面コンテキストに応じて異なるワンタップ質問候補が返る', () => {
  const moneyCtx = getScreenSupportContext('/items/detail', '?id=money', {})
  assert.ok(moneyCtx.screenLabel.includes('財産・口座'))
  assert.equal(moneyCtx.presets.length, 3)

  const digitalCtx = getScreenSupportContext('/items/info', '?id=digital', {})
  assert.ok(digitalCtx.screenLabel.includes('スマホ・ネット'))
  assert.notDeepEqual(moneyCtx.presets, digitalCtx.presets)

  for (const id of ['contacts', 'will', 'belongings']) {
    const ctx = getScreenSupportContext('/items/detail', `?id=${id}`, {})
    assert.equal(ctx.presets.length, 3, `${id} のワンタップ質問候補は3件であるべき`)
    assert.ok(ctx.screenLabel.length > 0)
  }

  const surveyCtx = getScreenSupportContext('/survey/q', '', {})
  assert.equal(surveyCtx.screenLabel, '「生活状況アンケート」')
  assert.equal(surveyCtx.presets.length, 3)

  // 現在手順とおひとりさま文脈、静的フォールバック情報が渡されること
  const stepSoloCtx = getScreenSupportContext('/items/detail', '?id=money', {
    items: { money: { state: 'doing', done: [true, false, false, false] } },
    quizAnswers: { q_family_2: 'alone' }
  })
  assert.ok(stepSoloCtx.contextSummary.includes('手順2/4'), '現在の手順番号が文脈に含まれるべき')
  assert.ok(stepSoloCtx.contextSummary.includes('おひとり'), 'おひとりさま文脈が含まれるべき')
  assert.ok(stepSoloCtx.fallbackLinks.length >= 1, 'フォールバック相談先が含まれるべき')

  // 対象外（na）項目を開いているときは手順1/4ではなく対象外として文脈を渡す
  const naCtx = getScreenSupportContext('/items/detail', '?id=pet', {
    items: { pet: { state: 'na', done: [false, false, false, false] } }
  })
  assert.ok(naCtx.contextSummary.includes('対象外'), '対象外状態が文脈に含まれるべき')
  assert.ok(!naCtx.contextSummary.includes('手順1/4'), '対象外項目を手順1/4と誤認してはいけない')

  // ホーム全般のAI文脈でも完了済みpriorityではなく未完了の優先項目が選ばれる
  const homeCtx = getScreenSupportContext('/', '', {
    priority: 'money',
    quizDone: true,
    quizAnswers: { q_digital_1: 'using' },
    items: { money: { state: 'done', done: [true, true, true, true] } }
  })
  assert.ok(homeCtx.contextSummary.includes('スマホ・ネット契約'), '完了済み項目ではなく次の優先項目がAI文脈に渡されるべき')

  // 家族画面コンテキストに旧表現「相談の練習」が残っていないこと
  const familyCtx = getScreenSupportContext('/family', '', {})
  assert.ok(!familyCtx.contextSummary.includes('相談の練習'))
})

test('思い出の整えと話し合いメモの整理が動作する', async () => {
  const mockDraftFetch = async () => ({
    ok: true,
    json: async () => ({
      candidates: [{ content: { parts: [{ text: '孫と行った温泉旅行は、とても楽しい思い出です。' }] } }]
    })
  })
  const drafted = await draftMemoryFromNote({
    apiKey: 'test-key',
    category: 'これからの希望',
    title: '温泉',
    rawText: '孫と温泉に行った',
    fetchFn: mockDraftFetch
  })
  assert.ok(drafted.includes('温泉旅行'))

  const mockSummaryFetch = async () => ({
    ok: true,
    json: async () => ({
      candidates: [
        {
          content: {
            parts: [
              {
                text: '決まったこと：通帳はリビングの引き出しに置く\n保留：お墓のことは来月相談\nメモ：穏やかに話せた'
              }
            ]
          }
        }
      ]
    })
  })
  const summarized = await summarizeFamilyTalkNote({
    apiKey: 'test-key',
    rawNote: '通帳はリビング。お墓は来月。穏やかに話せた。',
    fetchFn: mockSummaryFetch
  })
  assert.equal(summarized.decided, '通帳はリビングの引き出しに置く')
  assert.equal(summarized.pending, 'お墓のことは来月相談')
  assert.equal(summarized.memo, '穏やかに話せた')
})

test('ブラウザ向けAPIキーの保存・取得・消去が動作する', () => {
  const store = new Map()
  const mockStorage = {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, String(v)),
    removeItem: (k) => store.delete(k)
  }

  assert.equal(getStoredApiKey(mockStorage), '')
  const saved = saveStoredApiKey('  AIzaSample999  ', mockStorage)
  assert.equal(saved.ok, true)
  assert.equal(mockStorage.getItem(API_KEY_STORAGE_KEY), 'AIzaSample999')
  assert.equal(getStoredApiKey(mockStorage), 'AIzaSample999')

  clearStoredApiKey(mockStorage)
  assert.equal(getStoredApiKey(mockStorage), '')
})

test('会話履歴を引き継いでマルチターン相談でき、先頭がuser・末尾もuserになる', async () => {
  const normalized = normalizeConversationHistory(
    [
      { role: 'model', text: '先頭の不要なmodel発話' },
      { role: 'user', text: '最初の質問' },
      { role: 'model', text: '最初の返答' },
      { role: 'user', text: 'つづきの質問' }
    ],
    4
  )
  assert.equal(normalized[0].role, 'user')
  assert.equal(normalized.length, 3)

  let sentBody = null
  const mockFetch = async (_url, options) => {
    sentBody = JSON.parse(options.body)
    return {
      ok: true,
      json: async () => ({
        candidates: [{ content: { parts: [{ text: 'はい、まず使っている1冊だけで大丈夫です。' }] } }]
      })
    }
  }

  const reply = await askGeminiSupport({
    apiKey: 'AIzaChatTest',
    question: '銀行に行かなくてもできますか？',
    history: [
      { role: 'user', text: '通帳の整理はどこから始めますか？' },
      { role: 'model', text: 'まずは通帳1冊の場所をメモしてみましょう。' }
    ],
    contextSummary: '財産・口座の整理',
    fetchFn: mockFetch
  })

  assert.ok(reply.includes('1冊だけ'))
  assert.ok(sentBody.system_instruction.parts[0].text.includes('財産・口座の整理'))
  assert.deepEqual(
    sentBody.contents.map((c) => c.role),
    ['user', 'model', 'user']
  )
  assert.equal(sentBody.contents[2].parts[0].text, '銀行に行かなくてもできますか？')
})

test('サーバーAIステータス確認：HTMLフォールバック時はfalse、Workers JSON時はtrueを返す', async () => {
  const htmlFallbackFetch = async () =>
    new Response('<!DOCTYPE html><html></html>', {
      status: 200,
      headers: { 'Content-Type': 'text/html' }
    })
  const htmlStatus = await checkServerAiStatus(htmlFallbackFetch)
  assert.equal(htmlStatus.available, false)

  let statusUrl = ''
  const workerStatusFetch = async (url) => {
    statusUrl = url
    return new Response(
      JSON.stringify({ ok: true, available: true, model: GEMINI_MODEL }),
      { status: 200, headers: { 'Content-Type': 'application/json' } }
    )
  }
  const workerStatus = await checkServerAiStatus(workerStatusFetch)
  assert.equal(statusUrl, AI_PROXY_STATUS_ENDPOINT)
  assert.equal(workerStatus.available, true)
})

test('useServerProxy=true のときはAPIキーなしで /api/ai/generate へ送信する', async () => {
  let calledUrl = ''
  let calledOptions = null
  const mockProxyFetch = async (url, options) => {
    calledUrl = url
    calledOptions = options
    return new Response(
      JSON.stringify({ ok: true, text: 'まずは1つだけ書き出してみましょう。' }),
      { status: 200, headers: { 'Content-Type': 'application/json' } }
    )
  }

  const answer = await askGeminiSupport({
    useServerProxy: true,
    question: 'どこから始めればいいですか？',
    contextSummary: '終活の準備全般',
    fetchFn: mockProxyFetch
  })

  assert.equal(calledUrl, AI_PROXY_GENERATE_ENDPOINT)
  assert.equal(calledOptions.headers['x-goog-api-key'], undefined)
  const sent = JSON.parse(calledOptions.body)
  assert.equal(sent.mode, 'support')
  assert.ok(answer.includes('書き出してみましょう'))
})

test('AI相談の会話履歴を画面ラベル付きで保存・復元・上限切り詰め・安全に削除できる', () => {
  const store = new Map()
  const mockStorage = {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, String(v)),
    removeItem: (k) => store.delete(k)
  }

  const label = '終活の準備全般'
  const msgs = [
    { id: 'u_1', role: 'user', text: 'こんにちは' },
    { id: 'm_2', role: 'model', text: 'こんにちは。何でも聞いてください。' }
  ]
  assert.equal(saveAiChatHistory(label, msgs, mockStorage).ok, true)
  assert.deepEqual(loadAiChatHistory(label, mockStorage), msgs)

  // 別画面のラベルでは復元されない
  assert.deepEqual(loadAiChatHistory('「財産・口座」', mockStorage), [])

  // 上限超過時は最新 AI_CHAT_HISTORY_MAX_MESSAGES 件に切り詰められ、不正要素は除外される
  const many = Array.from({ length: AI_CHAT_HISTORY_MAX_MESSAGES + 4 }, (_, i) => ({
    role: i % 2 === 0 ? 'user' : 'model',
    text: `発言${i + 1}`
  }))
  many.push({ role: 'system', text: '不正ロール' }, { role: 'user', text: '   ' })
  saveAiChatHistory(label, many, mockStorage)
  const loaded = loadAiChatHistory(label, mockStorage)
  assert.equal(loaded.length, AI_CHAT_HISTORY_MAX_MESSAGES)
  assert.equal(loaded[0].text, '発言5')
  assert.equal(loaded.at(-1).text, `発言${AI_CHAT_HISTORY_MAX_MESSAGES + 4}`)

  // 空配列保存・クリアでストレージから削除される
  saveAiChatHistory(label, [], mockStorage)
  assert.equal(store.has(AI_CHAT_HISTORY_STORAGE_KEY), false)

  saveAiChatHistory(label, msgs, mockStorage)
  assert.equal(clearAiChatHistory(mockStorage).ok, true)
  assert.equal(store.has(AI_CHAT_HISTORY_STORAGE_KEY), false)

  // 破損JSONやストレージ例外でもクラッシュせず安全にフォールバックする
  store.set(AI_CHAT_HISTORY_STORAGE_KEY, '{broken json')
  assert.deepEqual(loadAiChatHistory(label, mockStorage), [])

  const brokenStorage = {
    getItem: () => {
      throw new Error('denied')
    },
    setItem: () => {
      throw new Error('quota')
    },
    removeItem: () => {
      throw new Error('denied')
    }
  }
  assert.deepEqual(loadAiChatHistory(label, brokenStorage), [])
  assert.equal(saveAiChatHistory(label, msgs, brokenStorage).ok, false)
  assert.equal(clearAiChatHistory(brokenStorage).ok, false)
})
