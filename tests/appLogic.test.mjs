import test from 'node:test'
import assert from 'node:assert/strict'
import { ITEMS } from '../src/memberB/items.js'
import { BASE_QUIZ_SEQUENCE, QUIZ_NODES } from '../src/memberC/questions.js'
import {
  RULES_VERSION,
  computeAnalysisFromAnswers,
  computeQuizFlow,
  computeQuizProgress,
  getItemSurveyRecommendation,
  pickPriorityItem,
  resolveAnswerOption
} from '../src/memberC/rules.js'
import {
  SCHEMA_VERSION,
  applyManualStatusSync,
  applyStepToggle,
  defaultState,
  deriveStateFromSteps,
  getQuizResumeIndex,
  makeBlankItems,
  normalizeLoadedState
} from '../src/shared/utils/appLogic.js'

test('すべての選択肢に明示的な重複しない value が定義されている', () => {
  Object.entries(QUIZ_NODES).forEach(([qId, node]) => {
    const values = node.opts.map((o) => o.value)
    assert.ok(values.every((v) => typeof v === 'string' && v.length > 0), `${qId} に value が不足`)
    assert.equal(new Set(values).size, values.length, `${qId} の value が重複`)
  })
})

test('準備項目は12項目あり、すべて4手順ずつ用意されている', () => {
  assert.equal(ITEMS.length, 12)
  const ids = ITEMS.map((it) => it.id)
  assert.ok(ids.includes('contacts'))
  assert.ok(ids.includes('will'))
  assert.ok(ids.includes('belongings'))
  ITEMS.forEach((it) => {
    assert.equal(it.steps.length, 4, `${it.id} の手順数は4つであるべき`)
  })
})

test('アンケートは分岐なしの8問でサクッと完結し、進捗率が単調増加して100%になる', () => {
  const baseFlow = computeQuizFlow({})
  assert.deepEqual(baseFlow, BASE_QUIZ_SEQUENCE)
  assert.equal(baseFlow.length, 8)

  let answers = {}
  let prevPct = computeQuizProgress(answers).pct
  assert.equal(prevPct, 0)

  const sampleAnswers = [
    ['q_contacts_1', 'not_listed'],
    ['q_medical_1', 'undecided'],
    ['q_money_1', 'not_shared'],
    ['q_house_1', 'unknown'],
    ['q_digital_1', 'using'],
    ['q_grave_1', 'has_wish_untalked'],
    ['q_belongings_1', 'not_started'],
    ['q_family_2', 'alone']
  ]

  for (const [qId, val] of sampleAnswers) {
    answers = { ...answers, [qId]: val }
    const { pct } = computeQuizProgress(answers)
    assert.ok(pct >= prevPct, `${qId}=${val} で進捗率が低下: ${prevPct}% -> ${pct}%`)
    prevPct = pct
  }
  assert.equal(prevPct, 100)
})

test('一時保存の再開位置が未回答の先頭質問になる', () => {
  const partialAnswers = {
    q_contacts_1: 'organized',
    q_medical_1: 'shared',
    q_money_1: 'shared'
  }
  const { flow, resumeIndex } = getQuizResumeIndex(partialAnswers)
  assert.equal(flow[resumeIndex], 'q_house_1')
})

test('結果分類：「今はひとりで整理したい」は中立扱い、複数項目紐づき（money/insurance, house/will）が正しく反映される', () => {
  const items = makeBlankItems()
  const analysis = computeAnalysisFromAnswers(
    {
      q_family_2: 'solo',
      q_money_1: 'not_shared',
      q_house_1: 'house_only'
    },
    items
  )

  // 「今はひとりで整理したい」は known ではなく neutral に入る
  assert.ok(!analysis.known.some((k) => k.id === 'family'), 'family が known になってはいけない')
  assert.ok(analysis.neutral.some((n) => n.id === 'family'), 'family は neutral に入るべき')

  // q_money_1: not_shared は money と insurance の両方をおすすめに入れる
  assert.ok(analysis.newly.some((n) => n.id === 'money'))
  assert.ok(analysis.newly.some((n) => n.id === 'insurance'))

  // q_house_1: house_only は house を known、will を newly に入れる
  assert.ok(analysis.known.some((k) => k.id === 'house'))
  assert.ok(analysis.newly.some((n) => n.id === 'will'))
})

