import React, { useEffect, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { useApp } from '../shared/context/AppContext'
import { QUIZ_FLOW_RANGE } from '../memberC/rules'
import { RecoveryCardModal } from '../shared/components/RecoveryCardModal'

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
    hasLegacyData,
    createCloudAccount,
    recoverCloudAccount,
    updateSettings,
    setTextSize,
    toast
  } = useApp()

  const initialRecover = searchParams.get('recover') || ''
  const [setupMode, setSetupMode] = useState(initialRecover ? 'recover' : 'create')
  const [nameInput, setNameInput] = useState(state.name || '')
  const [pinInput, setPinInput] = useState('')
  const [pinConfirmInput, setPinConfirmInput] = useState('')
  const [importLocalData, setImportLocalData] = useState(true)

  const [recoverCodeInput, setRecoverCodeInput] = useState(initialRecover)
  const [recoverPinInput, setRecoverPinInput] = useState('')

  const [submitting, setSubmitting] = useState(false)
  const [errorMsg, setErrorMsg] = useState('')

  const [createdRecoveryCode, setCreatedRecoveryCode] = useState('')
  const [pendingNextRoute, setPendingNextRoute] = useState('/survey')

  useEffect(() => {
    if (initialRecover) {
      setSetupMode('recover')
      setRecoverCodeInput(initialRecover)
    }
  }, [initialRecover])

  const handleCreate = async (nextRoute) => {
    if (submitting) return
    setErrorMsg('')
    const pin = pinInput.trim()
    if (!/^\d{4,6}$/.test(pin)) {
      setErrorMsg('暗証番号は4〜6桁の数字で入力してください。')
      return
    }
    if (pin !== pinConfirmInput.trim()) {
      setErrorMsg('確認用の暗証番号が一致していません。もう一度ご確認ください。')
      return
    }

    setSubmitting(true)
    try {
      const res = await createCloudAccount({
        pin,
        name: nameInput.trim(),
        textSize: state.textSize || '2',
        importLocalData: hasLegacyData ? importLocalData : false
      })
      setPendingNextRoute(nextRoute)
      setCreatedRecoveryCode(res.recoveryCode)
    } catch (err) {
      setErrorMsg(err?.message || 'クラウドノートの作成に失敗しました。')
    } finally {
      setSubmitting(false)
    }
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

  const handleCloseRecoveryCard = () => {
    setCreatedRecoveryCode('')
    navigate(pendingNextRoute, { replace: true })
  }

  // すでにクラウド接続済み（アカウント登録完了済み）の場合の画面
  if (hasOwnerSession && !createdRecoveryCode) {
    const saveNameAndContinue = (dest) => {
      updateSettings({
        name: nameInput.trim(),
        seenGuide: true
      })
      navigate(dest)
    }

    return (
      <div className="screen-anim">
        <div className="plain-head">
          <h2 className="plain-title">終活みちしるべへようこそ</h2>
          <p className="plain-lead">
            これからの毎日を安心して楽しむための準備ノートです。できることから一つずつ進められます。
          </p>
        </div>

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
              );
            })}
          </div>
        </section>

        <section className="card" style={{ marginTop: '1rem' }}>
          <h3 className="card-title">このアプリの流れ</h3>
          <ol className="stepnum" style={{ marginTop: '.5rem' }}>
            <li>
              <strong>簡単な質問に答える</strong>（{QUIZ_FLOW_RANGE.min}〜{QUIZ_FLOW_RANGE.max}問・わからない所は飛ばせます）
            </li>
            <li>
              <strong>いま必要な準備がわかる</strong>（優先して始めるものが決まります）
            </li>
            <li>
              <strong>クラウドに自動で安全に保存</strong>（ご家族へは許可した項目だけを共有できます）
            </li>
          </ol>
        </section>

        <section className="card" style={{ marginTop: '1rem' }}>
          <h3 className="card-title" style={{ fontSize: '1.02rem' }}>
            <label htmlFor="guide-name-input">お名前（書かなくても進めます）</label>
          </h3>
          <div style={{ marginTop: '.55rem' }}>
            <input
              id="guide-name-input"
              type="text"
              className="input"
              value={nameInput}
              onChange={(e) => setNameInput(e.target.value)}
              placeholder="例：ニックネームやお名前"
            />
          </div>
        </section>

        <div style={{ marginTop: '1.15rem', display: 'flex', flexDirection: 'column', gap: '.65rem' }}>
          <button
            type="button"
            className="btn btn-primary btn-block"
            onClick={() => saveNameAndContinue('/survey')}
          >
            質問からはじめる（おすすめ）
          </button>

          <button
            type="button"
            className="btn btn-ghost btn-block"
            onClick={() => saveNameAndContinue('/')}
          >
            質問を飛ばしてホームへ進む
          </button>
        </div>
      </div>
    )
  }

  // アカウント未接続（初回起動時）の画面：説明 ＋ アカウント登録/復元フォーム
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
            );
          })}
        </div>
      </section>

      {/* 3. アプリの使い方・流れの説明（初回未登録時にも表示するセクション） */}
      <section className="card" style={{ marginTop: '1rem' }}>
        <h3 className="card-title">このアプリの流れ</h3>
        <ol className="stepnum" style={{ marginTop: '.5rem' }}>
          <li>
            <strong>簡単な質問に答える</strong>（約3〜5分・わからない所は飛ばせます）
          </li>
          <li>
            <strong>いま必要な準備がわかる</strong>（優先して進めるものが自動で決まります）
          </li>
          <li>
            <strong>安心の自動クラウド保存</strong>（機種変更時も暗証番号だけで簡単に続きを開けます）
          </li>
        </ol>
      </section>

      {/* 4. 新規作成 / 引き継ぎ切替タブ */}
      <div
        className="segtabs"
        style={{ marginTop: '1rem' }}
        role="tablist"
        aria-label="クラウド利用方法の選択"
      >
        <button
          type="button"
          role="tab"
          aria-selected={setupMode === 'create'}
          className={`segtab ${setupMode === 'create' ? 'on' : ''}`}
          onClick={() => {
            setSetupMode('create')
            setErrorMsg('')
          }}
        >
          新しく始める
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={setupMode === 'recover'}
          className={`segtab ${setupMode === 'recover' ? 'on' : ''}`}
          onClick={() => {
            setSetupMode('recover')
            setErrorMsg('')
          }}
        >
          控えIDで続きを開く
        </button>
      </div>

      {/* 5. 新規アカウント作成フォーム */}
      {setupMode === 'create' ? (
        <section className="card">
          <h3 className="card-title">あなた専用のクラウドノートを作る</h3>
          <p className="card-sub">
            面倒なメールアドレスの登録は一切不要です。引き継ぎ用の「暗証番号（4〜6桁の数字）」だけ決めてお始めください。
          </p>

          {hasLegacyData && (
            <div className="notice notice-teal" style={{ marginTop: '.85rem' }}>
              <div className="n-body">
                <p className="n-title" style={{ fontSize: '.95rem' }}>
                  この端末に入力済みの記録が見つかりました
                </p>
                <label className="check-inline" style={{ marginTop: '.45rem' }}>
                  <input
                    type="checkbox"
                    checked={importLocalData}
                    onChange={(e) => setImportLocalData(e.target.checked)}
                  />
                  <span>これまでの記録・写真を引き継いでクラウドに保存する</span>
                </label>
              </div>
            </div>
          )}

          <div style={{ marginTop: '.85rem' }}>
            <label htmlFor="guide-name-input" className="card-sub" style={{ fontWeight: 700, display: 'block' }}>
              お名前・ニックネーム（任意）
            </label>
            <input
              id="guide-name-input"
              type="text"
              className="input"
              style={{ marginTop: '.3rem' }}
              value={nameInput}
              onChange={(e) => setNameInput(e.target.value)}
              placeholder="例：花子、たろう など"
            />
          </div>

          <div style={{ marginTop: '.85rem' }}>
            <label htmlFor="guide-pin-input" className="card-sub" style={{ fontWeight: 700, display: 'block' }}>
              暗証番号（4〜6桁の数字・必須）
            </label>
            <input
              id="guide-pin-input"
              type="password"
              inputMode="numeric"
              maxLength={6}
              className="input"
              style={{ marginTop: '.3rem' }}
              value={pinInput}
              onChange={(e) => setPinInput(e.target.value.replace(/\D/g, '').slice(0, 6))}
              placeholder="例：1234"
              autoComplete="new-password"
            />
          </div>

          <div style={{ marginTop: '.75rem' }}>
            <label htmlFor="guide-pin-confirm" className="card-sub" style={{ fontWeight: 700, display: 'block' }}>
              暗証番号の確認（もう一度同じ数字）
            </label>
            <input
              id="guide-pin-confirm"
              type="password"
              inputMode="numeric"
              maxLength={6}
              className="input"
              style={{ marginTop: '.3rem' }}
              value={pinConfirmInput}
              onChange={(e) => setPinConfirmInput(e.target.value.replace(/\D/g, '').slice(0, 6))}
              placeholder="確認のため同じ数字"
              autoComplete="new-password"
            />
          </div>

          {errorMsg && (
            <p role="alert" className="note" style={{ color: 'var(--rose)', fontWeight: 700, marginTop: '.65rem' }}>
              {errorMsg}
            </p>
          )}

          <div style={{ marginTop: '1.15rem', display: 'flex', flexDirection: 'column', gap: '.65rem' }}>
            <button
              type="button"
              className="btn btn-primary btn-block"
              disabled={submitting}
              onClick={() => handleCreate('/survey')}
            >
              {submitting ? 'ノートを作成中…' : 'ノートを作成して質問へ進む（おすすめ）'}
            </button>

            <button
              type="button"
              className="btn btn-ghost btn-block"
              disabled={submitting}
              onClick={() => handleCreate('/')}
            >
              質問を飛ばしてホームへ進む
            </button>
          </div>
        </section>
      ) : (
        /* 6. 既存アカウント復元フォーム */
        <section className="card">
          <h3 className="card-title">控えIDで続きを開く</h3>
          <p className="card-sub">
            以前お使いの「控えID（8文字）」と「暗証番号」を入力してください。
          </p>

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

            <button
              type="submit"
              className="btn btn-primary btn-block"
              style={{ marginTop: '1.15rem' }}
              disabled={submitting}
            >
              {submitting ? '読み込んでいます…' : 'ノートの続きを開く'}
            </button>
          </form>
        </section>
      )}

      {/* 作成完了時の控えカード表示モーダル */}
      <RecoveryCardModal
        isOpen={Boolean(createdRecoveryCode)}
        onClose={handleCloseRecoveryCard}
        mode="recovery"
        code={createdRecoveryCode}
        ownerName={nameInput.trim()}
        onToast={toast}
      />
    </div>
  )
}