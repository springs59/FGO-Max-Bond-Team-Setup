import 'fake-indexeddb/auto'
import assert from 'node:assert/strict'
import { PROFILES_KEY, importAccountProfile, loadAccountProfiles, currentAccountProfile, hydrateAccountStatistics, removeAccountProfile } from './account-profiles.js'
import { cacheAccountStatistics, getAccountStatistics } from './account-statistics-store.js'

const map = new Map()
let quota = 250000
const store = {
  getItem: (key) => map.get(key) ?? null,
  setItem: (key, value) => { if (value.length > quota) throw new Error('QuotaExceededError'); map.set(key, value) },
  removeItem: (key) => map.delete(key),
}
const huge = 'x'.repeat(600000)
const account = (id) => ({ ok: true, region: 'CN', masterLv: 150, servants: [{ id }], ces: [], eventState: { events: [] }, questClears: [], statistics: { version: 2, huge } })

// More than two old-size profiles would exceed Android WebView's localStorage
// quota. Persist only compact profiles there and keep the full keepsake snapshot
// in IndexedDB; the live cache must still expose statistics to render paths.
const first = importAccountProfile(account(900001), { store, name: 'First' })
assert.ok(map.get(PROFILES_KEY).length < quota, 'localStorage payload must not contain the huge statistics')
assert.equal(currentAccountProfile('CN', store).account.statistics.huge.length, huge.length)
const second = importAccountProfile(account(900002), { store, name: 'Second' })
assert.ok(map.get(PROFILES_KEY).length < quota)
assert.equal(loadAccountProfiles(store).profiles.length, 2)
assert.equal(map.get(PROFILES_KEY).includes('"statistics"'), false)
assert.equal(loadAccountProfiles(store).profiles.every((p) => p.account.statistics?.huge === huge), true)
assert.equal(currentAccountProfile('CN', store).id, second.id)

// Verify the data is actually in IndexedDB, not merely in the synchronous cache.
await new Promise((resolve) => setTimeout(resolve, 50))
cacheAccountStatistics(first.id, null)
assert.equal((await getAccountStatistics(first.id)).huge.length, huge.length)

// Old v1 profiles embedded statistics in localStorage. Boot migration writes
// them to IndexedDB and then rewrites the storage record without statistics.
const legacyId = 'legacy-master'
map.set(PROFILES_KEY, JSON.stringify({ version: 1, next: 2, active: { CN: legacyId }, profiles: [{ id: legacyId, region: 'CN', name: 'Legacy', savedAt: 1, planner: null, account: account(900003) }] }))
await hydrateAccountStatistics(store)
assert.equal(map.get(PROFILES_KEY).includes('"statistics"'), false)
assert.equal(currentAccountProfile('CN', store).account.statistics.huge.length, huge.length)
cacheAccountStatistics(legacyId, null)
assert.equal((await getAccountStatistics(legacyId)).huge.length, huge.length)

removeAccountProfile(legacyId, store)
assert.equal(await getAccountStatistics(legacyId), null)
console.log('Account statistics storage: quota-safe compact profiles, IndexedDB cache, legacy migration and deletion passed')
