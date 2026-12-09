import React from 'react'
import { Navigate, Outlet, useLocation } from 'react-router-dom'
import { SvgSprite } from './shared/components/SvgIcons'
import { Header } from './shared/components/Header'
import { BottomNav } from './shared/components/BottomNav'
import { AiHelpWidget } from './shared/components/AiHelpWidget'
import { ScrollToTop } from './shared/components/ScrollToTop'
import { AccessibleDialog } from './shared/components/AccessibleDialog'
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
    case '/family-room':
      return '家族ルーム'
    default:
      return null
  }
}

function formatConflictTime(iso) {
  if (!iso) return '不明'
  try {
    return new Date(iso).toLocaleString('ja-JP', {
      month: 'numeric',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit'
    })
  } catch {
    return '不明'
  }
}

function summarizeConflictState(s) {
  if (!s) return { done: 0, memos: 0, wishes: 0 }
  const done = Object.values(s.items || {}).filter((it) => it?.state === 'done').length
  return {
    done,
    memos: (s.memos || []).length,
    wishes: (s.wishes || []).length
  }
}

export default function App() {
  const location = useLocation()
  const {
    state,
    hasOwnerSession,
    cloudStatus,
    cloudError,
    conflictData,
    resolveCloudConflict,
    saveError,
    loadError,
    clearSaveError,
    clearLoadError,
    retrySave
  } = useApp()

  const isFamilyRoom = location.pathname === '/family-room'
  const isInitialGuide = location.pathname === '/guide' && !state.seenGuide
  const title = getHeaderTitle(location.pathname)

  if (!isFamilyRoom && !state.seenGuide && location.pathname !== '/guide') {
    return <Navigate to="/guide" replace />
  }

  return (
    <>
      <SvgSprite />

      <a href="#screen" className="skip-link">
        メインコンテンツへ移動
      </a>

      <div className={`app ${isInitialGuide || isFamilyRoom ? 'app-no-bottomnav' : ''}`.trim()}>
        <ScrollToTop />
        <Header
          title={title}
          showBack={isInitialGuide || isFamilyRoom ? false : undefined}
          isFamilyRoom={isFamilyRoom}
        />

        {!isFamilyRoom && (loadError || saveError || (cloudStatus === 'error' && cloudError)) && (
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
              {cloudStatus === 'error' && cloudError && (
                <p className="n-sub" style={{ color: 'var(--ink)' }}>{cloudError}</p>
              )}
              <div className="btn-row" style={{ marginTop: '.65rem' }}>
                {(saveError || cloudStatus === 'error') && (
                  <button
                    type="button"
                    className="btn btn-primary btn-small"
                    onClick={retrySave}
                  >
                    もう一度保存を試す
                  </button>
                )}
                {(loadError || saveError) && (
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
                )}
              </div>
            </div>
          </div>
        )}

        <main id="screen" tabIndex={-1} className="screen-focus">
          <Outlet />
        </main>
      </div>

      {!isFamilyRoom && <AiHelpWidget />}
      {!isInitialGuide && !isFamilyRoom && <BottomNav />}

      <AccessibleDialog
        isOpen={!isFamilyRoom && Boolean(conflictData)}
        onClose={() => {}}
        closeOnBackdrop={false}
        closeOnEscape={false}
        title="別の端末での更新が見つかりました"
        description="同じノートを別の端末（スマートフォンやパソコン）で更新されたため、どちらの内容を残すかお選びください。"
      >
        {conflictData && (() => {
          const serverSum = summarizeConflictState(conflictData.serverState)
          const localSum = summarizeConflictState(state)
          return (
            <div
              style={{
                marginTop: '.75rem',
                padding: '.75rem',
                borderRadius: 'var(--radius-s)',
                background: 'var(--surface-2)',
                border: '1px solid var(--line)',
                fontSize: '.86rem',
                display: 'flex',
                flexDirection: 'column',
                gap: '.55rem'
              }}
            >
              <div>
                <strong>別の端末の記録（サーバー）</strong>
                <div className="note" style={{ marginTop: '.15rem' }}>
                  更新：{formatConflictTime(conflictData.updatedAt)} ／ 完了項目 {serverSum.done}件・思い出 {serverSum.memos}件・やりたいこと {serverSum.wishes}件
                </div>
              </div>
              <div style={{ paddingTop: '.45rem', borderTop: '1px solid var(--line)' }}>
                <strong>いまこの画面の記録（この端末）</strong>
                <div className="note" style={{ marginTop: '.15rem' }}>
                  更新：{formatConflictTime(conflictData.localUpdatedAt)} ／ 完了項目 {localSum.done}件・思い出 {localSum.memos}件・やりたいこと {localSum.wishes}件
                </div>
              </div>
            </div>
          )
        })()}
        <div className="btn-row" style={{ marginTop: '1.1rem', flexDirection: 'column' }}>
          <button
            type="button"
            className="btn btn-primary btn-block"
            onClick={() => resolveCloudConflict('server')}
          >
            最新の記録を読み込む（おすすめ）
          </button>
          <button
            type="button"
            className="btn btn-ghost btn-block"
            onClick={() => resolveCloudConflict('local')}
          >
            いまこの画面に入力している内容で上書きする
          </button>
        </div>
      </AccessibleDialog>
    </>
  )
}
