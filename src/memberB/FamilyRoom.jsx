import React, { useCallback, useEffect, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { ITEMS } from './items'
import { StatusBadge } from './StatusBadge'
import { ProgressBar } from '../shared/components/ProgressBar'
import { UnsavedChangesDialog } from '../shared/components/UnsavedChangesDialog'
import { useApp } from '../shared/context/AppContext'
import { hasUnsavedFamilyRoomChanges } from '../shared/utils/unsavedChanges'
import { useUnsavedChangesGuard } from '../shared/utils/useUnsavedChangesGuard'
import {
  clearFamilySession,
  createConsultCard,
  fetchFamilyRoomView,
  getFamilySession,
  joinFamilyRoom,
  replyConsultCard,
  saveFamilySession
} from '../shared/utils/cloudClient'

const FAMILY_TOPIC_TAGS = ['近況・お祝い', '帰省・予定の相談', '暮らしの確認', '医療・介護', 'その他']

function formatDateTime(iso) {
  if (!iso) return ''
  try {
    return new Date(iso).toLocaleString('ja-JP', {
      month: 'numeric',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit'
    })
  } catch {
    return ''
  }
}

export default function FamilyRoom() {
  const [searchParams] = useSearchParams()
  const { toast } = useApp()

  const queryCode = (searchParams.get('code') || '').trim().toLowerCase()
  const [familySession, setFamilySessionState] = useState(() => getFamilySession())
  const [roomData, setRoomData] = useState(null)
  const [loading, setLoading] = useState(() => Boolean(getFamilySession()?.token))
  const [errorMsg, setErrorMsg] = useState('')

  // 入室フォーム用
  const [shareCodeInput, setShareCodeInput] = useState(
    queryCode || getFamilySession()?.shareCode || ''
  )
  const [passcodeInput, setPasscodeInput] = useState('')
  const [memberNameInput, setMemberNameInput] = useState('')
  const [joining, setJoining] = useState(false)

  // ルーム内操作用
  const [activeTab, setActiveTab] = useState('notebook') // cards | notebook
  const hasInitializedTabRef = useRef(false)
  const [showNewCardForm, setShowNewCardForm] = useState(false)
  const [newTag, setNewTag] = useState('近況・お祝い')
  const [newTitle, setNewTitle] = useState('')
  const [newBody, setNewBody] = useState('')
  const [sendingCard, setSendingCard] = useState(false)
  const [quickSendingKey, setQuickSendingKey] = useState(null)
  const [replyDrafts, setReplyDrafts] = useState({})
  const [sendingReplyId, setSendingReplyId] = useState(null)

  const isDirty = Boolean(
    familySession &&
      roomData &&
      hasUnsavedFamilyRoomChanges({
        newTitle,
        newBody,
        replyDrafts
      })
  )
  const guard = useUnsavedChangesGuard(isDirty)

  const applyInitialTab = useCallback((data) => {
    if (!hasInitializedTabRef.current && data) {
      hasInitializedTabRef.current = true
      const cardCount = (data.consultCards || []).length
      setActiveTab(cardCount > 0 ? 'cards' : 'notebook')
    }
  }, [])

  const loadRoom = useCallback(async (session) => {
    if (!session?.token) return
    setLoading(true)
    setErrorMsg('')
    try {
      const res = await fetchFamilyRoomView(session.token)
      setRoomData(res.roomData)
      applyInitialTab(res.roomData)
    } catch (err) {
      if (err?.status === 401) {
        clearFamilySession()
        setFamilySessionState(null)
        setRoomData(null)
      }
      setErrorMsg(err?.message || '家族ルームの読み込みに失敗しました。')
    } finally {
      setLoading(false)
    }
  }, [applyInitialTab])

  useEffect(() => {
    if (queryCode && familySession?.shareCode && queryCode !== familySession.shareCode) {
      clearFamilySession()
      setFamilySessionState(null)
      setRoomData(null)
      setShareCodeInput(queryCode)
      setLoading(false)
      return
    }
    if (familySession?.token) {
      loadRoom(familySession)
    }
  }, [familySession, loadRoom, queryCode])

  const handleJoin = async (e) => {
    e.preventDefault()
    if (joining) return
    setErrorMsg('')
    const code = shareCodeInput.trim().toLowerCase()
    const pass = passcodeInput.trim()
    const name = memberNameInput.trim()

    if (!code) {
      setErrorMsg('招待コードを入力してください。')
      return
    }
    if (!/^\d{4,6}$/.test(pass)) {
      setErrorMsg('合言葉は4〜6桁の数字で入力してください。')
      return
    }
    if (!name) {
      setErrorMsg('あなたのお名前（例：長女・結子）を入力してください。')
      return
    }

    setJoining(true)
    try {
      const res = await joinFamilyRoom({
        shareCode: code,
        passcode: pass,
        memberName: name
      })
      const session = {
        token: res.familyToken,
        shareCode: code,
        memberName: res.memberName
      }
      saveFamilySession(session)
      setFamilySessionState(session)
      setRoomData(res.roomData)
      hasInitializedTabRef.current = false
      applyInitialTab(res.roomData)
      setPasscodeInput('')
      toast('家族ルームに入室しました')
    } catch (err) {
      setErrorMsg(err?.message || '入室できませんでした。')
    } finally {
      setJoining(false)
    }
  }

  const handleLeaveRoom = () => {
    clearFamilySession()
    setFamilySessionState(null)
    setRoomData(null)
    setErrorMsg('')
    toast('家族ルームから退出しました')
  }

  const handleCreateCard = async (e) => {
    e.preventDefault()
    if (!familySession?.token || sendingCard) return
    const title = newTitle.trim()
    const body = newBody.trim()
    if (!title || !body) return

    setSendingCard(true)
    try {
      const res = await createConsultCard(familySession.token, {
        topicTag: newTag,
        title,
        body
      })
      if (res.card) {
        setRoomData((prev) =>
          prev
            ? { ...prev, consultCards: [res.card, ...(prev.consultCards || [])] }
            : prev
        )
      }
      setNewTitle('')
      setNewBody('')
      setShowNewCardForm(false)
      toast('相談カードをご本人へ送りました')
    } catch (err) {
      toast(err?.message || '送信に失敗しました')
    } finally {
      setSendingCard(false)
    }
  }

  const handleQuickReaction = async (key, { topicTag, title, body, successToast }) => {
    if (!familySession?.token || quickSendingKey) return
    setQuickSendingKey(key)
    try {
      const res = await createConsultCard(familySession.token, { topicTag, title, body })
      if (res.card) {
        setRoomData((prev) =>
          prev
            ? { ...prev, consultCards: [res.card, ...(prev.consultCards || [])] }
            : prev
        )
      }
      toast(successToast || 'ご本人へメッセージを送りました')
    } catch (err) {
      toast(err?.message || '送信に失敗しました')
    } finally {
      setQuickSendingKey(null)
    }
  }

  const handleReply = async (cardId) => {
    const body = (replyDrafts[cardId] || '').trim()
    if (!familySession?.token || !body || sendingReplyId) return
    setSendingReplyId(cardId)
    try {
      const res = await replyConsultCard(familySession.token, cardId, { body })
      if (res.reply) {
        setRoomData((prev) =>
          prev
            ? {
                ...prev,
                consultCards: (prev.consultCards || []).map((c) =>
                  c.id === cardId
                    ? { ...c, replies: [...(c.replies || []), res.reply] }
                    : c
                )
              }
            : prev
        )
      }
      setReplyDrafts((prev) => ({ ...prev, [cardId]: '' }))
      toast('お返事を送りました')
    } catch (err) {
      toast(err?.message || 'お返事の送信に失敗しました')
    } finally {
      setSendingReplyId(null)
    }
  }

  if (loading && !roomData) {
    return (
      <div className="screen-anim">
        <div className="card">
          <p className="card-sub" style={{ textAlign: 'center', margin: '1.2rem 0' }}>
            家族ルームを読み込んでいます…
          </p>
        </div>
      </div>
    )
  }

  if (!familySession || !roomData) {
    return (
      <div className="screen-anim">
        <div className="plain-head">
          <h2 className="plain-title">家族ルームへようこそ</h2>
          <p className="plain-lead">
            ご家族から共有された招待コードと合言葉を入力すると、許可されたノートの内容を見たり相談カードでお話ししたりできます。
          </p>
        </div>

        <section className="card" style={{ marginTop: '.75rem' }}>
          <form onSubmit={handleJoin}>
            <div>
              <label htmlFor="fr-code-input" className="card-sub" style={{ fontWeight: 700, display: 'block' }}>
                招待コード
              </label>
              <input
                id="fr-code-input"
                type="text"
                className="input"
                style={{ marginTop: '.3rem' }}
                value={shareCodeInput}
                onChange={(e) => setShareCodeInput(e.target.value)}
                placeholder="招待リンクから自動で入ります"
                required
              />
            </div>

            <div style={{ marginTop: '.85rem' }}>
              <label htmlFor="fr-passcode-input" className="card-sub" style={{ fontWeight: 700, display: 'block' }}>
                合言葉（4〜6桁の数字）
              </label>
              <input
                id="fr-passcode-input"
                type="password"
                inputMode="numeric"
                maxLength={6}
                className="input"
                style={{ marginTop: '.3rem' }}
                value={passcodeInput}
                onChange={(e) => setPasscodeInput(e.target.value.replace(/\D/g, '').slice(0, 6))}
                placeholder="ご本人から聞いた4〜6桁の数字"
                required
              />
            </div>

            <div style={{ marginTop: '.85rem' }}>
              <label htmlFor="fr-name-input" className="card-sub" style={{ fontWeight: 700, display: 'block' }}>
                あなたのお名前（続柄など）
              </label>
              <input
                id="fr-name-input"
                type="text"
                className="input"
                style={{ marginTop: '.3rem' }}
                maxLength={40}
                value={memberNameInput}
                onChange={(e) => setMemberNameInput(e.target.value)}
                placeholder="例：長女・結子"
                required
              />
            </div>

            {errorMsg && (
              <p role="alert" className="note" style={{ color: 'var(--rose)', fontWeight: 700 }}>
                {errorMsg}
              </p>
            )}

            <button
              type="submit"
              className="btn btn-primary btn-block"
              style={{ marginTop: '1.1rem' }}
              disabled={joining}
            >
              {joining ? '確認しています…' : '家族ルームに入る'}
            </button>
          </form>
        </section>
      </div>
    )
  }

  const scopes = roomData.sharedScopes || {}
  const cards = roomData.consultCards || []
  const hasAnySharedSection =
    scopes.items || scopes.analysis || scopes.wishes || scopes.memos || scopes.talkLogs

  const applicableItems = scopes.items
    ? ITEMS.filter((it) => (roomData.items?.[it.id]?.state || 'notyet') !== 'na')
    : []
  const doneCount = scopes.items
    ? applicableItems.filter((it) => roomData.items?.[it.id]?.state === 'done').length
    : 0
  const allNa = scopes.items && applicableItems.length === 0
  const pct = applicableItems.length ? Math.round((doneCount / applicableItems.length) * 100) : 0

  return (
    <div className="screen-anim">
      <section className="card" style={{ background: 'var(--surface-2)', borderColor: 'var(--brand-tint-2)' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '.6rem', flexWrap: 'wrap' }}>
          <div>
            <h2 className="card-title" style={{ fontSize: '1.15rem' }}>
              {roomData.ownerName || 'ご家族'} 様の家族ルーム
            </h2>
            <p className="card-sub" style={{ marginTop: '.2rem' }}>
              参加中：<strong>{familySession.memberName}</strong>
            </p>
          </div>
          <div style={{ display: 'flex', gap: '.45rem', flexWrap: 'wrap' }}>
            <button
              type="button"
              className="btn btn-sub btn-small"
              disabled={loading}
              onClick={() => loadRoom(familySession)}
            >
              {loading ? '更新中…' : '最新の状態にする'}
            </button>
            <button
              type="button"
              className="btn btn-ghost btn-small"
              onClick={handleLeaveRoom}
            >
              退出する
            </button>
          </div>
        </div>
      </section>

      <div className="segtabs" style={{ marginTop: '1rem' }} role="tablist" aria-label="家族ルームメニュー">
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'cards'}
          className={`segtab ${activeTab === 'cards' ? 'on' : ''}`}
          onClick={() => setActiveTab('cards')}
        >
          相談カード（{cards.length}）
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'notebook'}
          className={`segtab ${activeTab === 'notebook' ? 'on' : ''}`}
          onClick={() => setActiveTab('notebook')}
        >
          共有されたノート
        </button>
      </div>

      {activeTab === 'cards' ? (
        <div>
          <div style={{ marginBottom: '1rem' }}>
            <button
              type="button"
              className="btn btn-primary btn-block"
              onClick={() => setShowNewCardForm((v) => !v)}
            >
              {showNewCardForm ? '入力欄を閉じる' : '＋ ご家族から新しく相談・メッセージを送る'}
            </button>
          </div>

          {showNewCardForm && (
            <section className="card" style={{ marginBottom: '1rem' }}>
              <h3 className="card-title" style={{ fontSize: '1.02rem' }}>新しい相談カードを作る</h3>
              <form onSubmit={handleCreateCard} style={{ marginTop: '.7rem' }}>
                <div className="chip-row" role="group" aria-label="相談テーマ">
                  {FAMILY_TOPIC_TAGS.map((tag) => (
                    <button
                      key={tag}
                      type="button"
                      className={`chip ${newTag === tag ? 'on' : ''}`}
                      onClick={() => setNewTag(tag)}
                    >
                      {tag}
                    </button>
                  ))}
                </div>

                <div style={{ marginTop: '.75rem' }}>
                  <label htmlFor="fr-card-title" className="card-sub" style={{ fontWeight: 700, display: 'block' }}>
                    タイトル（必須）
                  </label>
                  <input
                    id="fr-card-title"
                    type="text"
                    className="input"
                    style={{ marginTop: '.3rem' }}
                    maxLength={80}
                    value={newTitle}
                    onChange={(e) => setNewTitle(e.target.value)}
                    placeholder="例）今度の連休に会いに行く日程の相談"
                    required
                  />
                </div>

                <div style={{ marginTop: '.75rem' }}>
                  <label htmlFor="fr-card-body" className="card-sub" style={{ fontWeight: 700, display: 'block' }}>
                    メッセージ（必須）
                  </label>
                  <div className="field" style={{ marginTop: '.3rem' }}>
                    <textarea
                      id="fr-card-body"
                      rows={3}
                      maxLength={1000}
                      value={newBody}
                      onChange={(e) => setNewBody(e.target.value)}
                      placeholder="ご本人に聞きたいことや伝えたいことをお書きください"
                      required
                    />
                  </div>
                </div>

                <button
                  type="submit"
                  className="btn btn-primary btn-block"
                  style={{ marginTop: '.85rem' }}
                  disabled={sendingCard || !newTitle.trim() || !newBody.trim()}
                >
                  {sendingCard ? '送信しています…' : '相談カードを送る'}
                </button>
              </form>
            </section>
          )}

          {cards.length === 0 ? (
            <div className="empty">
              まだ相談カードはありません。<br />
              ご本人からの相談が届くか、上のボタンからご家族側からも相談を送れます。
            </div>
          ) : (
            cards.map((card) => (
              <article key={card.id} className="card consult-card">
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '.45rem', flexWrap: 'wrap' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '.4rem', flexWrap: 'wrap' }}>
                    <span className="tag">{card.topicTag}</span>
                    <span className={`st ${card.status === 'resolved' ? 's-done' : 's-doing'}`}>
                      {card.status === 'resolved' ? '✓ まとまった' : '話し合い中'}
                    </span>
                  </div>
                  <span className="smallcap">
                    {card.authorRole === 'family' ? `${card.authorName}` : `${card.authorName}（ご本人）`}・{formatDateTime(card.createdAt)}
                  </span>
                </div>

                <h4 className="card-title" style={{ marginTop: '.55rem', fontSize: '1.05rem' }}>{card.title}</h4>
                <p className="consult-body">{card.body}</p>

                {(card.replies || []).length > 0 && (
                  <div className="reply-list">
                    {card.replies.map((rep) => (
                      <div
                        key={rep.id}
                        className={`reply-bubble ${rep.authorRole === 'family' ? 'mine' : 'family'}`}
                      >
                        <div className="reply-meta">
                          <strong>{rep.authorRole === 'family' ? rep.authorName : `${rep.authorName}（ご本人）`}</strong>
                          <span>{formatDateTime(rep.createdAt)}</span>
                        </div>
                        <p>{rep.body}</p>
                      </div>
                    ))}
                  </div>
                )}

                <div className="reply-form">
                  <label htmlFor={`fr-reply-${card.id}`} className="sr-only">
                    「{card.title}」へのお返事
                  </label>
                  <input
                    id={`fr-reply-${card.id}`}
                    type="text"
                    className="input"
                    maxLength={1000}
                    value={replyDrafts[card.id] || ''}
                    onChange={(e) => setReplyDrafts((prev) => ({ ...prev, [card.id]: e.target.value }))}
                    placeholder="お返事を書く…"
                  />
                  <button
                    type="button"
                    className="btn btn-primary btn-small"
                    disabled={sendingReplyId === card.id || !(replyDrafts[card.id] || '').trim()}
                    onClick={() => handleReply(card.id)}
                  >
                    {sendingReplyId === card.id ? '送信中…' : 'お返事する'}
                  </button>
                </div>
              </article>
            ))
          )}
        </div>
      ) : (
        <div>
          <div className="notice notice-blue" style={{ marginBottom: '1rem' }}>
            <div className="n-body">
              <p className="n-sub" style={{ color: 'var(--ink)' }}>
                ※ ご本人が公開を許可した項目のみ「閲覧専用」で表示されています。
              </p>
            </div>
          </div>

          {!hasAnySharedSection && (
            <div className="empty">
              現在、閲覧用に公開されているノート項目はありません。<br />
              「相談カード」タブからご本人とやり取りできます。
            </div>
          )}

          {scopes.items && (
            <section className="card">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <h3 className="card-title">準備項目の進み具合</h3>
                <span className="big-num" style={{ fontSize: '1.35rem' }}>{pct}%</span>
              </div>
              <p className="card-sub">
                {allNa
                  ? 'すべての項目が対象外になっています'
                  : applicableItems.length < ITEMS.length
                    ? `対象${applicableItems.length}項目中 ${doneCount}項目完了`
                    : `${ITEMS.length}項目中 ${doneCount}項目完了`}
              </p>
              <ProgressBar pct={pct} showPct={false} />

              <div style={{ marginTop: '.85rem', display: 'flex', flexDirection: 'column', gap: '.5rem' }}>
                {ITEMS.map((item) => {
                  const st = roomData.items?.[item.id]?.state || 'notyet'
                  const doneSteps = (roomData.items?.[item.id]?.done || []).filter(Boolean).length
                  const helpKey = `item_${item.id}`
                  return (
                    <div
                      key={item.id}
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        padding: '.55rem .65rem',
                        borderRadius: 'var(--radius-s)',
                        background: 'var(--surface-2)',
                        gap: '.5rem',
                        flexWrap: 'wrap'
                      }}
                    >
                      <div style={{ flex: '1 1 11rem', minWidth: 0 }}>
                        <strong style={{ fontSize: '.95rem' }}>{item.title}</strong>
                        {roomData.priority === item.id && st !== 'done' && st !== 'na' && (
                          <span className="tag" style={{ marginLeft: '.4rem' }}>優先</span>
                        )}
                        <div className="smallcap">
                          {st === 'na' ? '対象外' : `手順 ${doneSteps} / ${item.steps.length}`}
                        </div>
                      </div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '.4rem', flexWrap: 'wrap' }}>
                        <StatusBadge state={st} />
                        {st !== 'done' && st !== 'na' && (
                          <button
                            type="button"
                            className="btn btn-sub btn-small"
                            style={{ minHeight: '2.1rem', padding: '0 .6rem', fontSize: '.8rem' }}
                            disabled={quickSendingKey === helpKey}
                            onClick={() =>
                              handleQuickReaction(helpKey, {
                                topicTag: '暮らしの確認',
                                title: `「${item.title}」お手伝いします`,
                                body: `「${item.title}」の準備、一緒に確認したりお手伝いしたりできますよ。今度ゆっくり話しましょう！`,
                                successToast: `「${item.title}」へ「手伝うよ」を送りました`
                              })
                            }
                          >
                            {quickSendingKey === helpKey ? '送信中…' : '手伝うよ'}
                          </button>
                        )}
                      </div>
                    </div>
                  )
                })}
              </div>
            </section>
          )}

          {scopes.analysis && (
            <section className="card" style={{ marginTop: '1rem' }}>
              <h3 className="card-title">アンケートからの提案</h3>
              {!roomData.analysis ? (
                <p className="card-sub">まだアンケート結果は作成されていません。</p>
              ) : (
                <div style={{ marginTop: '.55rem' }}>
                  {(roomData.analysis.newly || []).length === 0 ? (
                    <p className="card-sub">特におすすめされた項目はありません。</p>
                  ) : (
                    roomData.analysis.newly.slice(0, 5).map((rec) => {
                      const def = ITEMS.find((it) => it.id === rec.id)
                      return (
                        <div key={rec.id} style={{ padding: '.5rem 0', borderBottom: '1px solid var(--line)' }}>
                          <strong>{def?.title || rec.id}</strong>
                          <p className="note" style={{ marginTop: '.15rem' }}>{rec.reason}</p>
                        </div>
                      )
                    })
                  )}
                </div>
              )}
            </section>
          )}

          {scopes.wishes && (
            <section className="card" style={{ marginTop: '1rem' }}>
              <h3 className="card-title">やってみたいこと（{(roomData.wishes || []).length}件）</h3>
              {(roomData.wishes || []).length === 0 ? (
                <p className="card-sub">まだ登録されていません。</p>
              ) : (
                <div style={{ marginTop: '.6rem', display: 'flex', flexDirection: 'column', gap: '.5rem' }}>
                  {roomData.wishes.map((w) => {
                    const wishKey = `wish_${w.id}`
                    return (
                      <div
                        key={w.id}
                        style={{
                          padding: '.55rem .75rem',
                          borderRadius: 'var(--radius-s)',
                          background: w.id === roomData.rewardWishId ? 'var(--amber-tint)' : 'var(--surface-2)',
                          border: '1px solid var(--line)'
                        }}
                      >
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '.45rem', flexWrap: 'wrap' }}>
                          <span style={{ textDecoration: w.done ? 'line-through' : 'none', fontWeight: 700 }}>
                            {w.done ? '✓ ' : '・'}
                            {w.text}
                          </span>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '.4rem', flexWrap: 'wrap' }}>
                            {w.id === roomData.rewardWishId && <span className="tag tag-amber">ごほうび目標</span>}
                            {!w.done && (
                              <button
                                type="button"
                                className="btn btn-amber btn-small"
                                style={{ minHeight: '2.1rem', padding: '0 .65rem', fontSize: '.8rem' }}
                                disabled={quickSendingKey === wishKey}
                                onClick={() =>
                                  handleQuickReaction(wishKey, {
                                    topicTag: '近況・お祝い',
                                    title: `「${w.text}」一緒に計画しよう`,
                                    body: `共有ノートを見ました！「${w.text}」ぜひ一緒に計画したいです。都合のよい時期を教えてね。`,
                                    successToast: '「一緒に計画しよう」を送りました'
                                  })
                                }
                              >
                                {quickSendingKey === wishKey ? '送信中…' : '一緒に計画しよう'}
                              </button>
                            )}
                          </div>
                        </div>
                      </div>
                    )
                  })}
                </div>
              )}
            </section>
          )}

          {scopes.memos && (
            <section className="card" style={{ marginTop: '1rem' }}>
              <h3 className="card-title">希望・思い出帳（{(roomData.memos || []).length}件）</h3>
              {(roomData.memos || []).length === 0 ? (
                <p className="card-sub">まだ思い出は書かれていません。</p>
              ) : (
                <div style={{ marginTop: '.65rem', display: 'flex', flexDirection: 'column', gap: '.85rem' }}>
                  {roomData.memos.map((m) => (
                    <article key={m.id} style={{ padding: '.75rem', borderRadius: 'var(--radius-s)', border: '1px solid var(--line)' }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', gap: '.4rem', flexWrap: 'wrap' }}>
                        <span className="tag">{m.cat}</span>
                        <span className="smallcap">{m.date}</span>
                      </div>
                      <h4 style={{ marginTop: '.4rem', fontSize: '1rem' }}>{m.title}</h4>
                      <p style={{ marginTop: '.3rem', whiteSpace: 'pre-wrap' }}>{m.text}</p>
                      {m.image && (
                        <img
                          src={m.image}
                          alt={m.title}
                          style={{
                            marginTop: '.6rem',
                            width: '100%',
                            maxHeight: '260px',
                            objectFit: 'contain',
                            borderRadius: 'var(--radius-s)',
                            background: 'var(--surface-2)'
                          }}
                        />
                      )}
                      <div style={{ marginTop: '.6rem', textAlign: 'right' }}>
                        <button
                          type="button"
                          className="btn btn-sub btn-small"
                          style={{ minHeight: '2.1rem', padding: '0 .7rem', fontSize: '.82rem' }}
                          disabled={quickSendingKey === `memo_${m.id}`}
                          onClick={() =>
                            handleQuickReaction(`memo_${m.id}`, {
                              topicTag: '近況・お祝い',
                              title: `思い出「${m.title}」を読みました`,
                              body: `「${m.title}」の記録を読みました。大切な思い出を共有してくれてありがとう！`,
                              successToast: '「読んだよ」をご本人へ送りました'
                            })
                          }
                        >
                          {quickSendingKey === `memo_${m.id}` ? '送信中…' : '読んだよと伝える'}
                        </button>
                      </div>
                    </article>
                  ))}
                </div>
              )}
            </section>
          )}

          {scopes.talkLogs && (
            <section className="card" style={{ marginTop: '1rem' }}>
              <h3 className="card-title">話し合いの記録（{(roomData.talkLogs || []).length}件）</h3>
              {(roomData.talkLogs || []).length === 0 ? (
                <p className="card-sub">まだ記録はありません。</p>
              ) : (
                <div style={{ marginTop: '.6rem', display: 'flex', flexDirection: 'column', gap: '.65rem' }}>
                  {roomData.talkLogs.map((log) => (
                    <article key={log.id} style={{ padding: '.7rem', borderRadius: 'var(--radius-s)', border: '1px solid var(--line)' }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', gap: '.4rem', flexWrap: 'wrap' }}>
                        <strong>相手：{log.partner}</strong>
                        <span className="smallcap">{log.date}</span>
                      </div>
                      {log.decided && (
                        <p className="note" style={{ marginTop: '.35rem' }}>
                          <strong style={{ color: 'var(--brand-deep)' }}>【決まったこと】</strong> {log.decided}
                        </p>
                      )}
                      {log.pending && (
                        <p className="note" style={{ marginTop: '.2rem' }}>
                          <strong style={{ color: 'var(--amber)' }}>【保留】</strong> {log.pending}
                        </p>
                      )}
                      {log.memo && (
                        <p className="note" style={{ marginTop: '.2rem', whiteSpace: 'pre-wrap' }}>
                          <strong>【メモ】</strong> {log.memo}
                        </p>
                      )}
                    </article>
                  ))}
                </div>
              )}
            </section>
          )}
        </div>
      )}
      <UnsavedChangesDialog {...guard.dialogProps} />
    </div>
  )
}
