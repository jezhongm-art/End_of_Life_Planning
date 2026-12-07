import React, { useState, useRef } from 'react'
import { Link } from 'react-router-dom'
import { useApp } from '../shared/context/AppContext'
import { WISH_PRESETS } from '../shared/wishes'
import { isSoloUser } from '../memberC/rules'
import { Icon } from '../shared/components/SvgIcons'
import { AccessibleDialog } from '../shared/components/AccessibleDialog'
import { hasUnsavedWishChanges } from '../shared/utils/unsavedChanges'
import { useUnsavedChangesGuard } from '../shared/utils/useUnsavedChangesGuard'
import { UnsavedChangesDialog } from '../shared/components/UnsavedChangesDialog'
import { useSpeechInput } from '../shared/utils/useSpeechInput'

export default function WishList() {
  const { state, shareSettings, addWish, toggleWish, setRewardWish, deleteWish, toast } = useApp()
  const [inputText, setInputText] = useState('')
  const [deleteTarget, setDeleteTarget] = useState(null)
  const [justAchievedText, setJustAchievedText] = useState('')
  const cancelRef = useRef(null)
  const guard = useUnsavedChangesGuard(hasUnsavedWishChanges({ inputText }))
  const solo = isSoloUser(state)

  const speechInput = useSpeechInput({
    onResult: (transcript) => {
      setInputText((prev) => (prev ? `${prev} ${transcript}` : transcript))
      toast('話した内容を入れました')
    },
    onError: (msg) => toast(msg)
  })

  const handleAddCustom = (e) => {
    e.preventDefault()
    if (!inputText.trim()) return
    const ok = addWish(inputText.trim())
    if (ok) {
      setInputText('')
    }
  }

  const handleAddPreset = (text) => {
    addWish(text)
  }

  const handleToggleWish = (wish) => {
    const willBeDone = !wish.done
    const ok = toggleWish(wish.id)
    if (ok && willBeDone) {
      setJustAchievedText(wish.text)
    }
  }

  const handleConfirmDelete = () => {
    if (deleteTarget) {
      deleteWish(deleteTarget.id)
      setDeleteTarget(null)
    }
  }

  const rewardWish = state.wishes.find((w) => w.id === state.rewardWishId && !w.done)

  return (
    <div className="screen-anim">
      {/* 「楽しみ」タブ内の切り替え（やってみたいこと／希望・思い出帳） */}
      <div className="segtabs" style={{ marginBottom: '.85rem' }} role="navigation" aria-label="楽しみメニューの切り替え">
        <span className="segtab on" aria-current="page">
          ごほうび・やりたいこと
        </span>
        <Link to="/memories" className="segtab" style={{ textDecoration: 'none' }}>
          希望・思い出帳（{state.memos.length}）
        </Link>
      </div>

      {/* 達成時の祝福バナー＆次の循環導線 */}
      {justAchievedText && (
        <section className="celebrate" style={{ marginBottom: '1rem' }} role="status">
          <p style={{ fontWeight: 800, color: 'var(--brand-deep)', fontSize: '1.08rem' }}>
            「{justAchievedText}」を達成しました！おめでとうございます
          </p>
          <p className="note" style={{ color: 'var(--body)', marginTop: '.25rem' }}>
            次の楽しみを「ごほうび」に設定して、また一歩ずつ準備を進めましょう。
          </p>
          <div className="btn-row" style={{ marginTop: '.75rem' }}>
            <Link to="/items" className="btn btn-primary btn-small">
              次の準備へ進む
            </Link>
            {!solo && (
              <Link
                to={shareSettings?.shareEnabled ? '/family?tab=cards' : '/family?tab=share'}
                className="btn btn-sub btn-small"
              >
                家族に報告する
              </Link>
            )}
            <button
              type="button"
              className="btn btn-ghost btn-small"
              onClick={() => setJustAchievedText('')}
            >
              閉じる
            </button>
          </div>
        </section>
      )}

      {/* 画面説明 */}
      <section className="card">
        <h2 className="card-title">やってみたいこと一覧</h2>
        <p className="card-sub">
          行きたい場所や楽しみたいことを書き出しましょう。
          準備が進んだときのごほうびとして設定できます。
        </p>

        {rewardWish && (
          <div className="celebrate" style={{ marginTop: '.8rem' }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '.4rem', flexWrap: 'wrap' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '.4rem' }}>
                <Icon name="star" style={{ color: 'var(--amber)' }} />
                <strong style={{ color: 'var(--amber)' }}>現在のごほうび目標</strong>
              </div>
              <button
                type="button"
                className="btn btn-ghost btn-small"
                style={{ minHeight: '2.1rem', padding: '0 .65rem', fontSize: '.82rem' }}
                onClick={() => setRewardWish(null)}
              >
                解除する
              </button>
            </div>
            <p style={{ fontWeight: 800, fontSize: '1.08rem', marginTop: '.3rem' }}>
              {rewardWish.text}
            </p>
            <div className="btn-row" style={{ marginTop: '.65rem' }}>
              <button
                type="button"
                className="btn btn-primary btn-small"
                onClick={() => handleToggleWish(rewardWish)}
              >
                達成にする
              </button>
              {!solo && shareSettings?.shareEnabled && (
                <Link to="/family?tab=cards&prefill=reward" className="btn btn-amber btn-small">
                  家族に提案する
                </Link>
              )}
            </div>
          </div>
        )}
      </section>

      {/* 候補から簡単に追加 */}
      <section className="card" style={{ marginTop: '1rem' }}>
        <h3 className="card-title" style={{ fontSize: '1rem' }}>人気の楽しみから選ぶ</h3>
        <p className="card-sub">タップするだけですぐにリストへ追加できます。</p>
        <div className="chips">
          {WISH_PRESETS.map((p, idx) => (
            <button
              key={idx}
              type="button"
              className="chip"
              onClick={() => handleAddPreset(p)}
            >
              ＋ {p}
            </button>
          ))}
        </div>
      </section>

      {/* 自由入力フォーム（音声入力対応） */}
      <section className="card" style={{ marginTop: '1rem' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '.5rem', flexWrap: 'wrap' }}>
          <h3 className="card-title" style={{ fontSize: '1rem' }}>
            <label htmlFor="wish-custom-input">自分で自由に入力する</label>
          </h3>
          {speechInput.isSupported && (
            <button
              type="button"
              className={`btn btn-small mic-btn ${speechInput.isListening ? 'listening' : ''}`}
              onClick={() => (speechInput.isListening ? speechInput.stop() : speechInput.start())}
            >
              <Icon name="speaker" />
              {speechInput.isListening ? '聞いています…' : '声で入力'}
            </button>
          )}
        </div>
        <form onSubmit={handleAddCustom} style={{ marginTop: '.6rem' }}>
          <input
            id="wish-custom-input"
            type="text"
            className="input"
            placeholder="例）行ってみたかった喫茶店へ行く"
            value={inputText}
            onChange={(e) => setInputText(e.target.value)}
          />
          <button
            type="submit"
            className="btn btn-primary btn-block"
            style={{ marginTop: '.7rem' }}
            disabled={!inputText.trim()}
          >
            一覧に追加する
          </button>
        </form>
      </section>

      {/* 登録済み一覧 */}
      <h3 className="sec-title" style={{ marginTop: '1.4rem' }}>
        登録したやってみたいこと（{state.wishes.length}件）
      </h3>

      {state.wishes.length === 0 ? (
        <div className="empty">まだ登録された楽しみはありません。上の候補や入力欄から追加してみましょう。</div>
      ) : (
        state.wishes.map((w) => {
          const isReward = state.rewardWishId === w.id && !w.done
          return (
            <div
              key={w.id}
              className={`wishcard ${isReward ? 'is-reward' : ''} ${w.done ? 'is-done' : ''}`}
            >
              <div style={{ display: 'flex', alignItems: 'flex-start', gap: '.65rem' }}>
                <input
                  type="checkbox"
                  style={{ width: '1.35rem', height: '1.35rem', marginTop: '.3rem', accentColor: 'var(--brand)', flex: 'none' }}
                  checked={w.done}
                  onChange={() => handleToggleWish(w)}
                  aria-label={`「${w.text}」を達成済みにする`}
                />
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '.5rem', flexWrap: 'wrap' }}>
                    <span
                      style={{
                        fontSize: '1.02rem',
                        fontWeight: 700,
                        textDecoration: w.done ? 'line-through' : 'none',
                        color: w.done ? 'var(--muted)' : 'var(--ink)'
                      }}
                    >
                      {w.text}
                    </span>
                    {w.done && (
                      <span className="tag tag-brand" style={{ fontWeight: 800 }}>
                        ✓ 達成済み
                      </span>
                    )}
                  </div>

                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginTop: '.6rem', flexWrap: 'wrap', gap: '.5rem' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '.5rem', flexWrap: 'wrap' }}>
                      {!w.done && (
                        isReward ? (
                          <>
                            <span className="tag tag-amber">
                              <Icon name="star" style={{ width: '.9rem', height: '.9rem' }} /> ごほうび設定中
                            </span>
                            <button
                              type="button"
                              className="btn btn-ghost btn-small"
                              style={{ minHeight: '2.2rem', padding: '0 .65rem', fontSize: '.82rem' }}
                              onClick={() => setRewardWish(null)}
                            >
                              解除
                            </button>
                          </>
                        ) : (
                          <button
                            type="button"
                            className="btn btn-ghost btn-small"
                            style={{ minHeight: '2.35rem', padding: '0 .75rem', fontSize: '.84rem' }}
                            onClick={() => setRewardWish(w.id)}
                          >
                            ごほうびに設定
                          </button>
                        )
                      )}
                    </div>

                    <button
                      type="button"
                      className="btn btn-ghost btn-small"
                      style={{
                        minHeight: '2.35rem',
                        padding: '0 .75rem',
                        fontSize: '.84rem',
                        color: 'var(--rose)'
                      }}
                      onClick={() => setDeleteTarget(w)}
                      aria-label={`${w.text}を削除`}
                    >
                      削除
                    </button>
                  </div>
                </div>
              </div>
            </div>
          )
        })
      )}

      {/* 袋小路を防ぐ循環導線 */}
      <div className="btn-row" style={{ marginTop: '1.3rem' }}>
        <Link to="/items" className="btn btn-primary" style={{ flex: 1 }}>
          終活の準備を進める
        </Link>
        {solo ? (
          <Link to="/memories" className="btn btn-sub" style={{ flex: 1 }}>
            希望・思い出帳を見る
          </Link>
        ) : (
          <Link
            to={shareSettings?.shareEnabled ? '/family?tab=cards&prefill=reward' : '/family'}
            className="btn btn-sub"
            style={{ flex: 1 }}
          >
            家族と相談する
          </Link>
        )}
      </div>

      <AccessibleDialog
        isOpen={!!deleteTarget}
        onClose={() => setDeleteTarget(null)}
        title="やってみたいことを削除しますか？"
        description={
          deleteTarget
            ? `「${deleteTarget.text}」をリストから削除します。`
            : undefined
        }
        initialFocusRef={cancelRef}
      >
        <div className="btn-row" style={{ marginTop: '1.2rem' }}>
          <button
            ref={cancelRef}
            type="button"
            className="btn btn-ghost"
            onClick={() => setDeleteTarget(null)}
          >
            キャンセル
          </button>
          <button
            type="button"
            className="btn btn-danger"
            onClick={handleConfirmDelete}
          >
            削除する
          </button>
        </div>
      </AccessibleDialog>

      <UnsavedChangesDialog {...guard.dialogProps} />
    </div>
  )
}
