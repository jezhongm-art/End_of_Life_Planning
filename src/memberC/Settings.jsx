import React, { useState, useEffect, useRef } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useApp } from '../shared/context/AppContext'
import { AccessibleDialog } from '../shared/components/AccessibleDialog'
import { RecoveryCardModal } from '../shared/components/RecoveryCardModal'
import { UnsavedChangesDialog } from '../shared/components/UnsavedChangesDialog'
import { GEMINI_MODEL, testGeminiConnection } from '../shared/utils/geminiClient'
import { hasUnsavedSettingsChanges } from '../shared/utils/unsavedChanges'
import { useUnsavedChangesGuard } from '../shared/utils/useUnsavedChangesGuard'

const TEXT_SIZE_OPTIONS = [
  { id: '1', label: '標準（17px）' },
  { id: '2', label: '大きめ（19px）' },
  { id: '3', label: '特大（21.5px）' }
]

function PersonalApiKeyForm({
  apiKey,
  apiKeyInput,
  setApiKeyInput,
  showApiKey,
  setShowApiKey,
  testingKey,
  hasPersonalApiKey,
  onSave,
  onTest,
  onClear,
  isAdvanced = false
}) {
  return (
    <form onSubmit={onSave} style={{ marginTop: isAdvanced ? 0 : '.7rem' }}>
      {isAdvanced && (
        <label
          htmlFor="settings-apikey-input"
          className="card-sub"
          style={{ fontWeight: 700, display: 'block', marginBottom: '.4rem' }}
        >
          個人のGemini APIキー
        </label>
      )}

      <div style={{ display: 'flex', gap: '.5rem', alignItems: 'center' }}>
        <input
          id="settings-apikey-input"
          type={showApiKey ? 'text' : 'password'}
          className="input"
          style={{ flex: 1 }}
          value={apiKeyInput}
          onChange={(e) => setApiKeyInput(e.target.value)}
          placeholder="Google AI Studio の APIキーを入力"
          autoComplete="off"
        />
        <button
          type="button"
          className="btn btn-ghost btn-small"
          onClick={() => setShowApiKey((v) => !v)}
          aria-pressed={showApiKey}
        >
          {showApiKey ? '隠す' : '表示'}
        </button>
      </div>

      <div className="btn-row" style={{ marginTop: '.75rem' }}>
        <button type="submit" className="btn btn-primary">
          キーを保存する
        </button>
        <button
          type="button"
          className="btn btn-sub"
          disabled={testingKey || (!apiKeyInput.trim() && !apiKey)}
          onClick={onTest}
        >
          {testingKey ? '確認中…' : '接続を確かめる'}
        </button>
      </div>

      {hasPersonalApiKey && (
        <div style={{ marginTop: '.55rem' }}>
          <button
            type="button"
            className="btn btn-ghost btn-block btn-small"
            style={{ color: 'var(--rose)' }}
            onClick={onClear}
          >
            {isAdvanced ? '保存済みの個人キーを消去する' : '保存済みのキーを消去する'}
          </button>
        </div>
      )}
    </form>
  )
}