test('おすすめ項目の優先選定：未完を優先し、完了済みなら別の未完了項目を選ぶ', () => {
  const items = makeBlankItems()
  const analysis = {
    newly: [
      { id: 'money', reason: '口座の確認' },
      { id: 'digital', reason: 'スマホ契約の確認' }
    ]
  }

  let picked = pickPriorityItem(analysis, items, 'note')
  assert.equal(picked.id, 'money')

  items.money = { state: 'done', done: items.money.done.map(() => true) }
  picked = pickPriorityItem(analysis, items, 'note')
  assert.equal(picked.id, 'digital')

  items.digital = { state: 'done', done: items.digital.done.map(() => true) }
  picked = pickPriorityItem(analysis, items, 'note')
  assert.equal(picked.id, 'note')
  assert.equal(picked.fromSurvey, false)

  ITEMS.forEach((it) => {
    items[it.id] = { state: 'done', done: it.steps.map(() => true) }
  })
  picked = pickPriorityItem(analysis, items, 'note')
  assert.equal(picked, null)
})

test('手順のチェック・解除および手動状態切替が常に項目状態と一致する', () => {
  let items = makeBlankItems()
  assert.equal(deriveStateFromSteps([false, false, false, false]), 'notyet')

  let res = applyStepToggle(items, 'money', 0)
  items = res.nextItems
  assert.equal(items.money.state, 'doing')

  for (const idx of [1, 2, 3]) {
    res = applyStepToggle(items, 'money', idx)
    items = res.nextItems
  }
  assert.equal(items.money.state, 'done')

  res = applyStepToggle(items, 'money', 2)
  items = res.nextItems
  assert.equal(items.money.state, 'doing')

  for (const idx of [0, 1, 3]) {
    res = applyStepToggle(items, 'money', idx)
    items = res.nextItems
  }
  assert.equal(items.money.state, 'notyet')
  assert.deepEqual(items.money.done, [false, false, false, false])

  items = applyManualStatusSync(items, 'money', 'done', { syncSteps: true })
  assert.equal(items.money.state, 'done')
  assert.deepEqual(items.money.done, [true, true, true, true])

  items = applyManualStatusSync(items, 'money', 'doing', { syncSteps: true })
  assert.equal(items.money.state, 'doing')
  assert.equal(items.money.done.every(Boolean), false)

  items = applyManualStatusSync(items, 'money', 'notyet', { syncSteps: true })
  assert.equal(items.money.state, 'notyet')
  assert.deepEqual(items.money.done, [false, false, false, false])
})

test('保存済み回答の移行とアプリ更新時の診断結果再計算が動作する', () => {
  const legacySaved = {
    ...defaultState(),
    quizAnswers: {
      q_money_1: 2, // 旧インデックス -> 'not_shared'
      q_family_2: 2 // 旧インデックス -> 'solo'
    },
    quizDone: true,
    analysis: {
      newly: [],
      known: [{ id: 'family', reason: 'old' }],
      unconfirmed: []
    }
  }

  const migrated = normalizeLoadedState(legacySaved)
  assert.equal(migrated.schemaVersion, SCHEMA_VERSION)
  assert.equal(migrated.rulesVersion, RULES_VERSION)
  assert.equal(migrated.quizAnswers.q_money_1, 'not_shared')
  assert.equal(migrated.quizAnswers.q_family_2, 'solo')

  assert.ok(migrated.analysis.newly.some((n) => n.id === 'money'))
  assert.ok(migrated.analysis.neutral.some((n) => n.id === 'family'))
  assert.ok(!migrated.analysis.known.some((k) => k.id === 'family'))
  assert.ok(resolveAnswerOption('q_money_1', migrated.quizAnswers.q_money_1)?.value === 'not_shared')
})

test('緊急度×未整理度スコアで優先順位が決まり、おひとりさま公的相談窓口フラグが立つ', () => {
  const items = makeBlankItems()
  const analysis = computeAnalysisFromAnswers(
    {
      q_belongings_1: 'not_started',
      q_contacts_1: 'not_listed',
      q_money_1: 'not_shared',
      q_family_2: 'alone'
    },
    items
  )

  const orderedIds = analysis.newly.map((n) => n.id)
  assert.equal(orderedIds[0], 'contacts', '緊急度の高い連絡先が最上位になるべき')
  assert.ok(
    orderedIds.indexOf('money') < orderedIds.indexOf('belongings'),
    '遺産・財産の整理は思い出の品整理より優先されるべき'
  )

  assert.equal(analysis.needsSoloSupport, true, 'q_family_2: alone で公的相談窓口フラグが立つ')

  const rec = getItemSurveyRecommendation({ quizDone: true, quizAnswers: { q_money_1: 'not_shared' }, items }, 'money')
  assert.ok(rec?.reason.length > 0)

  items.money = { state: 'done', done: [true, true, true, true] }
  const recAfterDone = getItemSurveyRecommendation({ quizDone: true, quizAnswers: { q_money_1: 'not_shared' }, items }, 'money')
  assert.equal(recAfterDone, null)
})
