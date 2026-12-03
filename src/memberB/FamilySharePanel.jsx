import React, { useEffect, useState } from 'react'
import { useApp } from '../shared/context/AppContext'
import { AccessibleDialog } from '../shared/components/AccessibleDialog'
import { RecoveryCardModal } from '../shared/components/RecoveryCardModal'

const SCOPE_OPTIONS = [
  {
    key: 'wishes',
    label: 'やってみたいこと・ごほうび目標',
    desc: 'これから楽しみたい予定や目標をご家族と共有します'
  },
  {
    key: 'memos',
    label: '希望・思い出帳（写真を含む）',
    desc: '書き留めた思い出や添えた写真をご家族が見られます'
  },
  {
    key: 'items',
    label: '準備項目の進み具合',
    desc: '12項目の進捗（完了・準備中・未着手）と優先項目を見られます'
  },
  {
    key: 'analysis',
    label: 'アンケートのおすすめ結果',
    desc: 'おすすめの準備順位のみを共有します（個別の質問回答は公開されません）'
  },
  {
    key: 'talkLogs',
    label: '話し合いの記録',
    desc: '「決まったこと」「保留」などのメモをご家族と共有します'
  }
]

export function FamilySharePanel() {
  const { state, shareSettings, saveShareSettings, toast } = useApp()

  const [passcodeInput, setPasscodeInput] = useState('')
  const [saving, setSaving] = useState(false)
  const [errorMsg, setErrorMsg] = useState('')
  const [showInviteModal, setShowInviteModal] = useState(false)
  const [showRegenConfirm, setShowRegenConfirm] = useState(false)
  const [localScopes, setLocalScopes] = useState(shareSettings.sharedScopes)

  useEffect(() => {
    setLocalScopes(shareSettings.sharedScopes)
  }, [shareSettings.sharedScopes])

  const inviteUrl =
    typeof window !== 'undefined' && shareSettings.shareCode
      ? `${window.location.origin}${window.location.pathname}#/family-room?code=${encodeURIComponent(shareSettings.shareCode)}`
      : ''

  const handleToggleShare = async (nextEnabled) => {
    if (saving) return
    setErrorMsg('')
    if (nextEnabled && !shareSettings.hasPasscode && !/^\d{4,6}$/.test(passcodeInput.trim())) {
      setErrorMsg('家族ルームを公開するには、先に下の欄で4〜6桁の合言葉をご設定ください。')
      return
    }
    setSaving(true)
    try {
      await saveShareSettings({
        shareEnabled: nextEnabled,
        sharedScopes: localScopes,
        passcode: passcodeInput.trim() || undefined
      })
      if (passcodeInput.trim()) setPasscodeInput('')
      toast(nextEnabled ? '家族ルームを公開しました' : '家族ルームの公開を停止しました')
    } catch (err) {
      setErrorMsg(err?.message || '共有設定の保存に失敗しました。')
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
      toast('公開する範囲を更新しました')
    } catch (err) {
      setLocalScopes(localScopes)
      setErrorMsg(err?.message || '公開範囲の更新に失敗しました。')
    } finally {
      setSaving(false)
    }
  }

  const handleSavePasscode = async (e) => {
    e.preventDefault()
    if (saving) return
    setErrorMsg('')
    const code = passcodeInput.trim()
    if (!/^\d{4,6}$/.test(code)) {
      setErrorMsg('合言葉は4〜6桁の数字で入力してください。')
      return
    }
    setSaving(true)
    try {
      await saveShareSettings({
        shareEnabled: shareSettings.shareEnabled || true,
        sharedScopes: localScopes,
        passcode: code
      })
      setPasscodeInput('')
      toast('合言葉を設定し、家族ルームを有効にしました')
    } catch (err) {
      setErrorMsg(err?.message || '合言葉の保存に失敗しました。')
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
      toast('新しい招待リンクを発行しました（以前のリンクは無効になりました）')
    } catch (err) {
      setErrorMsg(err?.message || '招待リンクの再発行に失敗しました。')
    } finally {
      setSaving(false)
    }
  }

  const handleCopyInvite = async () => {
    if (!inviteUrl) return
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(inviteUrl)
        toast('家族ルームの招待リンクをコピーしました')
      } else {
        toast('お使いのブラウザでは自動コピーに対応していません。QR・詳細ボタンからご確認ください')
      }
    } catch {
      toast('コピーに失敗しました。QR・詳細ボタンからご確認ください')
    }
  }

  return (
    <div>
      {/* 公開ステータスとON/OFF */}
      <section className="card">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '.5rem', flexWrap: 'wrap' }}>
          <h3 className="card-title" style={{ fontSize: '1.04rem' }}>家族ルームの公開状態</h3>
          <span className={`st ${shareSettings.shareEnabled ? 's-done' : 's-notyet'}`}>
            <span className="mk" aria-hidden="true">{shareSettings.shareEnabled ? '✓' : '○'}</span>
            {shareSettings.shareEnabled ? '公開中' : '非公開（停止中）'}
          </span>
        </div>

        <p className="card-sub">
          招待リンクと合言葉を知っているご家族だけが、下で選んだ項目を閲覧したり相談カードを送ったりできます（ノート本体の書き換えはできません）。
        </p>

        <div className="btn-row" style={{ marginTop: '.85rem' }}>
          {shareSettings.shareEnabled ? (
            <button
              type="button"
              className="btn btn-ghost btn-block"
              disabled={saving}
              onClick={() => handleToggleShare(false)}
            >
              家族ルームを一時停止（非公開）にする
            </button>
          ) : (
            <button
              type="button"
              className="btn btn-primary btn-block"
              disabled={saving}
              onClick={() => handleToggleShare(true)}
            >
              家族ルームを公開する
            </button>
          )}
        </div>

        {/* 合言葉の設定 */}
        <form onSubmit={handleSavePasscode} style={{ marginTop: '.95rem', paddingTop: '.85rem', borderTop: '1px solid var(--line)' }}>
          <label htmlFor="share-passcode-input" className="card-sub" style={{ fontWeight: 700, display: 'block' }}>
            {shareSettings.hasPasscode
              ? '家族ルームの合言葉を変更する（設定済み）'
              : '家族ルームの合言葉を設定する（4〜6桁の数字・必須）'}
          </label>
          <div style={{ display: 'flex', gap: '.5rem', marginTop: '.35rem', flexWrap: 'wrap' }}>
            <input
              id="share-passcode-input"
              type="password"
              inputMode="numeric"
              maxLength={6}
              className="input"
              style={{ flex: '1 1 11rem' }}
              value={passcodeInput}
              onChange={(e) => setPasscodeInput(e.target.value.replace(/\D/g, '').slice(0, 6))}
              placeholder="例：2468（4〜6桁の数字）"
              autoComplete="off"
            />
            <button
              type="submit"
              className="btn btn-sub"
              disabled={saving || !/^\d{4,6}$/.test(passcodeInput.trim())}
            >
              {shareSettings.hasPasscode ? '合言葉を更新' : '設定して公開'}
            </button>
          </div>
        </form>

        {errorMsg && (
          <p role="alert" className="note" style={{ color: 'var(--rose)', fontWeight: 700 }}>
            {errorMsg}
          </p>
        )}
      </section>

      {/* 招待リンクとQR */}
      {shareSettings.shareCode && (
        <section className="card" style={{ marginTop: '1rem' }}>
          <h3 className="card-title" style={{ fontSize: '1.02rem' }}>ご家族への招待リンク・QR</h3>
          <p className="card-sub">
            LINEやメールで下のリンクを送るか、QRコードをご家族のスマホで読み取ってもらってください。
          </p>

          <div className="url-preview-box" style={{ marginTop: '.65rem' }}>
            <span className="smallcap">招待コード：{shareSettings.shareCode}</span>
            <p className="url-preview-text">{inviteUrl}</p>
          </div>

          <div className="btn-row" style={{ marginTop: '.8rem' }}>
            <button
              type="button"
              className="btn btn-primary btn-small"
              onClick={handleCopyInvite}
            >
              招待リンクをコピー
            </button>
            <button
              type="button"
              className="btn btn-sub btn-small"
              onClick={() => setShowInviteModal(true)}
            >
              QRコード・印刷シートを表示
            </button>
          </div>

          <div style={{ marginTop: '.65rem', textAlign: 'right' }}>
            <button
              type="button"
              className="btn btn-ghost btn-small"
              style={{ color: 'var(--rose)' }}
              disabled={saving}
              onClick={() => setShowRegenConfirm(true)}
            >
              招待リンクを作り直す（以前のリンクを無効化）
            </button>
          </div>
        </section>
      )}

      {/* 公開範囲の選択 */}
      <section className="card" style={{ marginTop: '1rem' }}>
        <h3 className="card-title" style={{ fontSize: '1.02rem' }}>ご家族に見せる範囲を選ぶ</h3>
        <p className="card-sub">
          ONにした項目だけが家族ルームに表示されます。いつでも変更できます。
        </p>

        <div className="scope-list" style={{ marginTop: '.75rem' }}>
          {SCOPE_OPTIONS.map((opt) => {
            const checked = Boolean(localScopes[opt.key])
            return (
              <label key={opt.key} className={`scope-item ${checked ? 'on' : ''}`}>
                <div className="scope-text">
                  <strong>{opt.label}</strong>
                  <span>{opt.desc}</span>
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
      </section>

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
        description="新しい招待リンクを発行すると、これまでに共有した古いリンクや入室済みのご家族の接続はすぐに無効になります。"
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
