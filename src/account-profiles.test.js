import assert from 'node:assert/strict'
import { loadAccountProfiles, importAccountProfile, currentAccountProfile, selectAccountProfile, updateAccountProfile, removeAccountProfile, PROFILES_KEY } from './account-profiles.js'
import { saveImportedAccount } from './user-data.js'
import { parseAccountProfilesFile } from './account.js'
const map = new Map(), store = { getItem: k => map.get(k) || null, setItem: (k,v) => map.set(k,v), removeItem: k => map.delete(k) }
const a = (region,id) => ({ ok: true, region, servants: [{ id, bondLv: 5 }], ces: [] })
saveImportedAccount(a('CN',1),100,store); saveImportedAccount(a('JP',2),101,store)
assert.equal(loadAccountProfiles(store).profiles.length,2)
const first = currentAccountProfile('CN',store)
const second = importAccountProfile(a('CN',3),{store,name:'备用号'})
assert.equal(loadAccountProfiles(store).profiles.length,3)
assert.equal(currentAccountProfile('CN',store).id,second.id)
updateAccountProfile(first.id,{planner:{lockIds:[1],costLimit:'55'}},store)
selectAccountProfile(first.id,store)
assert.deepEqual(currentAccountProfile('CN',store).planner.lockIds,[1])
importAccountProfile(a('CN',4),{id:first.id,store})
assert.equal(currentAccountProfile('CN',store).account.servants[0].id,4)
assert.deepEqual(currentAccountProfile('CN',store).planner.lockIds,[1])
assert.equal(loadAccountProfiles(store).profiles.find(p=>p.id===second.id).account.servants[0].id,3)
assert.throws(()=>importAccountProfile(a('JP',9),{id:first.id,store}),/区服/)
removeAccountProfile(first.id,store)
assert.equal(currentAccountProfile('CN',store).id,second.id)
assert.equal(currentAccountProfile('JP',store).account.servants[0].id,2)
removeAccountProfile(second.id,store)
assert.equal(currentAccountProfile('CN',store),null)
assert.equal(loadAccountProfiles(store).profiles.length,1)
map.set(PROFILES_KEY,'broken')
assert.match(loadAccountProfiles(store).error,/原数据已保留/)
assert.throws(()=>importAccountProfile(a('CN',8),{store}),/无法读取/)
assert.equal(map.get(PROFILES_KEY),'broken')
const imported=await parseAccountProfilesFile({users:[{region:'cn',svtStatus:{100100:{svtId:100100,bondLv:5}}},{region:'jp',svtStatus:{200100:{svtId:200100,bondLv:6}}}]})
assert.equal(imported.ok,true)
assert.equal(imported.accounts.length,2)
assert.deepEqual(imported.accounts.map(a=>a.servants.map(s=>s.id)),[[100100],[200100]])
assert.deepEqual(imported.accounts.map(a=>a.region),['CN','JP'])

const freshStore = () => {
  const data = new Map()
  return { data, getItem: k => data.get(k) || null, setItem: (k, v) => data.set(k, v), removeItem: k => data.delete(k) }
}
const withIdentity = (region, id, uid, masterName) => ({
  ok: true, region, uid, masterName, servants: [{ id, bondLv: 5 }], ces: [],
})