export default function Settings() {
  const navigate = useNavigate()
  const {
    state,
    ownerSession,
    hasOwnerSession,
    cloudApiAvailable,
    createCloudAccount,
    recoverCloudAccount,
    updateCloudPin,
    disconnectLocalDevice,
    apiKey,
    hasPersonalApiKey,
    serverAiAvailable,
    hasApiKey,
    saveApiKey,
    removeApiKey,
    updateSettings,
    setTextSize,
    loadSamplePreset,
    resetAllData,
    toast
  } = useApp()

  const [nameInput, setNameInput] = useState(state.name || '')
  const [apiKeyInput, setApiKeyInput] = useState(apiKey || '')
  const [showApiKey, setShowApiKey] = useState(false)
  const [testingKey, setTestingKey] = useState(false)
  const [testResult, setTestResult] = useState(null)

  const [showRecoveryModal, setShowRecoveryModal] = useState(false)
  const [currentPinInput, setCurrentPinInput] = useState('')
  const [newPinInput, setNewPinInput] = useState('')
  const [changingPin, setChangingPin] = useState(false)
  const [pinError, setPinError] = useState('')

  const [cloudSetupMode, setCloudSetupMode] = useState('create')
  const [setupPinInput, setSetupPinInput] = useState('')
  const [recoverCodeInput, setRecoverCodeInput] = useState('')
  const [recoverPinInput, setRecoverPinInput] = useState('')
  const [cloudActionBusy, setCloudActionBusy] = useState(false)
  const [cloudActionError, setCloudActionError] = useState('')
  const [createdRecoveryCode, setCreatedRecoveryCode] = useState('')

  const [showDisconnectConfirm, setShowDisconnectConfirm] = useState(false)
  const [showResetConfirm, setShowResetConfirm] = useState(false)
  const [showSampleConfirm, setShowSampleConfirm] = useState(false)
  const [resetting, setResetting] = useState(false)

  const resetCancelRef = useRef(null)
  const sampleCancelRef = useRef(null)

  useEffect(() => {
    setNameInput(state.name || '')
  }, [state.name])

  useEffect(() => {
    setApiKeyInput(apiKey || '')
  }, [apiKey])

  const isDirty = hasUnsavedSettingsChanges({
    nameInput,
    savedName: state.name,
    apiKeyInput,
    savedApiKey: apiKey,
    currentPinInput,
    newPinInput,
    setupPinInput,
    recoverCodeInput,
    recoverPinInput
  })
  const guard = useUnsavedChangesGuard(isDirty)

  const handleSaveName = (e) => {
    e.preventDefault()
    updateSettings({ name: nameInput.trim() }, 'お名前を保存しました')
  }

  const handleCreateBackup = async (e) => {
    e.preventDefault()
    if (cloudActionBusy) return
    setCloudActionError('')
    const pin = setupPinInput.trim()
    if (!/^\d{4,6}$/.test(pin)) {
      setCloudActionError('暗証番号は4〜6桁の数字で入力してください。')
      return
    }
    setCloudActionBusy(true)
    try {
      const res = await createCloudAccount({
        pin,
        name: state.name,
        textSize: state.textSize || '2',
        importLocalData: true
      })
      setSetupPinInput('')
      setCreatedRecoveryCode(res.recoveryCode)
      setShowRecoveryModal(true)
    } catch (err) {
      setCloudActionError(err?.message || '引き継ぎ設定の作成に失敗しました。')
    } finally {
      setCloudActionBusy(false)
    }
  }

  const handleRecoverBackup = async (e) => {
    e.preventDefault()
    if (cloudActionBusy) return
    setCloudActionError('')
    const code = recoverCodeInput.trim()
    const pin = recoverPinInput.trim()
    if (!code) {
      setCloudActionError('控えID（8文字）を入力してください。')
      return
    }
    if (!/^\d{4,6}$/.test(pin)) {
      setCloudActionError('暗証番号は4〜6桁の数字で入力してください。')
      return
    }
    setCloudActionBusy(true)
    try {
      await recoverCloudAccount({ recoveryCode: code, pin })
      setRecoverCodeInput('')
      setRecoverPinInput('')
    } catch (err) {
      setCloudActionError(err?.message || 'ノートの読み込みに失敗しました。')
    } finally {
      setCloudActionBusy(false)
    }
  }

  const handleChangePin = async (e) => {
    e.preventDefault()
    if (changingPin) return
    setPinError('')
    const cur = currentPinInput.trim()
    const next = newPinInput.trim()
    if (!/^\d{4,6}$/.test(cur) || !/^\d{4,6}$/.test(next)) {
      setPinError('暗証番号は4〜6桁の数字で入力してください。')
      return
    }
    setChangingPin(true)
    try {
      await updateCloudPin({ currentPin: cur, newPin: next })
      setCurrentPinInput('')
      setNewPinInput('')
    } catch (err) {
      setPinError(err?.message || '暗証番号の変更に失敗しました。')
    } finally {
      setChangingPin(false)
    }
  }

  const handleDisconnect = () => {
    guard.allowNextNavigation()
    disconnectLocalDevice()
    setShowDisconnectConfirm(false)
    navigate('/guide', { replace: true })
  }

  const handleSaveApiKey = (e) => {
    e.preventDefault()
    setTestResult(null)
    saveApiKey(apiKeyInput)
  }

  const runAiConnectionTest = async ({ useServer }) => {
    const keyToTest = useServer ? '' : (apiKeyInput.trim() || apiKey)
    if (!useServer && !keyToTest) {
      setTestResult({ ok: false, message: '先にAPIキーをご入力ください。' })
      return
    }
    setTestingKey(true)
    setTestResult(null)
    try {
      await testGeminiConnection({ apiKey: keyToTest, useServerProxy: useServer })
      setTestResult({
        ok: true,
        message: useServer
          ? `サーバー連携でAI（${GEMINI_MODEL}）との接続に成功しました。このままご利用いただけます。`
          : `個人のAPIキーでAI（${GEMINI_MODEL}）との接続に成功しました。このままご利用いただけます。`
      })
    } catch (err) {
      setTestResult({
        ok: false,
        message: err?.message || '接続を確かめられませんでした。'
      })
    } finally {
      setTestingKey(false)
    }
  }

  const handleTestServerAi = () => runAiConnectionTest({ useServer: true })
  const handleTestPersonalApiKey = () => runAiConnectionTest({ useServer: false })

  const handleClearApiKey = () => {
    setApiKeyInput('')
    setTestResult(null)
    removeApiKey()
  }

  const handleReset = async () => {
    if (resetting) return
    setResetting(true)
    const ok = await resetAllData()
    setResetting(false)
    if (ok) {
      guard.allowNextNavigation()
      setShowResetConfirm(false)
      navigate('/guide', { replace: true })
    }
  }

  const handleLoadSample = () => {
    loadSamplePreset()
    setShowSampleConfirm(false)
  }

  return (
    <div className="screen-anim">
      {/* 引き継ぎ用の控え */}
      {hasOwnerSession ? (
        <section className="card">
          <h3 className="card-title" style={{ fontSize: '1.04rem' }}>引き継ぎ用の控え（機種変更のとき）</h3>

          <p className="card-sub">
            あなたの控えID：<strong>{ownerSession?.recoveryCode || '---'}</strong>
          </p>

          <div style={{ marginTop: '.75rem' }}>
            <button
              type="button"
              className="btn btn-primary btn-block"
              onClick={() => setShowRecoveryModal(true)}
            >
              控えカード・QRを表示／印刷
            </button>
          </div>

          <details className="acc" style={{ marginTop: '.9rem' }}>
            <summary>暗証番号の変更・別ノートへの切り替え</summary>
            <div className="acc-body">
              <form onSubmit={handleChangePin}>
                <div>
                  <label htmlFor="pin-current-input" className="card-sub" style={{ fontWeight: 700, display: 'block' }}>
                    現在の暗証番号（4〜6桁）
                  </label>
                  <input
                    id="pin-current-input"
                    type="password"
                    inputMode="numeric"
                    maxLength={6}
                    className="input"
                    style={{ marginTop: '.25rem' }}
                    value={currentPinInput}
                    onChange={(e) => setCurrentPinInput(e.target.value.replace(/\D/g, '').slice(0, 6))}
                    placeholder="現在の数字"
                  />
                </div>
                <div style={{ marginTop: '.65rem' }}>
                  <label htmlFor="pin-new-input" className="card-sub" style={{ fontWeight: 700, display: 'block' }}>
                    新しい暗証番号（4〜6桁）
                  </label>
                  <input
                    id="pin-new-input"
                    type="password"
                    inputMode="numeric"
                    maxLength={6}
                    className="input"
                    style={{ marginTop: '.25rem' }}
                    value={newPinInput}
                    onChange={(e) => setNewPinInput(e.target.value.replace(/\D/g, '').slice(0, 6))}
                    placeholder="新しい4〜6桁の数字"
                  />
                </div>
                {pinError && (
                  <p role="alert" className="note" style={{ color: 'var(--rose)', fontWeight: 700 }}>
                    {pinError}
                  </p>
                )}
                <button
                  type="submit"
                  className="btn btn-primary btn-block btn-small"
                  style={{ marginTop: '.75rem' }}
                  disabled={changingPin}
                >
                  {changingPin ? '変更しています…' : '暗証番号を変更する'}
                </button>
              </form>

              <div style={{ marginTop: '1rem', paddingTop: '.85rem', borderTop: '1px solid var(--line)' }}>
                <p className="note" style={{ marginTop: 0 }}>
                  記録した内容は残したまま、この端末での利用を終えて別の控えIDで入り直せます。
                </p>
                <button
                  type="button"
                  className="btn btn-ghost btn-block btn-small"
                  style={{ marginTop: '.5rem' }}
                  onClick={() => setShowDisconnectConfirm(true)}
                >
                  この端末での利用を終える（記録は残ります）
                </button>
              </div>
            </div>
          </details>
        </section>
      ) : (
        <section className="card">
          <h3 className="card-title" style={{ fontSize: '1.04rem' }}>データの引き継ぎ・バックアップ（任意）</h3>
          <p className="card-sub">
            いまはこの端末に自動保存されています。機種変更や家族共有を使うときに引き継ぎ設定を作成できます。
          </p>

          {cloudApiAvailable === false && (
            <div className="notice notice-amber" role="status" style={{ marginTop: '.7rem' }}>
              <div className="n-body">
                <p className="n-title">この公開環境ではクラウド引き継ぎを利用できません</p>
                <p className="n-sub">
                  静的ホスティング環境のためクラウド保存・引き継ぎは非対応です。この端末内への自動保存は通常どおりご利用いただけます。
                </p>
              </div>
            </div>
          )}

          <div className="segtabs" style={{ marginTop: '.75rem' }} role="tablist" aria-label="引き継ぎメニュー">
            <button
              type="button"
              role="tab"
              aria-selected={cloudSetupMode === 'create'}
              className={`segtab ${cloudSetupMode === 'create' ? 'on' : ''}`}
              onClick={() => {
                setCloudSetupMode('create')
                setCloudActionError('')
              }}
            >
              新しく作る
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={cloudSetupMode === 'recover'}
              className={`segtab ${cloudSetupMode === 'recover' ? 'on' : ''}`}
              onClick={() => {
                setCloudSetupMode('recover')
                setCloudActionError('')
              }}
            >
              控えIDで開く
            </button>
          </div>

          {cloudSetupMode === 'create' ? (
            <form onSubmit={handleCreateBackup} style={{ marginTop: '.75rem' }}>
              <label htmlFor="settings-setup-pin" className="card-sub" style={{ fontWeight: 700, display: 'block' }}>
                暗証番号（4〜6桁の数字）
              </label>
              <input
                id="settings-setup-pin"
                type="password"
                inputMode="numeric"
                maxLength={6}
                className="input"
                style={{ marginTop: '.3rem' }}
                value={setupPinInput}
                onChange={(e) => setSetupPinInput(e.target.value.replace(/\D/g, '').slice(0, 6))}
                placeholder="例：1234"
                autoComplete="new-password"
              />
              {cloudActionError && (
                <p role="alert" className="note" style={{ color: 'var(--rose)', fontWeight: 700, marginTop: '.55rem' }}>
                  {cloudActionError}
                </p>
              )}
              <button
                type="submit"
                className="btn btn-primary btn-block"
                style={{ marginTop: '.8rem' }}
                disabled={cloudActionBusy || cloudApiAvailable === false || !/^\d{4,6}$/.test(setupPinInput.trim())}
              >
                {cloudActionBusy ? '作成しています…' : '引き継ぎ設定を作る'}
              </button>
            </form>
          ) : (
            <form onSubmit={handleRecoverBackup} style={{ marginTop: '.75rem' }}>
              <div>
                <label htmlFor="settings-recover-code" className="card-sub" style={{ fontWeight: 700, display: 'block' }}>
                  控えID（英数字8文字）
                </label>
                <input
                  id="settings-recover-code"
                  type="text"
                  className="input"
                  style={{ marginTop: '.3rem', textTransform: 'uppercase' }}
                  value={recoverCodeInput}
                  onChange={(e) => setRecoverCodeInput(e.target.value.trim().toUpperCase())}
                  placeholder="例：ABC12345"
                  maxLength={12}
                />
              </div>
              <div style={{ marginTop: '.65rem' }}>
                <label htmlFor="settings-recover-pin" className="card-sub" style={{ fontWeight: 700, display: 'block' }}>
                  暗証番号（4〜6桁の数字）
                </label>
                <input
                  id="settings-recover-pin"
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
              {cloudActionError && (
                <p role="alert" className="note" style={{ color: 'var(--rose)', fontWeight: 700, marginTop: '.55rem' }}>
                  {cloudActionError}
                </p>
              )}
              <button
                type="submit"
                className="btn btn-primary btn-block"
                style={{ marginTop: '.8rem' }}
                disabled={cloudActionBusy || cloudApiAvailable === false}
              >
                {cloudActionBusy ? '読み込んでいます…' : 'ノートの続きを開く'}
              </button>
            </form>
          )}
        </section>
      )}

      {/* お名前設定 */}
      <section className="card" style={{ marginTop: '1rem' }}>
        <h3 className="card-title" style={{ fontSize: '1.04rem' }}>
          <label htmlFor="settings-name-input">お名前</label>
        </h3>
        <p className="card-sub">ホーム画面や相談カードで表示されるお名前です。</p>

        <form onSubmit={handleSaveName} style={{ marginTop: '.6rem' }}>
          <input
            id="settings-name-input"
            type="text"
            className="input"
            maxLength={40}
            value={nameInput}
            onChange={(e) => setNameInput(e.target.value)}
            placeholder="例：ニックネームやお名前"
          />
          <button
            type="submit"
            className="btn btn-primary btn-block"
            style={{ marginTop: '.7rem' }}
          >
            お名前を保存する
          </button>
        </form>
      </section>

      {/* 文字サイズ変更 */}
      <section className="card" style={{ marginTop: '1rem' }}>
        <h3 className="card-title" style={{ fontSize: '1.04rem' }}>文字の大きさ</h3>
        <p className="card-sub">アプリ全体の文字の大きさを切り替えます。</p>

        <div
          className="segtabs segtabs-3"
          style={{ marginTop: '.7rem', marginBottom: 0 }}
          role="group"
          aria-label="文字の大きさの選択"
        >
          {TEXT_SIZE_OPTIONS.map((opt) => {
            const isSelected = state.textSize === opt.id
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

      {/* AI相談機能（Gemini） */}
      <section className="card" style={{ marginTop: '1rem' }}>
        <h3 className="card-title" style={{ fontSize: '1.04rem' }}>アプリの使い方・アンケート</h3>
        <p className="card-sub">
          アプリの流れや生活状況アンケートの結果をいつでも見直せます。
        </p>
        <div style={{ marginTop: '.7rem', display: 'flex', flexDirection: 'column', gap: '.55rem' }}>
          <Link to="/survey" className="btn btn-sub btn-block">
            生活状況アンケートを見直す
          </Link>
          <Link to="/guide" className="btn btn-ghost btn-block">
            使い方画面を見る
          </Link>
        </div>
      </section>

      {/* ご家族・管理用の詳しい設定（引き継ぎ・AI・お試し・消去） */}
      <details className="acc" style={{ marginTop: '1.25rem' }}>
        <summary>ご家族・管理用の詳しい設定（引き継ぎ・AI・消去）</summary>
        <div className="acc-body" style={{ paddingTop: '.85rem' }}>
          {/* 引き継ぎ用の控え */}
          {hasOwnerSession ? (
            <section className="card">
              <h3 className="card-title" style={{ fontSize: '1.04rem' }}>引き継ぎ用の控え</h3>

              <p className="card-sub">
                機種変更のときに使います。あなたの控えID：<strong>{ownerSession?.recoveryCode || '---'}</strong>
              </p>

              <div style={{ marginTop: '.75rem' }}>
                <button
                  type="button"
                  className="btn btn-primary btn-block"
                  onClick={() => setShowRecoveryModal(true)}
                >
                  控えカードを表示・印刷
                </button>
              </div>

              <details className="acc" style={{ marginTop: '.9rem' }}>
                <summary>暗証番号の変更・別ノートへの切り替え</summary>
                <div className="acc-body">
                  <form onSubmit={handleChangePin}>
                    <div>
                      <label htmlFor="pin-current-input" className="card-sub" style={{ fontWeight: 700, display: 'block' }}>
                        現在の暗証番号（4〜6桁）
                      </label>
                      <input
                        id="pin-current-input"
                        type="password"
                        inputMode="numeric"
                        maxLength={6}
                        className="input"
                        style={{ marginTop: '.25rem' }}
                        value={currentPinInput}
                        onChange={(e) => setCurrentPinInput(e.target.value.replace(/\D/g, '').slice(0, 6))}
                        placeholder="現在の数字"
                      />
                    </div>
                    <div style={{ marginTop: '.65rem' }}>
                      <label htmlFor="pin-new-input" className="card-sub" style={{ fontWeight: 700, display: 'block' }}>
                        新しい暗証番号（4〜6桁）
                      </label>
                      <input
                        id="pin-new-input"
                        type="password"
                        inputMode="numeric"
                        maxLength={6}
                        className="input"
                        style={{ marginTop: '.25rem' }}
                        value={newPinInput}
                        onChange={(e) => setNewPinInput(e.target.value.replace(/\D/g, '').slice(0, 6))}
                        placeholder="新しい4〜6桁の数字"
                      />
                    </div>
                    {pinError && (
                      <p role="alert" className="note" style={{ color: 'var(--rose)', fontWeight: 700 }}>
                        {pinError}
                      </p>
                    )}
                    <button
                      type="submit"
                      className="btn btn-primary btn-block btn-small"
                      style={{ marginTop: '.75rem' }}
                      disabled={changingPin}
                    >
                      {changingPin ? '変更しています…' : '暗証番号を変更する'}
                    </button>
                  </form>

                  <div style={{ marginTop: '1rem', paddingTop: '.85rem', borderTop: '1px solid var(--line)' }}>
                    <p className="note" style={{ marginTop: 0 }}>
                      記録した内容は残したまま、この端末での利用を終えて別の控えIDで入り直せます。
                    </p>
                    <button
                      type="button"
                      className="btn btn-ghost btn-block btn-small"
                      style={{ marginTop: '.5rem' }}
                      onClick={() => setShowDisconnectConfirm(true)}
                    >
                      この端末での利用を終える（記録は残ります）
                    </button>
                  </div>
                </div>
              </details>
            </section>
          ) : (
            <section className="card">
              <h3 className="card-title" style={{ fontSize: '1.04rem' }}>データの引き継ぎ・バックアップ</h3>
              <p className="card-sub">
                いまはこの端末に自動保存されています。機種変更や家族共有を使うときに引き継ぎ設定を作成できます。
              </p>

              {cloudApiAvailable === false && (
                <div className="notice notice-amber" role="status" style={{ marginTop: '.7rem' }}>
                  <div className="n-body">
                    <p className="n-title">この公開環境ではクラウド引き継ぎを利用できません</p>
                    <p className="n-sub">
                      静的ホスティング環境のためクラウド保存・引き継ぎは非対応です。この端末内への自動保存は通常どおりご利用いただけます。
                    </p>
                  </div>
                </div>
              )}

              <div className="segtabs" style={{ marginTop: '.75rem' }} role="tablist" aria-label="引き継ぎメニュー">
                <button
                  type="button"
                  role="tab"
                  aria-selected={cloudSetupMode === 'create'}
                  className={`segtab ${cloudSetupMode === 'create' ? 'on' : ''}`}
                  onClick={() => {
                    setCloudSetupMode('create')
                    setCloudActionError('')
                  }}
                >
                  新しく作る
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={cloudSetupMode === 'recover'}
                  className={`segtab ${cloudSetupMode === 'recover' ? 'on' : ''}`}
                  onClick={() => {
                    setCloudSetupMode('recover')
                    setCloudActionError('')
                  }}
                >
                  控えIDで開く
                </button>
              </div>

              {cloudSetupMode === 'create' ? (
                <form onSubmit={handleCreateBackup} style={{ marginTop: '.75rem' }}>
                  <label htmlFor="settings-setup-pin" className="card-sub" style={{ fontWeight: 700, display: 'block' }}>
                    暗証番号（4〜6桁の数字）
                  </label>
                  <input
                    id="settings-setup-pin"
                    type="password"
                    inputMode="numeric"
                    maxLength={6}
                    className="input"
                    style={{ marginTop: '.3rem' }}
                    value={setupPinInput}
                    onChange={(e) => setSetupPinInput(e.target.value.replace(/\D/g, '').slice(0, 6))}
                    placeholder="例：1234"
                    autoComplete="new-password"
                  />
                  {cloudActionError && (
                    <p role="alert" className="note" style={{ color: 'var(--rose)', fontWeight: 700, marginTop: '.55rem' }}>
                      {cloudActionError}
                    </p>
                  )}
                  <button
                    type="submit"
                    className="btn btn-primary btn-block"
                    style={{ marginTop: '.8rem' }}
                    disabled={cloudActionBusy || cloudApiAvailable === false || !/^\d{4,6}$/.test(setupPinInput.trim())}
                  >
                    {cloudActionBusy ? '作成しています…' : '引き継ぎ設定を作る'}
                  </button>
                </form>
              ) : (
                <form onSubmit={handleRecoverBackup} style={{ marginTop: '.75rem' }}>
                  <div>
                    <label htmlFor="settings-recover-code" className="card-sub" style={{ fontWeight: 700, display: 'block' }}>
                      控えID（英数字8文字）
                    </label>
                    <input
                      id="settings-recover-code"
                      type="text"
                      className="input"
                      style={{ marginTop: '.3rem', textTransform: 'uppercase' }}
                      value={recoverCodeInput}
                      onChange={(e) => setRecoverCodeInput(e.target.value.trim().toUpperCase())}
                      placeholder="例：ABC12345"
                      maxLength={12}
                    />
                  </div>
                  <div style={{ marginTop: '.65rem' }}>
                    <label htmlFor="settings-recover-pin" className="card-sub" style={{ fontWeight: 700, display: 'block' }}>
                      暗証番号（4〜6桁の数字）
                    </label>
                    <input
                      id="settings-recover-pin"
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
                  {cloudActionError && (
                    <p role="alert" className="note" style={{ color: 'var(--rose)', fontWeight: 700, marginTop: '.55rem' }}>
                      {cloudActionError}
                    </p>
                  )}
                  <button
                    type="submit"
                    className="btn btn-primary btn-block"
                    style={{ marginTop: '.8rem' }}
                    disabled={cloudActionBusy || cloudApiAvailable === false}
                  >
                    {cloudActionBusy ? '読み込んでいます…' : 'ノートの続きを開く'}
                  </button>
                </form>
              )}
            </section>
          )}

          {/* AI相談機能 */}
          <section className="card" style={{ marginTop: '1rem' }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '.5rem', flexWrap: 'wrap' }}>
              <h3 className="card-title" style={{ fontSize: '1.04rem' }}>
                {serverAiAvailable ? (
                  'AI相談機能'
                ) : (
                  <label htmlFor="settings-apikey-input">AI相談機能のキー設定</label>
                )}
              </h3>
              <span className={`st ${hasApiKey ? 's-done' : 's-notyet'}`}>
                <span className="mk" aria-hidden="true">{hasApiKey ? '✓' : '○'}</span>
                {serverAiAvailable && !hasPersonalApiKey
                  ? '設定不要・利用可'
                  : hasApiKey
                    ? '設定済み'
                    : '未設定'}
              </span>
            </div>

            <p className="card-sub">
              {serverAiAvailable ? (
                <>
                  右下の<span className="keep">「困ったら聞く」</span>や文章の整え機能を、そのまま安全にご利用いただけます（追加設定は不要です）。
                </>
              ) : (
                <>
                  右下の<span className="keep">「困ったら聞く」</span>や文章の整え機能を使うためのキーを設定します。
                </>
              )}
            </p>

            {serverAiAvailable && (
              <div style={{ marginTop: '.75rem' }}>
                <button
                  type="button"
                  className="btn btn-sub btn-block"
                  disabled={testingKey}
                  onClick={handleTestServerAi}
                >
                  {testingKey ? '確認中…' : 'AIの接続を確かめる'}
                </button>
              </div>
            )}

            {serverAiAvailable ? (
              'AI相談機能（Gemini）'
            ) : (
              <label htmlFor="settings-apikey-input">AI相談機能（Gemini）のキー設定</label>
            )}
          </h3>
          <span className={`st ${hasApiKey ? 's-done' : 's-notyet'}`}>
            <span className="mk" aria-hidden="true">{hasApiKey ? '✓' : '○'}</span>
            {serverAiAvailable && !hasPersonalApiKey
              ? '設定不要・利用可'
              : hasApiKey
                ? '設定済み'
                : '未設定'}
          </span>
        </div>

        <p className="card-sub">
          {serverAiAvailable
            ? `右下の「困ったら聞く」や文章の整え機能を、そのまま安全にご利用いただけます（キーの入力は不要です／モデル：${GEMINI_MODEL}）。`
            : `右下の「困ったら聞く」や文章の整え機能を使うためのキー（モデル：${GEMINI_MODEL}）を設定します。`}
        </p>

        {serverAiAvailable && (
          <div style={{ marginTop: '.75rem' }}>
            <button
              type="button"
              className="btn btn-sub btn-block"
              disabled={testingKey}
              onClick={handleTestServerAi}
            >
              {testingKey ? '確認中…' : 'AIの接続を確かめる'}
            </button>
          </div>
        )}

        {serverAiAvailable ? (
          <details className="acc" style={{ marginTop: '.85rem' }}>
            <summary>ご自身のAPIキーを使いたい場合（通常は不要です）</summary>
            <div className="acc-body">
              <PersonalApiKeyForm
                apiKey={apiKey}
                apiKeyInput={apiKeyInput}
                setApiKeyInput={setApiKeyInput}
                showApiKey={showApiKey}
                setShowApiKey={setShowApiKey}
                testingKey={testingKey}
                hasPersonalApiKey={hasPersonalApiKey}
                onSave={handleSaveApiKey}
                onTest={handleTestPersonalApiKey}
                onClear={handleClearApiKey}
                isAdvanced
              />
            </div>
          </details>
        ) : (
          <PersonalApiKeyForm
            apiKey={apiKey}
            apiKeyInput={apiKeyInput}
            setApiKeyInput={setApiKeyInput}
            showApiKey={showApiKey}
            setShowApiKey={setShowApiKey}
            testingKey={testingKey}
            hasPersonalApiKey={hasPersonalApiKey}
            onSave={handleSaveApiKey}
            onTest={handleTestPersonalApiKey}
            onClear={handleClearApiKey}
          />
        )}

        {testResult && (
          <p
            role="status"
            style={{
              marginTop: '.7rem',
              padding: '.6rem .8rem',
              borderRadius: 'var(--radius-s)',
              background: testResult.ok ? 'var(--brand-tint)' : 'var(--rose-tint)',
              color: testResult.ok ? 'var(--brand-deep)' : 'var(--rose)',
              fontSize: '.88rem',
              fontWeight: 700
            }}
          >
            {testResult.message}
          </p>
        )}

        <p className="note" style={{ fontSize: '.82rem', marginTop: '.7rem' }}>
          {serverAiAvailable
            ? '※ 質問内容はお答えの作成にのみ使用され、第三者が閲覧できる形で保存されることはありません。'
            : '※ キーはこの端末のブラウザ内だけに保存され、GoogleのGemini API以外には送信されません。'}
        </p>
      </section>

      {/* 入力例（お試しデータ）体験 */}
      <section className="card" style={{ marginTop: '1rem' }}>
        <h3 className="card-title" style={{ fontSize: '1.04rem' }}>入力例（お試しデータ）を試す</h3>
        <p className="card-sub">
          最初の状態ではご家族のお名前や会話記録は空になっています。記入例や進み具合のイメージを見たいときだけ、入力例を読み込めます。
        </p>
        <div style={{ marginTop: '.7rem' }}>
          <button
            type="button"
            className="btn btn-sub btn-block"
            onClick={() => setShowSampleConfirm(true)}
          >
            入力例（お試しデータ）を読み込む
          </button>
        </div>
      </section>

      {/* 初回案内の見直し・アンケート */}
      <section className="card" style={{ marginTop: '1rem' }}>
        <h3 className="card-title" style={{ fontSize: '1.04rem' }}>アプリの使い方・アンケート</h3>
        <p className="card-sub">
          アプリの流れや生活状況アンケートの結果をいつでも見直せます。
        </p>
        <div style={{ marginTop: '.7rem', display: 'flex', flexDirection: 'column', gap: '.55rem' }}>
          <Link to="/survey" className="btn btn-sub btn-block">
            生活状況アンケートを見る・やり直す
          </Link>
          <Link to="/guide" className="btn btn-ghost btn-block">
            使い方画面を見る
          </Link>
        </div>
      </section>

      {/* データ削除 */}
      <section className="card" style={{ marginTop: '1rem', borderColor: 'var(--rose)' }}>
        <h3 className="card-title" style={{ color: 'var(--rose)', fontSize: '1.04rem' }}>
          データの完全消去
        </h3>
        <p className="card-sub">
          保存されている進み具合・アンケートのお答え・思い出・相談カード・話し合い記録をすべて完全に消去します（元に戻せません）。
        </p>
        <div style={{ marginTop: '.7rem' }}>
          <button
            type="button"
            className="btn btn-danger btn-block"
            onClick={() => setShowResetConfirm(true)}
          >
            保存データをすべて消去する
          </button>
        </div>
      </section>

      <RecoveryCardModal
        isOpen={showRecoveryModal}
        onClose={() => {
          setShowRecoveryModal(false)
          setCreatedRecoveryCode('')
        }}
        mode="recovery"
        code={createdRecoveryCode || ownerSession?.recoveryCode || ''}
        ownerName={state.name}
        onToast={toast}
      />

      <AccessibleDialog
        isOpen={showDisconnectConfirm}
        onClose={() => setShowDisconnectConfirm(false)}
        title="この端末での利用を終えますか？"
        description="記録した内容はそのまま残ります。あとから「控えID」と「暗証番号」を入力すると、いつでも続きを開けます。"
      >
        <div className="btn-row" style={{ marginTop: '1.2rem' }}>
          <button
            type="button"
            className="btn btn-ghost"
            onClick={() => setShowDisconnectConfirm(false)}
          >
            キャンセル
          </button>
          <button
            type="button"
            className="btn btn-primary"
            onClick={handleDisconnect}
          >
            利用を終える
          </button>
        </div>
      </AccessibleDialog>

      {/* 入力例読み込み確認ダイアログ */}
      <AccessibleDialog
        isOpen={showSampleConfirm}
        onClose={() => setShowSampleConfirm(false)}
        title="入力例（お試しデータ）を読み込みますか？"
        description="いまの進み具合や記録が、記入例（お試しデータ）に置き換わります。"
        initialFocusRef={sampleCancelRef}
      >
        <div className="btn-row" style={{ marginTop: '1.2rem' }}>
          <button
            ref={sampleCancelRef}
            type="button"
            className="btn btn-ghost"
            onClick={() => setShowSampleConfirm(false)}
          >
            キャンセル
          </button>
          <button
            type="button"
            className="btn btn-primary"
            onClick={handleLoadSample}
          >
            読み込む
          </button>
        </div>
      </AccessibleDialog>

      {/* 全削除確認ダイアログ */}
      <AccessibleDialog
        isOpen={showResetConfirm}
        onClose={() => setShowResetConfirm(false)}
        title="すべてのデータを削除しますか？"
        description="この操作を行うと、保存されているすべての記録・写真・相談カードが完全に消去され、元に戻せなくなります。"
        initialFocusRef={resetCancelRef}
      >
        <div className="btn-row" style={{ marginTop: '1.2rem' }}>
          <button
            ref={resetCancelRef}
            type="button"
            className="btn btn-ghost"
            onClick={() => setShowResetConfirm(false)}
          >
            キャンセル
          </button>
          <button
            type="button"
            className="btn btn-danger"
            disabled={resetting}
            onClick={handleReset}
          >
            {resetting ? '削除しています…' : 'すべて消去する'}
          </button>
        </div>
      </AccessibleDialog>

      <UnsavedChangesDialog {...guard.dialogProps} />
    </div>
  )
}
