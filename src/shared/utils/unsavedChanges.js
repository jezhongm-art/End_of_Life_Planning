export function hasUnsavedMemoryChanges({
  editingMemo = null,
  category = '',
  title = '',
  text = '',
  tag = '',
  image = null,
  defaultTitle = ''
}) {
  if (editingMemo) {
    return (
      String(category || '') !== String(editingMemo.cat || '') ||
      String(title || '').trim() !== String(editingMemo.title || '').trim() ||
      String(text || '').trim() !== String(editingMemo.text || '').trim() ||
      String(tag || '').trim() !== String(editingMemo.tag || '').trim() ||
      (image || null) !== (editingMemo.image || null)
    )
  }

  const trimmedTitle = String(title || '').trim()
  const trimmedDefault = String(defaultTitle || '').trim()
  const titleChanged = trimmedTitle !== '' && trimmedTitle !== trimmedDefault

  return (
    String(text || '').trim() !== '' ||
    String(tag || '').trim() !== '' ||
    Boolean(image) ||
    titleChanged
  )
}

export function hasUnsavedFamilyTalkChanges({
  activeTab = 'topics',
  partner = '',
  memo = '',
  decided = '',
  pending = ''
}) {
  if (activeTab !== 'write') return false
  return [partner, memo, decided, pending].some((val) => String(val || '').trim() !== '')
}

export function hasUnsavedWishChanges({ inputText = '' }) {
  return String(inputText || '').trim() !== ''
}

export function hasUnsavedSettingsChanges({
  nameInput = '',
  savedName = '',
  apiKeyInput = '',
  savedApiKey = ''
}) {
  return (
    String(nameInput || '').trim() !== String(savedName || '').trim() ||
    String(apiKeyInput || '').trim() !== String(savedApiKey || '').trim()
  )
}
