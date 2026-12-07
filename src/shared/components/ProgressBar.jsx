import React from 'react'

export function ProgressBar({ pct = 0, label, showPct = true }) {
  const safePct = Math.min(100, Math.max(0, pct))
  return (
    <div>
      {(label || showPct) && (
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
          {label && <span className="card-sub" style={{ marginTop: 0 }}>{label}</span>}
          {showPct && <span className="big-num">{safePct}%</span>}
        </div>
      )}
      <div className="bar">
        <i style={{ width: `${safePct}%` }} />
      </div>
    </div>
  )
}

export function QuizProgressBar({ pct = 0 }) {
  const safePct = Math.min(100, Math.max(0, pct))
  return (
    <div style={{ margin: '.15rem 0 .65rem' }}>
      <div
        className="q-progress"
        role="progressbar"
        aria-label="アンケートの進み具合"
        aria-valuenow={safePct}
        aria-valuemin={0}
        aria-valuemax={100}
      >
        <i style={{ width: `${safePct}%` }} />
      </div>
    </div>
  )
}
