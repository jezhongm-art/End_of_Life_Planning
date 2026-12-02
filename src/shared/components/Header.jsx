import React from 'react'
import { Link, useNavigate, useLocation } from 'react-router-dom'
import { useApp } from '../context/AppContext'
import { Icon } from './SvgIcons'

export function Header({ title, showBack, isFamilyRoom = false }) {
  const navigate = useNavigate()
  const location = useLocation()
  const { state, cycleTextSize, hasOwnerSession, cloudStatus, syncCloudNow } = useApp()

  const isHome = location.pathname === '/'
  const shouldShowBack = showBack !== undefined ? showBack : !isHome

  const currentSize = state.textSize || '2'
  const textSizeLabel = {
    '1': '文字:標準',
    '2': '文字:大',
    '3': '文字:特大'
  }[currentSize]

  const textSizeName = {
    '1': '標準',
    '2': '大きめ',
    '3': '特大'
  }[currentSize]

  const cloudBadge = (() => {
    if (isFamilyRoom || !hasOwnerSession) return null
    switch (cloudStatus) {
      case 'saving':
        return { cls: 'cloud-pill saving', label: '保存中…' }
      case 'loading':
        return { cls: 'cloud-pill saving', label: '読込中…' }
      case 'error':
      case 'conflict':
        return { cls: 'cloud-pill warn', label: '再保存' }
      case 'synced':
        return { cls: 'cloud-pill synced', label: 'Cloud保存済' }
      default:
        return null
    }
  })()

  return (
    <header className="top">
      {shouldShowBack ? (
        <div style={{ display: 'flex', alignItems: 'center', gap: '.5rem', flex: 1, minWidth: 0 }}>
          <button
            type="button"
            className="backbtn"
            aria-label="前の画面にもどる"
            onClick={() => navigate(-1)}
          >
            <Icon name="back" stroke />
            <span>もどる</span>
          </button>
          <h1 className="vtitle">{title}</h1>
        </div>
      ) : (
        <Link to={isFamilyRoom ? '/family-room' : '/'} className="brandrow">
          <div className="brandmark">
            <Icon name="post" />
          </div>
          <div style={{ minWidth: 0 }}>
            <div className="brandname">終活みちしるべ</div>
            <span className="brandtag">
              {isFamilyRoom ? 'ご家族共有ルーム' : '一歩ずつ進める準備ノート'}
            </span>
          </div>
        </Link>
      )}

      <div className="top-actions">
        {cloudBadge && (
          <button
            type="button"
            className={cloudBadge.cls}
            onClick={syncCloudNow}
            title="クラウドと最新状態を確認します"
            aria-label={`クラウド保存の状態：${cloudBadge.label}（押すと今すぐ同期します）`}
          >
            {cloudBadge.label}
          </button>
        )}
        <button
          type="button"
          className="textsize-btn"
          onClick={cycleTextSize}
          title="文字の大きさを切り替える"
          aria-label={`文字の大きさを切り替える（現在：${textSizeName}）`}
        >
          {textSizeLabel}
        </button>
      </div>
    </header>
  )
}
