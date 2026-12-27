// Compact, read-only statistics derived from an FGO login response.
// Keep this layer tolerant: newer game versions may omit optional tables or
// rename scalar fields, so every calculation falls back to a missing value
// instead of making an account file unusable.

export const ACCOUNT_STATISTICS_VERSION = 1

const CE_ID_MIN = 9300000
const num = (value) => {
  if (value === '' || value == null) return 0
  const result = Number(value)
  return Number.isFinite(result) ? result : 0
}
const rowsOf = (value) => {
  if (Array.isArray(value)) return value.filter((row) => row && typeof row === 'object')
  if (value && typeof value === 'object') return Object.values(value).filter((row) => row && typeof row === 'object')
  return []
}
const fields = (row, names) => names.map((name) => num(row?.[name]))

/** Merge the three common response caches without double-counting rows. */
function cacheTables(root) {
  const cache = root?.cache
  const bags = ['replaced', 'updated', 'delta'].map((key) => cache?.[key]).filter((bag) => bag && typeof bag === 'object')
  const table = (name, key = (row, index) => index) => {
    const merged = new Map()
    for (const bag of bags) rowsOf(bag[name]).forEach((row, index) => merged.set(key(row, index), row))
    return [...merged.values()]
  }
  return { bags, table, has: (name) => bags.some((bag) => bag[name] != null) }
}

function dayText(timestamp, region) {
  if (!timestamp) return ''
  const date = new Date(timestamp * 1000)
  if (Number.isNaN(date.getTime())) return ''
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: region === 'JP' ? 'Asia/Tokyo' : 'Asia/Shanghai',
    year: 'numeric', month: '2-digit', day: '2-digit',
  }).format(date)
}

/**
 * Build a small summary that can safely live in localStorage.
 * `data` is the decoded login response, not a Chaldea userdata file.
 */
