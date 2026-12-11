import { ITEMS, PUBLIC_CONTACTS } from '../../memberB/items.js'
import { isSoloUser, pickPriorityItem, resolveLatestAnalysis } from '../../memberC/rules.js'
import {
  GEMINI_ENDPOINT,
  GEMINI_MODEL,
  buildFamilyMessagePrompt,
  buildFamilyTalkSummaryPrompt,
  buildGeminiRequestBody,
  buildMemoryDraftPrompt,
  classifyGeminiError,
  normalizeConversationHistory,
  parseFamilyTalkSummary,
  SENIOR_ADVISOR_SYSTEM
} from './geminiConfig.js'

export {
  GEMINI_ENDPOINT,
  GEMINI_MODEL,
  buildGeminiRequestBody,
  classifyGeminiError,
  normalizeConversationHistory
}

export const API_KEY_STORAGE_KEY = 'shukatsu_gemini_api_key_v1'
export const AI_CHAT_HISTORY_STORAGE_KEY = 'shukatsu_ai_chat_history_v1'
export const AI_CHAT_HISTORY_MAX_MESSAGES = 24
export const AI_PROXY_STATUS_ENDPOINT = '/api/ai/status'
export const AI_PROXY_GENERATE_ENDPOINT = '/api/ai/generate'

export function getStoredApiKey(storage = globalThis?.localStorage) {
  try {
    return (storage?.getItem(API_KEY_STORAGE_KEY) || '').trim()
  } catch {
    return ''
  }
}

export function saveStoredApiKey(apiKey, storage = globalThis?.localStorage) {
  const trimmed = String(apiKey || '').trim()
  if (!trimmed) {
    return clearStoredApiKey(storage)
  }
  try {
    storage?.setItem(API_KEY_STORAGE_KEY, trimmed)
    return { ok: true, key: trimmed }
  } catch (err) {
    return {
      ok: false,
      error: 'ブラウザへのキー保存に失敗しました。容量または設定をご確認ください。',
      cause: err
    }
  }
}

export function clearStoredApiKey(storage = globalThis?.localStorage) {
  try {
    storage?.removeItem(API_KEY_STORAGE_KEY)
    return { ok: true }
  } catch (err) {
    return {
      ok: false,
      error: 'キーの消去に失敗しました。',
      cause: err
    }
  }
}

function sanitizeAiChatMessages(messages) {
  if (!Array.isArray(messages)) return []
  return messages
    .filter((m) => m && (m.role === 'user' || m.role === 'model') && String(m.text || '').trim())
    .slice(-AI_CHAT_HISTORY_MAX_MESSAGES)
    .map((m, idx) => ({
      id: typeof m.id === 'string' && m.id.trim() ? m.id : `${m.role}_${idx}`,
      role: m.role,
      text: String(m.text).trim()
    }))
}

export function loadAiChatHistory(screenLabel, storage = globalThis?.localStorage) {
  const targetLabel = String(screenLabel || '')
  if (!targetLabel) return []
  try {
    const raw = storage?.getItem(AI_CHAT_HISTORY_STORAGE_KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw)
    if (!parsed || typeof parsed !== 'object' || parsed.screenLabel !== targetLabel) {
      return []
    }
    return sanitizeAiChatMessages(parsed.messages)
  } catch {
    return []
  }
}

export function saveAiChatHistory(screenLabel, messages, storage = globalThis?.localStorage) {
  const targetLabel = String(screenLabel || '')
  const sanitized = sanitizeAiChatMessages(messages)
  if (!targetLabel || sanitized.length === 0) {
    return clearAiChatHistory(storage)
  }
  try {
    storage?.setItem(
      AI_CHAT_HISTORY_STORAGE_KEY,
      JSON.stringify({ screenLabel: targetLabel, messages: sanitized })
    )
    return { ok: true }
  } catch {
    return { ok: false }
  }
}

export function clearAiChatHistory(storage = globalThis?.localStorage) {
  try {
    storage?.removeItem(AI_CHAT_HISTORY_STORAGE_KEY)
    return { ok: true }
  } catch {
    return { ok: false }
  }
}

