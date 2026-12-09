import test from 'node:test'
import assert from 'node:assert/strict'
import { ITEMS, PUBLIC_CONTACTS } from '../src/memberB/items.js'
import {
  hasUnsavedFamilyRoomChanges,
  hasUnsavedFamilyTalkChanges,
  hasUnsavedMemoryChanges,
  hasUnsavedSettingsChanges,
  hasUnsavedWishChanges
} from '../src/shared/utils/unsavedChanges.js'
import {
  resolveHydratedFamilyTab,
  resolveInitialFamilyTab
} from '../src/shared/utils/appLogic.js'

test('公的相談先リンクはすべて直URL・案内文・受付時間を持ち、電話番号がある場合は有効形式である', () => {
  Object.entries(PUBLIC_CONTACTS).forEach(([key, contact]) => {
    assert.ok(contact.t && contact.s, `${key} に名称と説明が必要`)
    assert.ok(contact.u.startsWith('https://'), `${key} のURLが https:// ではない`)
    assert.ok(contact.telText, `${key} に電話番号または連絡案内テキストが必要`)
    assert.ok(contact.hours, `${key} に受付時間が必要`)
    if (contact.tel) {
      assert.match(contact.tel, /^[0-9-]+$/, `${key} の tel 形式が不正`)
    }
  })

  ITEMS.forEach((item) => {
    assert.ok(item.guide.links.length >= 1, `${item.id} に相談先が1件以上必要`)
    item.guide.links.forEach((ln) => {
      assert.ok(ln.u.startsWith('https://'))
      assert.ok(ln.telText)
    })
  })
})

test('思い出帳の未保存変更判定：新規時の既定タイトルのみでは警告せず、実質変更時のみtrueになる', () => {
  assert.equal(
    hasUnsavedMemoryChanges({
      editingMemo: null,
      category: '子どもの頃',
      title: '子ども時代に好きだったことは？',
      text: '',
      tag: '',
      image: null,
      defaultTitle: '子ども時代に好きだったことは？'
    }),
    false
  )

  assert.equal(
    hasUnsavedMemoryChanges({
      editingMemo: null,
      category: '子どもの頃',
      title: '子ども時代に好きだったことは？',
      text: '夏休みの思い出',
      tag: '',
      image: null,
      defaultTitle: '子ども時代に好きだったことは？'
    }),
    true
  )

  const original = {
    cat: '子どもの頃',
    title: '夏祭り',
    text: '家族で行った',
    tag: '思い出',
    image: null
  }
  assert.equal(
    hasUnsavedMemoryChanges({
      editingMemo: original,
      category: '子どもの頃',
      title: '夏祭り',
      text: '家族で行った',
      tag: '思い出',
      image: null
    }),
    false
  )
  assert.equal(
    hasUnsavedMemoryChanges({
      editingMemo: original,
      category: '子どもの頃',
      title: '夏祭り',
      text: '家族で行った（追記）',
      tag: '思い出',
      image: null
    }),
    true
  )
})

test('家族との話し合い・やりたいこと・設定の未保存変更判定が正しく動作する', () => {
  assert.equal(
    hasUnsavedFamilyTalkChanges({ activeTab: 'topics', partner: '長女' }),
    false
  )
  assert.equal(
    hasUnsavedFamilyTalkChanges({ activeTab: 'write', partner: '', memo: '' }),
    false
  )
  assert.equal(
    hasUnsavedFamilyTalkChanges({ activeTab: 'write', partner: '長女', memo: '' }),
    true
  )
  assert.equal(
    hasUnsavedFamilyTalkChanges({ activeTab: 'cards', cardTitle: '', cardBody: '', replyDrafts: {} }),
    false
  )
  assert.equal(
    hasUnsavedFamilyTalkChanges({ activeTab: 'cards', cardTitle: '温泉の相談', cardBody: '' }),
    true
  )
  assert.equal(
    hasUnsavedFamilyTalkChanges({ activeTab: 'cards', replyDrafts: { c1: 'ありがとう' } }),
    true
  )

  assert.equal(hasUnsavedWishChanges({ inputText: '   ' }), false)
  assert.equal(hasUnsavedWishChanges({ inputText: '温泉旅行' }), true)

  assert.equal(
    hasUnsavedSettingsChanges({
      nameInput: ' 田中 ',
      savedName: '田中',
      apiKeyInput: '',
      savedApiKey: ''
    }),
    false
  )
  assert.equal(
    hasUnsavedSettingsChanges({
      nameInput: '佐藤',
      savedName: '田中',
      apiKeyInput: '',
      savedApiKey: ''
    }),
    true
  )
  assert.equal(
    hasUnsavedSettingsChanges({
      nameInput: '田中',
      savedName: '田中',
      currentPinInput: '1234'
    }),
    true
  )
  assert.equal(
    hasUnsavedSettingsChanges({
      nameInput: '田中',
      savedName: '田中',
      recoverCodeInput: 'ABCD1234'
    }),
    true
  )

  assert.equal(
    hasUnsavedFamilyRoomChanges({ newTitle: '', newBody: '', replyDrafts: {} }),
    false
  )
  assert.equal(
    hasUnsavedFamilyRoomChanges({ newTitle: '帰省の相談', newBody: '' }),
    true
  )
  assert.equal(
    hasUnsavedFamilyRoomChanges({ replyDrafts: { c1: '了解です' } }),
    true
  )
})