{
  const s = freshStore()
  const first = importAccountProfile(withIdentity('CN', 1, '1001', '御主甲'), { store: s })
  assert.equal(first.name, '御主甲')
  assert.equal(first.uid, '1001')
  assert.equal(first.masterName, '御主甲')
  assert.equal(first.account.uid, '1001')
  assert.equal(first.account.masterName, '御主甲')
  assert.equal(loadAccountProfiles(s).profiles.length, 1)
  updateAccountProfile(first.id, { planner: { lockIds: [7], costLimit: '99' } }, s)

  const again = importAccountProfile(withIdentity('CN', 2, '1001', '御主甲改名'), { store: s })
  assert.equal(again.id, first.id)
  assert.equal(again.name, '御主甲改名')
  assert.equal(again.account.servants[0].id, 2)
  assert.equal(again.uid, '1001')
  assert.equal(loadAccountProfiles(s).profiles.length, 1)
  assert.equal(loadAccountProfiles(s).active.CN, first.id)
  const kept = loadAccountProfiles(s).profiles[0]
  assert.equal(kept.id, first.id)
  assert.deepEqual(kept.planner.lockIds, [7])
  assert.equal(kept.planner.costLimit, '99')

  const persisted = JSON.parse(s.getItem(PROFILES_KEY))
  assert.equal(persisted.profiles.length, 1)
  assert.equal(persisted.profiles[0].uid, '1001')
  assert.equal(persisted.profiles[0].masterName, '御主甲改名')
  assert.equal(persisted.profiles[0].account.uid, '1001')
  assert.equal(persisted.profiles[0].account.masterName, '御主甲改名')

  // Same UID in another region is a different account.
  const jp = importAccountProfile(withIdentity('JP', 3, '1001', '日服御主'), { store: s })
  assert.notEqual(jp.id, first.id)
  assert.equal(loadAccountProfiles(s).profiles.length, 2)

  // A shared nickname with a different UID must stay separate.
  const otherUid = importAccountProfile(withIdentity('CN', 4, '2002', '御主甲改名'), { store: s })
  assert.notEqual(otherUid.id, first.id)
  assert.equal(loadAccountProfiles(s).profiles.length, 3)

  const backToFirst = importAccountProfile(withIdentity('CN', 5, '1001', '御主甲'), { store: s })
  assert.equal(backToFirst.id, first.id)
  assert.equal(backToFirst.name, '御主甲')
  assert.equal(backToFirst.account.servants[0].id, 5)
  assert.deepEqual(backToFirst.planner.lockIds, [7])
  assert.equal(loadAccountProfiles(s).profiles.length, 3)
  assert.equal(loadAccountProfiles(s).profiles.find(p => p.id === otherUid.id).account.servants[0].id, 4)
}

{
  const s = freshStore()
  const explicit = importAccountProfile(withIdentity('CN', 10, '3001', '游戏昵称'), { store: s, name: ' 自定义名字 ' })
  assert.equal(explicit.name, '自定义名字')
  updateAccountProfile(explicit.id, { name: '手动重命名' }, s)

  // Without an incoming nickname the manual name survives a refresh.
  const refreshed = importAccountProfile(withIdentity('CN', 11, '3001', ''), { store: s })
  assert.equal(refreshed.id, explicit.id)
  assert.equal(refreshed.name, '手动重命名')

  // An incoming in-game nickname becomes the default display name again.
  const autoNamed = importAccountProfile(withIdentity('CN', 12, '3001', '游戏昵称'), { store: s })
  assert.equal(autoNamed.id, explicit.id)
  assert.equal(autoNamed.name, '游戏昵称')

  // A refresh file without identity (e.g. Chaldea userdata) keeps the profile's UID.
  const identityKept = importAccountProfile({
    ok: true, region: 'CN', servants: [{ id: 13, bondLv: 5 }], ces: [],
  }, { id: explicit.id, store: s })
  assert.equal(identityKept.id, explicit.id)
  assert.equal(identityKept.uid, '3001')
  assert.equal(identityKept.account.uid, '')
  assert.equal(identityKept.name, '游戏昵称')
  const matchedAgain = importAccountProfile(withIdentity('CN', 14, '3001', ''), { store: s })
  assert.equal(matchedAgain.id, explicit.id)
  assert.equal(matchedAgain.uid, '3001')
  assert.equal(loadAccountProfiles(s).profiles.length, 1)

  // Missing UIDs never identify an account, so imports still append.
  const noUidA = importAccountProfile(a('CN', 20), { store: s })
  const noUidB = importAccountProfile(a('CN', 21), { store: s })
  assert.notEqual(noUidA.id, noUidB.id)
  assert.equal(loadAccountProfiles(s).profiles.length, 3)
  assert.equal(loadAccountProfiles(s).profiles.find(p => p.id === noUidA.id).account.servants[0].id, 20)
  assert.equal(loadAccountProfiles(s).profiles.find(p => p.id === noUidB.id).account.servants[0].id, 21)
}

