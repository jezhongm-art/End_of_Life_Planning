import React, { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useApp } from '../shared/context/AppContext'
import { AccessibleDialog } from '../shared/components/AccessibleDialog'

/**
 * 生活状況アンケート 開始・再開案内画面
 */
export default function SurveyTopics() {
  const navigate = useNavigate()
  const { state, getQuizStatus, resetQuiz, previewPartialQuiz } = useApp()
  const [confirmResetOpen, setConfirmResetOpen] = useState(false)

  const quizStatus = getQuizStatus()

  const handleStartOrResume = () => {
    navigate('/survey/q')
  }

  const handleViewPartialResult = () => {
    if (previewPartialQuiz(state.quizAnswers)) navigate('/survey/result')
  }

  const handleConfirmReset = () => {
    if (resetQuiz()) {
      setConfirmResetOpen(false)
      navigate('/survey/q')
    }
  }

  const handleGoResult = () => {
    navigate('/survey/result')
  }

  return (
    <div className="screen-anim">
      {/* シンプルな導入 */}
      <div className="plain-head">
        <p className="plain-lead" style={{ marginTop: 0 }}>
          簡単な質問に答えると、いま必要な準備がわかります。
        </p>
      </div>

      {/* 回答状態に応じたアクションブロック */}
      {quizStatus.isCompleted ? (
        <section
          className="card"
          style={{
            marginTop: '1rem',
            background: 'var(--surface-2)',
            border: '2px solid var(--brand-tint-2)'
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '.5rem', flexWrap: 'wrap' }}>
            <span className="st s-done">
              <span className="mk" aria-hidden="true">✓</span>
              回答完了
            </span>
            <span style={{ fontSize: '.94rem', fontWeight: 800, color: 'var(--ink)' }}>
              アンケートのお答えが終わっています
            </span>
          </div>
          <p style={{ fontSize: '.88rem', color: 'var(--muted)', marginTop: '.45rem', lineHeight: 1.55 }}>
            前回の結果を見返すか、質問を見直してお答えを変えることができます。
          </p>

          <div className="btn-row" style={{ marginTop: '1rem' }}>
            <button
              type="button"
              className="btn btn-primary btn-block"
              onClick={handleGoResult}
            >
              結果を確認する
            </button>
          </div>
          <div className="btn-row" style={{ marginTop: '.6rem' }}>
            <button
              type="button"
              className="btn btn-sub"
              onClick={handleStartOrResume}
            >
              お答えを見直す
            </button>
            <button
              type="button"
              className="btn btn-ghost"
              onClick={() => setConfirmResetOpen(true)}
            >
              はじめからやり直す
            </button>
          </div>
        </section>
      ) : quizStatus.isInProgress ? (
        <section
          className="card"
          style={{
            marginTop: '1rem',
            background: 'var(--amber-tint)',
            border: '2px solid #e4cd97'
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '.5rem', flexWrap: 'wrap' }}>
            <span className="st s-doing">
              <span className="mk" aria-hidden="true">▶</span>
              回答途中
            </span>
            <span style={{ fontSize: '.94rem', fontWeight: 800, color: 'var(--ink)' }}>
              途中まで一時保存されています
            </span>
          </div>
          <p style={{ fontSize: '.88rem', color: 'var(--body)', marginTop: '.45rem', lineHeight: 1.55 }}>
            前回の続きの質問からすぐに再開できます。ここまでの答えで仮の結果を見ることもできます。
          </p>

          <div className="btn-row" style={{ marginTop: '1rem' }}>
            <button
              type="button"
              className="btn btn-primary btn-block"
              onClick={handleStartOrResume}
            >
              続きから答える
            </button>
          </div>
          <p className="note" id="survey-resume-preview-note" style={{ marginTop: '.6rem' }}>
            ここまでの回答によって、準備一覧の優先項目が変わることがあります。
          </p>
          <div className="btn-row" style={{ marginTop: '.6rem' }}>
            <button
              type="button"
              className="btn btn-ghost"
              onClick={handleViewPartialResult}
              aria-describedby="survey-resume-preview-note"
            >
              ここまでの結果を見る
            </button>
            <button
              type="button"
              className="btn btn-ghost"
              onClick={() => setConfirmResetOpen(true)}
            >
              はじめからやり直す
            </button>
          </div>
        </section>
      ) : (
        <div style={{ marginTop: '1.1rem' }}>
          <p className="plain-lead" style={{ marginBottom: '.75rem' }}>
            質問に一つずつ答えます。答えに迷ったときは「この質問を飛ばす」を選べます。
            途中で保存して、あとから続けることもできます。
          </p>
          <button
            type="button"
            className="btn btn-primary btn-block"
            style={{
              minHeight: '3.4rem',
              fontSize: '1.08rem',
              fontWeight: 800,
              boxShadow: '0 3px 10px rgba(11, 111, 95, 0.22)'
            }}
            onClick={handleStartOrResume}
          >
            アンケートを始める
          </button>

          <p className="note" style={{ marginTop: '.65rem' }}>
            回答は選ぶたびに保存されます。家族への共有は、設定で選んだ範囲に限られます。
          </p>
        </div>
      )}

      <AccessibleDialog
        isOpen={confirmResetOpen}
        onClose={() => setConfirmResetOpen(false)}
        title="アンケートを最初からやり直しますか？"
        description="これまでのアンケートのお答えを消して、最初の質問からやり直します。"
      >
        <div className="btn-row" style={{ marginTop: '1.2rem' }}>
          <button
            type="button"
            className="btn btn-ghost"
            onClick={() => setConfirmResetOpen(false)}
          >
            やめる
          </button>
          <button
            type="button"
            className="btn btn-danger"
            onClick={handleConfirmReset}
          >
            はじめからやり直す
          </button>
        </div>
      </AccessibleDialog>
    </div>
  )
}