export async function checkServerAiStatus(fetchFn = globalThis.fetch) {
  if (typeof fetchFn !== 'function') {
    return { available: false }
  }
  try {
    const response = await fetchFn(AI_PROXY_STATUS_ENDPOINT, {
      method: 'GET',
      headers: { Accept: 'application/json' }
    })
    const contentType = (response.headers?.get?.('content-type') || '').toLowerCase()
    if (!response.ok || !contentType.includes('application/json')) {
      return { available: false }
    }
    const data = await response.json()
    return {
      available: Boolean(data?.ok && data?.available),
      model: data?.model || GEMINI_MODEL
    }
  } catch {
    return { available: false }
  }
}

const ITEM_PRESET_QUESTIONS = {
  contacts: [
    '緊急連絡先の一覧には、名前と電話番号のほかに何を書くとよいですか？',
    'かかりつけ医やよく行く病院の情報は、家族にどう伝えておけばよいですか？',
    '頼れる身内が近くにいないとき、急な入院の保証人や連絡先はどうすればよいですか？'
  ],
  note: [
    '終活ノートは、何から書き始めるのが一番かんたんですか？',
    '暗証番号などを書いてはいけない理由と、代わりの書き方を教えてください。',
    '書いたノートはどこにしまっておくと家族にわかりやすいですか？'
  ],
  medical: [
    '医療や介護の希望がまだ決まらないときは、どう書いておけばよいですか？',
    'かかりつけのお医者さんには、どんな聞き方で相談すればよいですか？',
    '家族に医療の希望を伝えるときの、やさしい切り出し方を教えてください。'
  ],
  money: [
    '通帳やカードが多くて整理しきれないときは、どこから始めればよいですか？',
    '口座の一覧表には、最低限どんなことだけ書いておけば十分ですか？',
    '古い通帳や見当たらない書類があるときは、どうすればよいですか？'
  ],
  insurance: [
    '保険証券が見つからないとき、どこに問い合わせて調べられますか？',
    '受取人が古いままになっていないか、どうやって確認すればよいですか？',
    '年金の記録を手軽に確かめる方法を、わかりやすく教えてください。'
  ],
  house: [
    '持ち家や賃貸の書類のうち、最低限これだけは確認すべき書類は何ですか？',
    '施設に入居している場合、家族に伝えておくべき書類は何がありますか？',
    '権利書や契約書がすぐ見つからないときの確認方法を教えてください。'
  ],
  will: [
    'エンディングノートと遺言書は、何がちがってどちらから考えればよいですか？',
    '自筆証書遺言と公正証書遺言のちがいを、わかりやすく教えてください。',
    '遺言書をつくるべきか迷うとき、まず誰に相談するのが安心ですか？'
  ],
  grave: [
    'お墓や葬儀の希望がまだはっきり決まっていないときは、どう進めればよいですか？',
    'お墓や費用のことを家族と話すとき、重くならない切り出し方を教えてください。',
    '散骨や家族葬などについて迷う場合、どこに相談できますか？'
  ],
  family: [
    '終活の話を家族に切り出すとき、心配させない言い方を教えてください。',
    '家族と話し合うとき、最初はどんな話題から話すと進めやすいですか？',
    '家族が遠くに住んでいる場合、どうやって共有しておくのがおすすめですか？'
  ],
  belongings: [
    '思い出の品やアルバムの整理は、捨てずに進めるコツがありますか？',
    '遺品整理を家族や業者に頼むとき、費用を抑えるポイントを教えてください。',
    '人にあげたい形見や大事な物は、どうやって書き残しておけばよいですか？'
  ],
  pet: [
    'ペットの引き継ぎ先がすぐ見つからないときは、どんな方法がありますか？',
    'ペットのお世話の引き継ぎには、どんなことを書き残しておくと安心ですか？',
    'ペットの将来の費用について相談できる窓口や仕組みはありますか？'
  ],
  digital: [
    'スマホの暗証番号を紙に書かずに、いざというとき家族へ伝える方法はありますか？',
    '毎月引き落とされているネット契約や定期払いを調べるコツを教えてください。',
    'ネット銀行やネット通販の会社名だけを書き出すとき、何を書けばよいですか？'
  ]
}

