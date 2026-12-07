import React, { useState } from 'react'
import { useSearchParams, Link } from 'react-router-dom'
import { useApp } from '../shared/context/AppContext'
import { ITEMS } from './items'
import { getItemSurveyRecommendation } from '../memberC/rules'
import { Icon } from '../shared/components/SvgIcons'

function getRelatedFeature(itemId) {
  if (['note', 'belongings', 'grave'].includes(itemId)) {
    return {
      to: '/memories',
      label: '希望・思い出帳に記録する'
    }
  }
  if (['family', 'contacts', 'medical'].includes(itemId)) {
    return {
      to: '/family',
      label: '家族と共有・相談する'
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

  const { state, toggleItemStep } = useApp()
  const [lastCompletedStepIdx, setLastCompletedStepIdx] = useState(null)

  const item = ITEMS.find((it) => it.id === itemId) || ITEMS[0]
  const recommendation = getItemSurveyRecommendation(state, item.id)
  const currentItemState = state.items[item.id]?.state || 'notyet'
  const currentItemDone = state.items[item.id]?.done || []
  const firstUncheckedIdx = item.steps.findIndex((_, idx) => !currentItemDone[idx])
  const isAllDone = currentItemState === 'done' || firstUncheckedIdx === -1
  const isFinalStep = firstUncheckedIdx === item.steps.length - 1
  const relatedFeature = getRelatedFeature(item.id)
  const nextUnfinishedItem = ITEMS.find(
    (it) => it.id !== item.id && (state.items[it.id]?.state || 'notyet') !== 'done'
  )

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

  return (
    <div className="screen-anim">
      {/* 純粋に読みやすい見出しと1行説明 */}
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

      {/* 誤操作時の取り消し導線（直前に手順を完了にした場合のみ表示） */}
      {lastCompletedStepIdx !== null && currentItemDone[lastCompletedStepIdx] && (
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

      {/* 1画面1タスク：いまやる1手順だけを表示 */}
      {isAllDone ? (
        <section className="celebrate" aria-label="完了のお知らせ">
          <p style={{ fontWeight: 800, color: 'var(--brand-deep)', fontSize: '1.12rem' }}>
            この項目の手順はすべて終わりました。
          </p>
          <p className="plain-lead" style={{ marginTop: '.4rem' }}>
            お疲れさまでした。次の準備へ進むか、ごほうび・記録・家族共有もご活用ください。
          </p>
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
            <Link to="/wishes" className="btn btn-amber btn-block">
              やってみたいこと（ごほうび）を見る
            </Link>
            <div className="btn-row">
              <Link to="/memories" className="btn btn-sub btn-small" style={{ flex: 1 }}>
                希望・思い出帳
              </Link>
              <Link to="/family?tab=share" className="btn btn-sub btn-small" style={{ flex: 1 }}>
                家族と共有する
              </Link>
            </div>
          </div>
        </section>
      ) : (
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
              {isFinalStep ? 'できた（完了する）' : 'できた（つぎへ進む）'}
            </button>
            <Link to={relatedFeature.to} className="btn btn-sub btn-block btn-small">
              {relatedFeature.label}
            </Link>
          </div>
        </section>
      )}

      {/* 詳しい手順・やり直し・相談先は専用子画面へ分離 */}
      <div style={{ marginTop: '1.1rem' }}>
        <Link
          to={`/items/info?id=${item.id}`}
          className="btn btn-ghost btn-block"
        >
          くわしい手順・相談先を見る
        </Link>
      </div>
    </div>
  )
}
