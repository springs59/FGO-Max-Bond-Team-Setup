export const ACCOUNT_IMAGE_MODE_KEY = 'fgo_bond_account_image_mode_v1'
export const ACCOUNT_IMAGE_MODES = Object.freeze(['art', 'face', 'none'])

export function normalizeAccountImageMode(value) {
  return value === 'face' || value === 'none' ? value : 'art'
}

export function loadAccountImageMode(storage) {
  try {
    const store = storage ?? globalThis.localStorage
    return normalizeAccountImageMode(store?.getItem(ACCOUNT_IMAGE_MODE_KEY))
  } catch { return 'art' }
}

export function saveAccountImageMode(value, storage) {
  try {
    const store = storage ?? globalThis.localStorage
    store.setItem(ACCOUNT_IMAGE_MODE_KEY, normalizeAccountImageMode(value))
    return true
  } catch { return false }
}
