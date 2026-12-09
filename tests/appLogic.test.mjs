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
  getOrderedItems,
  isSoloUser,
  pickPriorityItem,
  resolveAnswerOption
} from '../src/memberC/rules.js'
import {
  SCHEMA_VERSION,
  applyManualStatusSync,
  applyQuizKnownToItems,
  applyStepToggle,
  computeHomeProgress,
  defaultState,
  deriveStateFromSteps,
  getQuizResumeIndex,
  getUnreadFamilyActivity,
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

test('アンケートは分岐なしの9問（ペット質問含む）で完結し、進捗率が単調増加して100%になる', () => {
  const baseFlow = computeQuizFlow({})
  assert.deepEqual(baseFlow, BASE_QUIZ_SEQUENCE)
  assert.equal(baseFlow.length, 9)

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
    ['q_pet_1', 'none'],
    ['q_family_2', 'alone']
  ]

  for (const [qId, val] of sampleAnswers) {
    answers = { ...answers, [qId]: val }
    const { pct } = computeQuizProgress(answers)
    assert.ok(pct >= prevPct, `${qId}=${val} で進捗率が低下: ${prevPct}% -> ${pct}%`)
    prevPct = pct
  }
  assert.equal(prevPct, 100)

  const analysis = computeAnalysisFromAnswers(answers, makeBlankItems())
  assert.ok(analysis.naSuggest.some((entry) => entry.id === 'pet'))
  assert.ok(!analysis.unconfirmed.includes('pet'))
})

