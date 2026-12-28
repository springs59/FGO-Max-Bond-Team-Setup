// Compact, read-only account snapshot derived from an FGO login response.
// This is the full keepsake data layer: master profile, servants, CEs,
// inventory, command codes, mystic codes, bonds, gacha, quests and formations.
// Keep it tolerant: newer game versions may omit optional tables, so every
// calculation falls back to an explicitly missing value instead of losing data.

export const ACCOUNT_STATISTICS_VERSION = 2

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
const maybeJson = (value) => {
  if (typeof value !== 'string') return value
  try { return JSON.parse(value) } catch { return value }
}
const listOf = (value) => {
  const parsed = maybeJson(value)
  if (Array.isArray(parsed)) return parsed
  if (parsed && typeof parsed === 'object') return Object.values(parsed)
  return []
}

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
 * Build a compact summary that can safely live in localStorage.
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
  const localGame = table('tblUserGame', (row) => String(row.userId ?? 'tbl')).at(-1) || {}
  if (!has('userGame')) warnings.push('CAPTURE_FIELD_MISSING:userGame')
  if (!has('userLogin')) warnings.push('CAPTURE_FIELD_MISSING:userLogin')

  const collection = require('userSvtCollection').filter((row) => row.status == null || num(row.status) >= 2)
  const collectionById = new Map()
  for (const row of collection) {
    const id = num(row.svtId)
    if (id) collectionById.set(id, row)
  }
  const servantRows = [...collectionById.values()].filter((row) => num(row.svtId) > 0 && num(row.svtId) < CE_ID_MIN)
  const ownedIds = [...collectionById.keys()].filter((id) => id > 0 && id < CE_ID_MIN).sort((a, b) => a - b)

  // Card instances contain levels, ascension consumptions and acquisition
  // timestamps that the collection table does not expose.
  const cards = [...table('userSvt', (row) => String(row.id ?? row.userSvtId ?? '')), ...table('userSvtStorage', (row) => String(row.id ?? row.userSvtId ?? ''))]
  const cardsById = new Map(cards.map((row) => [String(row.id ?? row.userSvtId ?? ''), row]))
  const maxBySvt = new Map()
  for (const row of cards) {
    const id = num(row.svtId)
    if (!id || id >= CE_ID_MIN) continue
    const prev = maxBySvt.get(id) || { level: 0, exceed: 0 }
    prev.level = Math.max(prev.level, num(row.lv))
    prev.exceed = Math.max(prev.exceed, num(row.exceedCount))
    maxBySvt.set(id, prev)
  }
  const grailCount = (id, row) => Math.max(0, num(row?.exceedCount ?? row?.exceed) - (id === 800100 ? 2 : 0))

  const appendRows = table('userSvtAppendPassiveSkillLv', (row) => String(row.userSvtId ?? Object.keys(row).join('|')))
  const appendBySvt = new Map()
  for (const row of appendRows) {
    const instance = cardsById.get(String(row.userSvtId))
    const id = num(row.svtId) || num(instance?.svtId)
    if (!id) continue
    appendBySvt.set(id, listOf(row.appendPassiveSkillLvs).map(num))
  }
  const appendUnlockBySvt = new Map()
  for (const row of table('userSvtAppendPassiveSkill', (row) => String(row.svtId ?? ''))) {
    const id = num(row.svtId)
    if (id) appendUnlockBySvt.set(id, { unlocked: listOf(row.unlockNums).length, exchanged: listOf(row.exchangeNum).length })
  }

  const servantRecords = ownedIds.map((id) => {
    const row = collectionById.get(id) || {}
    const skills = fields(row, ['skillLv1', 'skillLv2', 'skillLv3'])
    const max = maxBySvt.get(id) || { level: 0, exceed: 0 }
    const append = appendBySvt.get(id) || []
    return {
      id,
      np: num(row.treasureDeviceLv1) || num(row.treasureDeviceLv),
      totalGet: num(row.totalGetNum) || num(row.getNum),
      friendship: num(row.friendshipRank),
      exceed: num(row.friendshipExceedCount),
      skills,
      level: max.level,
      grails: grailCount(id, max),
      lanterns: Math.max(0, num(row.friendshipExceedCount) - (id === 800100 ? 5 : 0)),
      append,
      append10: append.filter((value) => value === 10).length,
      appendUnlocked: appendUnlockBySvt.get(id)?.unlocked || 0,
      costumes: listOf(row.costumeIds).length,
    }
  })

  const lv100Ids = [...maxBySvt].filter(([, row]) => row.level >= 100).map(([id]) => id)
  const lv120Ids = [...maxBySvt].filter(([, row]) => row.level >= 120).map(([id]) => id)
  const grailUsed = [...maxBySvt].reduce((sum, [id, row]) => sum + grailCount(id, row), 0)
  const active10 = servantRecords.reduce((sum, row) => sum + row.skills.filter((level) => level === 10).length, 0)
  const active9 = servantRecords.reduce((sum, row) => sum + row.skills.filter((level) => level === 9).length, 0)
  const all10 = servantRecords.filter((row) => row.skills.every((level) => level === 10)).length
  const all9 = servantRecords.filter((row) => row.skills.every((level) => level === 9)).length
  const append10 = appendRows.reduce((sum, row) => sum + listOf(row.appendPassiveSkillLvs).filter((level) => num(level) === 10).length, 0)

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
  const ceMap = new Map()
  for (const row of cards) {
    const id = num(row.svtId)
    if (id < CE_ID_MIN) continue
    const prev = ceMap.get(id) || { id, copies: 0, maxLevel: 0, maxLimitCount: 0 }
    prev.copies++
    prev.maxLevel = Math.max(prev.maxLevel, num(row.lv))
    prev.maxLimitCount = Math.max(prev.maxLimitCount, num(row.limitCount))
    ceMap.set(id, prev)
  }
  const ceRecords = [...ceMap.values()].sort((a, b) => b.copies - a.copies || b.maxLevel - a.maxLevel || a.id - b.id)

  const allGachaRows = table('userGacha', (row) => String(row.gachaId ?? ''))
  const gachaRows = allGachaRows.filter((row) => num(row.gachaId) >= 100)
  const allGachas = gachaRows.map((row) => ({ gachaId: num(row.gachaId), pulls: num(row.num) }))
    .sort((a, b) => b.pulls - a.pulls || b.gachaId - a.gachaId)
  const topGachas = allGachas.slice(0, 8)
  const totalPulls = gachaRows.reduce((sum, row) => sum + num(row.num), 0)
  const friendPulls = allGachaRows.filter((row) => num(row.gachaId) < 100).reduce((sum, row) => sum + num(row.num), 0)
  const gachaDrawLogs = table('userGachaDrawLog', (row) => `${row.gachaId}:${row.idx}`).map((row) => ({
    gachaId: num(row.gachaId), idx: num(row.idx), drawAt: num(row.drawAt),
  })).sort((a, b) => b.drawAt - a.drawAt)

  const questRows = table('userQuest', (row) => `${row.questId}:${row.questPhase ?? 0}`).map((row) => ({
    questId: num(row.questId), phase: num(row.questPhase),
    clears: num(row.clearNum), challenges: num(row.challengeNum),
    updatedAt: num(row.updatedAt),
  })).filter((row) => row.questId > 0)
  const topQuests = questRows.slice().sort((a, b) => Math.max(b.clears, b.challenges) - Math.max(a.clears, a.challenges))
    .slice(0, 8).map((row) => ({ questId: row.questId, phase: row.phase, clears: row.clears, challenges: row.challenges }))
  const totalClears = questRows.reduce((sum, row) => sum + Math.max(0, row.clears), 0)

  const supportDeckRows = table('userSupportDeck', (row) => String(row.supportDeckId ?? ''))
  const supportDecks = supportDeckRows.map((row) => ({ id: num(row.supportDeckId), name: String(row.name || '') }))
  const leaderRows = table('userSvtLeader', (row) => `${row.supportDeckId}:${row.classId}`)
  const supportGroups = supportDeckRows.map((deckRow) => ({
    id: num(deckRow.supportDeckId), name: String(deckRow.name || ''),
    slots: leaderRows.filter((row) => num(row.supportDeckId) === num(deckRow.supportDeckId)).map((row) => ({
      classId: num(row.classId), svtId: num(row.svtId), userSvtId: num(row.userSvtId),
      level: num(row.lv), np: num(row.treasureDeviceLv1) || num(row.treasureDeviceLv),
      skills: fields(row, ['skillLv1', 'skillLv2', 'skillLv3']),
      append: listOf(row.appendPassiveSkill).map((entry) => {
        if (entry && typeof entry === 'object') return num(entry.lv ?? entry.skillLv ?? 0)
        return num(entry)
      }),
      grand: num(row.grandSvt) === 1,
      ce: (() => {
        const equip = maybeJson(row.equipTarget1)
        if (!equip || typeof equip !== 'object' || !(num(equip.svtId) >= CE_ID_MIN)) return null
        return { id: num(equip.svtId), level: num(equip.lv), limitCount: num(equip.limitCount) }
      })(),
    })).sort((a, b) => a.classId - b.classId),
  }))

  const teamRows = table('userDeck', (row) => String(row.id ?? row.deckNo ?? '')).sort((a, b) => num(a.deckNo) - num(b.deckNo))
  const teams = teamRows.map((row) => {
    const info = maybeJson(row.deckInfo) || {}
    const members = listOf(info.svts).map((entry, index) => {
      const card = cardsById.get(String(entry.userSvtId ?? ''))
      const ceIds = listOf(entry.userSvtEquipIds).map((id) => num(cardsById.get(String(id))?.svtId)).filter((id) => id >= CE_ID_MIN)
      return {
        slot: num(entry.id) || index + 1, userSvtId: num(entry.userSvtId),
        svtId: num(card?.svtId), followerId: num(entry.npcFollowerSvtId),
        isFollower: Boolean(entry.isFollowerSvt), ceIds,
        level: num(card?.lv), np: num(card?.treasureDeviceLv1),
      }
    }).filter((entry) => entry.svtId > 0 || entry.followerId > 0)
    return { id: num(row.id), no: num(row.deckNo), name: String(row.name || ''), members }
  }).filter((row) => row.members.length > 0)

  const grandServants = table('userSvtGrand', (row) => String(row.grandGraphId ?? row.userSvtId ?? ''))
    .map((row) => {
      const equips = ['equipTarget1', 'equipTarget2', 'equipTarget3'].map((key) => {
        const equip = maybeJson(row[key])
        return equip && typeof equip === 'object' && num(equip.svtId) ? { id: num(equip.svtId), level: num(equip.lv), limitCount: num(equip.limitCount) } : null
      }).filter(Boolean)
      return {
        graphId: num(row.grandGraphId), svtId: num(row.svtId), userSvtId: num(row.userSvtId),
        level: num(row.lv), np: num(row.treasureDeviceLv), exceed: num(row.exceedCount),
        skills: fields(row, ['skillLv1', 'skillLv2', 'skillLv3']), equips,
      }
    })
  const classBoards = table('userClassBoardSquare', (row) => String(row.classBoardBaseId ?? '')).map((row) => ({
    id: num(row.classBoardBaseId), unlocked: listOf(row.classBoardSquareIds).length, locked: listOf(row.classBoardUnlockSquareIds).length,
  }))

  const equipRows = table('userEquip', (row) => String(row.id ?? '')).map((row) => ({
    instanceId: num(row.id), id: num(row.equipId), level: num(row.lv), exp: num(row.exp),
  }))
  const equipped = equipRows.find((row) => String(row.instanceId) === String(game.userEquipId)) || null
  const equipRowsById = new Map(equipRows.map((row) => [row.id, row]))

  const commandCodeMap = new Map()
  for (const row of table('userCommandCode', (row) => String(row.id ?? ''))) {
    const id = num(row.commandCodeId)
    if (id > 0) commandCodeMap.set(id, (commandCodeMap.get(id) || 0) + 1)
  }
  if (!commandCodeMap.size) {
    for (const row of table('userCommandCodeCollection', (row) => String(row.commandCodeId ?? ''))) {
      const id = num(row.commandCodeId)
      if (id > 0) commandCodeMap.set(id, Math.max(1, num(row.getNum)))
    }
  }
  const commandCodes = [...commandCodeMap].map(([id, count]) => ({ id, count })).sort((a, b) => b.count - a.count || a.id - b.id)

  const items = itemRows.map((row) => ({ id: num(row.itemId), count: num(row.num) })).filter((row) => row.id > 0 && row.count > 0)
    .sort((a, b) => b.count - a.count || a.id - b.id)
  const coins = table('userSvtCoin', (row) => String(row.svtId ?? '')).map((row) => ({ id: num(row.svtId), count: num(row.num) }))
    .filter((row) => row.id > 0).sort((a, b) => b.count - a.count || a.id - b.id)

  const createdAt = num(game.createdAt) || num(login.createdAt)
  const capturedAt = num(data.cache.serverTime) || createdAt || Math.floor(now / 1000)
  const tenureDays = createdAt ? Math.max(0, Math.floor((now - createdAt * 1000) / 86400000)) : null
  const master = {
    userId: game.userId == null ? '' : String(game.userId),
    name: typeof game.name === 'string' ? game.name : '',
    level: num(game.lv) || num(game.userLv),
    exp: num(game.exp),
    friendCode: game.friendCode == null ? '' : String(game.friendCode),
    genderType: num(game.genderType),
    birthTimestamp: num(game.birthDay) || null,
    birthday: dayText(num(game.birthDay), region),
    createdAt: createdAt || null,
    createdDay: dayText(createdAt, region),
    tenureDays,
    totalLoginDays: login.totalLoginCount == null ? null : num(login.totalLoginCount),
    consecutiveLoginDays: login.seqLoginCount == null ? null : num(login.seqLoginCount),
    lastLoginAt: num(login.lastLoginAt) || num(game.lasttime) || null,
    lastLoginDay: dayText(num(login.lastLoginAt) || num(game.lasttime), region),
    quartzFree: game.freeStone == null ? null : num(game.freeStone),
    quartzPaid: game.chargeStone == null ? null : num(game.chargeStone),
    qp: game.qp == null ? '' : String(game.qp),
    mana: game.mana == null ? null : num(game.mana),
    rarePri: game.rarePri == null ? null : num(game.rarePri),
    friendPoint: num(game.friendPoint ?? localGame.friendPoint),
    actMax: num(game.actMax),
    actRecoverAt: num(game.actRecoverAt) || null,
    activeDeckId: num(game.activeDeckId) || null,
    mainSupportDeckId: num(game.mainSupportDeckId) || null,
    equippedMysticCodeId: equipped?.id || null,
    favoriteSvtId: (() => {
      const card = cardsById.get(String(game.favoriteUserSvtId ?? ''))
      return num(card?.svtId) || num(game.favoriteUserSvtId)
    })(),
    pushSvtId: (() => {
      const card = cardsById.get(String(game.pushUserSvtId ?? ''))
      return num(card?.svtId) || num(game.pushUserSvtId)
    })(),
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
      ceCards, ceRecords, commandCodes,
    },
    bonds: {
      lv10Plus: servantRecords.filter((row) => row.friendship >= 10).length,
      lv15Plus: servantRecords.filter((row) => row.friendship >= 15).length,
    },
    gacha: { totalPulls, friendPulls, topGachas, allGachas, drawLogs: gachaDrawLogs },
    quests: { recorded: questRows.length, totalClears, top: topQuests, rows: questRows },
    resources: {
      grail: { inventory: inventory(7999), used: grailUsed },
      crystal: { inventory: inventory(6999), usedActive: active10, usedAppend: append10 },
      lantern: { inventory: inventory(1000), used: lanternUsed },
      greatLantern: { inventory: inventory(1001), used: greatLanternUsed },
      unregistered: { inventory: inventory(17) },
      items, coins, equips: equipRows,
    },
    supports: supportGroups,
    teams,
    grandServants,
    classBoards,
    supportDecks,
    warnings,
  }
}
