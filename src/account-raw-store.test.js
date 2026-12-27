import 'fake-indexeddb/auto'
import assert from 'node:assert/strict'
import { putRawCapture, getRawCapture, deleteRawCapture } from './account-raw-store.js'

const original = new TextEncoder().encode('eyJyZXNwb25zZSI6W3sicmVzQ29kZSI6IjAwIn1dfQ==\n')
const saved = await putRawCapture('profile-test', { bytes: original, name: 'u100144706013.raw.php' })
assert.equal(saved.size, original.length)
assert.equal(saved.name, 'u100144706013.raw.php')
assert.equal(saved.bytes, undefined)

const loaded = await getRawCapture('profile-test')
assert.deepEqual([...loaded.bytes], [...original])
assert.equal(loaded.sha256.length, 64)
assert.equal(await getRawCapture('missing-profile'), null)

await deleteRawCapture('profile-test')
assert.equal(await getRawCapture('profile-test'), null)
await assert.rejects(() => putRawCapture('', { bytes: original }))
console.log('account-raw-store tests passed')
