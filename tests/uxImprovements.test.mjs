import test from 'node:test'
import assert from 'node:assert/strict'
import { ITEMS, PUBLIC_CONTACTS } from '../src/memberB/items.js'
import {
  hasUnsavedFamilyTalkChanges,
  hasUnsavedMemoryChanges,
  hasUnsavedSettingsChanges,
  hasUnsavedWishChanges
} from '../src/shared/utils/unsavedChanges.js'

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
})
