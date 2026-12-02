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
    cloudStatus,
    syncCloudNow,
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
    savedApiKey: apiKey
  })
  const guard = useUnsavedChangesGuard(isDirty)

  const handleSaveName = (e) => {
    e.preventDefault()
    updateSettings({ name: nameInput.trim() }, 'お名前を保存しました')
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

  const handleTestApiKey = async () => {
    const keyToTest = apiKeyInput.trim() || apiKey
    const shouldUseServerProxy = serverAiAvailable && !keyToTest
    if (!keyToTest && !shouldUseServerProxy) {
      setTestResult({ ok: false, message: '先にAPIキーをご入力ください。' })
      return
    }
    setTestingKey(true)
    setTestResult(null)
    try {
      await testGeminiConnection({ apiKey: keyToTest, useServerProxy: shouldUseServerProxy })
      setTestResult({
        ok: true,
        message: shouldUseServerProxy
          ? `サーバー連携でAI（${GEMINI_MODEL}）との接続に成功しました。このままご利用いただけます。`
          : `AI（${GEMINI_MODEL}）との接続に成功しました。このままご利用いただけます。`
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
      {/* クラウド保存・引き継ぎ控え */}
      <section className="card">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '.5rem', flexWrap: 'wrap' }}>
          <h3 className="card-title" style={{ fontSize: '1.04rem' }}>クラウド保存と引き継ぎ控え</h3>
          <span className={`st ${cloudStatus === 'synced' ? 's-done' : 's-doing'}`}>
            {cloudStatus === 'synced' ? '✓ 同期済み' : cloudStatus === 'saving' ? '保存中…' : 'クラウド接続中'}
          </span>
        </div>

        <p className="card-sub">
          あなたの控えID：<strong>{ownerSession?.recoveryCode || '---'}</strong>
        </p>

        <div className="btn-row" style={{ marginTop: '.75rem' }}>
          <button
            type="button"
            className="btn btn-primary btn-small"
            onClick={() => setShowRecoveryModal(true)}
          >
            控えカード・QRを表示／印刷
          </button>
          <button
            type="button"
            className="btn btn-sub btn-small"
            onClick={syncCloudNow}
          >
            今すぐクラウドと同期する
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
                クラウド上のデータは残したまま、この端末の接続だけを解除して別の控えIDで入り直せます。
              </p>
              <button
                type="button"
                className="btn btn-ghost btn-block btn-small"
                style={{ marginTop: '.5rem' }}
                onClick={() => setShowDisconnectConfirm(true)}
              >
                この端末の接続を解除する（クラウドは残ります）
              </button>
            </div>
          </div>
        </details>
      </section>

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
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '.5rem', flexWrap: 'wrap' }}>
          <h3 className="card-title" style={{ fontSize: '1.04rem' }}>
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
              onClick={handleTestApiKey}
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
                onTest={handleTestApiKey}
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
            onTest={handleTestApiKey}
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

      {/* 初回案内の見直し */}
      <section className="card" style={{ marginTop: '1rem' }}>
        <h3 className="card-title" style={{ fontSize: '1.04rem' }}>アプリの使い方</h3>
        <p className="card-sub">
          アプリの概要や3つの流れをもう一度確認できます。
        </p>
        <div style={{ marginTop: '.7rem' }}>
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
          クラウド上に保存されている進み具合・アンケートのお答え・思い出・相談カード・話し合い記録をすべて完全に消去します（元に戻せません）。
        </p>
        <div style={{ marginTop: '.7rem' }}>
          <button
            type="button"
            className="btn btn-danger btn-block"
            onClick={() => setShowResetConfirm(true)}
          >
            クラウドと端末のデータをすべて消去する
          </button>
        </div>
      </section>

      <RecoveryCardModal
        isOpen={showRecoveryModal}
        onClose={() => setShowRecoveryModal(false)}
        mode="recovery"
        code={ownerSession?.recoveryCode || ''}
        ownerName={state.name}
        onToast={toast}
      />

      <AccessibleDialog
        isOpen={showDisconnectConfirm}
        onClose={() => setShowDisconnectConfirm(false)}
        title="この端末の接続を解除しますか？"
        description="クラウド上のデータはそのまま残ります。あとから「控えID」と「暗証番号」を入力すると、いつでも続きを開けます。"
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
            接続を解除する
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
        title="クラウド上のデータも含めてすべて削除しますか？"
        description="この操作を行うと、クラウドおよび端末に保存されたすべての記録・写真・相談カードが完全に消去され、元に戻せなくなります。"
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
