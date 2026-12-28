// The full keepsake snapshot is intentionally much richer than the old summary
// and can approach the localStorage quota once several accounts are saved.
// Keep statistics in IndexedDB and retain only a compact account profile in
// localStorage. The synchronous memory cache lets existing render paths keep
// treating account.statistics as ordinary data after boot hydration.

const DB_NAME = 'fgo-account-statistics-v1'
const STORE = 'statistics'
const cache = new Map()
let opening = null

function openDB() {
  if (opening) return opening
  opening = new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') { reject(new Error('IndexedDB unavailable')); return }
    const request = indexedDB.open(DB_NAME, 1)
    request.onupgradeneeded = () => { if (!request.result.objectStoreNames.contains(STORE)) request.result.createObjectStore(STORE) }
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => { opening = null; reject(request.error) }
  })
  return opening
}
function deleteFromDB(profileId) {
  return openDB().then((db) => new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, 'readwrite')
    tx.objectStore(STORE).delete(profileId)
    tx.oncomplete = resolve
    tx.onabort = () => reject(tx.error)
  }))
}
export function cachedAccountStatistics(profileId) { return cache.get(profileId) || null }
export function cacheAccountStatistics(profileId, statistics) {
  if (!profileId) return
  if (statistics) cache.set(profileId, statistics)
  else cache.delete(profileId)
}
export async function putAccountStatistics(profileId, statistics) {
  if (!profileId || !statistics) return false
  cache.set(profileId, statistics)
  try {
    const db = await openDB()
    await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, 'readwrite')
      tx.objectStore(STORE).put(statistics, profileId)
      tx.oncomplete = resolve
      tx.onabort = () => reject(tx.error)
      tx.onerror = () => reject(tx.error)
    })
    return true
  } catch { return false }
}
export async function getAccountStatistics(profileId) {
  if (!profileId) return null
  if (cache.has(profileId)) return cache.get(profileId)
  try {
    const db = await openDB()
    const statistics = await new Promise((resolve, reject) => {
      const request = db.transaction(STORE).objectStore(STORE).get(profileId)
      request.onsuccess = () => resolve(request.result || null)
      request.onerror = () => reject(request.error)
    })
    if (statistics) cache.set(profileId, statistics)
    return statistics || null
  } catch { return null }
}
export function deleteAccountStatistics(profileId) {
  if (!profileId) return Promise.resolve()
  cache.delete(profileId)
  return deleteFromDB(profileId).catch(() => {})
}