export function getScreenSupportContext(pathname = '/', search = '', state = {}) {
  const params = new URLSearchParams(search || '')
  const itemId = params.get('id')
  const solo = isSoloUser(state)
  const soloNote = solo
    ? '利用者は現在、おひとりで準備を進めたい（または身近に頼れる家族がいない）状況です。家族への相談を前提とせず、ご本人で進められる工夫や地域の公的相談窓口（地域包括支援センター・法テラス等）を優先して案内してください。'
    : ''

  const activeItem =
    (pathname.startsWith('/items/detail') || pathname.startsWith('/items/info')) && itemId
      ? ITEMS.find((it) => it.id === itemId)
      : null

  if (activeItem) {
    const doneArr = state?.items?.[activeItem.id]?.done || []
    const itemState = state?.items?.[activeItem.id]?.state || 'notyet'
    const firstUncheckedIdx = activeItem.steps.findIndex((_, idx) => !doneArr[idx])
    const currentStepText =
      itemState === 'na'
        ? 'この項目は「対象外」に設定されています。'
        : itemState === 'done' || firstUncheckedIdx === -1
          ? 'すべての手順が完了しています。'
          : `現在、手順${firstUncheckedIdx + 1}/${activeItem.steps.length}「${activeItem.steps[firstUncheckedIdx]}」に取り組んでいます。`

    const presets = ITEM_PRESET_QUESTIONS[activeItem.id] || [
      `「${activeItem.title}」は最初の一歩として何から始めればよいですか？`,
      '途中でわからなくなったときは、どこに相談できますか？',
      solo ? 'ひとりで進めるときの公的な相談先を教えてください。' : '家族にはどのように伝えておくと安心ですか？'
    ]

    return {
      screenLabel: `準備項目「${activeItem.title}」`,
      activeItem,
      isSolo: solo,
      fallbackLead: activeItem.guide?.lead || activeItem.desc,
      fallbackPoints: activeItem.guide?.points || [],
      fallbackLinks: activeItem.guide?.links || [PUBLIC_CONTACTS.chiikiHoukatsu, PUBLIC_CONTACTS.houterasu],
      contextSummary: [
        `利用者は現在、準備項目「${activeItem.title}」（${activeItem.desc}）を確認中です。`,
        currentStepText,
        soloNote
      ]
        .filter(Boolean)
        .join(' '),
      presets
    }
  }

  const defaultLinks = [PUBLIC_CONTACTS.chiikiHoukatsu, PUBLIC_CONTACTS.houterasu]

  if (pathname.startsWith('/survey')) {
    return {
      screenLabel: '「生活状況アンケート」',
      activeItem: null,
      isSolo: solo,
      fallbackLead: 'わからない質問は「わからない・スキップ」を選んで大丈夫です。あとからいつでも見直せます。',
      fallbackPoints: [
        '答えに迷ったらスキップしても結果が表示されます。',
        '途中で「一時保存する」を押すと、次回は続きから再開できます。'
      ],
      fallbackLinks: defaultLinks,
      contextSummary: ['利用者は現在、生活状況アンケートの案内・回答・結果画面を見ています。', soloNote]
        .filter(Boolean)
        .join(' '),
      presets: [
        '質問の答えに迷ったりわからないときは、どう選べばよいですか？',
        'アンケートの途中で疲れたら、やめても大丈夫ですか？',
        'アンケートの結果が出たあと、何から手をつければよいですか？'
      ]
    }
  }

  if (pathname.startsWith('/memories')) {
    return {
      screenLabel: '「希望・思い出帳」',
      activeItem: null,
      isSolo: solo,
      fallbackLead: '短いひとことや写真1枚からでも気軽に記録できます。',
      fallbackPoints: [
        '書き出しに迷ったら、画面上の質問テーマを選ぶと書きやすくなります。',
        '書いた内容は後からいつでも編集・見直しができます。'
      ],
      fallbackLinks: defaultLinks,
      contextSummary: ['利用者は現在、思い出や大切な気持ちを記録する「希望・思い出帳」を見ています。', soloNote]
        .filter(Boolean)
        .join(' '),
      presets: [
        '思い出帳には、どんなことを書くと気持ちが整理しやすいですか？',
        '長い文章が思いつかないときは、どんな書き方がありますか？',
        '大切な人へ「ありがとう」を伝える良い例文を教えてください。'
      ]
    }
  }

  if (pathname.startsWith('/family')) {
    return {
      screenLabel: '「家族との話し合い」',
      activeItem: null,
      isSolo: solo,
      fallbackLead: 'すべてを一度に話す必要はありません。共有したい範囲だけを選んで、少しずつ進められます。',
      fallbackPoints: [
        '「家族ルーム共有」では、見せる範囲を項目ごとに選べます。',
        '身近に頼れるご家族がいない場合は、地域の公的窓口（地域包括支援センター・法テラス等）にも相談できます。'
      ],
      fallbackLinks: defaultLinks,
      contextSummary: [
        '利用者は現在、家族との話し合い・相談カード・家族ルーム共有の画面を見ています。',
        soloNote
      ]
        .filter(Boolean)
        .join(' '),
      presets: [
        '終活の話を家族に切り出すとき、角が立たない言い方を教えてください。',
        '最初の話し合いでは、どんなことから話すとスムーズですか？',
        '話し合った内容は、何を話し合い記録に残しておくとよいですか？'
      ]
    }
  }

  if (pathname.startsWith('/wishes')) {
    return {
      screenLabel: '「やってみたいこと」',
      activeItem: null,
      isSolo: solo,
      fallbackLead: '準備の合間の小さな楽しみを1つ「ごほうび」に決めると、前向きに続けやすくなります。',
      fallbackPoints: [
        'おいしいお茶やお散歩など、身近な楽しみから登録して大丈夫です。',
        '達成したらチェックを入れて、次のごほうびを選べます。'
      ],
      fallbackLinks: defaultLinks,
      contextSummary: ['利用者は現在、これからの楽しみやごほうびを登録する画面を見ています。', soloNote]
        .filter(Boolean)
        .join(' '),
      presets: [
        'やってみたいことが思い浮かばないときのヒントを教えてください。',
        '無理なく楽しめる、おすすめの小さなごほうびはありますか？',
        solo ? 'ひとりでも気分転換になる楽しいごほうびの例を教えてください。' : '家族と一緒に出かける予定を立てるコツを教えてください。'
      ]
    }
  }

  const picked = pickPriorityItem(
    resolveLatestAnalysis(state),
    state?.items || {},
    state?.priority || null
  )
  const nextItem = picked?.item || ITEMS.find((it) => it.id === state?.priority) || ITEMS[0]
  return {
    screenLabel: '終活の準備全般',
    activeItem: null,
    isSolo: solo,
    fallbackLead: `まずは「${nextItem.title}」の最初の一歩から、無理のないペースで進めてみましょう。`,
    fallbackPoints: [
      '一度に全部終わらせる必要はありません。1手順ずつ進められます。',
      '判断に迷うときは、下の公的相談窓口へお電話でも相談できます。'
    ],
    fallbackLinks: defaultLinks,
    contextSummary: [
      `利用者は現在、ホームや一覧などの画面を見ています。優先項目は「${nextItem.title}」です。`,
      soloNote
    ]
      .filter(Boolean)
      .join(' '),
    presets: [
      `「${nextItem.title}」は、まず何から始めればよいですか？`,
      '終活の準備を無理なく少しずつ進めるコツを教えてください。',
      'ひとりでは決められないことがあるとき、どこに相談すればよいですか？'
    ]
  }
}