test('FamilyTalk の初期タブ決定とクラウド復元後のタブ切替：招待作成後は share タブに留まる', () => {
  // 初期タブ判定
  assert.equal(
    resolveInitialFamilyTab({ tabParam: 'write', hasOwnerSession: true, shareEnabled: true }),
    'write'
  )
  assert.equal(
    resolveInitialFamilyTab({ tabParam: null, hasOwnerSession: true, shareEnabled: true }),
    'cards'
  )
  assert.equal(
    resolveInitialFamilyTab({ tabParam: null, hasOwnerSession: false, shareEnabled: false }),
    'share'
  )

  // ケース1: 未共有から STEP 1 で招待リンクを作成した直後（pendingInitialHydration=false）
  // shareEnabled が true になっても share タブに留まり STEP 2 を表示し続ける
  assert.deepEqual(
    resolveHydratedFamilyTab({
      tabParam: null,
      userSwitchedTab: false,
      pendingInitialHydration: false,
      cloudStatus: 'synced',
      hasOwnerSession: true,
      shareEnabled: true,
      activeTab: 'share'
    }),
    { nextTab: 'share', nextPendingHydration: false }
  )

  // ケース2: 共有有効なアカウントで #/family をリロードした場合
  // loading 中は待機し、synced になった初回ハイドレーション時のみ cards へ切替える
  assert.deepEqual(
    resolveHydratedFamilyTab({
      tabParam: null,
      userSwitchedTab: false,
      pendingInitialHydration: true,
      cloudStatus: 'loading',
      hasOwnerSession: true,
      shareEnabled: false,
      activeTab: 'share'
    }),
    { nextTab: 'share', nextPendingHydration: true }
  )
  assert.deepEqual(
    resolveHydratedFamilyTab({
      tabParam: null,
      userSwitchedTab: false,
      pendingInitialHydration: true,
      cloudStatus: 'synced',
      hasOwnerSession: true,
      shareEnabled: true,
      activeTab: 'share'
    }),
    { nextTab: 'cards', nextPendingHydration: false }
  )

  // ケース3: 共有無効なアカウントで #/family をリロードし、復元完了後に STEP 1 で共有を開始した場合
  const afterHydration = resolveHydratedFamilyTab({
    tabParam: null,
    userSwitchedTab: false,
    pendingInitialHydration: true,
    cloudStatus: 'synced',
    hasOwnerSession: true,
    shareEnabled: false,
    activeTab: 'share'
  })
  assert.deepEqual(afterHydration, { nextTab: 'share', nextPendingHydration: false })
  const afterCreateInvite = resolveHydratedFamilyTab({
    tabParam: null,
    userSwitchedTab: false,
    pendingInitialHydration: afterHydration.nextPendingHydration,
    cloudStatus: 'synced',
    hasOwnerSession: true,
    shareEnabled: true,
    activeTab: afterHydration.nextTab
  })
  assert.deepEqual(afterCreateInvite, { nextTab: 'share', nextPendingHydration: false })

  // ケース4: ?tab=share 指定やユーザー手動切替後はハイドレーション完了しても勝手に移動しない
  assert.deepEqual(
    resolveHydratedFamilyTab({
      tabParam: 'share',
      userSwitchedTab: false,
      pendingInitialHydration: true,
      cloudStatus: 'synced',
      hasOwnerSession: true,
      shareEnabled: true,
      activeTab: 'share'
    }),
    { nextTab: 'share', nextPendingHydration: false }
  )
  assert.deepEqual(
    resolveHydratedFamilyTab({
      tabParam: null,
      userSwitchedTab: true,
      pendingInitialHydration: true,
      cloudStatus: 'synced',
      hasOwnerSession: true,
      shareEnabled: true,
      activeTab: 'share'
    }),
    { nextTab: 'share', nextPendingHydration: false }
  )
})
