import React, { useEffect, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { useApp } from '../shared/context/AppContext'

const TEXT_SIZE_OPTIONS = [
  { id: '1', label: '標準' },
  { id: '2', label: '大きめ' },
  { id: '3', label: '特大' }
]

export default function Guide() {
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  const {
    state,
    hasOwnerSession,
    cloudApiAvailable,
    recoverCloudAccount,
    updateSettings,
    setTextSize
  } = useApp()

  const initialRecover = searchParams.get('recover') || ''
  const [showRecover, setShowRecover] = useState(Boolean(initialRecover))
  const [nameInput, setNameInput] = useState(state.name || '')

  const [recoverCodeInput, setRecoverCodeInput] = useState(initialRecover)
  const [recoverPinInput, setRecoverPinInput] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [errorMsg, setErrorMsg] = useState('')

  useEffect(() => {
    if (initialRecover) {
      setShowRecover(true)
      setRecoverCodeInput(initialRecover)
    }
  }, [initialRecover])

  const handleStartSurvey = (e) => {
    e.preventDefault()
    updateSettings({
      name: nameInput.trim(),
      seenGuide: true
    })
    navigate('/survey/q', { replace: !state.seenGuide })
  }

  const handleRecover = async (e) => {
    e.preventDefault()
    if (submitting) return
    setErrorMsg('')
    const code = recoverCodeInput.trim()
    const pin = recoverPinInput.trim()
    if (!code) {
      setErrorMsg('控えID（8文字）を入力してください。')
      return
    }
    if (!/^\d{4,6}$/.test(pin)) {
      setErrorMsg('暗証番号は4〜6桁の数字で入力してください。')
      return
    }

    setSubmitting(true)
    try {
      await recoverCloudAccount({ recoveryCode: code, pin })
      navigate('/', { replace: true })
    } catch (err) {
      setErrorMsg(err?.message || 'ノートの読み込みに失敗しました。')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="screen-anim">
      {/* 1. 導入ヘッダー */}
      <div className="plain-head">
        <h2 className="plain-title">終活みちしるべへようこそ</h2>
        <p className="plain-lead">
          これからの毎日を安心して楽しむための準備ノートです。できることから一つずつ無理なく進められます。
        </p>
      </div>

      {/* 2. 文字の大きさ設定 */}
      <section className="card" style={{ marginTop: '.5rem' }}>
        <h3 className="card-title" style={{ fontSize: '1.04rem' }}>
          文字の大きさ（いつでも変えられます）
        </h3>
        <div
          className="segtabs segtabs-3"
          style={{ marginTop: '.6rem', marginBottom: 0 }}
          role="group"
          aria-label="文字の大きさの選択"
        >
          {TEXT_SIZE_OPTIONS.map((opt) => {
            const isSelected = (state.textSize || '2') === opt.id
            return (
              <button
                key={opt.id}
                type="button"
                className={`segtab ${isSelected ? 'on' : ''}`}
                aria-pressed={isSelected}
                onClick={() => setTextSize(opt.id)}
              >
                {opt.label}
              </button>
            )
          })}
        </div>
      </section>

      {/* 3. アプリの流れ（既存のガイド） */}
      <section className="card" style={{ marginTop: '1rem' }}>
        <h3 className="card-title">このアプリの流れ</h3>
        <ol className="stepnum" style={{ marginTop: '.5rem' }}>
          <li>
            <strong>簡単な質問に答える</strong>（すでに整理済みの項目は自動で反映され、わからない所は飛ばせます）
          </li>
          <li>
            <strong>合間の「ごほうび」を決めながら1手順ずつ進める</strong>（無理なく楽しく続けられます）
          </li>
          <li>
            <strong>困ったときはいつでも相談できる</strong>（右下の相談ボタン・公的窓口・ご家族共有をいつでも使えます）
          </li>
        </ol>
      </section>

      {/* 4. お名前決め ＋ アンケートへ直行 */}
      {!showRecover ? (
        <form onSubmit={handleStartSurvey}>
          <section className="card" style={{ marginTop: '1rem' }}>
            <h3 className="card-title" style={{ fontSize: '1.02rem' }}>
              <label htmlFor="guide-name-input">お名前・ニックネーム（書かなくても進めます）</label>
            </h3>
            <div style={{ marginTop: '.55rem' }}>
              <input
                id="guide-name-input"
                type="text"
                className="input"
                maxLength={40}
                value={nameInput}
                onChange={(e) => setNameInput(e.target.value)}
                placeholder="例：花子、たろう など"
              />
            </div>
          </section>

          <div style={{ marginTop: '1.15rem', display: 'flex', flexDirection: 'column', gap: '.6rem' }}>
            {state.seenGuide ? (
              <>
                <button
                  type="button"
                  className="btn btn-primary btn-block"
                  style={{ minHeight: '3.3rem', fontSize: '1.06rem', fontWeight: 800 }}
                  onClick={() => {
                    updateSettings({ name: nameInput.trim(), seenGuide: true })
                    navigate('/')
                  }}
                >
                  ホームにもどる
                </button>
                <button
                  type="submit"
                  className="btn btn-sub btn-block"
                >
                  アンケートへ進む
                </button>
              </>
            ) : (
              <button
                type="submit"
                className="btn btn-primary btn-block"
                style={{ minHeight: '3.3rem', fontSize: '1.06rem', fontWeight: 800 }}
              >
                アンケートへ進む
              </button>
            )}
          </div>

          {!hasOwnerSession && cloudApiAvailable !== false && (
            <div style={{ textAlign: 'center', marginTop: '.9rem' }}>
              <button
                type="button"
                className="btn btn-ghost btn-small"
                onClick={() => {
                  setShowRecover(true)
                  setErrorMsg('')
                }}
              >
                以前お使いの方（控えIDで続きを開く）
              </button>
            </div>
          )}
        </form>
      ) : (
        /* 既存データの復元フォーム（控えIDリンクや切り替え時のみ表示） */
        <section className="card" style={{ marginTop: '1rem' }}>
          <h3 className="card-title">控えIDで続きを開く</h3>
          <p className="card-sub">
            以前お使いの「控えID（8文字）」と「暗証番号」を入力してください。
          </p>
          {cloudApiAvailable === false && (
            <p role="status" className="note" style={{ color: 'var(--rose)', fontWeight: 700, marginTop: '.55rem' }}>
              現在ご覧の静的公開ページではクラウド引き継ぎ機能をご利用いただけません。この端末内での記録は通常どおりご利用いただけます。
            </p>
          )}

          <form onSubmit={handleRecover} style={{ marginTop: '.85rem' }}>
            <div>
              <label htmlFor="recover-code-input" className="card-sub" style={{ fontWeight: 700, display: 'block' }}>
                控えID（英数字8文字）
              </label>
              <input
                id="recover-code-input"
                type="text"
                className="input"
                style={{ marginTop: '.3rem', textTransform: 'uppercase' }}
                value={recoverCodeInput}
                onChange={(e) => setRecoverCodeInput(e.target.value.trim().toUpperCase())}
                placeholder="例：ABC12345"
                maxLength={12}
              />
            </div>

            <div style={{ marginTop: '.75rem' }}>
              <label htmlFor="recover-pin-input" className="card-sub" style={{ fontWeight: 700, display: 'block' }}>
                暗証番号（4〜6桁の数字）
              </label>
              <input
                id="recover-pin-input"
                type="password"
                inputMode="numeric"
                maxLength={6}
                className="input"
                style={{ marginTop: '.3rem' }}
                value={recoverPinInput}
                onChange={(e) => setRecoverPinInput(e.target.value.replace(/\D/g, '').slice(0, 6))}
                placeholder="登録した暗証番号"
              />
            </div>

            {errorMsg && (
              <p role="alert" className="note" style={{ color: 'var(--rose)', fontWeight: 700, marginTop: '.65rem' }}>
                {errorMsg}
              </p>
            )}

            <div style={{ marginTop: '1.1rem', display: 'flex', flexDirection: 'column', gap: '.55rem' }}>
              <button
                type="submit"
                className="btn btn-primary btn-block"
                disabled={submitting || cloudApiAvailable === false}
              >
                {submitting ? '読み込んでいます…' : 'ノートの続きを開く'}
              </button>
              <button
                type="button"
                className="btn btn-ghost btn-block btn-small"
                onClick={() => {
                  setShowRecover(false)
                  setErrorMsg('')
                }}
              >
                新しく始める画面にもどる
              </button>
            </div>
          </form>
        </section>
      )}
    </div>
  )
}