export async function callServerAiProxy({ mode, payload = {}, fetchFn = globalThis.fetch }) {
  if (typeof fetchFn !== 'function') {
    throw new Error('この環境では通信機能（fetch）を利用できません。')
  }

  let response
  try {
    response = await fetchFn(AI_PROXY_GENERATE_ENDPOINT, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({ mode, ...payload })
    })
  } catch {
    throw new Error('インターネットに接続できないため、AIにお問い合わせできませんでした。接続をご確認ください。')
  }

  let data = null
  try {
    data = await response.json()
  } catch {
    data = null
  }

  if (!response.ok || !data?.ok) {
    throw new Error(data?.error || classifyGeminiError(response.status))
  }

  const text = String(data.text || '').trim()
  if (!text) {
    throw new Error('AIからの返答が空でした。別の言葉でもう一度お試しください。')
  }
  return text
}

export async function callGeminiGenerateContent({
  apiKey,
  systemInstruction,
  promptText,
  messages,
  fetchFn = globalThis.fetch
}) {
  const key = String(apiKey || '').trim()
  if (!key) {
    throw new Error('AIを利用するには、基本設定画面でAPIキーを入力してください。')
  }
  if (typeof fetchFn !== 'function') {
    throw new Error('この環境では通信機能（fetch）を利用できません。')
  }

  const body = buildGeminiRequestBody({ systemInstruction, promptText, messages })

  let response
  try {
    response = await fetchFn(GEMINI_ENDPOINT, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': key
      },
      body: JSON.stringify(body)
    })
  } catch {
    throw new Error('インターネットに接続できないため、AIにお問い合わせできませんでした。接続をご確認ください。')
  }

  let data = null
  try {
    data = await response.json()
  } catch {
    data = null
  }

  if (!response.ok) {
    const apiMsg = data?.error?.message || ''
    throw new Error(classifyGeminiError(response.status, apiMsg))
  }

  const text = (data?.candidates?.[0]?.content?.parts || [])
    .map((p) => p.text || '')
    .join('')
    .trim()

  if (!text) {
    throw new Error('AIからの返答が空でした。別の言葉でもう一度お試しください。')
  }

  return text
}

