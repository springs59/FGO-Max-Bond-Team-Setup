import { normalizeRegion, regionLabel } from './region.js'
import { loadImportedAccount } from './user-data.js'

export const PROFILES_KEY = 'fgo_bond_account_profiles_v1'
function storage(store) { try { return store || globalThis.localStorage || null } catch { return null } }
function withoutStatistics(account) {
  if (!account || !Object.prototype.hasOwnProperty.call(account, 'statistics')) return account
  const { statistics, ...compact } = account
  return compact
}
function identityText(value) {
  return value == null ? '' : String(value)
}
function identityUid(value) {
  return identityText(value).trim()
}
function profileUid(profile) {
  return identityUid(profile?.account?.uid) || identityUid(profile?.uid)
}
function displayName(value) {
  return typeof value === 'string' ? value.trim().slice(0, 60) : ''
}
function compactAccount(account, region) {
  return {
    ...account,
    region,
    uid: identityText(account.uid),
    masterName: typeof account.masterName === 'string' ? account.masterName : '',
  }
}
function promoteIdentity(profile) {
  const account = profile.account
  if (!account) return false
  // Older profiles kept identity only inside statistics, which is not
  // persisted. Promote it before dropping the snapshot.
  const master = account.statistics && typeof account.statistics === 'object' && account.statistics.master &&
    typeof account.statistics.master === 'object' ? account.statistics.master : null
  const uid = identityText(account.uid) || (master && master.userId != null ? String(master.userId) : '') || identityText(profile.uid)
  const masterName = (typeof account.masterName === 'string' ? account.masterName : '') ||
    (master && typeof master.name === 'string' ? master.name : '') ||
    (typeof profile.masterName === 'string' ? profile.masterName : '')
  let changed = false
  if (account.uid !== uid || account.masterName !== masterName) {
    account.uid = uid
    account.masterName = masterName
    changed = true
  }
  if (profile.uid !== uid || profile.masterName !== masterName) {
    profile.uid = uid
    profile.masterName = masterName
    changed = true
  }
  return changed
}
function compactValue(value) {
  return { ...value, profiles: value.profiles.map(profile => ({ ...profile, account: withoutStatistics(profile.account) })) }
}
export function loadAccountProfiles(store) {
  const s = storage(store)
  if (!s) return { version: 1, next: 1, active: {}, profiles: [] }
  const raw = s.getItem(PROFILES_KEY)
  if (raw) {
    try {
      const v = JSON.parse(raw)
      if (v.version !== 1 || !Array.isArray(v.profiles) || !Number.isInteger(v.next) || !v.active ||
        new Set(v.profiles.map(p => p.id)).size !== v.profiles.length || v.profiles.some(p => !p.id || !p.account?.ok || !['CN','JP'].includes(p.region))) throw Error()
      let migrated = false
      for (const profile of v.profiles) {
        const account = profile.account
        if (!account) continue
        if (promoteIdentity(profile)) migrated = true
        if (Object.prototype.hasOwnProperty.call(account, 'statistics')) { profile.account = withoutStatistics(account); migrated = true }
      }
      if (migrated) { try { s.setItem(PROFILES_KEY, JSON.stringify(v)) } catch { /* keep the readable copy for this session */ } }
      return v
    } catch { return { version: 1, next: 1, active: {}, profiles: [], error: '账号列表无法读取，原数据已保留。请恢复账号列表后再导入。' } }
  }
  const value = { version: 1, next: 1, active: {}, profiles: [] }
  for (const region of ['CN', 'JP']) {
    const old = loadImportedAccount(Date.now(), s, region)
    if (!old?.account?.ok) continue
    const id = `account-${value.next++}`
    const profile = { id, region, name: `${regionLabel(region)}账号 1`, ...old, planner: null }
    promoteIdentity(profile)
    profile.name = displayName(profile.masterName) || profile.name
    value.profiles.push(profile)
    value.active[region] = id
  }
  if (value.profiles.length) { try { s.setItem(PROFILES_KEY, JSON.stringify(compactValue(value))) } catch { /* legacy fallback remains readable */ } }
  return value
}
function save(value, store) {
  if (value.error) throw Error(value.error)
  const s = storage(store)
  if (!s) throw Error('本机账号存储不可用。')
  s.setItem(PROFILES_KEY, JSON.stringify(compactValue(value)))
  return value
}
export function currentAccountProfile(region, store) {
  const v = loadAccountProfiles(store), r = normalizeRegion(region)
  return v.profiles.find(p => p.id === v.active[r] && p.region === r) || null
}
export function importAccountProfile(account, { id = '', name = '', now = Date.now(), store, sourceFile } = {}) {
  if (!account?.ok) throw Error('账号数据无效。')
  const v = loadAccountProfiles(store), region = normalizeRegion(account.region)
  const nextAccount = compactAccount(account, region)
  const uid = identityUid(nextAccount.uid)
  const masterName = displayName(nextAccount.masterName)
  const explicitName = name == null ? '' : String(name).trim().slice(0, 60)
  let p = id ? v.profiles.find(p => p.id === id) : null
  if (id && (!p || p.region !== region)) throw Error('更新账号的区服不一致。')
  // Without an explicit profile id, re-importing the same in-game account
  // (same region + UID) refreshes that profile instead of creating a duplicate.
  // An empty UID cannot identify an account, and a shared nickname never merges.
  if (!p && uid) p = v.profiles.find(row => row.region === region && profileUid(row) === uid) || null
  if (!p) {
    p = {
      id: `account-${v.next++}`,
      region,
      name: explicitName || masterName || `${regionLabel(region)}账号 ${v.profiles.filter(p => p.region === region).length + 1}`,
      planner: null,
    }
    v.profiles.push(p)
  } else if (explicitName) {
    p.name = explicitName
  } else if (masterName) {
    // The account's in-game nickname is the default display name on refresh.
    p.name = masterName
  }
  // An update file that cannot carry identity (for example Chaldea userdata)
  // must not make a known profile forget which in-game account it belongs to.
  p.uid = nextAccount.uid || identityText(p.uid) || identityText(p.account?.uid)
  p.masterName = nextAccount.masterName
  p.account = nextAccount; p.savedAt = now
  if (sourceFile !== undefined) p.sourceFile = String(sourceFile || '')
  v.active[region] = p.id
  save(v, store)
  return p
}
export function selectAccountProfile(id, store) {
  const v = loadAccountProfiles(store), p = v.profiles.find(p => p.id === id)
  if (!p) throw Error('账号不存在。')
  v.active[p.region] = id; save(v, store); return p
}
export function updateAccountProfile(id, changes, store) {
  const v = loadAccountProfiles(store), p = v.profiles.find(p => p.id === id)
  if (!p) return null
  if (changes.name != null) p.name = String(changes.name).trim().slice(0, 60) || p.name
  if ('planner' in changes) p.planner = changes.planner
  if ('sourceFile' in changes) p.sourceFile = String(changes.sourceFile || '')
  save(v, store); return p
}
export function removeAccountProfile(id, store) {
  const v = loadAccountProfiles(store), p = v.profiles.find(p => p.id === id)
  if (!p) return v
  v.profiles = v.profiles.filter(p => p.id !== id)
  if (v.active[p.region] === id) v.active[p.region] = v.profiles.find(row => row.region === p.region)?.id || ''
  // Remove the old single-account fallback for this region, preventing a
  // deleted imported account from reappearing after the next restart.
  const s = storage(store)
  s?.removeItem('fgo_bond_account_v1:' + p.region)
  const legacy = s?.getItem('fgo_bond_account_v1')
  try { if (legacy && normalizeRegion(JSON.parse(legacy).account?.region) === p.region) s.removeItem('fgo_bond_account_v1') } catch { s.removeItem('fgo_bond_account_v1') }
  return save(v, store)
}
