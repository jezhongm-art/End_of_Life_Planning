import React from 'react'
import { Outlet, useLocation } from 'react-router-dom'
import { SvgSprite } from './shared/components/SvgIcons'
import { Header } from './shared/components/Header'
import { BottomNav } from './shared/components/BottomNav'
import { AiHelpWidget } from './shared/components/AiHelpWidget'
import { ScrollToTop } from './shared/components/ScrollToTop'
import { useApp } from './shared/context/AppContext'

function getHeaderTitle(pathname) {
  switch (pathname) {
    case '/':
      return null
    case '/guide':
      return 'アプリの使い方'
    case '/survey':
      return '生活状況アンケート'
    case '/survey/q':
      return 'アンケート'
    case '/survey/result':
      return 'アンケートの結果'
    case '/items':
      return '準備項目一覧'
    case '/items/detail':
      return '準備項目の詳細'
    case '/items/info':
      return 'くわしい案内'
    case '/wishes':
      return 'やってみたいこと'
    case '/settings':
      return '基本設定・管理'
    case '/memories':
      return '希望・思い出帳'
    case '/family':
      return '家族との話し合い'
    case '/more':
      return 'その他の機能'
    default:
      return null
  }
}

export default function App() {
  const location = useLocation()
  const { state, saveError, loadError, clearSaveError, clearLoadError, retrySave } = useApp()
  const isInitialGuide = location.pathname === '/guide' && !state.seenGuide
  const title = getHeaderTitle(location.pathname)

  return (
    <>
      <SvgSprite />

      <a href="#screen" className="skip-link">
        メインコンテンツへ移動
      </a>

      <div className={`app ${isInitialGuide ? 'app-no-bottomnav' : ''}`.trim()}>
        <ScrollToTop />
        <Header title={title} showBack={isInitialGuide ? false : undefined} />

        {(loadError || saveError) && (
          <div
            className="notice notice-rose"
            role="alert"
            aria-live="assertive"
            style={{ marginBottom: '1rem' }}
          >
            <div className="n-body">
              <p className="n-title">データの保存・読み込みに関するお知らせ</p>
              {loadError && <p className="n-sub" style={{ color: 'var(--ink)' }}>{loadError}</p>}
              {saveError && <p className="n-sub" style={{ color: 'var(--ink)' }}>{saveError.message}</p>}
              <div className="btn-row" style={{ marginTop: '.65rem' }}>
                {saveError && (
                  <button
                    type="button"
                    className="btn btn-primary btn-small"
                    onClick={retrySave}
                  >
                    もう一度保存を試す
                  </button>
                )}
                <button
                  type="button"
                  className="btn btn-ghost btn-small"
                  onClick={() => {
                    if (loadError) clearLoadError()
                    if (saveError) clearSaveError()
                  }}
                >
                  閉じる
                </button>
              </div>
            </div>
          </div>
        )}

        <main id="screen" tabIndex={-1} className="screen-focus">
          <Outlet />
        </main>
      </div>

      <AiHelpWidget />
      {!isInitialGuide && <BottomNav />}
    </>
  )
}
