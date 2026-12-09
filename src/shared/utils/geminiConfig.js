export const GEMINI_MODEL = 'gemini-3.5-flash-lite'
export function buildGeminiEndpoint(model = GEMINI_MODEL) {
  const safeModel = String(model || '').trim() || GEMINI_MODEL
  return `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(safeModel)}:generateContent`
}
export const GEMINI_ENDPOINT = buildGeminiEndpoint(GEMINI_MODEL)

export const AI_LIMITS = {
  maxBodyBytes: 16 * 1024,
  maxQuestionChars: 500,
  maxContextSummaryChars: 400,
  maxHistoryMessages: 12,
  maxHistoryItemChars: 500,
  maxTextChars: 2000,
  maxShortFieldChars: 200,
  maxOutputTokens: 600
}

export const ALLOWED_AI_MODES = [
  'support',
  'draft_memory',
  'draft_family',
  'summarize_talk',
  'test'
]

export const SENIOR_ADVISOR_SYSTEM = [
  'あなたは高齢者向け終活サポートアプリ「終活みちしるべ」のやさしい案内役です。',
  '以下のルールを必ず守ってお答えください。',
  '1. カタカナの専門用語やIT用語は使わず、誰にでもわかるやさしい日本語で答えてください。',
  '2. 一度にたくさんの情報を書かず、3〜5文ほどの短い文章で分かりやすくまとめてください。',
  '3. 安心感を与え、まずは小さな一歩（今できる簡単なこと）を1つだけ提案してください。',
  '4. 暗証番号やパスワードそのものを紙に書かないよう注意が必要な話題では、安全への配慮を添えてください。',
  '5. 法律・税務・医療の個別判断が必要な内容では、専門の窓口（法テラス、国民生活センター、かかりつけ医など）への相談をやさしく案内してください。'
].join('\n')

export function classifyGeminiError(status, payloadMessage = '') {
  if (status === 400 || status === 401 || status === 403) {
    return '設定されているAPIキーが正しくないか、利用権限がありません。基本設定画面でキーをご確認ください。'
  }
  if (status === 404) {
    return `指定したAIモデル（${GEMINI_MODEL}）が見つかりませんでした。時間をおいて再度お試しください。`
  }
  if (status === 429) {
    return 'ただいま利用が混み合っているか、利用回数の上限に達しました。少し時間をおいてからお試しください。'
  }
  if (status >= 500) {
    return 'Google側のAIサービスが一時的に混み合っています。少し待ってからもう一度お試しください。'
  }
  if (payloadMessage) {
    return `AIからの返答を受け取れませんでした（${payloadMessage}）。`
  }
  return '通信エラーによりAIから返答を受け取れませんでした。インターネット接続をご確認ください。'
}

export function normalizeConversationHistory(history = [], maxMessages = AI_LIMITS.maxHistoryMessages) {
  const valid = (history || [])
    .filter((m) => m && (m.role === 'user' || m.role === 'model') && String(m.text || '').trim())
    .map((m) => ({
      role: m.role,
      text: String(m.text).trim()
    }))

  let sliced = valid.slice(-maxMessages)
  while (sliced.length > 0 && sliced[0].role !== 'user') {
    sliced = sliced.slice(1)
  }

  const merged = []
  sliced.forEach((m) => {
    const prev = merged[merged.length - 1]
    if (prev && prev.role === m.role) {
      prev.text = `${prev.text}\n${m.text}`
    } else {
      merged.push({ ...m })
    }
  })
  return merged
}

export function buildGeminiRequestBody({ systemInstruction, promptText, messages }) {
  const contents =
    Array.isArray(messages) && messages.length > 0
      ? messages.map((m) => ({
          role: m.role === 'model' ? 'model' : 'user',
          parts: [{ text: String(m.text || '').trim() }]
        }))
      : [
          {
            role: 'user',
            parts: [{ text: promptText }]
          }
        ]

  return {
    system_instruction: {
      parts: [{ text: systemInstruction }]
    },
    contents
  }
}

export function buildMemoryDraftPrompt({ category, title, rawText }) {
  const systemInstruction = [
    'あなたはご年配の方の思い出書きをお手伝いする、あたたかい文章の代筆役です。',
    'ご本人が入力した短いメモや話し言葉をもとに、ご本人の一人称（「私」など自然な語り口）で、読みやすく温かい思い出の文章を3〜4文に整えてください。',
    '事実を勝手に付け足さず、元のメモにある内容だけを大切に膨らませてください。説明や前置きは書かず、整えた文章だけを返してください。'
  ].join('\n')

  const promptText = [
    `テーマ：${category || '思い出'}`,
    title ? `タイトル：${title}` : '',
    `元のメモ：\n${String(rawText || '').trim()}`
  ]
    .filter(Boolean)
    .join('\n')

  return { systemInstruction, promptText }
}

export function buildFamilyMessagePrompt({ wishText, nextItemTitle }) {
  const systemInstruction = [
    'あなたはご年配の方がご家族へ気持ちや相談を伝えるときの、やさしい文章づくりの手伝い役です。',
    '家族を心配させず、あたたかく前向きに切り出せる相談メッセージを2〜3文で作成してください。',
    '前置きや注釈は書かず、そのまま家族に伝えられるメッセージ本文だけを返してください。'
  ].join('\n')

  const promptText = [
    `いま取り組んでいる準備：${nextItemTitle || '終活の準備'}`,
    `区切りの楽しみ・ごほうび目標：${wishText || '家族みんなで食事やお祝いをする'}`,
    '上記を踏まえて、家族へ気軽に相談を切り出す短いメッセージを作ってください。'
  ].join('\n')

  return { systemInstruction, promptText }
}

