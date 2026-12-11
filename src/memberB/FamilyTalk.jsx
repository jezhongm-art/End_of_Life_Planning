import React, { useEffect, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { useApp } from '../shared/context/AppContext'
import { TALK_TOPICS } from '../shared/wishes'
import { Icon } from '../shared/components/SvgIcons'
import { AccessibleDialog } from '../shared/components/AccessibleDialog'
import { draftFamilyMessage, summarizeFamilyTalkNote } from '../shared/utils/geminiClient'
import { useSpeechInput } from '../shared/utils/useSpeechInput'
import { hasUnsavedFamilyTalkChanges } from '../shared/utils/unsavedChanges'
import { resolveHydratedFamilyTab, resolveInitialFamilyTab } from '../shared/utils/appLogic'
import { useUnsavedChangesGuard } from '../shared/utils/useUnsavedChangesGuard'
import { UnsavedChangesDialog } from '../shared/components/UnsavedChangesDialog'
import { FamilySharePanel } from './FamilySharePanel'

const FAMILY_TABS = [
  { id: 'cards', label: (openCount) => (openCount > 0 ? `相談カード（${openCount}）` : '相談カード') },
  { id: 'share', label: '家族ルーム共有' },
  { id: 'write', label: (logCount) => `話し合い記録（${logCount}）` }
]

const TOPIC_TAGS = ['ごほうび目標', 'これからの生活', '医療・介護', '財産・手続き', 'お墓・葬儀', 'その他']

function formatDateTime(iso) {
  if (!iso) return ''
  try {
    const d = new Date(iso)
    return d.toLocaleString('ja-JP', {
      month: 'numeric',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit'
    })
  } catch {
    return ''
  }
}

export default function FamilyTalk() {
  const [searchParams] = useSearchParams()
  const {
    state,
    hasOwnerSession,
    cloudStatus,
    apiKey,
    hasApiKey,
    useServerProxy,
    calcProgress,
    shareSettings,
    consultCards,
    markFamilySeen,
    refreshConsultCards,
    sendConsultCard,
    replyToConsultCard,
    toggleConsultCardStatus,
    removeConsultCard,
    addTalkLog,
    deleteTalkLog,
    toast
  } = useApp()

  const tabParam = searchParams.get('tab')
  const prefillParam = searchParams.get('prefill')
  const userSwitchedTabRef = useRef(false)
  const pendingInitialHydrationRef = useRef(cloudStatus === 'loading')
  const prefilledRef = useRef(false)

  const [activeTab, setActiveTab] = useState(() =>
    resolveInitialFamilyTab({
      tabParam,
      hasOwnerSession,
      shareEnabled: shareSettings.shareEnabled
    })
  )

  useEffect(() => {
    if (tabParam === 'cards' || tabParam === 'share' || tabParam === 'write') {
      pendingInitialHydrationRef.current = false
      setActiveTab(tabParam)
    }
  }, [tabParam])

  // リロード時のクラウド読み込み遅延によるタブ初期値競合のみを初回確定時に解消する
  useEffect(() => {
    const { nextTab, nextPendingHydration } = resolveHydratedFamilyTab({
      tabParam,
      userSwitchedTab: userSwitchedTabRef.current,
      pendingInitialHydration: pendingInitialHydrationRef.current,
      cloudStatus,
      hasOwnerSession,
      shareEnabled: shareSettings.shareEnabled,
      activeTab
    })
    pendingInitialHydrationRef.current = nextPendingHydration
    if (nextTab !== activeTab) {
      setActiveTab(nextTab)
    }
  }, [tabParam, cloudStatus, hasOwnerSession, shareSettings.shareEnabled, activeTab])

  // 家族画面を開いた際に最新データを自動取得する（リロード直後の二重取得・共有作成中の競合は避ける）
  useEffect(() => {
    if (hasOwnerSession && cloudStatus !== 'loading') {
      refreshConsultCards()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // 相談カードタブ表示中は新着を既読にする
  useEffect(() => {
    if (activeTab === 'cards' && (consultCards || []).length > 0) {
      markFamilySeen(consultCards)
    }
  }, [activeTab, consultCards, markFamilySeen])

  // 相談カード作成用 state
  const [topicIdx, setTopicIdx] = useState(0)
  const [cardTag, setCardTag] = useState('ごほうび目標')
  const [cardTitle, setCardTitle] = useState('')
  const [cardBody, setCardBody] = useState('')
  const [sendingCard, setSendingCard] = useState(false)
  const [replyDrafts, setReplyDrafts] = useState({})
  const [sendingReplyId, setSendingReplyId] = useState(null)
  const [deleteCardTarget, setDeleteCardTarget] = useState(null)
  const [refreshingCards, setRefreshingCards] = useState(false)

  // 話し合い記録用 state
  const [partner, setPartner] = useState('')
  const [decided, setDecided] = useState('')
  const [pending, setPending] = useState('')
  const [memo, setMemo] = useState('')
  const [deleteLogTarget, setDeleteLogTarget] = useState(null)

  const [aiDraftingConsult, setAiDraftingConsult] = useState(false)
  const [aiSummarizingLog, setAiSummarizingLog] = useState(false)
  const [aiError, setAiError] = useState('')
  const [justResolvedCardId, setJustResolvedCardId] = useState(null)

  const rewardWish = state.wishes.find((w) => w.id === state.rewardWishId && !w.done)
  const progress = calcProgress()
  const openCardCount = (consultCards || []).filter((c) => c.status === 'open').length

  // ?prefill=reward で遷移したときにごほうび相談の下書きを自動入力
  useEffect(() => {
    if (prefillParam === 'reward' && !prefilledRef.current) {
      prefilledRef.current = true
      const targetWish = rewardWish ? rewardWish.text : '家族みんなでのお祝い'
      setCardTag('ごほうび目標')
      setCardTitle(`「${targetWish}」のご相談`)
      setCardBody(`準備の区切りがついたので、みんなで「${targetWish}」の予定を相談したいです。ご都合のよい日を教えてもらえますか？`)
    }
  }, [prefillParam, rewardWish])

  const isDirty = hasUnsavedFamilyTalkChanges({
    activeTab,
    partner,
    memo,
    decided,
    pending,
    cardTitle,
    cardBody,
    replyDrafts
  })
  const guard = useUnsavedChangesGuard(isDirty)

  const switchTab = (nextTabId) => {
    if (nextTabId === activeTab) return
    const performSwitch = () => {
      userSwitchedTabRef.current = true
      if (activeTab === 'write') {
        setPartner('')
        setDecided('')
        setPending('')
        setMemo('')
      } else if (activeTab === 'cards') {
        setCardTitle('')
        setCardBody('')
        setReplyDrafts({})
      }
      setActiveTab(nextTabId)
      setAiError('')
    }
    if (activeTab === 'write' || activeTab === 'cards') {
      guard.runWithGuard(performSwitch)
    } else {
      performSwitch()
    }
  }

  const speechMemo = useSpeechInput({
    onResult: (transcript) => {
      setMemo((prev) => (prev ? `${prev}\n${transcript}` : transcript))
      toast('話した内容をメモに入れました')
    },
    onError: (msg) => toast(msg)
  })

  const speechCardBody = useSpeechInput({
    onResult: (transcript) => {
      setCardBody((prev) => (prev ? `${prev}\n${transcript}` : transcript))
      toast('話した内容を相談文に入れました')
    },
    onError: (msg) => toast(msg)
  })

  const handleTabKeyDown = (e, idx) => {
    if (e.key === 'ArrowRight') {
      e.preventDefault()
      const next = FAMILY_TABS[(idx + 1) % FAMILY_TABS.length]
      switchTab(next.id)
      document.getElementById(`family-tab-${next.id}`)?.focus()
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault()
      const prev = FAMILY_TABS[(idx - 1 + FAMILY_TABS.length) % FAMILY_TABS.length]
      switchTab(prev.id)
      document.getElementById(`family-tab-${prev.id}`)?.focus()
    }
  }

  const handlePrefillReward = () => {
    const targetWish = rewardWish ? rewardWish.text : '家族みんなでのお祝い'
    setCardTag('ごほうび目標')
    setCardTitle(`「${targetWish}」のご相談`)
    setCardBody(`準備の区切りがついたので、みんなで「${targetWish}」の予定を相談したいです。ご都合のよい日を教えてもらえますか？`)
  }

  const handlePrefillTopic = () => {
    setCardTag('これからの生活')
    setCardTitle('今度ゆっくり話したいこと')
    setCardBody(TALK_TOPICS[topicIdx])
  }

  const handleAiDraftConsult = async () => {
    if (aiDraftingConsult) return
    setAiError('')
    setAiDraftingConsult(true)
    const targetWish = rewardWish ? rewardWish.text : '家族でのお祝い'
    try {
      const drafted = await draftFamilyMessage({
        apiKey,
        useServerProxy,
        wishText: targetWish,
        nextItemTitle: progress.nextItem?.title
      })
      setCardTag('ごほうび目標')
      if (!cardTitle.trim()) {
        setCardTitle(`「${targetWish}」のご相談`)
      }
      setCardBody(drafted)
      toast('AIで相談文の下書きを作成しました')
    } catch (err) {
      setAiError(err?.message || '相談文の作成に失敗しました。')
    } finally {
      setAiDraftingConsult(false)
    }
  }

  const handleSendConsultCard = async (e) => {
    e.preventDefault()
    if (sendingCard) return
    const t = cardTitle.trim()
    const b = cardBody.trim()
    if (!t || !b) {
      toast('タイトルと相談内容をご入力ください')
      return
    }
    setSendingCard(true)
    setAiError('')
    try {
      await sendConsultCard({ topicTag: cardTag, title: t, body: b })
      setCardTitle('')
      setCardBody('')
    } catch (err) {
      setAiError(err?.message || '相談カードの送信に失敗しました。')
    } finally {
      setSendingCard(false)
    }
  }

  const handleSendReply = async (cardId) => {
    const text = (replyDrafts[cardId] || '').trim()
    if (!text || sendingReplyId) return
    setSendingReplyId(cardId)
    try {
      await replyToConsultCard(cardId, text)
      setReplyDrafts((prev) => ({ ...prev, [cardId]: '' }))
    } catch (err) {
      toast(err?.message || 'お返事の送信に失敗しました')
    } finally {
      setSendingReplyId(null)
    }
  }

  const handleRefreshCards = async () => {
    if (refreshingCards) return
    setRefreshingCards(true)
    const ok = await refreshConsultCards()
    setRefreshingCards(false)
    toast(ok ? '相談カードの最新状態を確認しました' : '最新状態の取得に失敗しました。通信環境をご確認ください')
  }

  const handleConvertCardToLog = (card) => {
    const familyAuthors = Array.from(
      new Set([
        ...(card.authorRole === 'family' ? [card.authorName] : []),
        ...(card.replies || []).filter((r) => r.authorRole === 'family').map((r) => r.authorName)
      ])
    )
    const replySummary = (card.replies || [])
      .map((r) => `${r.authorName}：${r.body}`)
      .join('\n')
    const combinedMemo = [
      `【相談カード：${card.title}】`,
      card.body,
      replySummary ? `\n【やり取り】\n${replySummary}` : ''
    ]
      .filter(Boolean)
      .join('\n')

    setPartner(familyAuthors.join('・') || 'ご家族')
    setMemo(combinedMemo)
    setDecided('')
    setPending('')
    setActiveTab('write')
    window.scrollTo(0, 0)
    toast('相談内容を話し合い記録の欄に転記しました')
  }

  const handleAiSummarizeNote = async () => {
    if (!memo.trim() || aiSummarizingLog) return
    setAiError('')
    setAiSummarizingLog(true)
    try {
      const res = await summarizeFamilyTalkNote({
        apiKey,
        useServerProxy,
        rawNote: memo.trim()
      })
      if (res.decided) setDecided(res.decided)
      if (res.pending) setPending(res.pending)
      if (res.memo) setMemo(res.memo)
      toast('AIでメモの内容を整理しました')
    } catch (err) {
      setAiError(err?.message || 'メモの整理に失敗しました。')
    } finally {
      setAiSummarizingLog(false)
    }
  }

  const handleSaveLog = (e) => {
    e.preventDefault()
    if (!partner.trim()) return
    const ok = addTalkLog({
      partner: partner.trim(),
      decided: decided.trim(),
      pending: pending.trim(),
      memo: memo.trim()
    })
    if (ok) {
      setPartner('')
      setDecided('')
      setPending('')
      setMemo('')
      setAiError('')
    }
  }

  const handleConfirmDeleteLog = () => {
    if (deleteLogTarget) {
      deleteTalkLog(deleteLogTarget.id)
      setDeleteLogTarget(null)
    }
  }

  const handleConfirmDeleteCard = async () => {
    if (!deleteCardTarget) return
    try {
      await removeConsultCard(deleteCardTarget.id)
    } catch (err) {
      toast(err?.message || '削除に失敗しました')
    } finally {
      setDeleteCardTarget(null)
    }
  }

  return (
    <div className="screen-anim">
      {/* 目的別タブ */}
      <div
        className="segtabs segtabs-3"
        role="tablist"
        aria-label="家族との話し合いメニュー"
      >
        {FAMILY_TABS.map((tab, idx) => {
          const isSelected = activeTab === tab.id
          const count = tab.id === 'cards' ? openCardCount : state.talkLogs.length
          const text = typeof tab.label === 'function' ? tab.label(count) : tab.label
          return (
            <button
              key={tab.id}
              id={`family-tab-${tab.id}`}
              type="button"
              role="tab"
              aria-selected={isSelected}
              tabIndex={isSelected ? 0 : -1}
              className={`segtab ${isSelected ? 'on' : ''}`}
              onClick={() => switchTab(tab.id)}
              onKeyDown={(e) => handleTabKeyDown(e, idx)}
            >
              {text}
            </button>
          )
        })}
      </div>

      {/* タブ1：双方向・相談カード */}
      {activeTab === 'cards' && (
        <div role="tabpanel" aria-labelledby="family-tab-cards">
          {(!hasOwnerSession || !shareSettings.shareEnabled) && (
            <div className="notice notice-amber" style={{ marginBottom: '1rem' }}>
              <div className="n-ic">
                <Icon name="people" />
              </div>
              <div className="n-body">
                <p className="n-title" style={{ fontSize: '.96rem' }}>
                  相談カードを送るには家族共有を開始してください
                </p>
                <div style={{ marginTop: '.55rem' }}>
                  <button
                    type="button"
                    className="btn btn-amber btn-small"
                    onClick={() => switchTab('share')}
                  >
                    2ステップで家族共有を始める
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* 相談カードを送るフォーム（シンプル構成） */}
          <section className="card">
            <h3 className="card-title" style={{ fontSize: '1.04rem' }}>ご家族へ相談カードを送る</h3>

            <form onSubmit={handleSendConsultCard} style={{ marginTop: '.75rem' }}>
              <div>
                <span className="card-sub" style={{ fontWeight: 700, display: 'block', marginTop: 0 }}>
                  テーマ
                </span>
                <div className="chip-row" style={{ marginTop: '.35rem' }} role="group" aria-label="相談テーマ">
                  {TOPIC_TAGS.map((tag) => (
                    <button
                      key={tag}
                      type="button"
                      className={`chip ${cardTag === tag ? 'on' : ''}`}
                      onClick={() => setCardTag(tag)}
                    >
                      {tag}
                    </button>
                  ))}
                </div>
              </div>

              <div style={{ marginTop: '.75rem' }}>
                <label htmlFor="card-title-input" className="card-sub" style={{ fontWeight: 700, display: 'block', marginTop: 0 }}>
                  タイトル
                </label>
                <input
                  id="card-title-input"
                  type="text"
                  className="input"
                  style={{ marginTop: '.3rem' }}
                  maxLength={80}
                  value={cardTitle}
                  onChange={(e) => setCardTitle(e.target.value)}
                  placeholder="例）来月の温泉旅行について"
                  required
                />
              </div>

              <div style={{ marginTop: '.75rem' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '.5rem', flexWrap: 'wrap' }}>
                  <label htmlFor="card-body-input" className="card-sub" style={{ fontWeight: 700, marginTop: 0 }}>
                    伝えたいこと
                  </label>
                  {speechCardBody.isSupported && (
                    <button
                      type="button"
                      className={`btn btn-small mic-btn ${speechCardBody.isListening ? 'listening' : ''}`}
                      onClick={() => (speechCardBody.isListening ? speechCardBody.stop() : speechCardBody.start())}
                    >
                      <Icon name="speaker" />
                      {speechCardBody.isListening ? '聞いています…' : '声で入力'}
                    </button>
                  )}
                </div>
                <div className="field" style={{ marginTop: '.35rem' }}>
                  <textarea
                    id="card-body-input"
                    rows={3}
                    maxLength={1000}
                    value={cardBody}
                    onChange={(e) => setCardBody(e.target.value)}
                    placeholder="相談したいことやお願いしたいことを入力してください"
                    required
                  />
                </div>
              </div>

              {aiError && (
                <p role="alert" className="note" style={{ color: 'var(--rose)', fontWeight: 700 }}>
                  {aiError}
                </p>
              )}

              <button
                type="submit"
                className="btn btn-primary btn-block"
                style={{ marginTop: '.85rem' }}
                disabled={!hasOwnerSession || !shareSettings.shareEnabled || sendingCard || !cardTitle.trim() || !cardBody.trim()}
              >
                {sendingCard
                  ? '送信しています…'
                  : !shareSettings.shareEnabled
                    ? '家族共有を有効にすると送れます'
                    : '家族ルームへ送る'}
              </button>
            </form>

            {/* 提案・下書き補助は折りたたみ1行に収納 */}
            <details className="acc" style={{ marginTop: '.85rem' }}>
              <summary>下書きのヒントを使う（任意）</summary>
              <div className="acc-body">
                <div className="qbubble" style={{ marginTop: 0 }}>
                  {TALK_TOPICS[topicIdx]}
                </div>
                <div className="btn-row" style={{ marginTop: '.6rem' }}>
                  <button
                    type="button"
                    className="btn btn-sub btn-small"
                    onClick={handlePrefillTopic}
                  >
                    この話題を入れる
                  </button>
                  <button
                    type="button"
                    className="btn btn-ghost btn-small"
                    onClick={() => setTopicIdx((prev) => (prev + 1) % TALK_TOPICS.length)}
                  >
                    別の話題
                  </button>
                </div>
                <div className="btn-row" style={{ marginTop: '.55rem' }}>
                  <button
                    type="button"
                    className="btn btn-amber btn-small"
                    onClick={handlePrefillReward}
                  >
                    ごほうび目標から入れる
                  </button>
                  {hasApiKey && (
                    <button
                      type="button"
                      className="btn btn-ghost btn-small"
                      disabled={aiDraftingConsult}
                      onClick={handleAiDraftConsult}
                    >
                      {aiDraftingConsult ? '作成しています…' : 'AIで下書き'}
                    </button>
                  )}
                </div>
              </div>
            </details>
          </section>

          {/* 相談カード一覧 */}
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: '1.2rem', marginBottom: '.55rem' }}>
            <h3 className="sec-title" style={{ margin: 0 }}>やり取り中の相談カード（{(consultCards || []).length}件）</h3>
            <button
              type="button"
              className="btn btn-ghost btn-small"
              disabled={refreshingCards}
              onClick={handleRefreshCards}
            >
              {refreshingCards ? '確認中…' : '最新の返事を見る'}
            </button>
          </div>

          {(consultCards || []).length === 0 ? (
            <div className="empty">
              まだ相談カードはありません。<br />
              上の欄からご家族へ送るか、ご家族からの相談カードが届くとここに表示されます。
            </div>
          ) : (
            consultCards.map((card) => (
              <article key={card.id} className="card consult-card">
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '.45rem', flexWrap: 'wrap' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '.4rem', flexWrap: 'wrap' }}>
                    <span className="tag">{card.topicTag}</span>
                    <span className={`st ${card.status === 'resolved' ? 's-done' : 's-doing'}`}>
                      {card.status === 'resolved' ? '✓ まとまった' : '話し合い中'}
                    </span>
                  </div>
                  <span className="smallcap">
                    {card.authorRole === 'family' ? `ご家族（${card.authorName}）` : 'ご本人'}・{formatDateTime(card.createdAt)}
                  </span>
                </div>

                <h4 className="card-title" style={{ marginTop: '.55rem', fontSize: '1.05rem' }}>{card.title}</h4>
                <p className="consult-body">{card.body}</p>

                {/* 返信スレッド */}
                {(card.replies || []).length > 0 && (
                  <div className="reply-list">
                    {card.replies.map((rep) => (
                      <div
                        key={rep.id}
                        className={`reply-bubble ${rep.authorRole === 'owner' ? 'mine' : 'family'}`}
                      >
                        <div className="reply-meta">
                          <strong>{rep.authorRole === 'family' ? `${rep.authorName}` : `${rep.authorName}（ご本人）`}</strong>
                          <span>{formatDateTime(rep.createdAt)}</span>
                        </div>
                        <p>{rep.body}</p>
                      </div>
                    ))}
                  </div>
                )}

                {/* 返信フォーム */}
                <div className="reply-form">
                  <label htmlFor={`reply-input-${card.id}`} className="sr-only">
                    「{card.title}」へのお返事
                  </label>
                  <input
                    id={`reply-input-${card.id}`}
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
                    disabled={!hasOwnerSession || !shareSettings.shareEnabled || sendingReplyId === card.id || !(replyDrafts[card.id] || '').trim()}
                    onClick={() => handleSendReply(card.id)}
                  >
                    {sendingReplyId === card.id
                      ? '送信中…'
                      : !shareSettings.shareEnabled
                        ? '共有停止中'
                        : 'お返事する'}
                  </button>
                </div>

                <div className="btn-row" style={{ marginTop: '.75rem', justifyContent: 'space-between' }}>
                  <div style={{ display: 'flex', gap: '.45rem', flexWrap: 'wrap' }}>
                    <button
                      type="button"
                      className="btn btn-ghost btn-small"
                      onClick={async () => {
                        const nextStatus = card.status === 'resolved' ? 'open' : 'resolved'
                        await toggleConsultCardStatus(card.id, nextStatus)
                        if (nextStatus === 'resolved') {
                          setJustResolvedCardId(card.id)
                        } else if (justResolvedCardId === card.id) {
                          setJustResolvedCardId(null)
                        }
                      }}
                    >
                      {card.status === 'resolved' ? '話し合い中に戻す' : '「まとまった」にする'}
                    </button>
                    <button
                      type="button"
                      className="btn btn-sub btn-small"
                      onClick={() => handleConvertCardToLog(card)}
                    >
                      話し合い記録へ転記
                    </button>
                  </div>
                  <button
                    type="button"
                    className="btn btn-ghost btn-small"
                    onClick={async () => {
                      const nextStatus = card.status === 'resolved' ? 'open' : 'resolved'
                      await toggleConsultCardStatus(card.id, nextStatus)
                      if (nextStatus === 'resolved') {
                        setJustResolvedCardId(card.id)
                      } else if (justResolvedCardId === card.id) {
                        setJustResolvedCardId(null)
                      }
                    }}
                  >
                    {card.status === 'resolved' ? (
                      '話し合い中に戻す'
                    ) : (
                      <>
                        <span className="keep">「まとまった」</span>にする
                      </>
                    )}
                  </button>
                  <button
                    type="button"
                    className="btn btn-sub btn-small"
                    onClick={() => handleConvertCardToLog(card)}
                  >
                    話し合い記録へ転記
                  </button>
                </div>

                <div
                  style={{
                    marginTop: '.7rem',
                    paddingTop: '.6rem',
                    borderTop: '1px solid var(--line)',
                    display: 'flex',
                    justifyContent: 'flex-end'
                  }}
                >
                  <button
                    type="button"
                    className="btn btn-ghost btn-small"
                    style={{ color: 'var(--rose)', borderColor: 'var(--rose-tint)' }}
                    onClick={() => setDeleteCardTarget(card)}
                  >
                    削除
                  </button>
                </div>

                {card.status === 'resolved' && justResolvedCardId === card.id && (
                  <div
                    style={{
                      marginTop: '.7rem',
                      padding: '.65rem .8rem',
                      borderRadius: 'var(--radius-s)',
                      background: 'var(--brand-tint)',
                      border: '1px solid var(--brand-tint-2)'
                    }}
                  >
                    <p style={{ fontSize: '.86rem', fontWeight: 700, color: 'var(--brand-deep)' }}>
                      お疲れさまでした！この内容を記録に残したり、関連する準備項目を更新したりできます。
                    </p>
                    <div className="btn-row" style={{ marginTop: '.45rem' }}>
                      <button
                        type="button"
                        className="btn btn-primary btn-small"
                        onClick={() => handleConvertCardToLog(card)}
                      >
                        話し合い記録へ転記する
                      </button>
                      <Link to="/items" className="btn btn-ghost btn-small">
                        準備項目を見直す
                      </Link>
                    </div>
                  </div>
                )}
              </article>
            ))
          )}
        </div>
      )}

      {/* タブ2：家族ルーム共有 */}
      {activeTab === 'share' && (
        <div role="tabpanel" aria-labelledby="family-tab-share">
          <FamilySharePanel
            onShareStarted={() => {
              pendingInitialHydrationRef.current = false
              userSwitchedTabRef.current = true
            }}
          />
        </div>
      )}

      {/* タブ3：話し合い記録を書く＋一覧 */}
      {activeTab === 'write' && (
        <div role="tabpanel" aria-labelledby="family-tab-write">
          <section className="card">
            <h3 className="card-title" style={{ fontSize: '1.02rem' }}>話し合いを記録する</h3>
            <p className="card-sub">
              ご家族と話したことや決まったことを、ノートに記録します。
            </p>
            <form onSubmit={handleSaveLog} style={{ marginTop: '.75rem' }}>
              <div>
                <label htmlFor="talk-partner-input" className="card-sub" style={{ fontWeight: 700, display: 'block' }}>
                  話した相手（必須）
                </label>
                <input
                  id="talk-partner-input"
                  type="text"
                  className="input"
                  style={{ marginTop: '.3rem' }}
                  value={partner}
                  onChange={(e) => setPartner(e.target.value)}
                  placeholder="例）長女、配偶者など"
                  required
                />
              </div>

              <div style={{ marginTop: '.85rem' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '.5rem', flexWrap: 'wrap' }}>
                  <label htmlFor="talk-memo-input" className="card-sub" style={{ fontWeight: 700, marginTop: 0 }}>
                    話した内容・メモ
                  </label>
                  {speechMemo.isSupported && (
                    <button
                      type="button"
                      className={`btn btn-small mic-btn ${speechMemo.isListening ? 'listening' : ''}`}
                      onClick={() => (speechMemo.isListening ? speechMemo.stop() : speechMemo.start())}
                    >
                      <Icon name="speaker" />
                      {speechMemo.isListening ? '聞いています…' : '声でメモを入れる'}
                    </button>
                  )}
                </div>
                <div className="field" style={{ marginTop: '.35rem' }}>
                  <textarea
                    id="talk-memo-input"
                    rows={3}
                    value={memo}
                    onChange={(e) => setMemo(e.target.value)}
                    placeholder="話して感じたことや全体のメモをそのまま書けます"
                  />
                </div>
                {hasApiKey && (
                  <button
                    type="button"
                    className="btn btn-sub btn-block btn-small"
                    style={{ marginTop: '.45rem' }}
                    disabled={!memo.trim() || aiSummarizingLog}
                    onClick={handleAiSummarizeNote}
                  >
                    {aiSummarizingLog ? '整理しています…' : 'AIに話した内容を下の欄へ整理してもらう'}
                  </button>
                )}
              </div>

              <div style={{ marginTop: '.85rem' }}>
                <label htmlFor="talk-decided-input" className="card-sub" style={{ fontWeight: 700, display: 'block' }}>
                  決まったこと
                </label>
                <input
                  id="talk-decided-input"
                  type="text"
                  className="input"
                  style={{ marginTop: '.3rem' }}
                  value={decided}
                  onChange={(e) => setDecided(e.target.value)}
                  placeholder="例）緊急連絡先を確認した"
                />
              </div>

              <div style={{ marginTop: '.85rem' }}>
                <label htmlFor="talk-pending-input" className="card-sub" style={{ fontWeight: 700, display: 'block' }}>
                  保留・次回話すこと
                </label>
                <input
                  id="talk-pending-input"
                  type="text"
                  className="input"
                  style={{ marginTop: '.3rem' }}
                  value={pending}
                  onChange={(e) => setPending(e.target.value)}
                  placeholder="例）お墓の希望は来月もう一度話す"
                />
              </div>

              {aiError && (
                <p role="alert" className="note" style={{ color: 'var(--rose)', fontWeight: 700 }}>
                  {aiError}
                </p>
              )}

              <button
                type="submit"
                className="btn btn-primary btn-block"
                style={{ marginTop: '1rem' }}
                disabled={!partner.trim()}
              >
                話し合いの記録を保存する
              </button>
            </form>
          </section>

          <h3 className="sec-title">過去の話し合い記録（{state.talkLogs.length}件）</h3>
          {state.talkLogs.length === 0 ? (
            <div className="empty">
              まだ話し合いの記録はありません。<br />
              上の欄からご家族と話した内容を残せます。<br />
              <span style={{ display: 'inline-block', marginTop: '.45rem', fontSize: '.86rem' }}>
                （操作感を試したい場合は <Link to="/settings" style={{ color: 'var(--brand-deep)', fontWeight: 700 }}>基本設定</Link> から入力例を読み込めます）
              </span>
            </div>
          ) : (
            state.talkLogs.map((log) => (
              <article key={log.id} className="card">
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '.5rem', flexWrap: 'wrap' }}>
                  <strong style={{ fontSize: '1.02rem', color: 'var(--ink)' }}>相手：{log.partner}</strong>
                  <span className="smallcap">{log.date}</span>
                </div>

                {log.decided && (
                  <p className="note" style={{ marginTop: '.45rem', color: 'var(--body)' }}>
                    <strong style={{ color: 'var(--brand-deep)' }}>【決まったこと】</strong> {log.decided}
                  </p>
                )}

                {log.pending && (
                  <p className="note" style={{ marginTop: '.25rem', color: 'var(--body)' }}>
                    <strong style={{ color: 'var(--amber)' }}>【保留】</strong> {log.pending}
                  </p>
                )}

                {log.memo && (
                  <p className="note" style={{ marginTop: '.25rem', color: 'var(--body)', whiteSpace: 'pre-wrap' }}>
                    <strong>【メモ】</strong> {log.memo}
                  </p>
                )}

                <div style={{ marginTop: '.7rem', textAlign: 'right' }}>
                  <button
                    type="button"
                    className="btn btn-ghost btn-small"
                    style={{ color: 'var(--rose)' }}
                    onClick={() => setDeleteLogTarget(log)}
                    aria-label={`${log.partner}との記録を削除`}
                  >
                    削除する
                  </button>
                </div>
              </article>
            ))
          )}
        </div>
      )}

      <AccessibleDialog
        isOpen={!!deleteLogTarget}
        onClose={() => setDeleteLogTarget(null)}
        title="この話し合い記録を削除しますか？"
        description={
          deleteLogTarget
            ? `「相手：${deleteLogTarget.partner}（${deleteLogTarget.date}）」の記録を削除します。この操作は取り消せません。`
            : undefined
        }
      >
        <div className="btn-row" style={{ marginTop: '1.2rem' }}>
          <button
            type="button"
            className="btn btn-ghost"
            onClick={() => setDeleteLogTarget(null)}
          >
            キャンセル
          </button>
          <button
            type="button"
            className="btn btn-danger"
            onClick={handleConfirmDeleteLog}
          >
            削除する
          </button>
        </div>
      </AccessibleDialog>

      <AccessibleDialog
        isOpen={!!deleteCardTarget}
        onClose={() => setDeleteCardTarget(null)}
        title="この相談カードを削除しますか？"
        description={
          deleteCardTarget
            ? `「${deleteCardTarget.title}」と、その中のやり取りをすべて削除します。`
            : undefined
        }
      >
        <div className="btn-row" style={{ marginTop: '1.2rem' }}>
          <button
            type="button"
            className="btn btn-ghost"
            onClick={() => setDeleteCardTarget(null)}
          >
            キャンセル
          </button>
          <button
            type="button"
            className="btn btn-danger"
            onClick={handleConfirmDeleteCard}
          >
            削除する
          </button>
        </div>
      </AccessibleDialog>

      <UnsavedChangesDialog {...guard.dialogProps} />
    </div>
  )
}
