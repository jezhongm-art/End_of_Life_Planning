import React from 'react'
import { Link } from 'react-router-dom'
import { useApp } from '../shared/context/AppContext'
import { ITEMS, PUBLIC_CONTACTS } from '../memberB/items'
import { WISH_PRESETS } from '../shared/wishes'
import { isSoloUser, pickPriorityItem, resolveLatestAnalysis } from '../memberC/rules'
import { StatusBadge } from '../memberB/StatusBadge'
import { Icon } from '../shared/components/SvgIcons'
import { ConsultationLinks } from '../shared/components/ConsultationLinks'

export default function SurveyResult() {
  const { state, setItemPriority, updateItemStatus, addAndSetRewardWish, calcProgress } = useApp()

  const analysis = resolveLatestAnalysis(state)
  const progress = calcProgress()
  const solo = isSoloUser(state)
  const currentReward = (state.wishes || []).find((w) => w.id === state.rewardWishId && !w.done)

  if (!analysis) {
    return (
      <div className="screen-anim">
        <div className="empty">
          まだアンケートのお答えがありません。<br />
          質問に答えると、いまの状況に合った準備をご案内します。
        </div>
        <div className="btn-row" style={{ marginTop: '1rem' }}>
          <Link to="/survey/q" className="btn btn-primary btn-block">
            アンケートを始める
          </Link>
        </div>
      </div>
    )
  }

  const newlyItems = (analysis?.newly || [])
    .map((n) => {
      const item = ITEMS.find((it) => it.id === n.id)
      return { ...n, item }
    })
    .filter((n) => !!n.item)

  const knownItems = (analysis?.known || [])
    .map((k) => {
      const item = ITEMS.find((it) => it.id === k.id)
      return { ...k, item }
    })
    .filter((k) => !!k.item)

  const neutralItems = (analysis?.neutral || [])
    .map((neu) => {
      const item = ITEMS.find((it) => it.id === neu.id)
      return { ...neu, item }
    })
    .filter((neu) => !!neu.item)

  const unconfirmedItems = (analysis?.unconfirmed || [])
    .map((id) => ITEMS.find((it) => it.id === id))
    .filter(Boolean)

  const naSuggestItems = (analysis?.naSuggest || [])
    .map((entry) => {
      const item = ITEMS.find((it) => it.id === entry.id)
      return { ...entry, item }
    })
    .filter((entry) => !!entry.item && (state.items[entry.item.id]?.state || 'notyet') !== 'na')

  const topPick = pickPriorityItem(analysis, state.items, state.priority)
  const otherNewlyItems = newlyItems.filter((n) => n.item.id !== topPick?.item?.id)

  const handleSetPriority = (id) => {
    setItemPriority(id)
  }

  return (
    <div className="screen-anim">
      {/* 途中結果か完了結果かのコンパクトなヘッダー */}
      {!state.quizDone ? (
        <div className="notice notice-amber">
          <div className="n-ic">
            <Icon name="bulb" />
          </div>
          <div className="n-body">
            <h2 className="n-title">仮の結果</h2>
            <p className="n-sub">
              {topPick
                ? <>準備一覧の優先項目は「{topPick.item.title}」です。</>
                : '残りの質問に答えると、より状況に合った案内になります。'}
            </p>
            <div style={{ marginTop: '.6rem' }}>
              <Link to="/survey/q" className="btn btn-amber btn-small">
                回答を続ける
              </Link>
            </div>
          </div>
        </div>
      ) : (
        <div className="plain-head">
          <div style={{ display: 'flex', alignItems: 'center', gap: '.45rem' }}>
            <span className="st s-done">
              <span className="mk" aria-hidden="true">✓</span>
              回答完了
            </span>
          </div>
          <h2 className="plain-title" style={{ marginTop: '.4rem' }}>
            {topPick?.fromSurvey ? '回答に合った準備' : '準備のご案内'}
          </h2>
          <p className="plain-lead">
            {topPick?.fromSurvey
              ? '回答をもとに、優先して取り組む準備を選びました。'
              : topPick ? '取り組みやすい準備を一つご案内します。' : '準備の状況を確認できます。'}
          </p>
        </div>
      )}

      {/* 主役の1カード：最短で準備へ進める導線 */}
      {topPick && topPick.item ? (
        <section className="hero" style={{ marginTop: '.85rem' }}>
          <div className="h-eyebrow">
            <Icon name="star" style={{ width: '1rem', height: '1rem' }} />
            {topPick.fromSurvey ? '回答に合ったおすすめ' : '一般向けの準備の案内'}
          </div>
          <h3 className="h-title">{topPick.item.title}</h3>
          <p className="h-reason" style={{ marginTop: '.55rem' }}>
            {topPick.reason}
          </p>
          {topPick.item.steps?.[0] && (
            <div
              style={{
                marginTop: '.65rem',
                padding: '.6rem .75rem',
                borderRadius: 'var(--radius-s)',
                background: 'var(--brand-tint)',
                color: 'var(--brand-deep)',
                fontSize: '.9rem',
                fontWeight: 700
              }}
            >
              最初の一歩：{topPick.item.steps[0]}
            </div>
          )}

          <div style={{ marginTop: '1rem' }}>
            <Link
              to={`/items/detail?id=${topPick.item.id}`}
              className="btn btn-primary btn-block"
              style={{ minHeight: '3.25rem', fontSize: '1.04rem', fontWeight: 800 }}
              onClick={() => handleSetPriority(topPick.item.id)}
            >
              「{topPick.item.title}」の準備を始める
            </Link>
          </div>

          <div className="btn-row" style={{ marginTop: '.65rem' }}>
            <Link
              to="/items"
              className="btn btn-ghost btn-small"
              style={{ flex: 1 }}
              onClick={() => handleSetPriority(topPick.item.id)}
            >
              準備一覧を見る
            </Link>
            <Link
              to="/"
              className="btn btn-ghost btn-small"
              style={{ flex: 1 }}
              onClick={() => handleSetPriority(topPick.item.id)}
            >
              ホームへ
            </Link>
          </div>
        </section>
      ) : (
        <section className="celebrate" style={{ marginTop: '.85rem' }}>
          <p style={{ fontWeight: 800, color: 'var(--brand-deep)', fontSize: '1.08rem' }}>
            {progress.naCount > 0
              ? `対象の準備項目（${progress.applicableCount}項目）がすべて完了しています`
              : `すべての準備項目（${ITEMS.length}項目）が完了しています`}
          </p>
          <p className="note" style={{ color: 'var(--body)', marginTop: '.25rem' }}>
            状況が変わったときは、一覧からいつでも見直せます。
          </p>
          <div style={{ marginTop: '.9rem' }}>
            <Link to="/" className="btn btn-primary btn-block">
              ホームへ進む
            </Link>
          </div>
        </section>
      )}

      {/* 終わったら楽しむごほうび先置き選択（コンパクト・任意） */}
      <section className="card" style={{ marginTop: '1rem', background: 'var(--surface-2)' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '.5rem', flexWrap: 'wrap' }}>
          <h3 className="card-title" style={{ fontSize: '1.02rem', display: 'flex', alignItems: 'center', gap: '.35rem' }}>
            <Icon name="star" style={{ color: 'var(--amber)', width: '1.1rem', height: '1.1rem' }} />
            終わったら楽しむ「ごほうび」（任意）
          </h3>
          {currentReward && (
            <span className="tag tag-amber">設定中</span>
          )}
        </div>

        {currentReward ? (
          <div style={{ marginTop: '.5rem' }}>
            <p style={{ fontWeight: 800, color: 'var(--ink)', fontSize: '1rem' }}>
              目標：{currentReward.text}
            </p>
            <p className="note" style={{ marginTop: '.2rem' }}>
              準備が1項目終わるごとに、お祝い画面でごほうびをご案内します。
            </p>
            <div style={{ marginTop: '.55rem' }}>
              <Link to="/wishes" className="btn btn-ghost btn-small">
                ごほうびを変更・追加する
              </Link>
            </div>
          </div>
        ) : (
          <>
            <p className="card-sub" style={{ marginTop: '.25rem' }}>
              1つ選んでおくと、準備が終わったときの楽しみになります（後から変えられます）。
            </p>
            <div className="chips" style={{ marginTop: '.6rem', marginBottom: '.35rem' }}>
              {WISH_PRESETS.slice(0, 4).map((preset, idx) => (
                <button
                  key={idx}
                  type="button"
                  className="chip"
                  onClick={() => addAndSetRewardWish(preset)}
                >
                  ★ {preset}
                </button>
              ))}
            </div>
            <div style={{ marginTop: '.35rem' }}>
              <Link to="/wishes" className="btn btn-ghost btn-small">
                自分で入力して選ぶ
              </Link>
            </div>
          </>
        )}
      </section>

      {/* おひとりさま回答時は公的相談窓口を折りたたみ外にわかりやすく表示 */}
      {(analysis?.needsSoloSupport || solo) && (
        <section className="card" style={{ marginTop: '1rem', borderColor: 'var(--brand-tint-2)' }}>
          <h3 className="card-title" style={{ fontSize: '1.02rem' }}>
            おひとりで進めるときの安心相談窓口
          </h3>
          <p className="card-sub">
            身近に頼れるご家族がいない場合や、ひとりで進めたいときも公的機関へ無料で相談できます。
          </p>
          <ConsultationLinks links={[PUBLIC_CONTACTS.chiikiHoukatsu, PUBLIC_CONTACTS.houterasu]} />
        </section>
      )}

      {/* 詳細・その他のおすすめは1つの折りたたみに集約 */}
      <details className="acc" style={{ marginTop: '1rem' }}>
        <summary>
          診断結果の詳細・その他のおすすめを見る
          {otherNewlyItems.length > 0 ? `（他${otherNewlyItems.length}件）` : ''}
        </summary>
        <div className="acc-body">
          {otherNewlyItems.length > 0 && (
            <div>
              <p className="card-sub" style={{ fontWeight: 700, marginTop: 0 }}>
                次におすすめの準備項目
              </p>
              {otherNewlyItems.map(({ item, reason }) => {
                const itemState = state.items[item.id]?.state || 'notyet'
                return (
                  <Link
                    key={item.id}
                    to={`/items/detail?id=${item.id}`}
                    className="rowitem"
                    style={{ marginTop: '.55rem' }}
                  >
                    <div className="r-main">
                      <span className="r-title">{item.title}</span>
                      <span className="r-sub">{reason}</span>
                      <div style={{ marginTop: '.35rem' }}>
                        <StatusBadge state={itemState} />
                      </div>
                    </div>
                    <Icon name="chev" stroke className="chev" />
                  </Link>
                )
              })}
            </div>
          )}

          {neutralItems.length > 0 && (
            <div style={{ marginTop: '1rem', paddingTop: '.85rem', borderTop: '1px solid var(--line)' }}>
              <p className="card-sub" style={{ fontWeight: 700, marginTop: 0 }}>
                ご自身のペースで様子を見る項目（{neutralItems.length}件）
              </p>
              {neutralItems.map(({ item }) => (
                <Link
                  key={item.id}
                  to={`/items/detail?id=${item.id}`}
                  className="rowitem rowitem-compact"
                  style={{ marginTop: '.45rem' }}
                >
                  <div className="r-main">
                    <span className="r-title">{item.title}</span>
                  </div>
                  <Icon name="chev" stroke className="chev" />
                </Link>
              ))}
            </div>
          )}

          {unconfirmedItems.length > 0 && (
            <div style={{ marginTop: '1rem', paddingTop: '.85rem', borderTop: '1px solid var(--line)' }}>
              <p className="card-sub" style={{ fontWeight: 700, marginTop: 0 }}>
                未確認・スキップした項目（{unconfirmedItems.length}件）
              </p>
              <p className="note" style={{ marginTop: '.25rem' }}>
                {unconfirmedItems.map((it) => it.title).join('、')}
              </p>
            </div>
          )}

          {naSuggestItems.length > 0 && (
            <div style={{ marginTop: '1rem', paddingTop: '.85rem', borderTop: '1px solid var(--line)' }}>
              <p className="card-sub" style={{ fontWeight: 700, marginTop: 0 }}>
                対象外の候補（{naSuggestItems.length}件）
              </p>
              {naSuggestItems.map(({ item, reason }) => (
                <div
                  key={item.id}
                  style={{
                    marginTop: '.45rem',
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    gap: '.5rem',
                    flexWrap: 'wrap'
                  }}
                >
                  <div>
                    <strong style={{ fontSize: '.94rem' }}>{item.title}</strong>
                    {reason && <p className="note" style={{ marginTop: '.1rem' }}>{reason}</p>}
                  </div>
                  <button
                    type="button"
                    className="btn btn-ghost btn-small"
                    onClick={() => updateItemStatus(item.id, 'na')}
                  >
                    対象外にする
                  </button>
                </div>
              ))}
            </div>
          )}

          {knownItems.length > 0 && (
            <div style={{ marginTop: '1rem', paddingTop: '.85rem', borderTop: '1px solid var(--line)' }}>
              <p className="card-sub" style={{ fontWeight: 700, marginTop: 0 }}>
                すでに整理できている項目（{knownItems.length}件）
              </p>
              <p className="note" style={{ marginTop: '.25rem' }}>
                {knownItems.map(({ item }) => item.title).join('、')}
              </p>
            </div>
          )}
        </div>
      </details>
    </div>
  )
}