export function buildAccountStatistics(data, { region = 'CN', now = Date.now() } = {}) {
  if (!data?.cache || typeof data.cache !== 'object') return null
  const { table, has } = cacheTables(data)
  const warnings = []
  const require = (name) => {
    if (!has(name)) warnings.push(`CAPTURE_FIELD_MISSING:${name}`)
    return table(name)
  }

  const game = table('userGame', (row) => String(row.userId ?? row.id ?? 'game')).at(-1) || {}
  const login = table('userLogin', (row) => String(row.userId ?? 'login')).at(-1) || {}
  if (!has('userGame')) warnings.push('CAPTURE_FIELD_MISSING:userGame')
  if (!has('userLogin')) warnings.push('CAPTURE_FIELD_MISSING:userLogin')

  const collection = require('userSvtCollection').filter((row) => row.status == null || num(row.status) >= 2)
  const servantRows = collection.filter((row) => num(row.svtId) > 0 && num(row.svtId) < CE_ID_MIN)
  const ownedIds = [...new Set(servantRows.map((row) => num(row.svtId)).filter(Boolean))].sort((a, b) => a - b)
  const servantRecords = ownedIds.map((id) => {
    const row = servantRows.find((item) => num(item.svtId) === id) || {}
    const skills = fields(row, ['skillLv1', 'skillLv2', 'skillLv3'])
    return {
      id,
      np: num(row.treasureDeviceLv1) || num(row.treasureDeviceLv),
      totalGet: num(row.totalGetNum) || num(row.getNum),
      friendship: num(row.friendshipRank),
      exceed: num(row.friendshipExceedCount),
      skills,
    }
  })

  // Card instances contain levels, ascension consumptions and acquisition
  // timestamps that the collection table does not expose.
  const cards = [...table('userSvt', (row) => String(row.id ?? row.userSvtId ?? '')), ...table('userSvtStorage', (row) => String(row.id ?? row.userSvtId ?? ''))]
  const maxBySvt = new Map()
  for (const row of cards) {
    const id = num(row.svtId)
    if (!id || id >= CE_ID_MIN) continue
    const prev = maxBySvt.get(id) || { level: 0, exceed: 0 }
    prev.level = Math.max(prev.level, num(row.lv))
    prev.exceed = Math.max(prev.exceed, num(row.exceedCount))
    maxBySvt.set(id, prev)
  }
  const lv100Ids = [...maxBySvt].filter(([, row]) => row.level >= 100).map(([id]) => id)
  const lv120Ids = [...maxBySvt].filter(([, row]) => row.level >= 120).map(([id]) => id)
  const grailUsed = [...maxBySvt].reduce((sum, [id, row]) => sum + Math.max(0, row.exceed - (id === 800100 ? 2 : 0)), 0)
  const active10 = servantRecords.reduce((sum, row) => sum + row.skills.filter((level) => level === 10).length, 0)
  const active9 = servantRecords.reduce((sum, row) => sum + row.skills.filter((level) => level === 9).length, 0)
  const all10 = servantRecords.filter((row) => row.skills.every((level) => level === 10)).length
  const all9 = servantRecords.filter((row) => row.skills.every((level) => level === 9)).length
  const append10 = require('userSvtAppendPassiveSkillLv')
    .flatMap((row) => Array.isArray(row.appendPassiveSkillLvs) ? row.appendPassiveSkillLvs : Object.values(row.appendPassiveSkillLvs || {}))
    .filter((level) => num(level) === 10).length

  const itemRows = table('userItem', (row) => String(row.itemId ?? ''))
  const item = (id) => itemRows.find((row) => num(row.itemId) === id)
  const inventory = (id) => item(id) ? num(item(id).num) : null
  const lanternCounts = servantRecords.map((row) => Math.max(0, row.exceed - (row.id === 800100 ? 5 : 0)))
  const lanternUsed = lanternCounts.reduce((sum, count) => sum + Math.min(5, count), 0)
  const greatLanternUsed = lanternCounts.reduce((sum, count) => sum + Math.max(0, count - 5), 0)

  // CE acquisition years are retained per instance so bond CE charts follow
  // the same rule as Chaldea even when new bond CEs are added to the catalog.
  const ceCards = cards.filter((row) => num(row.svtId) >= CE_ID_MIN).map((row) => {
    const ts = num(row.createdAt)
    return { id: num(row.svtId), year: ts ? Number(dayText(ts, region).slice(0, 4)) : 0 }
  })
  for (const row of collection) {
    const id = num(row.svtId)
    if (id >= CE_ID_MIN && !ceCards.some((entry) => entry.id === id)) {
      const ts = num(row.createdAt)
      ceCards.push({ id, year: ts ? Number(dayText(ts, region).slice(0, 4)) : 0 })
    }
  }

  const allGachaRows = table('userGacha', (row) => String(row.gachaId ?? ''))
  const gachaRows = allGachaRows.filter((row) => num(row.gachaId) >= 100)
  const topGachas = gachaRows.slice().sort((a, b) => num(b.num) - num(a.num)).slice(0, 8)
    .map((row) => ({ gachaId: num(row.gachaId), pulls: num(row.num) }))
  const totalPulls = gachaRows.reduce((sum, row) => sum + num(row.num), 0)
  const friendPulls = allGachaRows.filter((row) => num(row.gachaId) < 100).reduce((sum, row) => sum + num(row.num), 0)

  const questRows = table('userQuest', (row) => `${row.questId}:${row.questPhase ?? 0}`)
  const topQuests = questRows.slice().sort((a, b) => Math.max(num(b.clearNum), num(b.challengeNum)) - Math.max(num(a.clearNum), num(a.challengeNum)))
    .slice(0, 8).map((row) => ({
      questId: num(row.questId), phase: num(row.questPhase),
      clears: num(row.clearNum), challenges: num(row.challengeNum),
    }))
  const totalClears = questRows.reduce((sum, row) => sum + Math.max(0, num(row.clearNum)), 0)

  const supportDecks = require('userSupportDeck').map((row) => ({ id: num(row.supportDeckId), name: String(row.name || '') }))
  const cardSvtById = new Map(cards.map((row) => [String(row.id ?? row.userSvtId ?? ''), num(row.svtId)]))
  const favorite = (ref) => cardSvtById.get(String(ref ?? '')) || num(ref)

  const createdAt = num(game.createdAt) || num(login.createdAt)
  const capturedAt = num(data.cache.serverTime) || createdAt || Math.floor(now / 1000)
  const tenureDays = createdAt ? Math.max(0, Math.floor((now - createdAt * 1000) / 86400000)) : null
  const master = {
    name: typeof game.name === 'string' ? game.name : '',
    level: num(game.lv) || num(game.userLv),
    createdAt: createdAt || null,
    createdDay: dayText(createdAt, region),
    tenureDays,
    totalLoginDays: login.totalLoginCount == null ? null : num(login.totalLoginCount),
    consecutiveLoginDays: login.seqLoginCount == null ? null : num(login.seqLoginCount),
    quartzFree: game.freeStone == null ? null : num(game.freeStone),
    quartzPaid: game.chargeStone == null ? null : num(game.chargeStone),
    qp: game.qp == null ? '' : String(game.qp),
    favoriteSvtId: favorite(game.favoriteUserSvtId),
    pushSvtId: favorite(game.pushUserSvtId),
  }

  return {
    version: ACCOUNT_STATISTICS_VERSION,
    source: 'login-response',
    region,
    capturedAt,
    master,
    collection: {
      ownedIds,
      servantRecords,
      lv100Ids,
      lv120Ids,
      active10, active9, all10, all9, append10,
      ceCards,
    },
    bonds: {
      lv10Plus: servantRecords.filter((row) => row.friendship >= 10).length,
      lv15Plus: servantRecords.filter((row) => row.friendship >= 15).length,
    },
    gacha: { totalPulls, friendPulls, topGachas },
    quests: { recorded: questRows.length, totalClears, top: topQuests },
    resources: {
      grail: { inventory: inventory(7999), used: grailUsed },
      crystal: { inventory: inventory(6999), usedActive: active10, usedAppend: append10 },
      lantern: { inventory: inventory(1000), used: lanternUsed },
      greatLantern: { inventory: inventory(1001), used: greatLanternUsed },
      unregistered: { inventory: inventory(17) },
    },
    supportDecks,
    warnings,
  }
}
