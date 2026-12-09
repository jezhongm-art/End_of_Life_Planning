const OWNER_SESSION_KEY = 'shukatsu_cloud_session_v1'
const FAMILY_SESSION_KEY = 'shukatsu_family_session_v1'

function getApiBase() {
  try {
    return (import.meta?.env?.VITE_API_BASE || '').replace(/\/+$/, '')
  } catch {
    return ''
  }
}

function readJsonStorage(key) {
  try {
    const raw = localStorage.getItem(key)
    if (!raw) return null
    const parsed = JSON.parse(raw)
    return parsed && typeof parsed === 'object' ? parsed : null
  } catch {
    return null
  }
}

function writeJsonStorage(key, value) {
  try {
    if (value) {
      localStorage.setItem(key, JSON.stringify(value))
    } else {
      localStorage.removeItem(key)
    }
    return true
  } catch {
    return false
  }
}

export function getOwnerSession() {
  const s = readJsonStorage(OWNER_SESSION_KEY)
  if (s?.token && s?.recoveryCode) {
    return s
  }
  return null
}

export function saveOwnerSession(session) {
  return writeJsonStorage(OWNER_SESSION_KEY, session)
}

export function clearOwnerSession() {
  return writeJsonStorage(OWNER_SESSION_KEY, null)
}

export function getFamilySession() {
  const s = readJsonStorage(FAMILY_SESSION_KEY)
  if (s?.token && s?.shareCode) {
    return s
  }
  return null
}

export function saveFamilySession(session) {
  return writeJsonStorage(FAMILY_SESSION_KEY, session)
}

export function clearFamilySession() {
  return writeJsonStorage(FAMILY_SESSION_KEY, null)
}

export class CloudApiError extends Error {
  constructor(message, { status = 0, code = null, data = null } = {}) {
    super(message)
    this.name = 'CloudApiError'
    this.status = status
    this.code = code
    this.data = data
  }
}

async function apiRequest(path, { method = 'GET', body, token } = {}) {
  const url = `${getApiBase()}${path}`
  const headers = {}
  if (body !== undefined) {
    headers['Content-Type'] = 'application/json'
  }
  if (token) {
    headers.Authorization = `Bearer ${token}`
  }

  let response
  try {
    response = await fetch(url, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined
    })
  } catch {
    throw new CloudApiError(
      '通信できませんでした。インターネットの接続状態をお確かめのうえ、もう一度お試しください。',
      { status: 0, code: 'NETWORK_ERROR' }
    )
  }

  const contentType = (response.headers.get('content-type') || '').toLowerCase()
  if (!contentType.includes('application/json')) {
    throw new CloudApiError(
      '現在この画面では保存機能を利用できません。公開ページから開き直してください。',
      { status: response.status, code: 'NON_JSON_RESPONSE' }
    )
  }

  let data = null
  try {
    data = await response.json()
  } catch {
    data = null
  }

  if (!response.ok || !data?.ok) {
    const message =
      data?.error ||
      (response.status === 401
        ? '接続の有効期限が切れています。控えIDまたは招待リンクから入り直してください。'
        : '通信に失敗しました。しばらくしてからもう一度お試しください。')
    throw new CloudApiError(message, {
      status: response.status,
      code: data?.code || null,
      data
    })
  }

  return data
}

export function stripImagesForSync(state) {
  if (!state || typeof state !== 'object') return state
  return {
    ...state,
    memos: Array.isArray(state.memos)
      ? state.memos.map((m) => ({ ...m, image: null }))
      : []
  }
}

export async function checkCloudStatus(fetchFn = globalThis.fetch) {
  const url = `${getApiBase()}/api/cloud/status`
  try {
    const response = await fetchFn(url, { method: 'GET' })
    const contentType = (response.headers.get('content-type') || '').toLowerCase()
    if (!response.ok || !contentType.includes('application/json')) {
      return { available: false }
    }
    const data = await response.json().catch(() => null)
    return { available: Boolean(data?.ok && data?.available) }
  } catch {
    return { available: false }
  }
}

export async function initCloudNotebook({ pin, name, textSize, initialState }) {
  return apiRequest('/api/cloud/init', {
    method: 'POST',
    body: {
      pin,
      name,
      textSize,
      initialState: stripImagesForSync(initialState)
    }
  })
}

export async function recoverCloudNotebook({ recoveryCode, pin }) {
  return apiRequest('/api/cloud/recover', {
    method: 'POST',
    body: { recoveryCode, pin }
  })
}

export async function fetchCloudNotebook(token) {
  return apiRequest('/api/cloud/notebook', {
    method: 'GET',
    token
  })
}

export async function saveCloudNotebook(token, { expectedRevision, state }) {
  return apiRequest('/api/cloud/notebook', {
    method: 'PUT',
    token,
    body: {
      expectedRevision,
      state: stripImagesForSync(state)
    }
  })
}

export async function uploadMemoPhoto(token, memoId, dataUrl) {
  return apiRequest(`/api/cloud/photos/${encodeURIComponent(memoId)}`, {
    method: 'PUT',
    token,
    body: { dataUrl }
  })
}

export async function deleteMemoPhoto(token, memoId) {
  return apiRequest(`/api/cloud/photos/${encodeURIComponent(memoId)}`, {
    method: 'DELETE',
    token,
    body: {}
  })
}

export async function changeCloudPin(token, { currentPin, newPin }) {
  return apiRequest('/api/cloud/pin', {
    method: 'POST',
    token,
    body: { currentPin, newPin }
  })
}

export async function deleteCloudNotebook(token) {
  return apiRequest('/api/cloud/notebook', {
    method: 'DELETE',
    token,
    body: {}
  })
}

export async function updateShareSettings(token, payload) {
  return apiRequest('/api/cloud/share', {
    method: 'PUT',
    token,
    body: payload
  })
}

export async function joinFamilyRoom({ shareCode, passcode, memberName }) {
  return apiRequest('/api/family-room/join', {
    method: 'POST',
    body: { shareCode, passcode, memberName }
  })
}

export async function fetchFamilyRoomView(token) {
  return apiRequest('/api/family-room/view', {
    method: 'GET',
    token
  })
}

export async function createConsultCard(token, { topicTag, title, body }) {
  return apiRequest('/api/consult-cards', {
    method: 'POST',
    token,
    body: { topicTag, title, body }
  })
}

export async function replyConsultCard(token, cardId, { body }) {
  return apiRequest(`/api/consult-cards/${encodeURIComponent(cardId)}/replies`, {
    method: 'POST',
    token,
    body: { body }
  })
}

export async function updateConsultCardStatus(token, cardId, status) {
  return apiRequest(`/api/consult-cards/${encodeURIComponent(cardId)}`, {
    method: 'PATCH',
    token,
    body: { status }
  })
}

export async function deleteConsultCard(token, cardId) {
  return apiRequest(`/api/consult-cards/${encodeURIComponent(cardId)}`, {
    method: 'DELETE',
    token,
    body: {}
  })
}
