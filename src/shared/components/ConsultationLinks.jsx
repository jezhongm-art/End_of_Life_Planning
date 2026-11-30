import React, { useRef, useState } from 'react'
import { AccessibleDialog } from './AccessibleDialog'
import { Icon } from './SvgIcons'

function formatTelHref(tel) {
  return `tel:${String(tel || '').replace(/[^0-9+*#]/g, '')}`
}

export function ConsultationLinks({ links = [] }) {
  const [selectedLink, setSelectedLink] = useState(null)
  const closeBtnRef = useRef(null)

  if (!links || links.length === 0) return null

  return (
    <>
      <div style={{ marginTop: '.45rem' }}>
        {links.map((ln, idx) => (
          <button
            key={idx}
            type="button"
            className="linkrow"
            onClick={() => setSelectedLink(ln)}
          >
            <div style={{ flex: 1, minWidth: 0 }}>
              <span className="lr-t">{ln.t}</span>
              <span className="lr-s">{ln.s}</span>
              {ln.telText && (
                <span className="lr-tel">
                  相談電話：{ln.telText}
                </span>
              )}
              {ln.hours && (
                <span className="lr-hours">
                  受付時間：{ln.hours}
                </span>
              )}
            </div>
            <Icon name="chev" stroke className="chev" />
          </button>
        ))}
      </div>

      <AccessibleDialog
        isOpen={!!selectedLink}
        onClose={() => setSelectedLink(null)}
        title={selectedLink?.t || '相談先のご案内'}
        description={selectedLink?.s}
        initialFocusRef={closeBtnRef}
      >
        {selectedLink && (
          <div style={{ marginTop: '.65rem' }}>
            {/* 電話相談の案内 */}
            <div className="consult-tel-box" style={{ padding: '.7rem .85rem' }}>
              <p className="consult-box-label">お電話でのご相談</p>
              <p className="consult-tel-main">{selectedLink.telText || '公式窓口へお尋ねください'}</p>
              {selectedLink.hours && (
                <p className="consult-meta">受付時間：{selectedLink.hours}</p>
              )}
              {selectedLink.note && (
                <p className="consult-meta" style={{ marginTop: '.25rem', fontSize: '.8rem' }}>{selectedLink.note}</p>
              )}

              {selectedLink.tel && (
                <div style={{ marginTop: '.55rem', display: 'flex', flexDirection: 'column', gap: '.4rem' }}>
                  <a
                    href={formatTelHref(selectedLink.tel)}
                    className="btn btn-primary btn-block btn-small"
                  >
                    電話をかける（{selectedLink.tel}）
                  </a>
                  {selectedLink.altTel && (
                    <a
                      href={formatTelHref(selectedLink.altTel)}
                      className="btn btn-sub btn-block btn-small"
                    >
                      別の番号にかける（{selectedLink.altTelText || selectedLink.altTel}）
                    </a>
                  )}
                </div>
              )}
            </div>

            {/* 外部サイト遷移前の迷子防止ガイド */}
            <div className="notice notice-amber notice-compact" style={{ marginTop: '.65rem' }}>
              <div className="n-ic">
                <Icon name="bulb" />
              </div>
              <div className="n-body">
                <p className="n-title" style={{ fontSize: '.9rem' }}>
                  別の画面（外部サイト）が開きます
                </p>
                <p className="n-sub" style={{ color: 'var(--ink)', fontSize: '.82rem', lineHeight: 1.55 }}>
                  見終わったら、開いた画面を閉じてこのアプリにもどってください。
                </p>
              </div>
            </div>

            <div style={{ marginTop: '.7rem', display: 'flex', flexDirection: 'column', gap: '.45rem' }}>
              <a
                href={selectedLink.u}
                target="_blank"
                rel="noopener noreferrer"
                className="btn btn-ghost btn-block btn-small"
              >
                公式ホームページを開く（別画面）
              </a>
              <button
                ref={closeBtnRef}
                type="button"
                className="btn btn-sub btn-block btn-small"
                onClick={() => setSelectedLink(null)}
              >
                この画面にもどる（とじる）
              </button>
            </div>
          </div>
        )}
      </AccessibleDialog>
    </>
  )
}