export function buildFamilyTalkSummaryPrompt({ rawNote }) {
  const systemInstruction = [
    'あなたは家族との話し合いメモを整理するお手伝い役です。',
    '入力された短いメモや話し言葉をもとに、以下の3つの行形式だけで返してください。前置きや記号の装飾は不要です。',
    '決まったこと：ここに決まったこと（なければ空欄）',
    '保留：ここに次回話すこと・保留事項（なければ空欄）',
    'メモ：ここに補足メモや感想'
  ].join('\n')

  const promptText = `元のメモ：\n${String(rawNote || '').trim()}`
  return { systemInstruction, promptText }
}

export function parseFamilyTalkSummary(rawText) {
  const raw = String(rawText || '')
  const lines = raw.split(/\r?\n/)
  let decided = ''
  let pending = ''
  let memo = ''

  lines.forEach((line) => {
    const clean = line.trim()
    if (clean.startsWith('決まったこと：') || clean.startsWith('決まったこと:')) {
      decided = clean.replace(/^決まったこと[：:]/, '').trim()
    } else if (clean.startsWith('保留：') || clean.startsWith('保留:')) {
      pending = clean.replace(/^保留[：:]/, '').trim()
    } else if (clean.startsWith('メモ：') || clean.startsWith('メモ:')) {
      memo = clean.replace(/^メモ[：:]/, '').trim()
    }
  })

  if (!decided && !pending && !memo) {
    memo = raw.trim()
  }

  return { decided, pending, memo }
}

function clampString(val, maxLen) {
  return String(val ?? '').trim().slice(0, maxLen)
}

/**
 * Workerプロキシ用：許可されたモードだけを解釈し、クライアントからのsystemInstruction上書きを許さない。
 */
export function buildServerModeGeminiRequest(mode, input = {}) {
  if (!ALLOWED_AI_MODES.includes(mode)) {
    return { ok: false, error: '未対応のAI相談モードが指定されました。' }
  }

  if (mode === 'support') {
    const question = String(input.question || '').trim()
    if (!question) {
      return { ok: false, error: '質問内容を入力してください。' }
    }
    if (question.length > AI_LIMITS.maxQuestionChars) {
      return {
        ok: false,
        error: `質問は${AI_LIMITS.maxQuestionChars}文字以内でご入力ください。`
      }
    }

    const contextSummary = clampString(input.contextSummary, AI_LIMITS.maxContextSummaryChars)
    const rawHistory = Array.isArray(input.history) ? input.history : []
    const boundedHistory = rawHistory
      .slice(-AI_LIMITS.maxHistoryMessages)
      .map((m) => ({
        role: m?.role,
        text: clampString(m?.text, AI_LIMITS.maxHistoryItemChars)
      }))

    const systemInstruction = contextSummary
      ? `${SENIOR_ADVISOR_SYSTEM}\n\n【現在の画面状況】\n${contextSummary}`
      : SENIOR_ADVISOR_SYSTEM

    const messages = normalizeConversationHistory([...boundedHistory, { role: 'user', text: question }])
    return {
      ok: true,
      body: {
        ...buildGeminiRequestBody({ systemInstruction, messages }),
        generationConfig: { maxOutputTokens: AI_LIMITS.maxOutputTokens }
      }
    }
  }

  if (mode === 'draft_memory') {
    const rawText = String(input.rawText || '').trim()
    if (!rawText) {
      return { ok: false, error: '整えたいメモを入力してください。' }
    }
    if (rawText.length > AI_LIMITS.maxTextChars) {
      return {
        ok: false,
        error: `メモは${AI_LIMITS.maxTextChars}文字以内でご入力ください。`
      }
    }
    const category = clampString(input.category, AI_LIMITS.maxShortFieldChars)
    const title = clampString(input.title, AI_LIMITS.maxShortFieldChars)
    const { systemInstruction, promptText } = buildMemoryDraftPrompt({ category, title, rawText })
    return {
      ok: true,
      body: {
        ...buildGeminiRequestBody({ systemInstruction, promptText }),
        generationConfig: { maxOutputTokens: AI_LIMITS.maxOutputTokens }
      }
    }
  }

  if (mode === 'draft_family') {
    const wishText = clampString(input.wishText, AI_LIMITS.maxShortFieldChars)
    const nextItemTitle = clampString(input.nextItemTitle, AI_LIMITS.maxShortFieldChars)
    const { systemInstruction, promptText } = buildFamilyMessagePrompt({ wishText, nextItemTitle })
    return {
      ok: true,
      body: {
        ...buildGeminiRequestBody({ systemInstruction, promptText }),
        generationConfig: { maxOutputTokens: AI_LIMITS.maxOutputTokens }
      }
    }
  }

  if (mode === 'summarize_talk') {
    const rawNote = String(input.rawNote || '').trim()
    if (!rawNote) {
      return { ok: false, error: '整理したいメモを入力してください。' }
    }
    if (rawNote.length > AI_LIMITS.maxTextChars) {
      return {
        ok: false,
        error: `メモは${AI_LIMITS.maxTextChars}文字以内でご入力ください。`
      }
    }
    const { systemInstruction, promptText } = buildFamilyTalkSummaryPrompt({ rawNote })
    return {
      ok: true,
      body: {
        ...buildGeminiRequestBody({ systemInstruction, promptText }),
        generationConfig: { maxOutputTokens: AI_LIMITS.maxOutputTokens }
      }
    }
  }

  return {
    ok: true,
    body: {
      ...buildGeminiRequestBody({
        systemInstruction: '簡潔に「接続できました」とだけ日本語で答えてください。',
        promptText: '接続テスト'
      }),
      generationConfig: { maxOutputTokens: 64 }
    }
  }
}