test('全12項目が対象外（na）のときは pct=0・allNa=true を返す', () => {
  const allNaItems = makeBlankItems()
  ITEMS.forEach((it) => {
    allNaItems[it.id] = { state: 'na', done: it.steps.map(() => false) }
  })
  const prog = computeHomeProgress({ ...defaultState(), items: allNaItems })
  assert.equal(prog.applicableCount, 0)
  assert.equal(prog.naCount, ITEMS.length)
  assert.equal(prog.allNa, true)
  assert.equal(prog.pct, 0)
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

test('最後の回答を選んで中断した場合は最終問から再開し、回答完了後の見直しは最初から始める', () => {
  const answers = Object.fromEntries(BASE_QUIZ_SEQUENCE.map((id) => [id, 'skip']))
  const pending = getQuizResumeIndex(answers)
  assert.equal(pending.resumeIndex, pending.flow.length - 1)
  assert.equal(getQuizResumeIndex(answers, true).resumeIndex, 0)
  assert.equal(getQuizResumeIndex({ ...answers, [pending.flow[1]]: 'invalid' }).resumeIndex, 1)
})

test('住まいの旧回答を保ち、財産の引き継ぎだけ確認した回答には住まいの書類を提案する', () => {
  assert.equal(resolveAnswerOption('q_house_1', 3)?.value, 'skip')
  const analysis = computeAnalysisFromAnswers({ q_house_1: 'inheritance_only' }, makeBlankItems())
  assert.ok(analysis.known.some(({ id }) => id === 'will'))
  assert.ok(analysis.newly.some(({ id }) => id === 'house'))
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

test('既整理アンケート回答の初期完了反映と、対象外（na）項目の進捗分母除外・優先スキップが動作する', () => {
  const baseItems = makeBlankItems()
  baseItems.house = { state: 'doing', done: [true, false, false, false] }
  baseItems.pet = { state: 'na', done: [false, false, false, false] }

  const { nextItems, markedDoneIds } = applyQuizKnownToItems(
    {
      q_contacts_1: 'organized',
      q_money_1: 'shared',
      q_house_1: 'accessible' // house は doing なので上書きせず、will のみ done になる
    },
    baseItems
  )

  assert.equal(nextItems.contacts.state, 'done')
  assert.deepEqual(nextItems.contacts.done, [true, true, true, true])
  assert.equal(nextItems.money.state, 'done')
  assert.equal(nextItems.insurance.state, 'done')
  assert.equal(nextItems.will.state, 'done')
  assert.equal(nextItems.house.state, 'doing', '進行中の項目は上書きしない')
  assert.equal(nextItems.pet.state, 'na', '対象外の項目は維持する')
  assert.ok(markedDoneIds.includes('contacts'))
  assert.ok(!markedDoneIds.includes('house'))

  // 対象外（pet）以外の11項目をすべて完了にすると 100% に到達する
  const almostAllDone = makeBlankItems()
  ITEMS.forEach((it) => {
    if (it.id === 'pet') {
      almostAllDone[it.id] = { state: 'na', done: [false, false, false, false] }
    } else {
      almostAllDone[it.id] = { state: 'done', done: it.steps.map(() => true) }
    }
  })
  const prog = computeHomeProgress({ ...defaultState(), items: almostAllDone })
  assert.equal(prog.applicableCount, 11)
  assert.equal(prog.naCount, 1)
  assert.equal(prog.doneCount, 11)
  assert.equal(prog.pct, 100)

  // 対象外項目は pickPriorityItem で選ばれない
  const picked = pickPriorityItem(
    { newly: [{ id: 'pet', reason: 'テスト' }] },
    almostAllDone,
    'pet'
  )
  assert.equal(picked, null)
})

test('診断おすすめ順ソート・おひとりさま判定・達成済みごほうび自動解除・家族新着未読カウントが動作する', () => {
  const s = {
    ...defaultState(),
    quizDone: true,
    quizAnswers: {
      q_belongings_1: 'not_started',
      q_digital_1: 'using',
      q_family_2: 'solo'
    }
  }
  const ordered = getOrderedItems(s)
  assert.equal(ordered[0].id, 'digital', 'スコアの高い診断おすすめ項目が先頭になる')
  assert.ok(
    ordered.findIndex((it) => it.id === 'digital') < ordered.findIndex((it) => it.id === 'belongings')
  )
  assert.equal(isSoloUser(s), true)
  assert.equal(isSoloUser({ quizAnswers: { q_family_2: 'alone' } }), true)
  assert.equal(isSoloUser({ quizAnswers: { q_family_2: 'often' } }), false)

  // 達成済みのごほうび目標は normalizeLoadedState で自動解除される
  const normalized = normalizeLoadedState({
    ...defaultState(),
    wishes: [{ id: 'w1', text: '温泉', done: true }],
    rewardWishId: 'w1',
    priority: 'money',
    quizDone: true,
    quizAnswers: { q_digital_1: 'using' },
    items: {
      ...makeBlankItems(),
      money: { state: 'done', done: [true, true, true, true] }
    }
  })
  assert.equal(normalized.rewardWishId, null)
  assert.equal(normalized.priority, 'digital', '完了済みpriorityは診断おすすめ未完了項目へ自動同期される')

  // 対象外解除時に既存手順チェックと矛盾しない状態が復元される
  assert.equal(deriveStateFromSteps([true, true, false, false]), 'doing')
  assert.equal(deriveStateFromSteps([false, false, false, false]), 'notyet')

  // 家族からの新着カード・返信のみを未読カウントする
  const cards = [
    {
      id: 'c1',
      title: '温泉の相談',
      authorRole: 'owner',
      authorName: '花子',
      createdAt: '2026-12-07T01:00:00.000Z',
      replies: [
        { id: 'r1', authorRole: 'family', authorName: '長女', body: '行こう！', createdAt: '2026-12-07T02:00:00.000Z' },
        { id: 'r2', authorRole: 'owner', authorName: '花子', body: 'ありがとう', createdAt: '2026-12-07T02:30:00.000Z' }
      ]
    },
    {
      id: 'c2',
      title: '手伝うよ',
      authorRole: 'family',
      authorName: '長男',
      createdAt: '2026-12-07T03:00:00.000Z',
      replies: []
    }
  ]
  const unreadAll = getUnreadFamilyActivity(cards, null)
  assert.equal(unreadAll.unreadCount, 2)
  assert.equal(unreadAll.latest.authorName, '長男')

  const unreadAfterSeen = getUnreadFamilyActivity(cards, '2026-12-07T02:15:00.000Z')
  assert.equal(unreadAfterSeen.unreadCount, 1)
  assert.equal(unreadAfterSeen.latest.title, '手伝うよ')
})

test('準備項目と質問文に実態と食い違う「アプリに記録」「記録欄」表現が残っていない', () => {
  const allText = JSON.stringify({ ITEMS, QUIZ_NODES })
  assert.ok(!allText.includes('アプリに記録'), '「アプリに記録」表現が残っています')
  assert.ok(!allText.includes('記録欄'), '「記録欄」表現が残っています')
})
