import assert from 'node:assert/strict'
import { hasCaptureFiles, saveCaptureFile, readCaptureFile, deleteCaptureFile, captureFolderPath } from './capture-file-store.js'

let saved = null, deleted = null
const bytes = Uint8Array.from([0, 1, 2, 250, 251, 252])
const desktopScope = {
  fgoDesktop: {
    captureFileSave(name, base64) {
      assert.equal(this, desktopScope.fgoDesktop)
      saved = { name, base64 }
      return Promise.resolve({ name, size: bytes.length, path: 'C:/Documents/FGO Bond/captures/' + name })
    },
    captureFileRead(name) {
      assert.equal(this, desktopScope.fgoDesktop)
      return Promise.resolve({ name, size: bytes.length, body: saved.base64 })
    },
    captureFileDelete(name) { assert.equal(this, desktopScope.fgoDesktop); deleted = name; return Promise.resolve(true) },
    captureFileFolder() { return Promise.resolve('C:/Documents/FGO Bond/captures') },
  },
}
assert.equal(hasCaptureFiles(desktopScope), true)
const out = await saveCaptureFile('FGO-CN-900001.raw.php', bytes, desktopScope)
assert.equal(out.name, 'FGO-CN-900001.raw.php')
assert.deepEqual([...saved.base64].slice(0, 4), [...btoa(String.fromCharCode(...bytes))].slice(0, 4))
assert.deepEqual([...(await readCaptureFile('FGO-CN-900001.raw.php', desktopScope)).bytes], [...bytes])
await deleteCaptureFile('FGO-CN-900001.raw.php', desktopScope)
assert.equal(deleted, 'FGO-CN-900001.raw.php')
assert.equal(await captureFolderPath(desktopScope), 'C:/Documents/FGO Bond/captures')

let androidSaved = null
const androidScope = {
  FgoAndroid: {
    captureFileSave(name, base64) { assert.equal(this, androidScope.FgoAndroid); androidSaved = { name, base64 }; return JSON.stringify({ name, size: bytes.length, path: '/captures/' + name }) },
    captureFileRead(name) { assert.equal(this, androidScope.FgoAndroid); return JSON.stringify({ name, body: androidSaved.base64, size: bytes.length }) },
    captureFileDelete() { return '{}' },
    captureFileFolder() { return '/captures' },
  },
}
assert.equal(hasCaptureFiles(androidScope), true)
await saveCaptureFile('FGO-CN-900002.raw.php', bytes, androidScope)
assert.deepEqual([...(await readCaptureFile('FGO-CN-900002.raw.php', androidScope)).bytes], [...bytes])
assert.equal(await captureFolderPath(androidScope), '/captures')
assert.equal(hasCaptureFiles({}), false)

console.log('capture file store tests passed')