{
  // Old profiles only had the master identity nested inside statistics. It must
  // be promoted before statistics is stripped, so re-import still finds them.
  const s = freshStore()
  s.setItem(PROFILES_KEY, JSON.stringify({
    version: 1,
    next: 2,
    active: { CN: 'account-1' },
    profiles: [{
      id: 'account-1',
      region: 'CN',
      name: '旧名字',
      planner: { lockIds: [11], costLimit: '55' },
      account: {
        ok: true,
        region: 'CN',
        servants: [{ id: 1, bondLv: 5 }],
        ces: [],
        statistics: { master: { userId: '9001', name: '旧御主昵称' } },
      },
    }],
  }))
  const loaded = loadAccountProfiles(s)
  assert.equal(loaded.profiles.length, 1)
  const legacy = loaded.profiles[0]
  assert.equal(legacy.account.uid, '9001')
  assert.equal(legacy.account.masterName, '旧御主昵称')
  assert.equal(legacy.uid, '9001')
  assert.equal(legacy.masterName, '旧御主昵称')
  assert.equal(Object.prototype.hasOwnProperty.call(legacy.account, 'statistics'), false)

  const upgraded = importAccountProfile(withIdentity('CN', 2, '9001', '新御主昵称'), { store: s })
  assert.equal(upgraded.id, 'account-1')
  assert.equal(upgraded.name, '新御主昵称')
  assert.equal(upgraded.account.servants[0].id, 2)
  assert.deepEqual(upgraded.planner.lockIds, [11])
  assert.equal(upgraded.planner.costLimit, '55')
  assert.equal(loadAccountProfiles(s).profiles.length, 1)
  const persisted = JSON.parse(s.getItem(PROFILES_KEY))
  assert.equal(persisted.profiles[0].account.uid, '9001')
  assert.equal(persisted.profiles[0].account.masterName, '新御主昵称')
  assert.equal(Object.prototype.hasOwnProperty.call(persisted.profiles[0].account, 'statistics'), false)
}

{
  // The legacy single-account slot is also upgraded to a named, identifiable profile.
  const s = freshStore()
  saveImportedAccount({
    ok: true,
    region: 'CN',
    servants: [{ id: 1, bondLv: 5 }],
    ces: [],
    statistics: { master: { userId: '8001', name: '旧单账号昵称' } },
  }, 100, s)
  const migrated = loadAccountProfiles(s)
  assert.equal(migrated.profiles.length, 1)
  assert.equal(migrated.profiles[0].name, '旧单账号昵称')
  assert.equal(migrated.profiles[0].uid, '8001')
  assert.equal(migrated.profiles[0].masterName, '旧单账号昵称')
  assert.equal(migrated.profiles[0].account.uid, '8001')
  const persisted = JSON.parse(s.getItem(PROFILES_KEY))
  assert.equal(persisted.profiles.length, 1)
  assert.equal(persisted.profiles[0].account.uid, '8001')
  assert.equal(persisted.profiles[0].account.masterName, '旧单账号昵称')
  assert.equal(persisted.profiles[0].name, '旧单账号昵称')
  assert.equal(Object.prototype.hasOwnProperty.call(persisted.profiles[0].account, 'statistics'), false)
  const refreshed = importAccountProfile(withIdentity('CN', 2, '8001', '旧单账号新昵称'), { store: s })
  assert.equal(refreshed.id, migrated.profiles[0].id)
  assert.equal(refreshed.name, '旧单账号新昵称')
  assert.equal(loadAccountProfiles(s).profiles.length, 1)
}

console.log('Account profiles: legacy migration, isolated inventories/preferences, explicit refresh, region-safe deletion and multi-user separation passed')