export async function askGeminiSupport({
  apiKey,
  useServerProxy = false,
  question,
  history = [],
  contextSummary = '',
  fetchFn
}) {
  const q = String(question || '').trim()
  if (useServerProxy) {
    return callServerAiProxy({
      mode: 'support',
      payload: { question: q, history, contextSummary },
      fetchFn
    })
  }

  const systemInstruction = contextSummary
    ? `${SENIOR_ADVISOR_SYSTEM}\n\n【現在の画面状況】\n${contextSummary}`
    : SENIOR_ADVISOR_SYSTEM

  const messages = normalizeConversationHistory([...(history || []), { role: 'user', text: q }])

  return callGeminiGenerateContent({
    apiKey,
    systemInstruction,
    messages,
    fetchFn
  })
}

export async function draftMemoryFromNote({
  apiKey,
  useServerProxy = false,
  category,
  title,
  rawText,
  fetchFn
}) {
  if (useServerProxy) {
    return callServerAiProxy({
      mode: 'draft_memory',
      payload: { category, title, rawText },
      fetchFn
    })
  }

  const { systemInstruction, promptText } = buildMemoryDraftPrompt({ category, title, rawText })
  return callGeminiGenerateContent({
    apiKey,
    systemInstruction,
    promptText,
    fetchFn
  })
}

export async function draftFamilyMessage({
  apiKey,
  useServerProxy = false,
  wishText,
  nextItemTitle,
  fetchFn
}) {
  if (useServerProxy) {
    return callServerAiProxy({
      mode: 'draft_family',
      payload: { wishText, nextItemTitle },
      fetchFn
    })
  }

  const { systemInstruction, promptText } = buildFamilyMessagePrompt({ wishText, nextItemTitle })
  return callGeminiGenerateContent({
    apiKey,
    systemInstruction,
    promptText,
    fetchFn
  })
}

export async function summarizeFamilyTalkNote({
  apiKey,
  useServerProxy = false,
  rawNote,
  fetchFn
}) {
  const raw = useServerProxy
    ? await callServerAiProxy({
        mode: 'summarize_talk',
        payload: { rawNote },
        fetchFn
      })
    : await (() => {
        const { systemInstruction, promptText } = buildFamilyTalkSummaryPrompt({ rawNote })
        return callGeminiGenerateContent({
          apiKey,
          systemInstruction,
          promptText,
          fetchFn
        })
      })()

  return parseFamilyTalkSummary(raw)
}

export async function testGeminiConnection(arg, fetchFn) {
  const opts = typeof arg === 'object' && arg !== null
    ? arg
    : { apiKey: arg, useServerProxy: false, fetchFn }

  const targetFetch = opts.fetchFn || fetchFn
  if (opts.useServerProxy) {
    return callServerAiProxy({
      mode: 'test',
      payload: {},
      fetchFn: targetFetch
    })
  }

  return callGeminiGenerateContent({
    apiKey: opts.apiKey,
    systemInstruction: '簡潔に「接続できました」とだけ日本語で答えてください。',
    promptText: '接続テスト',
    fetchFn: targetFetch
  })
}
