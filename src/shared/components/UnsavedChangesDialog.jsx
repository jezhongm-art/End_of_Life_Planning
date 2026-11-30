import React, { useRef } from 'react'
import { AccessibleDialog } from './AccessibleDialog'

export function UnsavedChangesDialog({ isOpen, onStay, onDiscard }) {
  const stayBtnRef = useRef(null)

  return (
    <AccessibleDialog
      isOpen={isOpen}
      onClose={onStay}
      title="入力中の内容がまだ保存されていません"
      description="このまま画面を移動すると、いま書いている内容が消えてしまいます。保存せずに移動してもよろしいですか？"
      initialFocusRef={stayBtnRef}
    >
      <div style={{ display: 'flex', flexDirection: 'column', gap: '.6rem', marginTop: '1.15rem' }}>
        <button
          ref={stayBtnRef}
          type="button"
          className="btn btn-primary btn-block"
          onClick={onStay}
        >
          もとの画面で入力を続ける
        </button>
        <button
          type="button"
          className="btn btn-danger btn-block"
          onClick={onDiscard}
        >
          保存せずに移動する
        </button>
      </div>
    </AccessibleDialog>
  )
}
