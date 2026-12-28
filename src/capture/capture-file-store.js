// Full login responses are stored as original .raw.php files in the native
// app's local captures folder. Same account/server name overwrites the old
// file. Browser-only builds keep using explicit file import.
const toBase64 = (bytes) => {
  const view = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes)
  let output = ''
  for (let offset = 0; offset < view.length; offset += 0x8000) output += String.fromCharCode(...view.subarray(offset, offset + 0x8000))
  return btoa(output)
}
const fromBase64 = (text) => Uint8Array.from(atob(String(text || '')), (c) => c.charCodeAt(0))

export function hasCaptureFiles(scope = globalThis) {
  return typeof scope.fgoDesktop?.captureFileSave === 'function' || typeof scope.FgoAndroid?.captureFileSave === 'function'
}
export async function captureFolderPath(scope = globalThis) {
  if (typeof scope.fgoDesktop?.captureFileFolder === 'function') return await scope.fgoDesktop.captureFileFolder()
  if (typeof scope.FgoAndroid?.captureFileFolder === 'function') return String(scope.FgoAndroid.captureFileFolder())
  return ''
}
export async function saveCaptureFile(name, bytes, scope = globalThis) {
  const encoded = toBase64(bytes)
  if (typeof scope.fgoDesktop?.captureFileSave === 'function') {
    const result = await scope.fgoDesktop.captureFileSave(name, encoded)
    return { name: result.name, size: result.size, path: result.path || '' }
  }
  if (typeof scope.FgoAndroid?.captureFileSave === 'function') {
    const result = JSON.parse(scope.FgoAndroid.captureFileSave(name, encoded))
    if (result.error) throw new Error(result.error)
    return result
  }
  throw new Error('当前版本不支持保存原始抓包到本地文件夹')
}
export async function readCaptureFile(name, scope = globalThis) {
  let result
  if (typeof scope.fgoDesktop?.captureFileRead === 'function') result = await scope.fgoDesktop.captureFileRead(name)
  else if (typeof scope.FgoAndroid?.captureFileRead === 'function') result = JSON.parse(scope.FgoAndroid.captureFileRead(name))
  else throw new Error('当前版本不支持读取本地抓包文件')
  if (result?.error) throw new Error(result.error)
  return { name: result.name || name, size: result.size ?? 0, mtime: result.mtime || 0, bytes: fromBase64(result.body), path: result.path || '' }
}
export async function deleteCaptureFile(name, scope = globalThis) {
  if (!name) return
  if (typeof scope.fgoDesktop?.captureFileDelete === 'function') await scope.fgoDesktop.captureFileDelete(name)
  else if (typeof scope.FgoAndroid?.captureFileDelete === 'function') { const result = JSON.parse(scope.FgoAndroid.captureFileDelete(name)); if (result.error) throw new Error(result.error) }
}
