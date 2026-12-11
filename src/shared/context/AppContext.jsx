import React, { createContext, useContext, useState, useEffect, useRef, useCallback } from 'react'
import { ITEMS, STATE } from '../../memberB/items'
import {
  computeAnalysisFromAnswers,
  computeQuizFlow,
  computeQuizProgress,
  pickPriorityItem
} from '../../memberC/rules'
import {
  applyManualStatusSync,
  applyQuizKnownToItems,
  applyStepToggle,
  computeHomeProgress,
  defaultState,
  getUnreadFamilyActivity,
  makeBlankItems,
  normalizeLoadedState,
  sampleState
} from '../utils/appLogic'
import {
  checkServerAiStatus,
  clearAiChatHistory,
  clearStoredApiKey,
  getStoredApiKey,
  saveStoredApiKey
} from '../utils/geminiClient'
import {
  changeCloudPin,
  checkCloudStatus,
  clearOwnerSession,
  createConsultCard,
  deleteCloudNotebook,
  deleteConsultCard,
  deleteMemoPhoto,
  fetchCloudNotebook,
  getOwnerSession,
  initCloudNotebook,
  recoverCloudNotebook,
  replyConsultCard,
  saveCloudNotebook,
  saveOwnerSession,
  updateConsultCardStatus,
  updateShareSettings,
  uploadMemoPhoto
} from '../utils/cloudClient'

const STORAGE_KEY = 'shukatsu_michishirube_react_v1'
const FAMILY_SEEN_KEY = 'shukatsu_family_seen_at_v1'
const SYNC_META_KEY = 'shukatsu_cloud_sync_meta_v1'
const DEFAULT_SHARE_SETTINGS = {
  shareEnabled: false,
  shareCode: null,
  hasPasscode: false,
  sharedScopes: {
    items: true,
    analysis: false,
    wishes: true,
    memos: true,
    talkLogs: false
  }
}

export { defaultState, sampleState, makeBlankItems }

const AppContext = createContext(null)

export function useApp() {
  const context = useContext(AppContext)
  if (!context) {
    throw new Error('useApp must be used within an AppProvider')
  }
  return context
}

function classifyStorageError(err) {
  const isQuota =
    err?.name === 'QuotaExceededError' ||
    err?.name === 'NS_ERROR_DOM_QUOTA_REACHED' ||
    err?.code === 22 ||
    err?.code === 1014

  if (isQuota) {
    return {
      type: 'quota',
      message:
        '端末の保存容量がいっぱいのため、変更を保存できませんでした。不要な写真や記録を整理してください。'
    }
  }
  return {
    type: 'storage',
    message:
      'ブラウザへの保存に失敗しました。プライベートブラウズが有効な場合は記録が保持されないことがあります。'
  }
}

function readSyncMeta() {
  try {
    const raw = localStorage.getItem(SYNC_META_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw)
    if (!parsed || typeof parsed !== 'object') return null
    const ops = new Map()
    if (Array.isArray(parsed.pendingPhotoOps)) {
      parsed.pendingPhotoOps.forEach((entry) => {
        if (Array.isArray(entry) && entry[0] && (entry[1]?.type === 'put' || entry[1]?.type === 'delete')) {
          ops.set(String(entry[0]), { type: entry[1].type })
        }
      })
    }
    return {
      revision: Number.isInteger(parsed.revision) && parsed.revision >= 1 ? parsed.revision : 1,
      dirty: Boolean(parsed.dirty),
      pendingPhotoOps: ops,
      localUpdatedAt: typeof parsed.localUpdatedAt === 'string' ? parsed.localUpdatedAt : null
    }
  } catch {
    return null
  }
}

function writeSyncMeta(meta) {
  try {
    if (!meta) {
      localStorage.removeItem(SYNC_META_KEY)
      return
    }
    const serializedOps = Array.from(meta.pendingPhotoOps.entries()).map(([memoId, op]) => [
      String(memoId),
      { type: op.type }
    ])
    localStorage.setItem(
      SYNC_META_KEY,
      JSON.stringify({
        revision: meta.revision,
        dirty: Boolean(meta.dirty),
        pendingPhotoOps: serializedOps,
        localUpdatedAt: meta.localUpdatedAt || null
      })
    )
  } catch {
    // ignore storage quota errors for metadata
  }
}

function readInitialState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (raw) {
      const parsed = JSON.parse(raw)
      const normalized = normalizeLoadedState(parsed)
      return {
        state: normalized,
        loadError: null
      }
    }
  } catch (e) {
    console.warn('Failed to load localStorage', e)
    return {
      state: defaultState(),
      loadError: '保存データの読み込みに失敗したため、初期状態で表示しています。'
    }
  }
  return { state: defaultState(), loadError: null }
}

function withSyncedAnalysis(prev, nextItems) {
  if (!prev.quizDone && !prev.quizPreview) {
    return prev.analysis
  }
  return computeAnalysisFromAnswers(prev.quizAnswers, nextItems, {
    isPartial: !prev.quizDone
  })
}

