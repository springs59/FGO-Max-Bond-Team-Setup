// Original login responses are much larger than the parsed account profiles.
// Keep them out of localStorage so future parser updates can re-read the same
// untouched bytes without making the user capture the account again.

const DB_NAME = 'fgo-account-raw-v1'
const STORE = 'raw'
let opening = null

function openDB() {
  if (opening) return opening
  opening = new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') { reject(new Error('浏览器不支持 IndexedDB')); return }
    const request = indexedDB.open(DB_NAME, 1)
    request.onupgradeneeded = () => { if (!request.result.objectStoreNames.contains(STORE)) request.result.createObjectStore(STORE) }
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => { opening = null; reject(request.error) }
  })
  return opening
}

async function digestHex(bytes) {
  if (!globalThis.crypto?.subtle) return ''
  try {
    const digest = await crypto.subtle.digest('SHA-256', bytes)
    return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('')
  } catch { return '' }
}

export async function putRawCapture(profileId, { bytes, name = 'capture.raw.php' } = {}) {
  if (!profileId) throw new Error('缺少账号档案标识')
  const data = bytes instanceof Uint8Array ? bytes.slice() : new Uint8Array(bytes)
  if (!data.length) throw new Error('原始抓包为空')
  const digest = await digestHex(data)
  const record = { profileId, name: String(name || 'capture.raw.php'), size: data.length, sha256: digest, savedAt: Date.now(), bytes: data }
  const db = await openDB()
  await new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, 'readwrite')
    tx.objectStore(STORE).put(record, profileId)
    tx.oncomplete = resolve
    tx.onabort = () => reject(tx.error || new Error('原始抓包保存失败'))
    tx.onerror = () => reject(tx.error || new Error('原始抓包保存失败'))
  })
  return { ...record, bytes: undefined }
}

export async function getRawCapture(profileId) {
  if (!profileId) return null
  const db = await openDB()
  return new Promise((resolve, reject) => {
    const request = db.transaction(STORE).objectStore(STORE).get(profileId)
    request.onsuccess = () => resolve(request.result || null)
    request.onerror = () => reject(request.error)
  })
}

export async function deleteRawCapture(profileId) {
  if (!profileId) return
  const db = await openDB()
  await new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, 'readwrite')
    tx.objectStore(STORE).delete(profileId)
    tx.oncomplete = resolve
    tx.onabort = () => reject(tx.error)
  })
}
