import assert from 'node:assert/strict'
import { ACCOUNT_IMAGE_MODE_KEY, loadAccountImageMode, normalizeAccountImageMode, saveAccountImageMode } from './account-image-mode.js'

const memory = new Map()
const storage = {
  getItem(key) { return memory.has(key) ? memory.get(key) : null },
  setItem(key, value) { memory.set(key, String(value)) },
}
assert.equal(loadAccountImageMode(storage), 'art')
assert.equal(saveAccountImageMode('face', storage), true)
assert.equal(memory.get(ACCOUNT_IMAGE_MODE_KEY), 'face')
assert.equal(loadAccountImageMode(storage), 'face')
saveAccountImageMode('none', storage)
assert.equal(loadAccountImageMode(storage), 'none')
assert.equal(normalizeAccountImageMode('invalid'), 'art')
assert.equal(saveAccountImageMode('invalid', storage), true)
assert.equal(loadAccountImageMode(storage), 'art')
assert.equal(normalizeAccountImageMode('art'), 'art')

const broken = { getItem() { throw Error('blocked') }, setItem() { throw Error('blocked') } }
assert.equal(loadAccountImageMode(broken), 'art')
assert.equal(saveAccountImageMode('face', broken), false)

console.log('account image mode tests passed')
