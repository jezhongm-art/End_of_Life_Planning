import React, { useEffect } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useApp } from '../shared/context/AppContext'
import { ProgressBar } from '../shared/components/ProgressBar'
import { ConsultationLinks } from '../shared/components/ConsultationLinks'
import { StatusBadge } from '../memberB/StatusBadge'
import { Icon } from '../shared/components/SvgIcons'
import { PUBLIC_CONTACTS, STATE } from '../memberB/items'
import { isSoloUser } from '../memberC/rules'

export default function Home() {
  const navigate = useNavigate()
  const {
    state,
    hasOwnerSession,
    cloudStatus,
    shareSettings,
    unreadFamilyCount,
    latestFamilyActivity,
    refreshConsultCards,
    calcProgress,
    getQuizStatus
  } = useApp()

  // 初回利用時は自動的に「使い方説明（導入画面）」へナビゲート
  useEffect(() => {
    if (!state.seenGuide) {
      navigate('/guide', { replace: true })
    }
  }, [state.seenGuide, navigate])

  // SPA遷移でホームに戻った際も、家族からの新着相談・返信を最新化する
  useEffect(() => {
    if (hasOwnerSession && state.seenGuide && cloudStatus !== 'loading') {
      refreshConsultCards()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hasOwnerSession, state.seenGuide])

  const progress = calcProgress()
  const quizStatus = getQuizStatus()
  const solo = isSoloUser(state)
  const nextItem = progress.nextItem
  const nextItemState = (state.items[nextItem.id] && state.items[nextItem.id].state) || 'notyet'
  const nextItemDoneSteps = (state.items[nextItem.id]?.done || []).filter(Boolean).length
  const nextItemTotalSteps = nextItem?.steps?.length || 4
  const nextItemStepPct = nextItemTotalSteps
    ? Math.round((nextItemDoneSteps / nextItemTotalSteps) * 100)
    : 0
  const hasProgress = progress.doneCount >= 1 || progress.countByState.doing >= 1
  const rewardWish = (state.wishes || []).find((w) => w.id === state.rewardWishId && !w.done)

  const progressAction = solo
    ? (state.memos || []).length === 0
      ? {
          title: '大切な思いや写真を残す',
          sub: '「希望・思い出帳」に今の気持ちや思い出を記録できます。',
          cta: '希望・思い出帳を開く',
          to: '/memories'
        }
      : null
    : hasProgress && !shareSettings?.shareEnabled
      ? {
          title: '準備が進んできました',
          sub: '進み具合や思いを、2ステップでご家族と共有できます。',
          cta: '家族共有を始める',
          to: '/family?tab=share'
        }
      : (state.memos || []).length === 0
        ? {
            title: '大切な思いや写真を残す',
            sub: '「希望・思い出帳」に今の気持ちや思い出を記録できます。',
            cta: '希望・思い出帳を開く',
            to: '/memories'
          }
        : null

  return (
    <div className="screen-anim">
      {/* 家族からの新着通知バナー（未読があるとき最上部にコンパクト表示） */}
      {unreadFamilyCount > 0 && (
        <div className="notice notice-amber" role="status" style={{ marginBottom: '.85rem' }}>
          <div className="n-ic">
            <Icon name="people" />
          </div>
          <div className="n-body">
            <p className="n-title">
              ご家族から新着メッセージ（{unreadFamilyCount}件）
            </p>
            {latestFamilyActivity && (
              <p className="n-sub">
                {latestFamilyActivity.authorName}さん：「{latestFamilyActivity.title}」
              </p>
            )}
            <div style={{ marginTop: '.55rem' }}>
              <Link to="/family?tab=cards" className="btn btn-amber btn-small">
                メッセージを見る
              </Link>
            </div>
          </div>
        </div>
      )}

      {/* 初見でも迷わない挨拶 */}
      <div className="plain-head">
        <h2 className="plain-title">{state.name || 'ご利用者'} 様</h2>
        <p className="plain-lead">
          {!quizStatus.isCompleted ? (
            <>
              まずは質問に答えるか、下の<span className="keep">「次にすること」</span>からひとつだけ進めましょう。
            </>
          ) : (
            <>
              下の<span className="keep">「次にすること」</span>をひとつずつ進めてみましょう。
            </>
          )}
        </p>
      </div>

      {/* 初回アンケート導線（未完了のときのみ表示） */}
      {!quizStatus.isCompleted && (
        quizStatus.isInProgress ? (
          <div className="notice notice-amber" style={{ marginTop: '.5rem', marginBottom: '1rem' }}>
            <div className="n-ic">
              <Icon name="post" />
            </div>
            <div className="n-body">
              <p className="n-title">アンケートの続きがあります</p>
              <p className="n-sub">前回の続きからすぐ再開できます。</p>
              <div style={{ marginTop: '.6rem' }}>
                <Link to="/survey/q" className="btn btn-amber btn-small">
                  続きから答える
                </Link>
              </div>
            </div>
          </div>
        ) : (
          <div className="notice notice-teal" style={{ marginTop: '.5rem', marginBottom: '1rem' }}>
            <div className="n-ic">
              <Icon name="post" />
            </div>
            <div className="n-body">
              <p className="n-title">はじめの質問</p>
              <p className="n-sub">
                簡単な質問に答えると、いま優先したい準備がわかります。
              </p>
              <div style={{ marginTop: '.6rem' }}>
                <Link to="/survey" className="btn btn-primary btn-small">
                  質問をはじめる
                </Link>
              </div>
            </div>
          </div>
        )
      )}

      {/* 中心：次にすること（Heroカード） */}
      {progress.allNa ? (
        <section className="card" aria-label="次にすること">
          <h3 className="card-title" style={{ fontSize: '1.12rem' }}>
            すべての項目が対象外になっています
          </h3>
          <p className="card-sub">
            取り組みたい準備があるときは、準備項目一覧の<span className="keep">「対象外」</span>タブからいつでも元に戻せます。
          </p>
          <div className="btn-row" style={{ marginTop: '.9rem' }}>
            <Link to="/items" className="btn btn-primary btn-block">
              準備項目を見直す
            </Link>
          </div>
        </section>
      ) : progress.pct === 100 ? (
        <section className="celebrate" aria-label="次にすること">
          <div className="h-eyebrow" style={{ background: '#9a5a08', color: '#fff', display: 'inline-flex', alignItems: 'center', gap: '.35rem', borderRadius: '999px', padding: '.18rem .7rem', fontSize: '.82rem', fontWeight: 800 }}>
            <Icon name="check" stroke style={{ width: '1rem', height: '1rem' }} /> すべて完了
          </div>
          <h3 className="card-title" style={{ fontSize: '1.22rem', marginTop: '.5rem', color: 'var(--brand-deep)' }}>
            対象の準備項目がすべて完了しました
          </h3>
          <p className="plain-lead">
            {solo
              ? 'お疲れさまでした。ご自身へのごほうびや思い出帳の記録もお楽しみください。'
              : 'お疲れさまでした。やってみたいことやご家族との話し合いもぜひお楽しみください。'}
          </p>
          <div className="btn-row" style={{ marginTop: '.9rem' }}>
            <Link to="/items" className="btn btn-primary">
              準備項目を見直す
            </Link>
            <Link to="/wishes" className="btn btn-amber">
              ごほうび・楽しみへ
            </Link>
          </div>
        </section>
      ) : (
        nextItem && (
          <section className="hero" aria-label="次にすること">
            <div className="h-eyebrow">
              <Icon name="star" style={{ width: '1rem', height: '1rem' }} /> 次にすること
            </div>
            <h3 className="h-title">{nextItem.title}</h3>
            <p className="card-sub">{nextItem.desc}</p>

            <div style={{ display: 'flex', alignItems: 'center', gap: '.6rem', marginTop: '.65rem', flexWrap: 'wrap' }}>
              <StatusBadge state={nextItemState} />
              <span style={{ fontSize: '.86rem', color: 'var(--muted)', fontWeight: 700 }}>
                手順 {nextItemDoneSteps} / {nextItemTotalSteps}
              </span>
            </div>

            <div className="btn-row" style={{ marginTop: '.95rem' }}>
              <Link
                to={`/items/detail?id=${nextItem.id}`}
                className="btn btn-primary btn-block"
              >
                この準備を進める
              </Link>
            </div>
          </section>
        )
      )}

      {/* ごほうび達成ゲージ（コンパクト1カード） */}
      <section className="card reward-gauge" style={{ marginTop: '1rem' }} aria-label="ごほうび目標">
        {rewardWish ? (
          <>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '.5rem', flexWrap: 'wrap' }}>
              <span className="tag tag-amber">
                <Icon name="star" style={{ width: '.85rem', height: '.85rem' }} /> ごほうび目標
              </span>
              <span style={{ fontSize: '.82rem', fontWeight: 700, color: 'var(--amber)' }}>
                {!progress.allNa && progress.pct === 100
                  ? '達成！楽しみましょう'
                  : progress.allNa
                    ? '対象外のみ（準備項目から見直せます）'
                    : `今の項目 あと${Math.max(1, nextItemTotalSteps - nextItemDoneSteps)}手順でごほうび`}
              </span>
            </div>
            <p style={{ fontWeight: 800, fontSize: '1.04rem', color: 'var(--ink)', marginTop: '.45rem' }}>
              {rewardWish.text}
            </p>
            <ProgressBar pct={!progress.allNa && progress.pct === 100 ? 100 : nextItemStepPct} showPct={false} />
            <div style={{ marginTop: '.6rem', display: 'flex', gap: '.5rem', flexWrap: 'wrap' }}>
              <Link to="/wishes" className="btn btn-ghost btn-small">
                ごほうびを見る・変更
              </Link>
              {!solo && shareSettings?.shareEnabled && progress.doneCount >= 1 && (
                <Link to="/family?tab=cards&prefill=reward" className="btn btn-amber btn-small">
                  家族に提案する
                </Link>
              )}
            </div>
          </>
        ) : (
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '.65rem', flexWrap: 'wrap' }}>
            <div>
              <h3 className="card-title" style={{ fontSize: '1rem', display: 'flex', alignItems: 'center', gap: '.35rem' }}>
                <Icon name="star" style={{ color: 'var(--amber)', width: '1.05rem', height: '1.05rem' }} />
                <span>準備の合間の<span className="keep">「ごほうび」</span>を決める</span>
              </h3>
              <p className="card-sub" style={{ marginTop: '.15rem' }}>
                楽しみを1つ選ぶと、準備の区切りにお祝いできます。
              </p>
            </div>
            <Link to="/wishes" className="btn btn-amber btn-small">
              選ぶ
            </Link>
          </div>
        )}
      </section>

      {/* 全体の進み具合（シンプルな1カード） */}
      <section className="card" style={{ marginTop: '1rem' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '.5rem' }}>
          <div>
            <h3 className="card-title">全体の進み具合</h3>
            <p className="card-sub">
              {progress.allNa
                ? 'すべての項目が対象外になっています'
                : progress.naCount > 0
                  ? `対象${progress.applicableCount}項目中 ${progress.doneCount}項目完了（対象外${progress.naCount}件）`
                  : `${progress.total}項目中 ${progress.doneCount}項目完了`}
            </p>
          </div>
          <span className="big-num">{progress.pct}%</span>
        </div>
        <ProgressBar pct={progress.pct} showPct={false} />
      </section>

      {/* おひとりさま・ひとりで進めたい層には公的相談窓口をわかりやすく表示 */}
      {solo && (
        <section className="card" style={{ marginTop: '1rem', borderColor: 'var(--brand-tint-2)' }}>
          <h3 className="card-title" style={{ fontSize: '1.02rem' }}>
            おひとりで進めるときの安心相談窓口
          </h3>
          <p className="card-sub">
            困ったときや迷ったときは、地域の公的機関へ無料でご相談いただけます。
          </p>
          <ConsultationLinks links={[PUBLIC_CONTACTS.chiikiHoukatsu, PUBLIC_CONTACTS.houterasu]} />
        </section>
      )}

      {/* 進捗・利用状況に応じた関連機能の提案（1枠） */}
      {progressAction && (
        <section className="card" style={{ marginTop: '1rem', background: 'var(--surface-2)' }}>
          <h3 className="card-title" style={{ fontSize: '1.02rem' }}>{progressAction.title}</h3>
          <p className="card-sub">{progressAction.sub}</p>
          <div style={{ marginTop: '.75rem' }}>
            <Link to={progressAction.to} className="btn btn-sub btn-block btn-small">
              {progressAction.cta}
            </Link>
          </div>
        </section>
      )}

      {/* よく使う機能へのクイック導線（狭幅・特大文字でも崩れないレスポンシブグリッド） */}
      <div className="quick-grid" aria-label="よく使う機能">
        {solo ? (
          <Link to="/items/info?id=family" className="btn btn-ghost btn-small">
            公的窓口
          </Link>
        ) : (
          <Link to="/family" className="btn btn-ghost btn-small">
            家族と相談
          </Link>
        )}
        <Link to="/memories" className="btn btn-ghost btn-small">
          思い出帳
        </Link>
        <Link to="/wishes" className="btn btn-ghost btn-small">
          ごほうび
        </Link>
      </div>

      {/* 補足情報（折りたたみ） */}
      <details className="acc">
        <summary>詳しい内訳・アンケート・使い方</summary>
        <div className="acc-body">
          <div className="numgrid" style={{ marginTop: 0 }}>
            <div className="stat s-done">
              <span className="s-lb">{STATE.done.t}</span>
              <span className="s-num">{progress.countByState.done}</span>
            </div>
            <div className="stat s-doing">
              <span className="s-lb">{STATE.doing.t}</span>
              <span className="s-num">{progress.countByState.doing}</span>
            </div>
            <div className="stat s-notyet">
              <span className="s-lb">{STATE.notyet.t}</span>
              <span className="s-num">{progress.countByState.notyet}</span>
            </div>
          </div>
          {progress.naCount > 0 && (
            <p className="note" style={{ marginTop: '.55rem' }}>
              ※ 対象外に設定した項目：{progress.naCount}件（進み具合の計算から除いています）
            </p>
          )}

          <div style={{ marginTop: '.9rem', display: 'flex', flexDirection: 'column', gap: '.55rem' }}>
            <Link to="/items" className="btn btn-ghost btn-block">
              準備項目の一覧を見る
            </Link>
            <Link to="/survey" className="btn btn-ghost btn-block">
              {quizStatus.isCompleted ? 'アンケート結果・見直し' : '生活状況アンケートへ'}
            </Link>
            <Link to="/guide" className="btn btn-ghost btn-block">
              アプリの使い方を見る
            </Link>
          </div>
        </div>
      </details>
    </div>
  )
}
