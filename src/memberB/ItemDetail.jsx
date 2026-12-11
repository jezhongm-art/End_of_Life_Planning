import React, { useEffect, useState } from 'react'
import { useSearchParams, Link } from 'react-router-dom'
import { useApp } from '../shared/context/AppContext'
import { ITEMS } from './items'
import {
  getItemSurveyRecommendation,
  isSoloUser,
  pickPriorityItem,
  resolveLatestAnalysis
} from '../memberC/rules'
import { Icon } from '../shared/components/SvgIcons'
import { deriveStateFromSteps } from '../shared/utils/appLogic'

function getRelatedFeature(itemId, { isShared, isSolo }) {
  if (['note', 'belongings', 'grave'].includes(itemId)) {
    return {
      to: '/memories',
      label: '希望・思い出帳に書き留める'
    }
  }
  if (isSolo) {
    return {
      to: `/items/info?id=${itemId}`,
      label: '公的相談窓口・くわしい案内を見る'
    }
  }
  if (isShared) {
    return {
      to: '/family?tab=cards',
      label: '家族に相談・報告する'
    }
  }
  if (['family', 'contacts', 'medical'].includes(itemId)) {
    return {
      to: '/family',
      label: '家族との話し合い・共有へ'
    }
  }
  return {
    to: '/family?tab=share',
    label: '家族と共有する'
  }
}

