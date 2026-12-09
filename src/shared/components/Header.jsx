import React from 'react'
import { Link, useNavigate, useLocation } from 'react-router-dom'
import { useApp } from '../context/AppContext'
import { Icon } from './SvgIcons'

export function Header({ title, showBack, isFamilyRoom = false }) {
  const navigate = useNavigate()
  const location = useLocation()
  const { state, cycleTextSize } = useApp()

  const isHome = location.pathname === '/'
  const shouldShowBack = showBack !== undefined ? showBack : !isHome

  const currentSize = state.textSize || '2'
  const textSizeLabel = {
    '1': '標準',
    '2': '大',
    '3': '特大'
  }[currentSize]

  const textSizeName = {
    '1': '標準',
    '2': '大きめ',
    '3': '特大'
  }[currentSize]

  return (
    <header className="top">
      {shouldShowBack ? (
        <div className="top-title">
          <button
            type="button"
            className="backbtn"
            aria-label="前の画面にもどる"
            onClick={() => {
              if (window.history.state?.idx > 0) {
                navigate(-1)
              } else {
                navigate('/', { replace: true })
              }
            }}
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
        <button
          type="button"
          className="textsize-btn"
          onClick={cycleTextSize}
          title="文字の大きさを切り替える"
          aria-label={`文字の大きさを切り替える（現在：${textSizeName}）`}
        >
          <span className="textsize-caption">文字</span>
          <span>{textSizeLabel}</span>
        </button>
        {!isFamilyRoom && state.seenGuide && (
          <Link
            to="/settings"
            className={`iconbtn ${location.pathname === '/settings' ? 'on' : ''}`}
            title="基本設定・管理"
            aria-label="基本設定・管理を開く"
            aria-current={location.pathname === '/settings' ? 'page' : undefined}
          >
            <Icon name="gear" />
          </Link>
        )}
      </div>
    </header>
  )
}
