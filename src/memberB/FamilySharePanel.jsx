import React, { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { useApp } from '../shared/context/AppContext'
import { AccessibleDialog } from '../shared/components/AccessibleDialog'
import { RecoveryCardModal } from '../shared/components/RecoveryCardModal'

const SCOPE_OPTIONS = [
  { key: 'wishes', label: 'やってみたいこと・ごほうび目標' },
  { key: 'memos', label: '希望・思い出帳（写真を含む）' },
  { key: 'items', label: '準備項目の進み具合' },
  { key: 'analysis', label: 'アンケートのおすすめ結果' },
  { key: 'talkLogs', label: '話し合いの記録' }
]

export function FamilySharePanel({ onShareStarted } = {}) {
  const {
    state,
    ownerSession,
    hasOwnerSession,
    cloudApiAvailable,
    shareSettings,
    saveShareSettings,
    startFamilyShare,
    toast
  } = useApp()

  const [passcodeInput, setPasscodeInput] = useState('')
  const [newPasscodeInput, setNewPasscodeInput] = useState('')
  const [saving, setSaving] = useState(false)
  const [errorMsg, setErrorMsg] = useState('')
  const [showInviteModal, setShowInviteModal] = useState(false)
  const [showRegenConfirm, setShowRegenConfirm] = useState(false)
  const [localScopes, setLocalScopes] = useState(shareSettings.sharedScopes)

  useEffect(() => {
    setLocalScopes(shareSettings.sharedScopes)
  }, [shareSettings.sharedScopes])

  const isSharingActive = Boolean(
    hasOwnerSession && shareSettings.shareEnabled && shareSettings.shareCode
  )

  const inviteUrl =
    typeof window !== 'undefined' && shareSettings.shareCode
      ? `${window.location.origin}${window.location.pathname}#/family-room?code=${encodeURIComponent(shareSettings.shareCode)}`
      : ''

  // STEP 1: 合言葉を入力して招待リンク作成（未アカウントなら自動作成＋公開）
  const handleStartStep1 = async (e) => {
    e.preventDefault()
    if (saving) return
    setErrorMsg('')
    const code = passcodeInput.trim()
    if (!/^\d{4,6}$/.test(code)) {
      setErrorMsg('4〜6桁の数字で入力してください。')
      return
    }
    setSaving(true)
    onShareStarted?.()
    try {
      await startFamilyShare({
        passcode: code,
        sharedScopes: localScopes
      })
      setPasscodeInput('')
      toast('招待リンクを作成しました')
    } catch (err) {
      setErrorMsg(err?.message || '共有の開始に失敗しました。')
    } finally {
      setSaving(false)
    }
  }

  // 一時停止中から前回の合言葉で再開
  const handleResumeShare = async () => {
    if (saving) return
    setErrorMsg('')
    setSaving(true)
    onShareStarted?.()
    try {
      await saveShareSettings({
        shareEnabled: true,
        sharedScopes: localScopes
      })
      toast('家族共有を再開しました')
    } catch (err) {
      setErrorMsg(err?.message || '再開に失敗しました。')
    } finally {
      setSaving(false)
    }
  }

  const handlePauseShare = async () => {
    if (saving) return
    setErrorMsg('')
    setSaving(true)
    try {
      await saveShareSettings({
        shareEnabled: false,
        sharedScopes: localScopes
      })
      toast('家族共有を一時停止しました')
    } catch (err) {
      setErrorMsg(err?.message || '一時停止に失敗しました。')
    } finally {
      setSaving(false)
    }
  }

  const handleToggleScope = async (key) => {
    const nextScopes = { ...localScopes, [key]: !localScopes[key] }
    setLocalScopes(nextScopes)
    setErrorMsg('')
    setSaving(true)
    try {
      await saveShareSettings({ sharedScopes: nextScopes })
      toast('見せる範囲を更新しました')
    } catch (err) {
      setLocalScopes(localScopes)
      setErrorMsg(err?.message || '更新に失敗しました。')
    } finally {
      setSaving(false)
    }
  }

  const handleUpdatePasscode = async (e) => {
    e.preventDefault()
    if (saving) return
    setErrorMsg('')
    const code = newPasscodeInput.trim()
    if (!/^\d{4,6}$/.test(code)) {
      setErrorMsg('合言葉は4〜6桁の数字で入力してください。')
      return
    }
    setSaving(true)
    try {
      await saveShareSettings({
        shareEnabled: true,
        sharedScopes: localScopes,
        passcode: code
      })
      setNewPasscodeInput('')
      toast('合言葉を更新しました')
    } catch (err) {
      setErrorMsg(err?.message || '合言葉の更新に失敗しました。')
    } finally {
      setSaving(false)
    }
  }

  const handleRegenerateCode = async () => {
    if (saving) return
    setSaving(true)
    setErrorMsg('')
    try {
      await saveShareSettings({ regenerateCode: true })
      setShowRegenConfirm(false)
      toast('新しい招待リンクを発行しました')
    } catch (err) {
      setErrorMsg(err?.message || '招待リンクの再発行に失敗しました。')
    } finally {
      setSaving(false)
    }
  }

  const buildInviteMessage = () => {
    const ownerLabel = state.name ? `${state.name}の` : ''
    return [
      `${ownerLabel}「終活みちしるべ」家族ルームへの招待です。`,
      '下のリンクから開いて、別でお伝えする合言葉（数字）を入力してください。',
      inviteUrl
    ].join('\n')
  }

  const handleShareInviteMessage = async () => {
    if (!inviteUrl) return
    const text = buildInviteMessage()
    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        await navigator.share({
          title: '終活みちしるべ 家族ルームのご案内',
          text
        })
        return
      } catch (err) {
        if (err?.name === 'AbortError') return
      }
    }
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text)
        toast('招待メッセージをコピーしました（LINEやメールに貼り付けて送れます）')
      } else {
        toast('QRコードボタンからリンクをご確認ください')
      }
    } catch {
      toast('QRコードボタンからリンクをご確認ください')
    }
  }

  const handleCopyInvite = async () => {
    if (!inviteUrl) return
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(inviteUrl)
        toast('招待リンクをコピーしました')
      } else {
        toast('QRコードボタンからリンクをご確認ください')
      }
    } catch {
      toast('QRコードボタンからリンクをご確認ください')
    }
  }

  return (
    <div>
      {/* 2ステップ表示バー */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: '1fr 1fr',
          gap: '.5rem',
          marginBottom: '.9rem'
        }}
        aria-label="家族共有の2ステップ"
      >
        <div
          style={{
            padding: '.55rem .7rem',
            borderRadius: 'var(--radius-s)',
            border: !isSharingActive ? '2px solid var(--brand)' : '1px solid var(--line)',
            background: !isSharingActive ? 'var(--brand-tint)' : 'var(--surface-2)',
            fontWeight: 800,
            fontSize: '.86rem',
            color: !isSharingActive ? 'var(--brand-deep)' : 'var(--muted)',
            textAlign: 'center'
          }}
        >
          {isSharingActive ? '✓ ' : ''}1. 合言葉を決める
        </div>
        <div
          style={{
            padding: '.55rem .7rem',
            borderRadius: 'var(--radius-s)',
            border: isSharingActive ? '2px solid var(--brand)' : '1px solid var(--line)',
            background: isSharingActive ? 'var(--brand-tint)' : 'var(--surface-2)',
            fontWeight: 800,
            fontSize: '.86rem',
            color: isSharingActive ? 'var(--brand-deep)' : 'var(--muted)',
            textAlign: 'center'
          }}
        >
          2. 家族に送る
        </div>
      </div>

      {/* STEP 1: 合言葉を決める */}
      {!isSharingActive ? (
        <section className="card">
          <div style={{ display: 'flex', alignItems: 'center', gap: '.5rem' }}>
            <span className="tag">STEP 1 / 2</span>
            <h3 className="card-title" style={{ margin: 0, fontSize: '1.08rem' }}>
              合言葉を決める
            </h3>
          </div>

          {cloudApiAvailable === false && (
            <div className="notice notice-amber" role="status" style={{ marginTop: '.75rem' }}>
              <div className="n-body">
                <p className="n-title">この公開環境では家族共有を利用できません</p>
                <p className="n-sub">
                  静的ホスティング環境のためクラウド同期・家族ルーム共有は非対応です。この端末内での記録・準備チェックは通常どおりご利用いただけます。
                </p>
              </div>
            </div>
          )}

          <form onSubmit={handleStartStep1} style={{ marginTop: '.85rem' }}>
            <label htmlFor="share-passcode-input" className="card-sub" style={{ fontWeight: 700, display: 'block', marginTop: 0 }}>
              4〜6桁の数字
            </label>
            <input
              id="share-passcode-input"
              type="password"
              inputMode="numeric"
              maxLength={6}
              className="input"
              style={{ marginTop: '.35rem' }}
              value={passcodeInput}
              onChange={(e) => setPasscodeInput(e.target.value.replace(/\D/g, '').slice(0, 6))}
              placeholder="例：1234"
              autoComplete="off"
            />

            {errorMsg && (
              <p role="alert" className="note" style={{ color: 'var(--rose)', fontWeight: 700, marginTop: '.55rem' }}>
                {errorMsg}
              </p>
            )}

            <button
              type="submit"
              className="btn btn-primary btn-block"
              style={{ marginTop: '.9rem', minHeight: '3.2rem', fontWeight: 800 }}
              disabled={saving || cloudApiAvailable === false || !/^\d{4,6}$/.test(passcodeInput.trim())}
            >
              {saving ? '作成しています…' : '招待リンクを作る'}
            </button>
          </form>

          {hasOwnerSession && shareSettings.hasPasscode && (
            <button
              type="button"
              className="btn btn-ghost btn-block btn-small"
              style={{ marginTop: '.6rem' }}
              disabled={saving}
              onClick={handleResumeShare}
            >
              前回の合言葉で共有を再開する
            </button>
          )}
        </section>
      ) : (
        /* STEP 2: 家族に送る */
        <>
          <section className="card" style={{ border: '2px solid var(--brand-tint-2)' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '.5rem', flexWrap: 'wrap' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '.5rem' }}>
                <span className="tag">STEP 2 / 2</span>
                <h3 className="card-title" style={{ margin: 0, fontSize: '1.08rem' }}>
                  家族に送る
                </h3>
              </div>
              <span className="st s-done">
                <span className="mk" aria-hidden="true">✓</span>
                共有中
              </span>
            </div>

            <div className="url-preview-box" style={{ marginTop: '.8rem' }}>
              <span className="smallcap">招待コード：{shareSettings.shareCode}</span>
              <p className="url-preview-text">{inviteUrl}</p>
            </div>

            <div style={{ marginTop: '.85rem', display: 'flex', flexDirection: 'column', gap: '.55rem' }}>
              <button
                type="button"
                className="btn btn-primary btn-block"
                style={{ minHeight: '3.15rem', fontWeight: 800 }}
                onClick={handleShareInviteMessage}
              >
                LINEやメールで招待を送る
              </button>
              <div className="btn-row">
                <button
                  type="button"
                  className="btn btn-sub btn-small"
                  style={{ flex: 1 }}
                  onClick={handleCopyInvite}
                >
                  リンクだけコピー
                </button>
                <button
                  type="button"
                  className="btn btn-sub btn-small"
                  style={{ flex: 1 }}
                  onClick={() => setShowInviteModal(true)}
                >
                  QRコードを表示
                </button>
              </div>
            </div>

            {/* 控えIDと暗証番号の明確な案内 */}
            <div
              style={{
                marginTop: '.9rem',
                padding: '.7rem .8rem',
                borderRadius: 'var(--radius-s)',
                background: 'var(--surface-2)',
                border: '1px solid var(--line)',
                fontSize: '.85rem',
                lineHeight: 1.6
              }}
            >
              {ownerSession?.recoveryCode && (
                <p style={{ margin: 0, fontWeight: 700, color: 'var(--ink)' }}>
                  ご本人の控えID：<strong>{ownerSession.recoveryCode}</strong>
                </p>
              )}
              <p className="note" style={{ marginTop: '.2rem' }}>
                ※ 最初に決めた合言葉は、ご本人の機種変更用「暗証番号」としても登録されます。ご家族用と別にしたい場合は
                <Link to="/settings" style={{ color: 'var(--brand-deep)', fontWeight: 700, marginLeft: '.25rem' }}>
                  基本設定から変更
                </Link>
                できます。
              </p>
            </div>

            {errorMsg && (
              <p role="alert" className="note" style={{ color: 'var(--rose)', fontWeight: 700, marginTop: '.55rem' }}>
                {errorMsg}
              </p>
            )}
          </section>

          {/* くわしい設定（折りたたみ） */}
          <details className="acc" style={{ marginTop: '1rem' }}>
            <summary>くわしい設定（見せる範囲・合言葉変更・停止）</summary>
            <div className="acc-body">
              <div className="scope-list">
                {SCOPE_OPTIONS.map((opt) => {
                  const checked = Boolean(localScopes[opt.key])
                  return (
                    <label key={opt.key} className={`scope-item ${checked ? 'on' : ''}`}>
                      <div className="scope-text">
                        <strong>{opt.label}</strong>
                      </div>
                      <input
                        type="checkbox"
                        className="scope-checkbox"
                        checked={checked}
                        disabled={saving}
                        onChange={() => handleToggleScope(opt.key)}
                      />
                    </label>
                  )
                })}
              </div>

              <form onSubmit={handleUpdatePasscode} style={{ marginTop: '1rem', paddingTop: '.85rem', borderTop: '1px solid var(--line)' }}>
                <label htmlFor="share-new-passcode" className="card-sub" style={{ fontWeight: 700, display: 'block', marginTop: 0 }}>
                  合言葉を変更（4〜6桁の数字）
                </label>
                <div style={{ display: 'flex', gap: '.5rem', marginTop: '.35rem', flexWrap: 'wrap' }}>
                  <input
                    id="share-new-passcode"
                    type="password"
                    inputMode="numeric"
                    maxLength={6}
                    className="input"
                    style={{ flex: '1 1 10rem' }}
                    value={newPasscodeInput}
                    onChange={(e) => setNewPasscodeInput(e.target.value.replace(/\D/g, '').slice(0, 6))}
                    placeholder="新しい数字"
                    autoComplete="off"
                  />
                  <button
                    type="submit"
                    className="btn btn-sub btn-small"
                    disabled={saving || !/^\d{4,6}$/.test(newPasscodeInput.trim())}
                  >
                    変更する
                  </button>
                </div>
              </form>

              <div style={{ marginTop: '1rem', paddingTop: '.85rem', borderTop: '1px solid var(--line)', display: 'flex', flexDirection: 'column', gap: '.5rem' }}>
                <button
                  type="button"
                  className="btn btn-ghost btn-block btn-small"
                  disabled={saving}
                  onClick={handlePauseShare}
                >
                  共有を一時停止する
                </button>
                <button
                  type="button"
                  className="btn btn-ghost btn-block btn-small"
                  style={{ color: 'var(--rose)' }}
                  disabled={saving}
                  onClick={() => setShowRegenConfirm(true)}
                >
                  招待リンクを作り直す
                </button>
              </div>
            </div>
          </details>
        </>
      )}

      <RecoveryCardModal
        isOpen={showInviteModal}
        onClose={() => setShowInviteModal(false)}
        mode="invite"
        code={shareSettings.shareCode || ''}
        ownerName={state.name}
        onToast={toast}
      />

      <AccessibleDialog
        isOpen={showRegenConfirm}
        onClose={() => setShowRegenConfirm(false)}
        title="招待リンクを作り直しますか？"
        description="新しい招待リンクを発行すると、以前のリンクは無効になります。"
      >
        <div className="btn-row" style={{ marginTop: '1.1rem' }}>
          <button
            type="button"
            className="btn btn-ghost"
            onClick={() => setShowRegenConfirm(false)}
          >
            キャンセル
          </button>
          <button
            type="button"
            className="btn btn-danger"
            disabled={saving}
            onClick={handleRegenerateCode}
          >
            新しく作り直す
          </button>
        </div>
      </AccessibleDialog>
    </div>
  )
}