export default function ItemDetail() {
  const [searchParams] = useSearchParams()
  const itemId = searchParams.get('id') || ITEMS[0].id

  const {
    state,
    shareSettings,
    toggleItemStep,
    updateItemStatus,
    toggleWish
  } = useApp()
  const [lastCompletedStepIdx, setLastCompletedStepIdx] = useState(null)
  const [rewardAchievedHere, setRewardAchievedHere] = useState(false)

  // 項目切り替え時に直前操作状態を必ずリセットする
  useEffect(() => {
    setLastCompletedStepIdx(null)
    setRewardAchievedHere(false)
  }, [itemId])

  const item = ITEMS.find((it) => it.id === itemId) || ITEMS[0]
  const recommendation = getItemSurveyRecommendation(state, item.id)
  const solo = isSoloUser(state)
  const isShared = Boolean(shareSettings?.shareEnabled)

  const currentItemState = state.items[item.id]?.state || 'notyet'
  const currentItemDone = state.items[item.id]?.done || []
  const firstUncheckedIdx = item.steps.findIndex((_, idx) => !currentItemDone[idx])
  const isNa = currentItemState === 'na'
  const isAllDone = !isNa && (currentItemState === 'done' || firstUncheckedIdx === -1)
  const isFinalStep = firstUncheckedIdx === item.steps.length - 1
  const relatedFeature = getRelatedFeature(item.id, { isShared, isSolo: solo })

  // 診断優先順位に一致した「次の準備項目」を選定
  const itemsExcludingCurrent = {
    ...state.items,
    [item.id]: { state: 'done', done: item.steps.map(() => true) }
  }
  const nextPick = pickPriorityItem(
    resolveLatestAnalysis(state),
    itemsExcludingCurrent,
    state.priority === item.id ? null : state.priority
  )
  const nextUnfinishedItem = nextPick?.item || null

  const rewardWish = (state.wishes || []).find((w) => w.id === state.rewardWishId && !w.done)

  const handleCompleteFirstStep = (index) => {
    const ok = toggleItemStep(item.id, index)
    if (ok) {
      setLastCompletedStepIdx(index)
    }
  }

  const handleUndoLastStep = () => {
    if (lastCompletedStepIdx === null) return
    const ok = toggleItemStep(item.id, lastCompletedStepIdx)
    if (ok) {
      setLastCompletedStepIdx(null)
    }
  }

  const handleAchieveRewardHere = () => {
    if (!rewardWish) return
    const ok = toggleWish(rewardWish.id)
    if (ok) {
      setRewardAchievedHere(true)
    }
  }

  return (
    <div className="screen-anim">
      {/* 読みやすい見出しと1行説明 */}
      <div className="plain-head">
        <h2 className="plain-title">{item.title}</h2>
        <p className="plain-lead">{item.desc}</p>
        {recommendation?.reason && (
          <p
            style={{
              marginTop: '.4rem',
              fontSize: '.88rem',
              fontWeight: 700,
              color: 'var(--brand-deep)',
              lineHeight: 1.55
            }}
          >
            おすすめ理由：{recommendation.reason}
          </p>
        )}
      </div>

      {/* パッと見で全体と現在位置がわかるビジュアル4手順ステップバー */}
      {!isNa && (
        <ol className="step-strip" aria-label="全4手順の進み具合">
          {item.steps.map((stepText, idx) => {
            const done = Boolean(currentItemDone[idx]) || isAllDone
            const isCurrent = !isAllDone && idx === firstUncheckedIdx
            return (
              <li
                key={idx}
                className={`step-node ${done ? 'is-done' : isCurrent ? 'is-current' : ''}`}
                aria-current={isCurrent ? 'step' : undefined}
              >
                <span className="step-dot" aria-hidden="true">
                  {done ? '✓' : idx + 1}
                </span>
                <span className="step-label">
                  手順{idx + 1}
                  <span className="sr-only">
                    （{done ? '完了' : isCurrent ? 'いまやること' : 'これから'}）：{stepText}
                  </span>
                </span>
              </li>
            )
          })}
        </ol>
      )}

      {/* 誤操作時の取り消し導線（直前に手順を完了にした場合のみ表示） */}
      {lastCompletedStepIdx !== null && currentItemDone[lastCompletedStepIdx] && !isNa && (
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '.6rem',
            padding: '.65rem .85rem',
            marginBottom: '.75rem',
            borderRadius: 'var(--radius-s)',
            background: 'var(--blue-tint)',
            border: '1.5px solid #c4ddf0',
            flexWrap: 'wrap'
          }}
        >
          <span style={{ fontSize: '.9rem', fontWeight: 700, color: 'var(--ink)' }}>
            手順 {lastCompletedStepIdx + 1} を完了にしました
          </span>
          <button
            type="button"
            className="btn btn-ghost btn-small"
            style={{ minHeight: '2.2rem', padding: '0 .75rem', fontSize: '.84rem' }}
            onClick={handleUndoLastStep}
          >
            ひとつ前に戻す
          </button>
        </div>
      )}

      {/* 対象外の状態 */}
      {isNa ? (
        <section className="card" style={{ marginTop: '.4rem', background: 'var(--surface-2)' }}>
          <p style={{ fontWeight: 800, color: 'var(--slate)', fontSize: '1.06rem' }}>
            この項目は<span className="keep">「対象外」</span>に設定されています
          </p>
          <p className="card-sub">
            今の暮らしに当てはまらない項目として、進み具合の計算から除いています。必要になったらいつでも戻せます。
          </p>
          <div style={{ marginTop: '.9rem', display: 'flex', flexDirection: 'column', gap: '.55rem' }}>
            {nextUnfinishedItem && (
              <Link to={`/items/detail?id=${nextUnfinishedItem.id}`} className="btn btn-primary btn-block">
                次の準備へ進む（{nextUnfinishedItem.title}）
              </Link>
            )}
            <button
              type="button"
              className="btn btn-ghost btn-block"
              onClick={() => updateItemStatus(item.id, deriveStateFromSteps(currentItemDone), { syncSteps: false })}
            >
              対象外を解除して準備リストに戻す
            </button>
          </div>
        </section>
      ) : isAllDone ? (
        /* 完了お祝い画面＋ごほうび循環・次の優先項目 */
        <section className="celebrate" aria-label="完了のお知らせ">
          <p style={{ fontWeight: 800, color: 'var(--brand-deep)', fontSize: '1.14rem' }}>
            「{item.title}」の準備がすべて終わりました！
          </p>
          <p className="plain-lead" style={{ marginTop: '.35rem' }}>
            お疲れさまでした。ひと区切りのお祝いに、ごほうびを楽しんだり次の準備へ進んだりできます。
          </p>

          {/* 設定済みごほうびの大きな表示 */}
          {rewardWish ? (
            <div
              style={{
                marginTop: '.85rem',
                padding: '.85rem .95rem',
                borderRadius: 'var(--radius-s)',
                background: '#fff',
                border: '2px solid #e4cd97'
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '.35rem', color: 'var(--amber)', fontWeight: 800, fontSize: '.86rem' }}>
                <Icon name="star" style={{ width: '1rem', height: '1rem' }} /> 設定中のごほうび目標
              </div>
              <p style={{ fontWeight: 800, fontSize: '1.12rem', color: 'var(--ink)', marginTop: '.25rem' }}>
                {rewardWish.text}
              </p>
              <div className="btn-row" style={{ marginTop: '.7rem' }}>
                {!solo && isShared && (
                  <Link to="/family?tab=cards&prefill=reward" className="btn btn-amber btn-small" style={{ flex: 1 }}>
                    家族に提案する
                  </Link>
                )}
                <button
                  type="button"
                  className="btn btn-primary btn-small"
                  style={{ flex: 1 }}
                  onClick={handleAchieveRewardHere}
                >
                  自分で楽しむ（達成にする）
                </button>
              </div>
            </div>
          ) : rewardAchievedHere ? (
            <div
              style={{
                marginTop: '.85rem',
                padding: '.75rem .9rem',
                borderRadius: 'var(--radius-s)',
                background: 'var(--brand-tint)',
                color: 'var(--brand-deep)',
                fontWeight: 700
              }}
            >
              ごほうびを達成にしました！次の楽しみもぜひ選んでおきましょう。
              <div style={{ marginTop: '.5rem' }}>
                <Link to="/wishes" className="btn btn-amber btn-small">
                  次のごほうびを選ぶ
                </Link>
              </div>
            </div>
          ) : (
            <div style={{ marginTop: '.8rem' }}>
              <Link to="/wishes" className="btn btn-amber btn-block">
                やってみたいこと（ごほうび）を選ぶ
              </Link>
            </div>
          )}

          <div style={{ marginTop: '1rem', display: 'flex', flexDirection: 'column', gap: '.6rem' }}>
            {nextUnfinishedItem ? (
              <Link
                to={`/items/detail?id=${nextUnfinishedItem.id}`}
                className="btn btn-primary btn-block"
              >
                次の準備へ進む（{nextUnfinishedItem.title}）
              </Link>
            ) : (
              <Link to="/items" className="btn btn-primary btn-block">
                準備一覧にもどる
              </Link>
            )}
            <div className="btn-row">
              <Link to="/memories" className="btn btn-sub btn-small" style={{ flex: 1 }}>
                希望・思い出帳
              </Link>
              {solo ? (
                <Link to={`/items/info?id=${item.id}`} className="btn btn-sub btn-small" style={{ flex: 1 }}>
                  公的相談窓口を見る
                </Link>
              ) : (
                <Link
                  to={isShared ? '/family?tab=cards' : '/family?tab=share'}
                  className="btn btn-sub btn-small"
                  style={{ flex: 1 }}
                >
                  {isShared ? '家族に報告・相談する' : '家族と共有する'}
                </Link>
              )}
            </div>
          </div>
        </section>
      ) : (
        /* 1画面1タスク：いまやる1手順＋全体の流れがひと目でわかる表示 */
        <section className="hero" aria-label="いまやること" style={{ marginTop: '.4rem' }}>
          <div className="h-eyebrow">
            <Icon name="star" style={{ width: '1rem', height: '1rem' }} />
            いまやること（手順 {firstUncheckedIdx + 1} / {item.steps.length}）
          </div>

          <h3 className="h-title" style={{ fontSize: '1.25rem', marginTop: '.75rem' }}>
            {item.steps[firstUncheckedIdx]}
          </h3>

          <p className="h-reason" style={{ marginTop: '.7rem' }}>
            {item.guide.lead}
          </p>

          <div style={{ marginTop: '1.05rem', display: 'flex', flexDirection: 'column', gap: '.55rem' }}>
            <button
              type="button"
              className="btn btn-primary btn-block"
              onClick={() => handleCompleteFirstStep(firstUncheckedIdx)}
            >
              {isFinalStep ? 'できた（この項目を完了する）' : 'できた（つぎの手順へ進む）'}
            </button>
            <Link to={relatedFeature.to} className="btn btn-sub btn-block btn-small">
              {relatedFeature.label}
            </Link>
          </div>

          {/* 残り手順のコンパクトな見通し */}
          <details className="acc" style={{ marginTop: '.85rem', background: '#fff' }}>
            <summary>全{item.steps.length}手順のながれを確認する</summary>
            <div className="acc-body">
              <ol className="step-overview">
                {item.steps.map((s, idx) => {
                  const done = Boolean(currentItemDone[idx])
                  const isCur = idx === firstUncheckedIdx
                  return (
                    <li key={idx} className={done ? 'done' : isCur ? 'cur' : ''}>
                      <span className="so-mk" aria-hidden="true">{done ? '✓' : isCur ? '▶' : `${idx + 1}`}</span>
                      <span>{s}</span>
                    </li>
                  )
                })}
              </ol>
            </div>
          </details>
        </section>
      )}

      {/* 詳しい手順・やり直し・相談先・対象外設定 */}
      <div style={{ marginTop: '1rem', display: 'flex', flexDirection: 'column', gap: '.55rem' }}>
        <Link
          to={`/items/info?id=${item.id}`}
          className="btn btn-ghost btn-block"
        >
          くわしい手順・相談先・状態変更を見る
        </Link>
        {!isNa && !isAllDone && (
          <button
            type="button"
            className="btn btn-ghost btn-block btn-small"
            style={{ color: 'var(--muted)' }}
            onClick={() => updateItemStatus(item.id, 'na', { syncSteps: false })}
          >
            自分の暮らしに当てはまらない（対象外にする）
          </button>
        )}
      </div>
    </div>
  )
}
