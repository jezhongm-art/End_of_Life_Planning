import React, { useEffect, useState } from 'react'
import { AccessibleDialog } from './AccessibleDialog'
import { generateQrDataUrl } from '../utils/qrCodeSvg'

export function RecoveryCardModal({
  isOpen,
  onClose,
  mode = 'recovery', // 'recovery' | 'invite'
  code = '',
  ownerName = '',
  onToast
}) {
  const [qrDataUrl, setQrDataUrl] = useState('')

  const isInvite = mode === 'invite'
  const baseUrl =
    typeof window !== 'undefined'
      ? `${window.location.origin}${window.location.pathname}`
      : ''
  const targetUrl = !code
    ? ''
    : isInvite
      ? `${baseUrl}#/family-room?code=${encodeURIComponent(code)}`
      : `${baseUrl}#/guide?recover=${encodeURIComponent(code)}`

  useEffect(() => {
    let active = true
    if (!isOpen || !targetUrl) {
      setQrDataUrl('')
      return undefined
    }
    generateQrDataUrl(targetUrl, { width: 200 })
      .then((dataUrl) => {
        if (active) setQrDataUrl(dataUrl)
      })
      .catch(() => {
        if (active) setQrDataUrl('')
      })
    return () => {
      active = false
    }
  }, [isOpen, targetUrl])

  const handleCopy = async (text, label) => {
    if (!text) return
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text)
        onToast?.(`${label}をコピーしました`)
      } else {
        onToast?.('お使いのブラウザでは自動コピーに対応していません。画面の文字をお控えください')
      }
    } catch {
      onToast?.('コピーに失敗しました。画面の文字をお控えください')
    }
  }

  const title = isInvite ? 'ご家族用の招待シート' : '引き継ぎ控えカード'
  const description = isInvite
    ? 'このリンク（またはQRコード）と、設定した合言葉をご家族へお伝えください。'
    : '機種変更や別の端末から開くときに必要です。印刷するかメモにお控えください。'

  return (
    <AccessibleDialog
      isOpen={isOpen}
      onClose={onClose}
      title={title}
      description={description}
      dialogClassName="dialog-print-sheet"
    >
      <div className="print-sheet-box">
        {ownerName && (
          <p className="note" style={{ marginTop: 0, textAlign: 'center', fontWeight: 700 }}>
            {ownerName} 様のノート
          </p>
        )}

        <div className="recovery-code-display" aria-label={isInvite ? '招待コード' : '控えID'}>
          <span className="recovery-code-label">
            {isInvite ? '家族ルーム 招待コード' : 'あなたの控えID'}
          </span>
          <strong className="recovery-code-value">{code || '---'}</strong>
        </div>

        <div className="pin-memo-box">
          <span>
            {isInvite
              ? '合言葉：ご設定の4〜6桁の数字（別でお伝えください）'
              : '暗証番号：ご設定の4〜6桁の数字（メモ欄：＿＿＿＿＿＿）'}
          </span>
        </div>

        {qrDataUrl && (
          <div className="qr-wrap">
            <img
              src={qrDataUrl}
              alt={isInvite ? '家族ルーム招待リンクのQRコード' : '引き継ぎ用リンクのQRコード'}
              className="qr-svg-box"
              width={200}
              height={200}
            />
            <p className="note" style={{ textAlign: 'center', fontSize: '.82rem', marginTop: '.35rem' }}>
              スマートフォンのカメラで読み取っても開けます
            </p>
          </div>
        )}

        {targetUrl && (
          <div className="url-preview-box">
            <span className="smallcap">{isInvite ? '招待リンク' : '引き継ぎ用リンク'}</span>
            <p className="url-preview-text">{targetUrl}</p>
          </div>
        )}
      </div>

      <div className="btn-row" style={{ marginTop: '1rem' }}>
        <button
          type="button"
          className="btn btn-sub btn-small"
          onClick={() =>
            handleCopy(
              isInvite ? targetUrl : code,
              isInvite ? '招待リンク' : '控えID'
            )
          }
        >
          {isInvite ? '招待リンクをコピー' : '控えIDをコピー'}
        </button>
        <button
          type="button"
          className="btn btn-ghost btn-small"
          onClick={() => window.print()}
        >
          印刷する
        </button>
      </div>

      <div style={{ marginTop: '.75rem' }}>
        <button type="button" className="btn btn-primary btn-block" onClick={onClose}>
          確認して閉じる
        </button>
      </div>
    </AccessibleDialog>
  )
}
