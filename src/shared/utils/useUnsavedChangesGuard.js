import { useCallback, useEffect, useRef, useState } from 'react'
import { useBlocker } from 'react-router-dom'

export function useUnsavedChangesGuard(isDirty) {
  const bypassRef = useRef(false)
  const [pendingAction, setPendingAction] = useState(null)

  const blocker = useBlocker(({ currentLocation, nextLocation }) => {
    if (bypassRef.current || !isDirty) return false
    return (
      currentLocation.pathname !== nextLocation.pathname ||
      currentLocation.search !== nextLocation.search
    )
  })

  useEffect(() => {
    if (!isDirty && blocker.state === 'blocked') {
      blocker.reset()
    }
  }, [isDirty, blocker])

  useEffect(() => {
    if (!isDirty) return undefined
    const handleBeforeUnload = (e) => {
      e.preventDefault()
      e.returnValue = ''
    }
    window.addEventListener('beforeunload', handleBeforeUnload)
    return () => {
      window.removeEventListener('beforeunload', handleBeforeUnload)
    }
  }, [isDirty])

  const allowNextNavigation = useCallback(() => {
    bypassRef.current = true
    setTimeout(() => {
      bypassRef.current = false
    }, 0)
  }, [])

  const runWithGuard = useCallback(
    (actionFn) => {
      if (!isDirty) {
        actionFn?.()
        return
      }
      setPendingAction(() => actionFn)
    },
    [isDirty]
  )

  const handleStay = useCallback(() => {
    if (blocker.state === 'blocked') {
      blocker.reset()
    }
    setPendingAction(null)
  }, [blocker])

  const handleDiscard = useCallback(() => {
    if (pendingAction) {
      const fn = pendingAction
      setPendingAction(null)
      fn()
      return
    }
    if (blocker.state === 'blocked') {
      blocker.proceed()
    }
  }, [pendingAction, blocker])

  const isOpen = blocker.state === 'blocked' || Boolean(pendingAction)

  return {
    allowNextNavigation,
    runWithGuard,
    dialogProps: {
      isOpen,
      onStay: handleStay,
      onDiscard: handleDiscard
    }
  }
}
