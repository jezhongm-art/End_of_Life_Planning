import React, { useState, useEffect } from 'react'
import { Link } from 'react-router-dom'
import { useApp } from '../shared/context/AppContext'
import { getItemSurveyRecommendation, getOrderedItems } from '../memberC/rules'
import { StatusBadge } from './StatusBadge'
import { ProgressBar } from '../shared/components/ProgressBar'
import { Icon } from '../shared/components/SvgIcons'

const PAGE_SIZE = 3

export default function ItemList() {
  const { state, calcProgress } = useApp()
  const progress = calcProgress()
  const remainingCount = Math.max(0, progress.applicableCount - progress.doneCount)

  const [filter, setFilter] = useState('doing') // doing | done | na
  const [page, setPage] = useState(0)

  const filterTabs = [
    { id: 'doing', label: `これから（${remainingCount}）` },
    { id: 'done', label: `完了済み（${progress.doneCount}）` },
    ...(progress.naCount > 0 ? [{ id: 'na', label: `対象外（${progress.naCount}）` }] : [])
  ]

  useEffect(() => {
    if (filter === 'na' && progress.naCount === 0) {
      setFilter('doing')
    }
  }, [filter, progress.naCount])

  const orderedItems = getOrderedItems(state)
  const filteredItems = orderedItems.filter((item) => {
    const itemState = state.items[item.id]?.state || 'notyet'
    if (filter === 'done') return itemState === 'done'
    if (filter === 'na') return itemState === 'na'
    return itemState !== 'done' && itemState !== 'na'
  })

  const totalPages = Math.max(1, Math.ceil(filteredItems.length / PAGE_SIZE))
  const safePage = Math.min(page, totalPages - 1)
  const visibleItems = filteredItems.slice(safePage * PAGE_SIZE, (safePage + 1) * PAGE_SIZE)

  useEffect(() => {
    setPage(0)
  }, [filter])

  const handleTabKeyDown = (e, idx) => {
    if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
      e.preventDefault()
      const dir = e.key === 'ArrowRight' ? 1 : -1
      const next = filterTabs[(idx + dir + filterTabs.length) % filterTabs.length]
      setFilter(next.id)
      document.getElementById(`item-filter-tab-${next.id}`)?.focus()
    }
  }

  const progressLabel = progress.allNa
    ? 'すべての項目が対象外になっています'
    : progress.naCount > 0
      ? `対象${progress.applicableCount}項目のうち ${progress.doneCount}項目完了（対象外${progress.naCount}件）`
      : `全${progress.total}項目のうち ${progress.doneCount}項目完了`

  return (
    <div className="screen-anim">
      {/* シンプルな進み具合 */}
      <div className="plain-head">
        <ProgressBar pct={progress.pct} label={progressLabel} />
      </div>

      {/* フィルタータブ */}
      <div
        className={`segtabs ${filterTabs.length === 3 ? 'segtabs-3' : ''}`}
        style={{ marginTop: '.75rem' }}
        role="tablist"
        aria-label="準備項目の絞り込み"
      >
        {filterTabs.map((tab, idx) => {
          const isSelected = filter === tab.id
          return (
            <button
              key={tab.id}
              id={`item-filter-tab-${tab.id}`}
              type="button"
              role="tab"
              aria-selected={isSelected}
              tabIndex={isSelected ? 0 : -1}
              className={`segtab ${isSelected ? 'on' : ''}`}
              onClick={() => setFilter(tab.id)}
              onKeyDown={(e) => handleTabKeyDown(e, idx)}
            >
              {tab.label}
            </button>
          )
        })}
      </div>

      {/* 診断おすすめ順で3件ずつ表示（おすすめ印＋状態＋手順進捗） */}
      <div role="tabpanel" aria-labelledby={`item-filter-tab-${filter}`}>
        {visibleItems.length === 0 ? (
          <div className="empty">
            {filter === 'done'
              ? 'まだ完了した項目はありません。'
              : filter === 'na'
                ? '対象外に設定した項目はありません。'
                : '対象の準備項目がすべて完了しています。'}
          </div>
        ) : (
          visibleItems.map((item) => {
            const itemState = state.items[item.id]?.state || 'notyet'
            const doneSteps = (state.items[item.id]?.done || []).filter(Boolean).length
            const isPriority = state.priority === item.id
            const rec = getItemSurveyRecommendation(state, item.id)

            return (
              <Link
                key={item.id}
                to={`/items/detail?id=${item.id}`}
                className={`rowitem rowitem-compact ${isPriority && itemState !== 'done' && itemState !== 'na' ? 'priority' : ''}`}
              >
                <div className="r-main">
                  <span className="r-title">{item.title}</span>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '.45rem', flexWrap: 'wrap' }}>
                    <StatusBadge state={itemState} />
                    {itemState !== 'na' && (
                      <span style={{ fontSize: '.82rem', fontWeight: 700, color: 'var(--muted)' }}>
                        手順 {doneSteps}/{item.steps.length}
                      </span>
                    )}
                    {isPriority && itemState !== 'done' && itemState !== 'na' ? (
                      <span className="tag tag-brand">次にすること</span>
                    ) : rec && itemState !== 'done' && itemState !== 'na' ? (
                      <span className="tag tag-amber">おすすめ</span>
                    ) : null}
                  </div>
                </div>

                <Icon name="chev" stroke className="chev" />
              </Link>
            )
          })
        )}
      </div>

      {/* ページ送り */}
      {totalPages > 1 && (
        <div className="pager" aria-label="ページの切り替え">
          <button
            type="button"
            className="btn btn-ghost btn-small"
            disabled={safePage === 0}
            onClick={() => {
              setPage((p) => Math.max(0, p - 1))
              window.scrollTo(0, 0)
            }}
          >
            まえの項目
          </button>

          <span className="pager-info">
            {safePage + 1} / {totalPages}
          </span>

          <button
            type="button"
            className="btn btn-primary btn-small"
            disabled={safePage + 1 >= totalPages}
            onClick={() => {
              setPage((p) => Math.min(totalPages - 1, p + 1))
              window.scrollTo(0, 0)
            }}
          >
            つぎの項目
          </button>
        </div>
      )}

      {/* アンケートへのアクセス（未完了でも完了後でも開ける） */}
      <div style={{ marginTop: '1.15rem', textAlign: 'center' }}>
        <Link to="/survey" className={`btn ${state.quizDone ? 'btn-ghost btn-small' : 'btn-sub btn-block'}`}>
          {state.quizDone ? 'アンケート結果を見る・やり直す' : '迷ったら：質問でおすすめを探す'}
        </Link>
      </div>
    </div>
  )
}
