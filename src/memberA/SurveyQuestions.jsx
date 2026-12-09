import React, { useState, useEffect, useRef } from 'react'
import { useNavigate } from 'react-router-dom'
import { useApp } from '../shared/context/AppContext'
import { QUIZ_NODES } from '../memberC/questions'
import {
  computeQuizFlow,
  computeQuizProgress,
  resolveAnswerOption
} from '../memberC/rules'
import { QuizProgressBar } from '../shared/components/ProgressBar'
import { getQuizResumeIndex } from '../shared/utils/appLogic'
import { Icon } from '../shared/components/SvgIcons'

export default function SurveyQuestions() {
  const navigate = useNavigate()
  const { state, saveQuizProgress, previewPartialQuiz, finishQuiz, toast } = useApp()

  const [isSpeaking, setIsSpeaking] = useState(false)
  const [answers, setAnswers] = useState(() => ({ ...state.quizAnswers }))
  const flow = computeQuizFlow(answers)
  const [curIdx, setCurIdx] = useState(() => getQuizResumeIndex(state.quizAnswers, state.quizDone).resumeIndex)

  const questionHeadingRef = useRef(null)
  const nextButtonRef = useRef(null)
  const hasMountedRef = useRef(false)

  const curQId = flow[curIdx]
  const node = curQId ? QUIZ_NODES[curQId] : null
  const options = node && [
    ...node.opts.filter((opt) => !opt.skip),
    ...node.opts.filter((opt) => opt.skip)
  ]

  useEffect(() => {
    if ('speechSynthesis' in window) {
      window.speechSynthesis.cancel()
      setIsSpeaking(false)
    }
    if (!hasMountedRef.current) {
      hasMountedRef.current = true
      return
    }
    if (questionHeadingRef.current) {
      questionHeadingRef.current.focus()
    }
  }, [curQId])

  const handleToggleSpeak = () => {
    if (!('speechSynthesis' in window)) {
      toast('お使いのブラウザは音声読み上げに対応していません')
      return
    }

    if (isSpeaking) {
      window.speechSynthesis.cancel()
      setIsSpeaking(false)
      toast('読み上げを止めました')
      return
    }

    if (!node) return
    window.speechSynthesis.cancel()
    const optionsText = options.map((o) => o.t).join('。')
    const textToSpeak = `${node.label}についての質問です。${node.text}。選択肢は、${optionsText}、です。`
    const u = new SpeechSynthesisUtterance(textToSpeak)
    u.lang = 'ja-JP'
    u.rate = 0.9
    u.onend = () => setIsSpeaking(false)
    u.onerror = () => setIsSpeaking(false)
    setIsSpeaking(true)
    window.speechSynthesis.speak(u)
    toast('質問と選択肢を読み上げています')
  }

  useEffect(() => {
    return () => {
      if ('speechSynthesis' in window) {
        window.speechSynthesis.cancel()
      }
    }
  }, [])

  if (!node) {
    return (
      <div className="card text-center" style={{ marginTop: '2rem' }}>
        <p>質問が見つかりませんでした。</p>
        <button
          type="button"
          className="btn btn-primary"
          style={{ marginTop: '1rem' }}
          onClick={() => navigate('/survey')}
        >
          アンケート案内にもどる
        </button>
      </div>
    )
  }

  const selectedOptObj = resolveAnswerOption(curQId, answers[curQId])
  const selectedValue = selectedOptObj?.value
  const isLastQuestion = curIdx + 1 >= flow.length
  const progressInfo = computeQuizProgress(answers, flow)

  const handleSelectOption = (optValue) => {
    const mergedAnswers = { ...answers, [curQId]: optValue }
    setAnswers(mergedAnswers)
    saveQuizProgress(mergedAnswers)

    requestAnimationFrame(() => {
      const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches
      nextButtonRef.current?.scrollIntoView({
        behavior: reduceMotion ? 'instant' : 'smooth',
        block: 'center'
      })
    })
  }

  const executeAdvance = (targetAnswers, actionType) => {
    if (actionType === 'preview') {
      const saved = previewPartialQuiz(targetAnswers)
      if (saved) navigate('/survey/result')
      return saved
    }

    const nextFlow = computeQuizFlow(targetAnswers)
    const currentPos = nextFlow.indexOf(curQId)
    const nextIdx = currentPos >= 0 ? currentPos + 1 : curIdx + 1

    if (nextIdx < nextFlow.length) {
      if (!saveQuizProgress(targetAnswers)) return false
      setCurIdx(nextIdx)
      window.scrollTo(0, 0)
      return true
    }
    const saved = finishQuiz(targetAnswers)
    if (saved) navigate('/survey/result')
    return saved
  }

  const handleNext = () => {
    if (!selectedValue) {
      toast('上の選択肢からひとつお選びください')
      return
    }
    executeAdvance(answers, 'next')
  }

  const handlePreviewPartial = () => {
    executeAdvance(answers, 'preview')
  }

  const handlePrev = () => {
    if (curIdx > 0) {
      setCurIdx(curIdx - 1)
      window.scrollTo(0, 0)
    } else {
      navigate('/survey')
    }
  }

  const handlePauseAndSave = () => {
    if (saveQuizProgress(answers, '一時保存しました。あとから続きを答えられます')) {
      navigate('/survey')
    }
  }

  return (
    <div className="screen-anim">
      {/* 上部進捗ゲージのみ */}
      <QuizProgressBar pct={progressInfo.pct} />

      {/* 質問カード */}
      <section className="card survey-card">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '.5rem', flexWrap: 'wrap' }}>
          <span
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '.35rem',
              padding: '.18rem .6rem',
              borderRadius: '999px',
              background: 'var(--brand-tint)',
              fontSize: '.95rem',
              fontWeight: 700,
              color: 'var(--brand-deep)'
            }}
          >
            <span>分野：</span>
            <span>{node.label}</span>
          </span>
          <button
            type="button"
            className="btn btn-ghost btn-small"
            onClick={handleToggleSpeak}
            aria-pressed={isSpeaking}
          >
            <Icon name="speaker" />
            {isSpeaking ? '読み上げを止める' : '音声で聴く'}
          </button>
        </div>

        <h2
          ref={questionHeadingRef}
          tabIndex={-1}
          className="qbig screen-focus"
          style={{ marginTop: '.45rem' }}
        >
          {node.text}
        </h2>

        <p className="note" style={{ fontWeight: 700, marginTop: '.42rem', marginBottom: '.05rem' }}>
          ひとつお選びください
        </p>

        {/* 選択肢（valueベースで選択状態を管理） */}
        <div style={{ marginTop: '.2rem' }} role="group" aria-label={node.text}>
          {options.map((opt) => {
            const isSelected = selectedValue === opt.value
            return (
              <button
                key={opt.value}
                type="button"
                className={`opt ${isSelected ? 'on' : ''}`}
                aria-pressed={isSelected}
                onClick={() => handleSelectOption(opt.value)}
              >
                <span className="mk" aria-hidden="true">
                  {isSelected ? '✓' : ''}
                </span>
                <span className="opt-t">{opt.t}</span>
              </button>
            )
          })}
        </div>

        {/* 確認してから進む主ボタン */}
        <div style={{ marginTop: '.95rem' }}>
          <button
            ref={nextButtonRef}
            type="button"
            className="btn btn-primary btn-block"
            disabled={!selectedValue}
            onClick={handleNext}
          >
            {isLastQuestion ? '回答を完了して結果を見る' : '次の質問へ進む'}
          </button>
        </div>
      </section>

      {/* サブ操作ボタン */}
      <div className="btn-row" style={{ marginTop: '1rem' }}>
        <button
          type="button"
          className="btn btn-ghost"
          onClick={handlePrev}
        >
          {curIdx > 0 ? '前の質問にもどる' : 'アンケート案内にもどる'}
        </button>

        <button
          type="button"
          className="btn btn-sub"
          onClick={handlePauseAndSave}
        >
          保存して中断する
        </button>
      </div>

      {progressInfo.answeredCount > 0 && (
        <div style={{ textAlign: 'center', marginTop: '.75rem' }}>
          <p className="note" id="survey-preview-note">
            ここまでの回答によって、準備一覧の優先項目が変わることがあります。
          </p>
          <button
            type="button"
            className="btn btn-ghost btn-small"
            aria-describedby="survey-preview-note"
            onClick={handlePreviewPartial}
          >
            ここまでの結果を見る
          </button>
        </div>
      )}
    </div>
  )
}