export function AppProvider({ children }) {
  const [initial] = useState(() => readInitialState())
  const [initialSession] = useState(() => getOwnerSession())
  const [initialSyncMeta] = useState(() => (initialSession?.token ? readSyncMeta() : null))

  const [loadError, setLoadError] = useState(initial.loadError)
  const [state, setState] = useState(initial.state)

  const [ownerSession, setOwnerSessionState] = useState(initialSession)
  const [cloudApiAvailable, setCloudApiAvailable] = useState(null)
  const [cloudStatus, setCloudStatus] = useState(
    initialSession ? 'loading' : 'uninitialized'
  )
  const [cloudError, setCloudError] = useState(null)
  const [conflictData, setConflictData] = useState(null)
  const [lastSyncedAt, setLastSyncedAt] = useState(null)
  const [shareSettings, setShareSettings] = useState(DEFAULT_SHARE_SETTINGS)
  const [consultCards, setConsultCards] = useState([])
  const [lastSeenFamilyAt, setLastSeenFamilyAt] = useState(() => {
    try {
      return localStorage.getItem(FAMILY_SEEN_KEY) || null
    } catch {
      return null
    }
  })

  const markFamilySeen = useCallback((cardsSnapshot) => {
    const targetCards = Array.isArray(cardsSnapshot) ? cardsSnapshot : consultCards
    const { latest } = getUnreadFamilyActivity(targetCards, null)
    const seenMs = Math.max(Date.now(), latest?.ms || 0)
    const seenIso = new Date(seenMs).toISOString()
    setLastSeenFamilyAt(seenIso)
    try {
      localStorage.setItem(FAMILY_SEEN_KEY, seenIso)
    } catch {
      // ignore
    }
  }, [consultCards])

  const latestStateRef = useRef(state)
  const ownerSessionRef = useRef(ownerSession)
  const cloudStatusRef = useRef(cloudStatus)
  const revisionRef = useRef(initialSyncMeta?.revision || 1)
  const dirtyRef = useRef(Boolean(initialSyncMeta?.dirty))
  const localUpdatedAtRef = useRef(initialSyncMeta?.localUpdatedAt || null)
  const syncTimerRef = useRef(null)
  const inFlightSyncRef = useRef(false)
  const pendingPhotoOpsRef = useRef(initialSyncMeta?.pendingPhotoOps || new Map())

  const persistSyncMeta = useCallback(() => {
    if (!ownerSessionRef.current?.token) {
      writeSyncMeta(null)
      return
    }
    writeSyncMeta({
      revision: revisionRef.current,
      dirty: dirtyRef.current,
      pendingPhotoOps: pendingPhotoOpsRef.current,
      localUpdatedAt: localUpdatedAtRef.current
    })
  }, [])

  const [apiKey, setApiKey] = useState(() => getStoredApiKey())
  const [serverAiAvailable, setServerAiAvailable] = useState(false)
  const [saveError, setSaveError] = useState(null)
  const [toastMessage, setToastMessage] = useState(null)
  const toastTimerRef = useRef(null)

  useEffect(() => {
    latestStateRef.current = state
  }, [state])

  useEffect(() => {
    ownerSessionRef.current = ownerSession
  }, [ownerSession])

  useEffect(() => {
    cloudStatusRef.current = cloudStatus
  }, [cloudStatus])

  useEffect(() => {
    let active = true
    checkServerAiStatus().then((res) => {
      if (active) {
        setServerAiAvailable(Boolean(res?.available))
      }
    })
    checkCloudStatus().then((res) => {
      if (active) {
        setCloudApiAvailable(Boolean(res?.available))
      }
    })
    return () => {
      active = false
    }
  }, [])

  // Apply data-ts on html
  useEffect(() => {
    document.documentElement.setAttribute('data-ts', state.textSize || '2')
  }, [state.textSize])

  const toast = useCallback((msg) => {
    if (!msg) return
    setToastMessage(msg)
    if (toastTimerRef.current) {
      clearTimeout(toastTimerRef.current)
    }
    toastTimerRef.current = setTimeout(() => {
      setToastMessage((current) => (current === msg ? null : current))
    }, 2800)
  }, [])

  const writeLocalCache = useCallback((nextState) => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(nextState))
      setSaveError(null)
      return true
    } catch (e) {
      console.warn('Failed to save to localStorage', e)
      const errInfo = classifyStorageError(e)
      setSaveError(errInfo)
      return false
    }
  }, [])

  const applyServerSnapshot = useCallback(
    (res) => {
      const normalized = normalizeLoadedState(res.state || defaultState())
      revisionRef.current = Number(res.revision) || 1
      dirtyRef.current = false
      pendingPhotoOpsRef.current.clear()
      localUpdatedAtRef.current = res.updatedAt || null
      latestStateRef.current = normalized
      setState(normalized)
      writeLocalCache(normalized)
      persistSyncMeta()

      if (res.shareSettings) {
        setShareSettings(res.shareSettings)
      }
      if (Array.isArray(res.consultCards)) {
        setConsultCards(res.consultCards)
      }
      if (res.updatedAt) {
        setLastSyncedAt(res.updatedAt)
      }
      if (res.recoveryCode && ownerSessionRef.current) {
        const updatedSession = {
          ...ownerSessionRef.current,
          recoveryCode: res.recoveryCode,
          notebookId: res.notebookId || ownerSessionRef.current.notebookId
        }
        saveOwnerSession(updatedSession)
        setOwnerSessionState(updatedSession)
      }
      setCloudError(null)
      setConflictData(null)
      setCloudStatus('synced')
    },
    [persistSyncMeta, writeLocalCache]
  )

  const handleUnauthorized = useCallback(() => {
    if (syncTimerRef.current) {
      clearTimeout(syncTimerRef.current)
      syncTimerRef.current = null
    }
    dirtyRef.current = false
    pendingPhotoOpsRef.current.clear()
    localUpdatedAtRef.current = null
    writeSyncMeta(null)
    clearOwnerSession()
    setOwnerSessionState(null)
    setCloudStatus('uninitialized')
    setCloudError('接続期限が切れたため、控えIDと暗証番号で再度お入りください。')
    toast('接続の有効期限が切れました。控えIDから入り直してください')
  }, [toast])

  const flushCloudSync = useCallback(async () => {
    const session = ownerSessionRef.current
    if (!session?.token) return false
    if (inFlightSyncRef.current) return false
    if (cloudStatusRef.current === 'conflict') return false

    inFlightSyncRef.current = true
    setCloudStatus('saving')
    setCloudError(null)

    try {
      while (true) {
        // 1) Process any queued photo uploads/deletes first
        const photoEntries = Array.from(pendingPhotoOpsRef.current.entries())
        for (const [memoId, op] of photoEntries) {
          pendingPhotoOpsRef.current.delete(memoId)
          try {
            if (op.type === 'put') {
              const dataUrl =
                op.dataUrl ||
                latestStateRef.current.memos.find((m) => String(m.id) === String(memoId))?.image ||
                null
              if (dataUrl) {
                await uploadMemoPhoto(session.token, memoId, dataUrl)
              }
            } else if (op.type === 'delete') {
              await deleteMemoPhoto(session.token, memoId)
            }
            persistSyncMeta()
          } catch (err) {
            if (err?.status === 401) {
              handleUnauthorized()
              return false
            }
            // Re-queue transient network error; drop invalid/oversized payload after warning
            if (err?.status !== 413 && err?.status !== 400) {
              pendingPhotoOpsRef.current.set(memoId, op)
            }
            persistSyncMeta()
            setCloudStatus('error')
            setCloudError(err?.message || '写真の保存に失敗しました。')
            return false
          }
        }

        // 2) Flush notebook JSON if dirty
        if (!dirtyRef.current) {
          break
        }
        const snapshot = latestStateRef.current
        dirtyRef.current = false

        try {
          const res = await saveCloudNotebook(session.token, {
            expectedRevision: revisionRef.current,
            state: snapshot
          })
          revisionRef.current = Number(res.revision) || revisionRef.current + 1
          const syncedAt = res.updatedAt || new Date().toISOString()
          localUpdatedAtRef.current = syncedAt
          setLastSyncedAt(syncedAt)
          persistSyncMeta()
        } catch (err) {
          if (err?.status === 401) {
            handleUnauthorized()
            return false
          }
          if (err?.status === 409) {
            dirtyRef.current = true
            persistSyncMeta()
            setConflictData({
              serverRevision: Number(err.data?.revision) || revisionRef.current + 1,
              serverState: normalizeLoadedState(err.data?.state || defaultState()),
              updatedAt: err.data?.updatedAt || null,
              localUpdatedAt: localUpdatedAtRef.current
            })
            setCloudStatus('conflict')
            setCloudError(err.message)
            return false
          }
          dirtyRef.current = true
          persistSyncMeta()
          setCloudStatus('error')
          setCloudError(err?.message || '保存に失敗しました。')
          return false
        }

        if (!dirtyRef.current && pendingPhotoOpsRef.current.size === 0) {
          break
        }
      }

      persistSyncMeta()
      setCloudStatus('synced')
      setCloudError(null)
      return true
    } finally {
      inFlightSyncRef.current = false
    }
  }, [handleUnauthorized, persistSyncMeta])

  const scheduleCloudSync = useCallback(() => {
    if (!ownerSessionRef.current?.token) return
    dirtyRef.current = true
    localUpdatedAtRef.current = new Date().toISOString()
    persistSyncMeta()
    if (cloudStatusRef.current !== 'conflict') {
      setCloudStatus('saving')
    }
    if (syncTimerRef.current) {
      clearTimeout(syncTimerRef.current)
    }
    syncTimerRef.current = setTimeout(() => {
      syncTimerRef.current = null
      flushCloudSync()
    }, 350)
  }, [flushCloudSync, persistSyncMeta])

  // Initial load from D1 + sync on tab visibility return
  const loadFromCloud = useCallback(
    async ({ silent = false } = {}) => {
      const session = ownerSessionRef.current
      if (!session?.token) return false
      if (!silent) {
        setCloudStatus('loading')
      }

      // リロード・オフライン復帰時に未同期のローカル変更が残っていれば、上書きせず先に同期・競合確認を行う
      if (!silent && (dirtyRef.current || pendingPhotoOpsRef.current.size > 0)) {
        const flushed = await flushCloudSync()
        if (!flushed) {
          return false
        }
      }

      try {
        const res = await fetchCloudNotebook(session.token)
        if (
          !dirtyRef.current &&
          !inFlightSyncRef.current &&
          pendingPhotoOpsRef.current.size === 0 &&
          cloudStatusRef.current !== 'conflict'
        ) {
          applyServerSnapshot(res)
        } else {
          if (res.shareSettings) setShareSettings(res.shareSettings)
          if (Array.isArray(res.consultCards)) setConsultCards(res.consultCards)
        }
        return true
      } catch (err) {
        if (err?.status === 401) {
          handleUnauthorized()
          return false
        }
        if (!silent) {
          setCloudStatus('error')
          setCloudError(err?.message || '記録の読み込みに失敗しました。')
        }
        return false
      }
    },
    [applyServerSnapshot, flushCloudSync, handleUnauthorized]
  )

  useEffect(() => {
    if (initialSession?.token) {
      loadFromCloud()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    const onVisibilityChange = () => {
      if (
        document.visibilityState === 'visible' &&
        ownerSessionRef.current?.token &&
        !dirtyRef.current &&
        !inFlightSyncRef.current &&
        pendingPhotoOpsRef.current.size === 0 &&
        cloudStatusRef.current !== 'conflict'
      ) {
        loadFromCloud({ silent: true })
      }
    }
    document.addEventListener('visibilitychange', onVisibilityChange)
    return () => {
      document.removeEventListener('visibilitychange', onVisibilityChange)
    }
  }, [loadFromCloud])

  const commitState = useCallback(
    (updater, options = {}) => {
      const {
        successMessage,
        resolveMessage,
        abortOnSaveError = false,
        skipCloudSync = false
      } = options
      const prev = latestStateRef.current
      const nextState = typeof updater === 'function' ? updater(prev) : updater
      const ok = writeLocalCache(nextState)

      if (!ok && abortOnSaveError) {
        toast('保存に失敗しました。画面上部のエラー案内をご確認ください。')
        return false
      }

      latestStateRef.current = nextState
      setState(nextState)

      if (!skipCloudSync && ownerSessionRef.current?.token) {
        scheduleCloudSync()
      }

      if (ok) {
        const msg = resolveMessage ? resolveMessage(nextState, prev) : successMessage
        if (msg) toast(msg)
      } else {
        toast('保存に失敗しました。画面上部のエラー案内をご確認ください。')
      }
      return ok
    },
    [scheduleCloudSync, toast, writeLocalCache]
  )

  const clearSaveError = () => setSaveError(null)
  const clearLoadError = () => setLoadError(null)

  const retrySave = async () => {
    writeLocalCache(latestStateRef.current)
    if (ownerSessionRef.current?.token) {
      const ok = await flushCloudSync()
      if (ok) {
        toast('保存しました')
      } else {
        toast('保存に失敗しました。インターネットの接続をお確かめください')
      }
      return ok
    }
    return true
  }

  const createCloudAccount = async ({ pin, name, textSize, importLocalData = true }) => {
    const base = importLocalData ? latestStateRef.current : defaultState()
    const trimmedName = String(name || '').trim()
    const targetState = normalizeLoadedState({
      ...base,
      name: trimmedName || base.name || '',
      textSize: textSize || base.textSize || '2',
      seenGuide: true
    })

    const photos = (targetState.memos || [])
      .filter((m) => typeof m.image === 'string' && m.image.startsWith('data:image/'))
      .map((m) => ({ memoId: String(m.id), dataUrl: m.image }))

    // /api/cloud/init はテキスト状態のみ登録し、写真は続けて1枚ずつアップロードする
    const res = await initCloudNotebook({
      pin,
      name: targetState.name,
      textSize: targetState.textSize,
      initialState: targetState
    })

    const newSession = {
      token: res.ownerToken,
      notebookId: res.notebookId,
      recoveryCode: res.recoveryCode
    }
    saveOwnerSession(newSession)
    ownerSessionRef.current = newSession
    setOwnerSessionState(newSession)

    // テキスト登録結果を反映しつつ、ローカルにある写真を保持して1枚ずつ送信する
    const photoMap = new Map(photos.map((p) => [p.memoId, p.dataUrl]))
    const normalizedResState = normalizeLoadedState(res.state || targetState)
    const mergedState = {
      ...normalizedResState,
      memos: (normalizedResState.memos || []).map((m) => ({
        ...m,
        image: photoMap.get(String(m.id)) || null
      }))
    }
    applyServerSnapshot({ ...res, state: mergedState })

    let failedPhotos = 0
    for (const p of photos) {
      try {
        await uploadMemoPhoto(res.ownerToken, p.memoId, p.dataUrl)
      } catch (err) {
        failedPhotos += 1
        if (err?.status !== 413 && err?.status !== 400) {
          pendingPhotoOpsRef.current.set(p.memoId, { type: 'put', dataUrl: p.dataUrl })
        }
      }
    }
    if (failedPhotos > 0) {
      persistSyncMeta()
      setCloudStatus('error')
      setCloudError(
        `一部の写真（${failedPhotos}枚）のアップロードに失敗しました。「もう一度保存を試す」で再送できます。`
      )
    }

    return { ok: true, recoveryCode: res.recoveryCode }
  }

  const recoverCloudAccount = async ({ recoveryCode, pin }) => {
    const res = await recoverCloudNotebook({ recoveryCode, pin })
    const newSession = {
      token: res.ownerToken,
      notebookId: res.notebookId,
      recoveryCode: res.recoveryCode
    }
    saveOwnerSession(newSession)
    ownerSessionRef.current = newSession
    setOwnerSessionState(newSession)
    applyServerSnapshot(res)
    toast('ノートの続きを開きました')
    return { ok: true }
  }

  const resolveCloudConflict = async (choice) => {
    if (!conflictData) return false
    if (choice === 'server') {
      const nextState = normalizeLoadedState(conflictData.serverState)
      revisionRef.current = conflictData.serverRevision
      dirtyRef.current = false
      pendingPhotoOpsRef.current.clear()
      localUpdatedAtRef.current = conflictData.updatedAt || null
      latestStateRef.current = nextState
      setState(nextState)
      writeLocalCache(nextState)
      persistSyncMeta()
      setConflictData(null)
      setCloudError(null)
      await loadFromCloud({ silent: false })
      toast('最新の記録を反映しました')
      return true
    }

    if (choice === 'local') {
      const localMemos = latestStateRef.current.memos || []
      const serverMemos = conflictData.serverState?.memos || []
      const localMemoWithImage = new Set()

      // ローカル側の写真は確実にサーバーへ再送し、サーバー側のみの写真は削除キューへ積む
      localMemos.forEach((m) => {
        if (m?.id && typeof m.image === 'string' && m.image.startsWith('data:image/')) {
          const id = String(m.id)
          localMemoWithImage.add(id)
          pendingPhotoOpsRef.current.set(id, { type: 'put', dataUrl: m.image })
        }
      })
      serverMemos.forEach((m) => {
        if (m?.id && m.image && !localMemoWithImage.has(String(m.id))) {
          pendingPhotoOpsRef.current.set(String(m.id), { type: 'delete' })
        }
      })

      revisionRef.current = conflictData.serverRevision
      setConflictData(null)
      setCloudError(null)
      dirtyRef.current = true
      persistSyncMeta()
      const ok = await flushCloudSync()
      if (ok) toast('この画面の内容で保存しました')
      return ok
    }
    return false
  }

  const disconnectLocalDevice = () => {
    if (syncTimerRef.current) {
      clearTimeout(syncTimerRef.current)
      syncTimerRef.current = null
    }
    dirtyRef.current = false
    pendingPhotoOpsRef.current.clear()
    localUpdatedAtRef.current = null
    writeSyncMeta(null)
    clearOwnerSession()
    ownerSessionRef.current = null
    setOwnerSessionState(null)
    try {
      localStorage.removeItem(STORAGE_KEY)
    } catch {
      // ignore
    }
    clearStoredApiKey()
    clearAiChatHistory()
    setApiKey('')
    const blank = defaultState()
    latestStateRef.current = blank
    setState(blank)
    setShareSettings(DEFAULT_SHARE_SETTINGS)
    setConsultCards([])
    setConflictData(null)
    setCloudError(null)
    setCloudStatus('uninitialized')
    toast('この端末での利用を終えました（記録は残っています）')
  }

  const updateCloudPin = async ({ currentPin, newPin }) => {
    const session = ownerSessionRef.current
    if (!session?.token) throw new Error('ノートが開かれていません。もう一度開き直してください。')
    await changeCloudPin(session.token, { currentPin, newPin })
    toast('暗証番号を変更しました')
    return true
  }

  const saveShareSettings = async (payload) => {
    const session = ownerSessionRef.current
    if (!session?.token) throw new Error('ノートが開かれていません。もう一度開き直してください。')
    const res = await updateShareSettings(session.token, payload)
    if (res.shareSettings) {
      setShareSettings(res.shareSettings)
    }
    return res.shareSettings
  }

  const startFamilyShare = async ({ passcode, sharedScopes }) => {
    let createdAccount = false
    if (!ownerSessionRef.current?.token) {
      await createCloudAccount({
        pin: passcode,
        name: latestStateRef.current.name,
        textSize: latestStateRef.current.textSize || '2',
        importLocalData: true
      })
      createdAccount = true
    }
    const updated = await saveShareSettings({
      shareEnabled: true,
      passcode,
      sharedScopes: sharedScopes || shareSettings.sharedScopes
    })
    return {
      shareSettings: updated,
      recoveryCode: ownerSessionRef.current?.recoveryCode || null,
      createdAccount
    }
  }

  const refreshConsultCards = useCallback(async () => {
    return loadFromCloud({ silent: true })
  }, [loadFromCloud])

  const sendConsultCard = async ({ topicTag, title, body }) => {
    const session = ownerSessionRef.current
    if (!session?.token) throw new Error('ノートが開かれていません。もう一度開き直してください。')
    const res = await createConsultCard(session.token, { topicTag, title, body })
    if (res.card) {
      setConsultCards((prev) => [res.card, ...prev])
    }
    toast('相談カードをご家族へ送りました')
    return res.card
  }

  const replyToConsultCard = async (cardId, body) => {
    const session = ownerSessionRef.current
    if (!session?.token) throw new Error('ノートが開かれていません。もう一度開き直してください。')
    const res = await replyConsultCard(session.token, cardId, { body })
    if (res.reply) {
      setConsultCards((prev) =>
        prev.map((c) =>
          c.id === cardId
            ? {
                ...c,
                updatedAt: res.updatedAt || c.updatedAt,
                replies: [...(c.replies || []), res.reply]
              }
            : c
        )
      )
    }
    toast('お返事を送りました')
    return res.reply
  }

  const toggleConsultCardStatus = async (cardId, nextStatus) => {
    const session = ownerSessionRef.current
    if (!session?.token) throw new Error('ノートが開かれていません。もう一度開き直してください。')
    const res = await updateConsultCardStatus(session.token, cardId, nextStatus)
    setConsultCards((prev) =>
      prev.map((c) =>
        c.id === cardId
          ? { ...c, status: res.status || nextStatus, updatedAt: res.updatedAt || c.updatedAt }
          : c
      )
    )
    toast(nextStatus === 'resolved' ? '相談を「まとまった」にしました' : '相談を「話し合い中」に戻しました')
    return res
  }

  const removeConsultCard = async (cardId) => {
    const session = ownerSessionRef.current
    if (!session?.token) throw new Error('ノートが開かれていません。もう一度開き直してください。')
    await deleteConsultCard(session.token, cardId)
    setConsultCards((prev) => prev.filter((c) => c.id !== cardId))
    toast('相談カードを削除しました')
  }

  const resolveSyncedPriority = (prev, nextItems, nextAnalysis) => {
    const curPriState = nextItems[prev.priority]?.state
    if (curPriState && curPriState !== 'done' && curPriState !== 'na') {
      return prev.priority
    }
    const picked = pickPriorityItem(nextAnalysis, nextItems, null)
    return picked?.id || prev.priority
  }

  const updateItemStatus = (itemId, newState, options = { syncSteps: true }) => {
    const label = STATE[newState]?.t || newState
    return commitState(
      (prev) => {
        const nextItems = applyManualStatusSync(prev.items, itemId, newState, options)
        const nextAnalysis = withSyncedAnalysis(prev, nextItems)
        return {
          ...prev,
          items: nextItems,
          priority: resolveSyncedPriority(prev, nextItems, nextAnalysis),
          analysis: nextAnalysis
        }
      },
      { successMessage: `状態を「${label}」に更新しました` }
    )
  }

  const toggleItemStep = (itemId, stepIndex) => {
    let feedbackMsg = ''
    const ok = commitState(
      (prev) => {
        const result = applyStepToggle(prev.items, itemId, stepIndex)
        const itemTitle = ITEMS.find((it) => it.id === itemId)?.title || '項目'
        if (result.allDone) {
          feedbackMsg = `「${itemTitle}」の手順がすべて完了しました`
        } else if (result.isChecked) {
          feedbackMsg = `手順 ${stepIndex + 1} を完了にしました`
        } else {
          feedbackMsg = `手順 ${stepIndex + 1} を完了前に戻しました`
        }
        const nextAnalysis = withSyncedAnalysis(prev, result.nextItems)
        return {
          ...prev,
          items: result.nextItems,
          priority: resolveSyncedPriority(prev, result.nextItems, nextAnalysis),
          analysis: nextAnalysis
        }
      },
      { resolveMessage: () => feedbackMsg }
    )
    return ok
  }

  const setItemPriority = (itemId) => {
    return commitState(
      (prev) => ({
        ...prev,
        priority: itemId
      }),
      { successMessage: '「次にすること」に設定しました' }
    )
  }

  const updateSettings = (partial, successMessage) => {
    return commitState(
      (prev) => ({
        ...prev,
        ...partial
      }),
      { successMessage }
    )
  }

  const setTextSize = (ts) => {
    return commitState(
      (prev) => ({ ...prev, textSize: ts }),
      { successMessage: '文字サイズを変更しました' }
    )
  }

  const cycleTextSize = () => {
    const labels = { '1': '標準', '2': '大きめ', '3': '特大' }
    const next =
      latestStateRef.current.textSize === '1'
        ? '2'
        : latestStateRef.current.textSize === '2'
          ? '3'
          : '1'
    return commitState(
      (prev) => ({ ...prev, textSize: next }),
      { successMessage: `文字サイズを「${labels[next]}」に変更しました` }
    )
  }

  const saveQuizProgress = (answers, successMessage) => {
    return commitState(
      (prev) => ({
        ...prev,
        quizAnswers: { ...answers },
        quizDone: false
      }),
      { successMessage }
    )
  }

  const saveQuizAnswer = (qId, optValue) => {
    return commitState((prev) => ({
      ...prev,
      quizAnswers: { ...prev.quizAnswers, [qId]: optValue },
      quizDone: false
    }))
  }

  const previewPartialQuiz = (answers) => {
    return commitState((prev) => {
      const targetAnswers = answers ? { ...answers } : prev.quizAnswers
      const analysis = computeAnalysisFromAnswers(targetAnswers, prev.items, { isPartial: true })
      const picked = pickPriorityItem(analysis, prev.items, prev.priority)
      return {
        ...prev,
        quizAnswers: targetAnswers,
        quizDone: false,
        quizPreview: true,
        priority: picked?.id || prev.priority,
        analysis
      }
    }, { abortOnSaveError: true })
  }

  const finishQuiz = (answers) => {
    return commitState((prev) => {
      const targetAnswers = answers ? { ...answers } : prev.quizAnswers
      const { nextItems } = applyQuizKnownToItems(targetAnswers, prev.items)
      const analysis = computeAnalysisFromAnswers(targetAnswers, nextItems, { isPartial: false })
      const picked = pickPriorityItem(analysis, nextItems, prev.priority)
      return {
        ...prev,
        items: nextItems,
        quizAnswers: targetAnswers,
        quizDone: true,
        quizPreview: false,
        priority: picked?.id || prev.priority,
        analysis
      }
    }, { abortOnSaveError: true })
  }

  const resetQuiz = () => {
    return commitState(
      (prev) => ({
        ...prev,
        quizAnswers: {},
        quizDone: false,
        quizPreview: false,
        analysis: null
      }),
      { successMessage: 'アンケートのお答えを消去しました', abortOnSaveError: true }
    )
  }

  const getQuizStatus = () => {
    const flow = computeQuizFlow(state.quizAnswers)
    const { pct, answeredCount, totalCount } = computeQuizProgress(state.quizAnswers, flow)
    const isCompleted = Boolean(state.quizDone)
    const isInProgress = !isCompleted && answeredCount > 0
    return {
      flow,
      pct,
      totalCount,
      answeredCount,
      remainingCount: Math.max(0, totalCount - answeredCount),
      isCompleted,
      isInProgress
    }
  }

  const addWish = (text) => {
    const newWish = {
      id: `w_${Date.now()}`,
      text,
      done: false
    }
    return commitState(
      (prev) => ({
        ...prev,
        wishes: [newWish, ...prev.wishes]
      }),
      { successMessage: 'やってみたいことを登録しました', abortOnSaveError: true }
    )
  }

  const toggleWish = (wishId) => {
    const target = latestStateRef.current.wishes.find((w) => w.id === wishId)
    const nextDone = !target?.done
    const msg = nextDone && target?.text ? `「${target.text}」を達成しました！` : undefined
    return commitState(
      (prev) => ({
        ...prev,
        wishes: prev.wishes.map((w) => (w.id === wishId ? { ...w, done: nextDone } : w)),
        rewardWishId: nextDone && prev.rewardWishId === wishId ? null : prev.rewardWishId
      }),
      { successMessage: msg }
    )
  }

  const deleteWish = (wishId) => {
    return commitState(
      (prev) => ({
        ...prev,
        wishes: prev.wishes.filter((w) => w.id !== wishId),
        rewardWishId: prev.rewardWishId === wishId ? null : prev.rewardWishId
      }),
      { successMessage: 'やってみたいことを削除しました' }
    )
  }

  const setRewardWish = (wishId) => {
    return commitState(
      (prev) => ({
        ...prev,
        rewardWishId: wishId || null
      }),
      { successMessage: wishId ? 'ごほうび目標に設定しました' : 'ごほうび目標を解除しました' }
    )
  }

  const addAndSetRewardWish = (text) => {
    const trimmed = String(text || '').trim()
    if (!trimmed) return false
    return commitState(
      (prev) => {
        const existing = prev.wishes.find((w) => w.text === trimmed && !w.done)
        if (existing) {
          return {
            ...prev,
            rewardWishId: existing.id
          }
        }
        const newWish = {
          id: `w_${Date.now()}`,
          text: trimmed,
          done: false
        }
        return {
          ...prev,
          wishes: [newWish, ...prev.wishes],
          rewardWishId: newWish.id
        }
      },
      { successMessage: `「${trimmed}」をごほうび目標に設定しました`, abortOnSaveError: true }
    )
  }

  const addMemo = ({ cat, title, text, tag, image }) => {
    const memoId = `m_${Date.now()}`
    const newMemo = {
      id: memoId,
      cat,
      title,
      text,
      image: image || null,
      date: new Date().toLocaleDateString('ja-JP', { year: 'numeric', month: 'long', day: 'numeric' }),
      tag: tag || ''
    }
    if (image && ownerSessionRef.current?.token) {
      pendingPhotoOpsRef.current.set(memoId, { type: 'put', dataUrl: image })
      persistSyncMeta()
    }
    return commitState(
      (prev) => ({
        ...prev,
        memos: [newMemo, ...prev.memos]
      }),
      { successMessage: '思い出を保存しました', abortOnSaveError: true }
    )
  }

  const updateMemo = (id, partial) => {
    const prevMemo = latestStateRef.current.memos.find((m) => m.id === id)
    if (partial.image !== undefined && ownerSessionRef.current?.token) {
      if (partial.image) {
        pendingPhotoOpsRef.current.set(id, { type: 'put', dataUrl: partial.image })
      } else if (prevMemo?.image) {
        pendingPhotoOpsRef.current.set(id, { type: 'delete' })
      }
      persistSyncMeta()
    }
    return commitState(
      (prev) => ({
        ...prev,
        memos: prev.memos.map((m) => (m.id === id ? { ...m, ...partial } : m))
      }),
      { successMessage: '思い出を更新しました', abortOnSaveError: true }
    )
  }

  const deleteMemo = (id) => {
    const prevMemo = latestStateRef.current.memos.find((m) => m.id === id)
    if (prevMemo?.image && ownerSessionRef.current?.token) {
      pendingPhotoOpsRef.current.set(id, { type: 'delete' })
      persistSyncMeta()
    }
    return commitState(
      (prev) => ({
        ...prev,
        memos: prev.memos.filter((m) => m.id !== id)
      }),
      { successMessage: '思い出を削除しました' }
    )
  }

  const addTalkLog = ({ partner, decided, pending, memo }) => {
    const newLog = {
      id: `t_${Date.now()}`,
      date: new Date().toLocaleDateString('ja-JP', { year: 'numeric', month: 'long', day: 'numeric' }),
      partner,
      decided,
      pending,
      memo
    }
    return commitState(
      (prev) => ({
        ...prev,
        talkLogs: [newLog, ...prev.talkLogs]
      }),
      { successMessage: '話し合いを記録しました', abortOnSaveError: true }
    )
  }

  const deleteTalkLog = (id) => {
    return commitState(
      (prev) => ({
        ...prev,
        talkLogs: prev.talkLogs.filter((t) => t.id !== id)
      }),
      { successMessage: '話し合いの記録を削除しました' }
    )
  }

  const loadSamplePreset = () => {
    if (ownerSessionRef.current?.token) {
      ;(latestStateRef.current.memos || []).forEach((m) => {
        if (m?.id && m.image) {
          pendingPhotoOpsRef.current.set(String(m.id), { type: 'delete' })
        }
      })
      persistSyncMeta()
    }
    const sample = sampleState()
    return commitState(sample, { successMessage: '入力例（お試しデータ）を読み込みました' })
  }

  const saveApiKey = (nextKey) => {
    const res = saveStoredApiKey(nextKey)
    if (!res.ok) {
      toast(res.error)
      return false
    }
    const updated = res.key || ''
    setApiKey(updated)
    toast(updated ? 'AI用のキーを保存しました' : 'AI用のキーを消去しました')
    return true
  }

  const removeApiKey = () => {
    const res = clearStoredApiKey()
    if (!res.ok) {
      toast(res.error)
      return false
    }
    setApiKey('')
    toast('AI用のキーを消去しました')
    return true
  }

  const resetAllData = async () => {
    const session = ownerSessionRef.current
    if (syncTimerRef.current) {
      clearTimeout(syncTimerRef.current)
      syncTimerRef.current = null
    }
    dirtyRef.current = false
    pendingPhotoOpsRef.current.clear()
    localUpdatedAtRef.current = null
    writeSyncMeta(null)

    if (session?.token) {
      try {
        await deleteCloudNotebook(session.token)
      } catch (err) {
        toast(err?.message || 'データの削除に失敗しました。もう一度お試しください')
        return false
      }
    }

    clearOwnerSession()
    ownerSessionRef.current = null
    setOwnerSessionState(null)

    try {
      localStorage.removeItem(STORAGE_KEY)
      setSaveError(null)
    } catch (e) {
      setSaveError(classifyStorageError(e))
    }
    clearStoredApiKey()
    clearAiChatHistory()
    setApiKey('')
    const blank = defaultState()
    latestStateRef.current = blank
    setState(blank)
    setShareSettings(DEFAULT_SHARE_SETTINGS)
    setConsultCards([])
    setConflictData(null)
    setCloudError(null)
    setCloudStatus('uninitialized')
    toast('すべてのデータを消去しました')
    return true
  }

  const calcProgress = () => computeHomeProgress(state)
  const familyUnread = getUnreadFamilyActivity(consultCards, lastSeenFamilyAt)

  const useServerProxy = serverAiAvailable && !apiKey

  const value = {
    state,
    ownerSession,
    hasOwnerSession: Boolean(ownerSession?.token),
    cloudApiAvailable,
    cloudStatus,
    cloudError,
    conflictData,
    lastSyncedAt,
    shareSettings,
    consultCards,
    unreadFamilyCount: familyUnread.unreadCount,
    latestFamilyActivity: familyUnread.latest,
    markFamilySeen,
    createCloudAccount,
    recoverCloudAccount,
    resolveCloudConflict,
    disconnectLocalDevice,
    updateCloudPin,
    saveShareSettings,
    startFamilyShare,
    refreshConsultCards,
    sendConsultCard,
    replyToConsultCard,
    toggleConsultCardStatus,
    removeConsultCard,
    apiKey,
    hasPersonalApiKey: Boolean(apiKey),
    serverAiAvailable,
    useServerProxy,
    hasApiKey: Boolean(apiKey) || serverAiAvailable,
    saveApiKey,
    removeApiKey,
    saveError,
    loadError,
    clearSaveError,
    clearLoadError,
    retrySave,
    calcProgress,
    getQuizStatus,
    updateItemStatus,
    toggleItemStep,
    setItemPriority,
    updateSettings,
    setTextSize,
    cycleTextSize,
    saveQuizProgress,
    saveQuizAnswer,
    previewPartialQuiz,
    finishQuiz,
    resetQuiz,
    addWish,
    toggleWish,
    deleteWish,
    setRewardWish,
    addAndSetRewardWish,
    addMemo,
    updateMemo,
    deleteMemo,
    addTalkLog,
    deleteTalkLog,
    loadSamplePreset,
    resetAllData,
    toast
  }

  return (
    <AppContext.Provider value={value}>
      {children}
      {toastMessage && (
        <div className="toast" role="status" aria-live="polite">
          {toastMessage}
        </div>
      )}
    </AppContext.Provider>
  )
}
