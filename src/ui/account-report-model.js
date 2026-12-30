// Full account-keepsake view model and HTML. The shapes mirror the public
// annual-report categories of fgo-stat-exporter and Chaldea, then add the
// complete rosters and inventory that the capture itself can support.

import { normalizeAccountImageMode } from './account-image-mode.js'

export const ACCOUNT_REPORT_VERSION = 2
let questsCache = []

const numberFormat = new Intl.NumberFormat('en-US')
const fmt = (value) => value == null ? '—' : numberFormat.format(Number(value) || 0)
const representativeTieChoices = new WeakMap()
function chooseTiedRepresentative(account, name, tied) {
  if (tied.length <= 1) return tied[0]
  let choices = representativeTieChoices.get(account)
  if (!choices) { choices = new Map(); representativeTieChoices.set(account, choices) }
  const previous = choices.get(name)
  const kept = tied.find((row) => row.id === previous)
  if (kept) return kept
  const chosen = tied[Math.floor(Math.random() * tied.length)]
  choices.set(name, chosen.id)
  return chosen
}
const pct = (a, b) => b > 0 ? `${(a / b * 100).toFixed(1)}%` : '—'
const esc = (value) => String(value ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]))
const CLASS_NAMES = {
  saber: '剑士', archer: '弓兵', lancer: '枪兵', rider: '骑兵', caster: '术阶', assassin: '杀阶', berserker: '狂阶',
  shielder: '盾阶', ruler: '裁定者', avenger: '复仇者', moonCancer: '月癌', alterEgo: 'AE', foreigner: '降临者',
  pretender: '伪阶', beast: '兽阶', beastEresh: '兽阶', unBeastOlgaMarie: '兽阶', grandCaster: '冠位术阶',
  beastVII: '兽阶 VII', uOlgaMarieStellarCollection: '奥尔加玛丽', beastIIIR: '兽阶 III',
}
const SUPPORT_CLASSES = ['全阶', '剑士', '弓兵', '枪兵', '骑兵', '术阶', '杀阶', '狂阶', '额外阶']
const GACHA_TYPES = { 0: '其他', 1: '剧情', 3: '友情点', 4: '活动', 5: '常规', 7: '福袋', 8: '其他' }
const GACHA_TYPE_LABELS = { stone: '普通圣晶石', chargeStone: '福袋 / 有偿石限定', friendPoint: '友情点' }
const WELFARE_OBTAINS = new Set(['eventReward', 'clearReward', 'unavailable'])
const dayInRegion = (timestamp, region) => {
  if (!timestamp) return ''
  try {
    return new Intl.DateTimeFormat('zh-CN', {
      timeZone: region === 'JP' ? 'Asia/Tokyo' : 'Asia/Shanghai', year: 'numeric', month: '2-digit', day: '2-digit',
    }).format(new Date(timestamp * 1000))
  } catch { return '' }
}
const groupDigits = (text) => String(text || '').replace(/\B(?=(\d{3})+(?!\d))/g, ',')
const bars = (rows, max, countKey = 'count', shareKey = '') => rows.map((row) => {
  const count = row[countKey] || 0
  // Rarity and class charts pass their own `ratio` (count / released) so a
  // full collection fills the bar instead of comparing classes against the
  // largest class. The other distributions keep using the shared maximum.
  const stored = shareKey === '' ? NaN : Number(row[shareKey])
  const share = Number.isFinite(stored) ? stored : (max > 0 ? count / max : 0)
  const width = Math.max(0, Math.min(100, share * 100))
  return `<div class="ar-bar-row"><span class="ar-bar-label">${esc(row.label)}</span><div class="ar-bar-track" aria-hidden="true"><i style="width:${width.toFixed(2)}%"></i></div><span class="ar-bar-value">${esc(row.display ?? fmt(count))}</span></div>`
}).join('')

const catalogValue = (catalog, id) => catalog instanceof Map ? catalog.get(Number(id)) : catalog?.[id]
const catalogName = (catalog, id, fallback) => {
  const value = catalogValue(catalog, id)
  return (typeof value === 'string' ? value : value?.name) || `${fallback} #${id}`
}
const catalogObject = (catalog, id) => { const value = catalogValue(catalog, id); return value && typeof value === 'object' ? value : {} }
const gameYear = (now, region) => new Date(now + (region === 'JP' ? 9 : 8) * 3600000).getUTCFullYear()
const sum = (rows, getter) => rows.reduce((total, row) => total + (Number(getter(row)) || 0), 0)
const shareOf = (count, total) => total > 0 ? Math.max(0, Math.min(1, (Number(count) || 0) / total)) : 0

const FACE_ATLAS = 'https://static.atlasacademy.io'
const FACE_STAGES = [0, 1, 3, 2]
const CLASS_BOARD_NAMES = ['剑士', '弓兵', '枪兵', '骑兵', '术阶', '杀阶', '狂阶', 'EXTRA I', 'EXTRA II']

// Atlas exposes ascension faces as f_<id><0..3>.png even though all ascension
// indices (0–4) exist in the game data; stage 4 (final ascension) lives in
// suffix 3. Costume selectors (11+) carry a costumeId whose form key (cXXXXXX)
// is the face-file prefix (e.g. c100130 → f_1001300.png).
function classBoardLabel(id) {
  const value = Number(id)
  if (!Number.isFinite(value)) return '职阶星图'
  const grand = value >= 10001
  const name = CLASS_BOARD_NAMES[(grand ? value - 10001 : value - 1)]
  if (name) return /^EXTRA/.test(name) ? `${name} ${grand ? '冠位星图' : '星图'}` : `${name}${grand ? '冠位星图' : '星图'}`
  return grand ? `冠位星图 #${value - 10000}` : `职阶星图 #${value}`
}

function servantFaceCandidates(servantId, catalogServant, record, region = 'CN') {
  const urls = []
  const add = (url) => {
    const value = String(url || '').replace(/@/g, '%40')
    if (value && !urls.includes(value)) urls.push(value)
  }
  const codes = region === 'JP' ? ['JP', 'CN'] : ['CN', 'JP']
  const id = Number(servantId) || 0
  const forms = Array.isArray(catalogServant?.forms) ? catalogServant.forms : []
  const addCostumeFace = (value) => {
    const form = forms.find((item) => Number(item?.costumeId) === value && /^c\d+$/.test(String(item?.key || '')))
    const stem = form ? String(form.key).slice(1) : ''
    if (stem) for (const code of codes) add(`${FACE_ATLAS}/${code}/Faces/f_${stem}0.png`)
    return Boolean(stem)
  }
  if (id) {
    // The account stores the stage the player actually selected. Zero means
    // "follow ascension", so it falls through to maxAscension below.
    for (const field of ['imageLimitCount', 'dispLimitCount']) {
      const value = Number(record?.[field])
      if (!Number.isFinite(value) || value <= 0) continue
      if (value > 10) { addCostumeFace(value); continue }
      const stage = Math.min(3, value)
      for (const code of codes) add(`${FACE_ATLAS}/${code}/Faces/f_${id}${stage}.png`)
    }
    const ascension = Math.min(3, Math.max(0, Number(record?.maxAscension) || 0))
    if (record?.maxAscension != null) for (const code of codes) add(`${FACE_ATLAS}/${code}/Faces/f_${id}${ascension}.png`)
  }
  add(catalogServant?.face)
  for (const stage of FACE_STAGES) for (const code of codes) add(`${FACE_ATLAS}/${code}/Faces/f_${id}${stage}.png`)
  return urls.slice(0, 14)
}

function servantIllustrationCandidates(servantId, catalogServant, record, region = 'CN') {
  const urls = []
  const add = (url) => {
    const value = String(url || '').replace(/@/g, '%40')
    if (value && !urls.includes(value)) urls.push(value)
  }
  const codes = region === 'JP' ? ['JP', 'CN'] : ['CN', 'JP']
  const id = Number(servantId) || 0
  const forms = Array.isArray(catalogServant?.forms) ? catalogServant.forms : []
  const addAscension = (value) => {
    const stage = Math.max(1, Math.min(4, Number(value) || 1))
    const suffix = ['a@1', 'a@2', 'b@1', 'b@2'][stage - 1]
    for (const code of codes) add(`${FACE_ATLAS}/${code}/CharaGraph/${id}/${id}${suffix}.png`)
  }
  const addCostume = (value) => {
    const form = forms.find((item) => Number(item?.costumeId) === Number(value) && /^c\d+$/.test(String(item?.key || '')))
    const stem = form ? String(form.key).slice(1) : ''
    if (!stem) return false
    for (const code of codes) add(`${FACE_ATLAS}/${code}/CharaGraph/${stem}/${stem}a.png`)
    return true
  }
  if (id) {
    // Prefer the stage selected on the account, then the remaining
    // ascensions as image-load fallbacks. Costume selectors (>10) use the
    // catalog form key as the Atlas illustration directory.
    for (const field of ['imageLimitCount', 'dispLimitCount']) {
      const value = Number(record?.[field])
      if (!Number.isFinite(value) || value <= 0) continue
      if (value > 10) addCostume(value)
      else addAscension(value)
    }
    const maxAscension = Number(record?.maxAscension)
    if (Number.isFinite(maxAscension)) addAscension(maxAscension + 1)
    for (const value of [1, 2, 3, 4]) addAscension(value)
  }
  // Faces are the last-resort fallback for unusual/incomplete Atlas data.
  for (const url of servantFaceCandidates(servantId, catalogServant, record, region)) add(url)
  return urls.slice(0, 24)
}

export function configureAccountReportCatalog({ quests = [] } = {}) { questsCache = Array.isArray(quests) ? quests : [] }

export function buildAccountReportModel(account, {
  servants = [], ces = [], quests = questsCache, gachaNames = new Map(), questNames = new Map(),
  itemCatalog = new Map(), equipCatalog = new Map(), commandCodeCatalog = new Map(), gachaCatalog = new Map(), obtainsCatalog = new Map(), now = Date.now(),
} = {}) {
  const stats = account?.statistics
  if (!stats) return null
  const region = account.region || stats.region || 'CN'
  const regionName = region === 'JP' ? '日服' : '国服'
  const gachaMeta = (id) => catalogObject(gachaCatalog, id)
  const gachaName = (id) => gachaNames.get(Number(id)) || gachaMeta(id).name || `卡池 #${id}`
  const itemName = (id) => catalogName(itemCatalog, id, '素材')
  const equipName = (id) => catalogName(equipCatalog, id, '魔术礼装')
  const commandCodeName = (id) => catalogName(commandCodeCatalog, id, '纹章')
  const servantMap = new Map(servants.map((servant) => [Number(servant.id), servant]))
  const ceMap = new Map(ces.map((ce) => [Number(ce.id), ce]))
  const ownedIds = [...new Set([
    ...(stats.collection.ownedIds || []).map(Number),
    ...(account.servants || []).map((servant) => Number(servant.id)).filter((id) => id > 0 && id < 9300000),
  ])].sort((a, b) => a - b)
  const owned = ownedIds.map((id) => servantMap.get(Number(id))).filter(Boolean)
  const unknownIds = ownedIds.filter((id) => !servantMap.has(Number(id)))
  const records = stats.collection.servantRecords || []
  const recordMap = new Map(records.map((row) => [Number(row.id), row]))
  // parseAccount keeps the selected ascension/costume display stages on the
  // account's own servant records (statistics.servantRecords does not).
  const accountServantMap = new Map((account.servants || []).map((servant) => [Number(servant.id), servant]))
  const grandIds = new Set((stats.grandServants || []).map((row) => Number(row.svtId)))

  const rarityRows = [5, 4, 3, 2, 1, 0].map((rarity) => {
    const ownedCount = owned.filter((servant) => Number(servant.rarity) === rarity).length
    const released = servants.filter((servant) => Number(servant.rarity) === rarity).length
    return { label: `${rarity}★`, owned: ownedCount, released, ratio: shareOf(ownedCount, released) }
  }).filter((row) => row.owned || row.released)
  const maxRarity = Math.max(1, ...rarityRows.map((row) => row.released))
  const classGroups = new Map()
  for (const servant of servants) {
    const key = servant.className || 'other'
    classGroups.set(key, (classGroups.get(key) || 0) + 1)
  }
  const classRows = [...classGroups].map(([key, released]) => {
    const count = owned.filter((servant) => (servant.className || 'other') === key).length
    return { key, label: CLASS_NAMES[key] || key, count, released, display: `${count} / ${released}`, ratio: shareOf(count, released) }
  }).sort((a, b) => b.count - a.count || b.released - a.released)
  const maxClass = Math.max(1, ...classRows.map((row) => row.count))

  const ssr = records.filter((row) => servantMap.get(Number(row.id))?.rarity === 5 && ![800100, 2801200].includes(Number(row.id)))
  const excludedSsr = ssr.filter((row) => {
    const collectionNo = Number(servantMap.get(Number(row.id))?.collectionNo)
    const obtains = obtainsCatalog instanceof Map ? obtainsCatalog.get(collectionNo) : obtainsCatalog?.[collectionNo]
    return Array.isArray(obtains) && obtains.some((value) => WELFARE_OBTAINS.has(value))
  })
  const excludedSsrIds = new Set(excludedSsr.map((row) => Number(row.id)))
  const summonSsr = ssr.filter((row) => !excludedSsrIds.has(Number(row.id)))
  const ssrAcquired = sum(summonSsr, (row) => row.totalGet || 0)
  const obtainsReady = obtainsCatalog instanceof Map ? obtainsCatalog.size > 0 : Object.keys(obtainsCatalog || {}).length > 0
  const ssrCurrentNp = sum(ssr, (row) => row.np || 0)
  const pulls = stats.gacha?.totalPulls || 0

  const ceCards = stats.collection.ceCards || []
  const ceRecordsRaw = stats.collection.ceRecords?.length ? stats.collection.ceRecords
    : [...ceCards.reduce((map, row) => { const prev = map.get(row.id) || { id: row.id, copies: 0, maxLevel: 0, maxLimitCount: 0 }; prev.copies++; map.set(row.id, prev); return map }, new Map()).values()]
  const bondCeSet = new Set(ces.filter((ce) => ce.bondEquipOwner && ce.id != null).map((ce) => Number(ce.id)))
  const ceRecords = ceRecordsRaw.map((row) => {
    const ce = ceMap.get(Number(row.id))
    return {
      ...row, name: ce?.name || `礼装 #${row.id}`, rarity: Number(ce?.rarity) || 0,
      isBond: bondCeSet.has(Number(row.id)), bondOwner: ce?.bondEquipOwner || null,
    }
  }).sort((a, b) => b.rarity - a.rarity || b.maxLevel - a.maxLevel || b.copies - a.copies || a.id - b.id)
  const ceRarityRows = [5, 4, 3, 2, 1].map((rarity) => ({ rarity, label: `${rarity}★`, count: ceRecords.filter((row) => row.rarity === rarity).length })).filter((row) => row.count)
  const maxCeRarity = Math.max(1, ...ceRarityRows.map((row) => row.count))
  const heldBondCes = ceRecords.filter((row) => row.isBond)
  const bondByYear = new Map()
  for (const entry of ceCards.filter((row) => bondCeSet.has(Number(row.id)))) bondByYear.set(Number(entry.year) || 0, (bondByYear.get(Number(entry.year) || 0) || 0) + 1)
  const bondYearRows = [...bondByYear].filter(([year]) => year > 0).sort((a, b) => a[0] - b[0]).map(([year, count]) => ({ year, count }))
  const maxBondYear = Math.max(1, ...bondYearRows.map((row) => row.count))
  const eligibleBondCes = ces.filter((ce) => ce.bondEquipOwner && ownedIds.includes(Number(ce.bondEquipOwner))).length

  const levelBuckets = [
    ['Lv.120', (level) => level >= 120], ['Lv.100–119', (level) => level >= 100 && level < 120],
    ['Lv.90–99', (level) => level >= 90 && level < 100], ['Lv.80–89', (level) => level >= 80 && level < 90],
    ['Lv.70–79', (level) => level >= 70 && level < 80], ['Lv.1–69', (level) => level > 0 && level < 70], ['未记录等级', (level) => !level],
  ].map(([label, test]) => ({ label, count: records.filter((row) => test(Number(row.level) || 0)).length })).filter((row) => row.count)
  const npRows = [5, 4, 3, 2, 1].map((np) => ({ label: `宝具 ${np}`, np, count: records.filter((row) => Math.min(5, Number(row.np) || 1) === np).length })).filter((row) => row.count)
  const bondBuckets = [
    ['羁绊 15+', (bond) => bond >= 15], ['羁绊 10–14', (bond) => bond >= 10 && bond < 15],
    ['羁绊 5–9', (bond) => bond >= 5 && bond < 10], ['羁绊 0–4', (bond) => bond < 5],
  ].map(([label, test]) => ({ label, count: records.filter((row) => test(Number(row.friendship) || 0)).length }))
  const maxLevelBucket = Math.max(1, ...levelBuckets.map((row) => row.count))
  const maxNpBucket = Math.max(1, ...npRows.map((row) => row.count))
  const maxBondBucket = Math.max(1, ...bondBuckets.map((row) => row.count))

  const roster = records.map((row) => {
    const servant = servantMap.get(Number(row.id))
    return {
      ...row, name: servant?.name || `从者 #${row.id}`, rarity: Number(servant?.rarity) || 0,
      className: servant?.className || 'other', classLabel: CLASS_NAMES[servant?.className] || servant?.className || '未知职阶',
      grand: grandIds.has(Number(row.id)),
    }
  }).sort((a, b) => b.rarity - a.rarity || b.level - a.level || b.friendship - a.friendship || a.id - b.id)
  // One representative illustration per servant name. If the account owns
  // several same-name variants, prefer the highest-level one; ties are picked
  // randomly once per report so every section shows the same representative.
  const illustrationByName = new Map()
  const sameName = new Map()
  for (const row of roster) {
    if (!sameName.has(row.name)) sameName.set(row.name, [])
    sameName.get(row.name).push(row)
  }
  for (const [name, rows] of sameName) {
    const highest = Math.max(...rows.map((row) => Number(row.level) || 0))
    const tied = rows.filter((row) => (Number(row.level) || 0) === highest)
    const chosen = chooseTiedRepresentative(account, name, tied) || rows[0]
    const catalog = servantMap.get(Number(chosen.id))
    const record = accountServantMap.get(Number(chosen.id)) || recordMap.get(Number(chosen.id))
    const urls = servantIllustrationCandidates(chosen.id, catalog, record, region)
    const faceUrls = servantFaceCandidates(chosen.id, catalog, record, region)
    illustrationByName.set(name, {
      art: urls[0] || '', artFallbacks: urls.slice(1),
      face: faceUrls[0] || '', faceFallbacks: faceUrls.slice(1), sourceId: chosen.id,
    })
  }
  const illustrationFor = (id, name) => {
    const picked = illustrationByName.get(name)
    if (picked) return { art: picked.art, artFallbacks: picked.artFallbacks, face: picked.face, faceFallbacks: picked.faceFallbacks }
    const catalog = servantMap.get(Number(id))
    const record = accountServantMap.get(Number(id)) || recordMap.get(Number(id))
    const urls = servantIllustrationCandidates(id, catalog, record, region)
    const faceUrls = servantFaceCandidates(id, catalog, record, region)
    return { art: urls[0] || '', artFallbacks: urls.slice(1), face: faceUrls[0] || '', faceFallbacks: faceUrls.slice(1) }
  }
  for (const row of roster) Object.assign(row, illustrationFor(row.id, row.name))

  const favorites = []
  for (const [field, role] of [['favoriteSvtId', '中意'], ['pushSvtId', '推荐']]) {
    const id = Number(stats.master?.[field])
    if (!id) continue
    const servant = servantMap.get(id), record = recordMap.get(id)
    const name = servant?.name || `从者 #${id}`
    favorites.push({
      role, id, name, level: record?.level || 0, np: record?.np || 0,
      bond: record?.friendship || 0, rarity: servant?.rarity || 0, grand: grandIds.has(id),
      ...illustrationFor(id, name),
    })
  }

  const legacyGachaTop = (stats.gacha?.topGachas || []).slice(0, 5).map((row) => ({ ...row, name: gachaName(row.gachaId) }))
  const allGachas = (stats.gacha?.allGachas?.length ? stats.gacha.allGachas : stats.gacha?.topGachas || []).map((row) => {
    const meta = gachaMeta(row.gachaId)
    const rawType = meta.type == null ? '' : String(meta.type)
    const numericType = Number(rawType)
    return {
      ...row, name: gachaName(row.gachaId), type: Number.isFinite(numericType) && rawType !== '' ? numericType : 0,
      rawType, typeLabel: GACHA_TYPE_LABELS[rawType] || GACHA_TYPES[numericType] || '未加载卡池元数据',
      openedAt: meta.openedAt || null, closedAt: meta.closedAt || null,
    }
  })
  const ordinaryGachas = allGachas.filter((row) => row.rawType !== 'chargeStone' && row.type !== 7)
  const luckyBagGachas = allGachas.filter((row) => row.rawType === 'chargeStone' || row.type === 7)
  const year = gameYear(now, region)
  const selectedYear = ordinaryGachas.filter((row) => row.openedAt && row.closedAt && row.closedAt - row.openedAt < 365 * 86400 && (new Date((row.openedAt + (region === 'JP' ? 9 : 8) * 3600) * 1000).getUTCFullYear() === year || new Date((row.closedAt + (region === 'JP' ? 9 : 8) * 3600) * 1000).getUTCFullYear() === year))
  const luckyBagRecords = luckyBagGachas.length
  const luckyBagPulls = sum(luckyBagGachas, (row) => row.pulls)
  const ordinaryPulls = pulls - luckyBagPulls
  // Chaldea removes the guaranteed pull from each lucky bag and the matching
  // guaranteed SSR from the numerator; the remaining bag pulls stay in the
  // comparable denominator. This makes the observed rate honest without
  // pretending we know which ordinary pulls happened inside a bag.
  const adjustedPulls = Math.max(0, pulls - luckyBagRecords)
  const ssrBeforeGuarantee = Math.max(0, ssrAcquired)
  const ssrAfterGuarantee = Math.max(0, ssrAcquired - luckyBagRecords)
  const rate = adjustedPulls > 0 ? ssrAfterGuarantee / adjustedPulls * 100 : null
  const rateBefore = pulls > 0 ? ssrBeforeGuarantee / pulls * 100 : null
  const gacha = {
    pulls, friendPulls: stats.gacha?.friendPulls || 0, top: ordinaryGachas.slice(0, 8), all: allGachas,
    year, yearTop: selectedYear.slice().sort((a, b) => b.pulls - a.pulls).slice(0, 8),
    luckyBagRecords, luckyBagPulls, ordinaryPulls, luckyBags: luckyBagGachas.slice().sort((a, b) => (b.openedAt || 0) - (a.openedAt || 0)),
    adjustedPulls, ssrAfterGuarantee, ssrBeforeGuarantee,
    obtainsReady, excludedWelfare: excludedSsr.length, excludedWelfareNames: excludedSsr.map((row) => servantMap.get(Number(row.id))?.name).filter(Boolean),
    rate, rateAfter: rate, rateBefore,
    drawLogs: stats.gacha?.drawLogs || [],
  }

  // Quest rows can number in the thousands while account history has tens of
  // thousands of records; index the catalog once instead of scanning it for
  // every row.
  const questsById = new Map()
  const questsByPhase = new Map()
  for (const quest of quests) {
    const id = Number(quest.id)
    if (!questsById.has(id)) questsById.set(id, quest)
    const phase = Number(quest.phase)
    if (Number.isFinite(phase)) {
      const key = `${id}:${phase}`
      if (!questsByPhase.has(key)) questsByPhase.set(key, quest)
    }
  }
  const topQuests = (stats.quests?.top || []).slice(0, 8).map((row) => {
    const id = Number(row.questId)
    const lookup = questsByPhase.get(`${id}:${Number(row.phase)}`) || questsById.get(id)
    return { ...row, name: lookup?.name || questNames.get(Number(row.questId)) || `关卡 #${row.questId}` }
  })
  const buckets = { permanent_free: [], event_free: [], repeat_raid: [], failed_attempts: [] }
  for (const row of stats.quests?.rows || []) {
    const quest = questsById.get(Number(row.questId))
    const type = quest?.type || quest?.questType || ''
    const success = Math.max(0, Number(row.clears) || 0)
    const failed = Math.max(0, Math.max(0, Number(row.challenges) || 0) - success)
    const entry = { ...row, name: quest?.name || questNames.get(Number(row.questId)) || `关卡 #${row.questId}`, failed, bucket: type }
    if (type === 'grand') buckets.repeat_raid.push(entry)
    else if (type === 'event') buckets.event_free.push(entry)
    else buckets.permanent_free.push(entry)
    if (failed > 0) buckets.failed_attempts.push(entry)
  }
  for (const key of Object.keys(buckets)) buckets[key].sort((a, b) => (key === 'failed_attempts' ? b.failed - a.failed : b.clears - a.clears) || b.updatedAt - a.updatedAt || a.questId - b.questId)
  const questSummary = {
    recorded: stats.quests?.recorded || 0, totalClears: stats.quests?.totalClears || 0, top: topQuests,
    buckets: Object.fromEntries(Object.entries(buckets).map(([key, rows]) => [key, rows.slice(0, 10)])),
    counts: Object.fromEntries(Object.entries(buckets).map(([key, rows]) => [key, rows.length])),
    clears: Object.fromEntries(Object.entries(buckets).map(([key, rows]) => [key, sum(rows, (row) => key === 'failed_attempts' ? row.failed : row.clears)])),
  }

  const resources = [
    { key: 'grail', glyph: '杯', label: '圣杯', stock: stats.resources?.grail?.inventory, detail: `已用 ${fmt(stats.resources?.grail?.used)}` },
    { key: 'crystal', glyph: '晶', label: '传承结晶', stock: stats.resources?.crystal?.inventory, detail: `主动 ${fmt(stats.resources?.crystal?.usedActive)} · 追加 ${fmt(stats.resources?.crystal?.usedAppend)}` },
    { key: 'lantern', glyph: '梦', label: '迦勒底梦火', stock: stats.resources?.lantern?.inventory, detail: `已用 ${fmt(stats.resources?.lantern?.used)}` },
    { key: 'greatLantern', glyph: '火', label: '大梦火', stock: stats.resources?.greatLantern?.inventory, detail: `已用 ${fmt(stats.resources?.greatLantern?.used)}` },
    { key: 'unregistered', glyph: '魂', label: '无记名灵基', stock: stats.resources?.unregistered?.inventory, detail: '当前库存' },
  ]
  const inventoryItems = (stats.resources?.items || []).map((row) => ({
    ...row, name: itemName(row.id), type: catalogObject(itemCatalog, row.id).type || '',
  }))
  const equips = (stats.resources?.equips || []).map((row) => ({ ...row, name: equipName(row.id) }))
  const mysticCodes = equips.map((row) => ({ ...row, equipped: Number(row.id) === Number(stats.master?.equippedMysticCodeId) }))
    .sort((a, b) => Number(b.equipped) - Number(a.equipped) || b.level - a.level || a.id - b.id)
  const commandCodes = (stats.collection.commandCodes || []).map((row) => {
    const meta = catalogObject(commandCodeCatalog, row.id)
    return { ...row, name: meta.name || commandCodeName(row.id), rarity: Number(meta.rarity) || 0 }
  }).sort((a, b) => b.rarity - a.rarity || b.count - a.count || a.id - b.id)
  const withArt = (row) => {
    const name = row.name || servantMap.get(Number(row.id))?.name || `从者 #${row.id}`
    return { ...row, name, ...illustrationFor(row.id, name) }
  }
  const coins = (stats.resources?.coins || []).map((row) => withArt({ ...row, name: servantMap.get(Number(row.id))?.name || `从者 #${row.id}` }))
  const grailRecipients = records.filter((row) => row.grails > 0).map((row) => withArt({ ...row, name: servantMap.get(Number(row.id))?.name || `从者 #${row.id}` })).sort((a, b) => b.grails - a.grails)
  const lanternRecipients = records.filter((row) => row.lanterns > 0).map((row) => withArt({ ...row, name: servantMap.get(Number(row.id))?.name || `从者 #${row.id}` })).sort((a, b) => b.lanterns - a.lanterns)

  const supports = (stats.supports || (stats.supportDecks || []).map((deck) => ({ ...deck, slots: [] }))).map((deck) => ({
    ...deck, slots: (deck.slots || []).filter((slot) => slot.svtId > 0).map((slot) => {
      const servantName = servantMap.get(Number(slot.svtId))?.name || `从者 #${slot.svtId}`
      return {
        ...slot, classLabel: SUPPORT_CLASSES[slot.classId] || `职阶 #${slot.classId}`, servantName,
        ceName: slot.ce ? (ceMap.get(Number(slot.ce.id))?.name || `礼装 #${slot.ce.id}`) : '',
        ...illustrationFor(slot.svtId, servantName),
      }
    }),
  }))
  const teams = (stats.teams || []).map((team) => ({
    ...team, members: (team.members || []).map((member) => {
      const name = member.svtId ? (servantMap.get(Number(member.svtId))?.name || `从者 #${member.svtId}`) : `助战 #${member.followerId}`
      return {
        ...member, name, ceNames: (member.ceIds || []).map((id) => ceMap.get(Number(id))?.name || `礼装 #${id}`),
        ...(member.svtId ? illustrationFor(member.svtId, name) : { art: '', artFallbacks: [] }),
      }
    }),
  }))
  const grandServants = (stats.grandServants || []).map((row) => {
    const name = servantMap.get(Number(row.svtId))?.name || `从者 #${row.svtId}`
    return {
      ...row, name, equips: (row.equips || []).map((equip) => ({ ...equip, name: ceMap.get(Number(equip.id))?.name || `礼装 #${equip.id}` })),
      ...illustrationFor(row.svtId, name),
    }
  }).sort((a, b) => a.graphId - b.graphId)
  const classBoards = (stats.classBoards || []).map((row) => ({ ...row, label: classBoardLabel(row.id) }))

  const createdAt = stats.master?.createdAt
  const tenure = createdAt ? Math.max(0, Math.floor((now - createdAt * 1000) / 86400000)) : stats.master?.tenureDays
  const level = stats.master?.level || account.masterLv || 0
  const quartzs = [stats.master?.quartzFree, stats.master?.quartzPaid].filter((x) => x != null)
  const yearsLabel = `${stats.master?.tenureDays == null ? '' : ''}`
  return {
    version: ACCOUNT_REPORT_VERSION, statsVersion: stats.version, region, regionName, generatedAt: now, capturedAt: stats.capturedAt || null,
    master: {
      name: stats.master?.name || '未留下名字', level, exp: stats.master?.exp || 0, friendCode: stats.master?.friendCode || '',
      birthday: stats.master?.birthday || '—', gender: stats.master?.genderType === 1 ? '男性' : stats.master?.genderType === 2 ? '女性' : '—',
      createdDay: stats.master?.createdDay || dayInRegion(createdAt, region), tenureDays: tenure,
      totalLoginDays: stats.master?.totalLoginDays, consecutiveLoginDays: stats.master?.consecutiveLoginDays,
      lastLoginDay: stats.master?.lastLoginDay || '', actMax: stats.master?.actMax || null,
      quartz: quartzs.length ? round2(quartzs.reduce((total, value) => total + value, 0)) : null, quartzFree: stats.master?.quartzFree, quartzPaid: stats.master?.quartzPaid,
      qp: stats.master?.qp || '', mana: stats.master?.mana, rarePri: stats.master?.rarePri, friendPoint: stats.master?.friendPoint,
      equippedMysticCode: mysticCodes.find((row) => row.equipped)?.name || '',
      mainSupportDeck: supports.find((row) => Number(row.id) === Number(stats.master?.mainSupportDeckId))?.name || '',
    },
    ownedCount: owned.length, ownedUnknown: unknownIds.length, releasedCount: servants.length,
    rarityRows: rarityRows.map((row) => ({ ...row, display: `${row.owned} / ${row.released}` })), maxRarity,
    classRows, maxClass,
    skills: {
      active10: stats.collection.active10, active9: stats.collection.active9,
      all10: stats.collection.all10, all9: stats.collection.all9, append10: stats.collection.append10,
      lv100: (stats.collection.lv100Ids || []).length, lv120: (stats.collection.lv120Ids || []).length,
      grailUsed: stats.resources?.grail?.used || 0, grailed: records.filter((row) => row.grails > 0).length,
      appendUnlocked: sum(records, (row) => row.appendUnlocked || 0),
    },
    levelRows: levelBuckets, maxLevelBucket, npRows, maxNpBucket, bondBuckets, maxBondBucket,
    roster,
    ssrCurrentNp, ssrAcquired, rate,
    bonds: {
      lv10Plus: stats.bonds?.lv10Plus || 0, lv15Plus: stats.bonds?.lv15Plus || 0, heldCes: heldBondCes.length,
      eligible: eligibleBondCes, catalog: bondCeSet.size, yearRows: bondYearRows.map((row) => ({ ...row, width: Math.max(2, row.count / maxBondYear * 100) })), maxYear: maxBondYear,
      top: roster.filter((row) => row.friendship >= 10).sort((a, b) => b.friendship - a.friendship || b.level - a.level).slice(0, 20),
    },
    ce: {
      types: ceRecords.length, copies: sum(ceRecords, (row) => row.copies), maxLb: ceRecords.filter((row) => row.maxLimitCount >= 4).length,
      lv100: ceRecords.filter((row) => row.maxLevel >= 100).length, bondTypes: heldBondCes.length, rarityRows: ceRarityRows, maxRarity: maxCeRarity, roster: ceRecords,
    },
    gacha, quests: questSummary, resources, favorites, supports, teams, grandServants, classBoards,
    inventoryItems, mysticCodes, commandCodes, coins, grailRecipients, lanternRecipients,
    supportDecks: supports.map((row) => row.name).filter(Boolean),
    warnings: stats.warnings || [], hasPartialStats: unknownIds.length > 0 || (stats.warnings || []).length > 0,
  }
}

function round2(value) { return Math.round(value * 100) / 100 }

const sectionHead = (number, title, latin, note = '') => `<div class="ar-section-head"><span class="ar-index">${number}</span><div><h3>${esc(title)}</h3>${note ? `<p>${esc(note)}</p>` : ''}</div><small>${esc(latin)}</small></div>`
const fact = (label, value) => `<div class="ar-fact"><dt>${esc(label)}</dt><dd>${value == null || value === '' ? '—' : esc(value)}</dd></div>`
const chips = (rows) => `<div class="ar-chips">${rows.map(([label, value]) => `<span><b>${esc(fmt(value))}</b> ${esc(label)}</span>`).join('')}</div>`
const details = (summary, body, className = '') => `<details class="ar-fold ${className}"><summary>${summary}</summary><div class="ar-fold-body">${body}</div></details>`
const table = (headers, rows) => `<div class="ar-table-wrap"><table class="ar-table"><thead><tr>${headers.map((h) => `<th>${esc(h)}</th>`).join('')}</tr></thead><tbody>${rows}</tbody></table></div>`
const avatarHtml = (face, fallbacks, name, className = '') => {
  if (!face) return ''
  const initial = Array.from(String(name || '?').trim())[0] || '?'
  const fallback = (fallbacks || []).filter(Boolean).join('|')
  // In the app a document-level error listener advances `data-fallbacks`
  // (the inline handler is skipped so a URL is never consumed twice). When
  // the report HTML is rendered without app.js, the inline handler is the
  // complete fallback chain: it swaps `src` until the list is exhausted.
  const onerror = "if(typeof window.handleAtlasImgError==='function')return;var f=this.getAttribute('data-fallbacks');if(f){var a=f.split('|');this.setAttribute('data-fallbacks',a.slice(1).join('|'));this.src=a[0]}else{this.onerror=null;this.style.display='none'}"
  return `<span class="ar-avatar ${className}" data-initial="${esc(initial)}"><img src="${esc(face)}" alt="${esc(name)}的头像" loading="lazy" decoding="async" referrerpolicy="no-referrer" data-fallbacks="${esc(fallback)}" onerror="${esc(onerror)}"></span>`
}
const artHtml = (art, fallbacks, name, className = '') => {
  if (!art) return ''
  const initial = Array.from(String(name || '?').trim())[0] || '?'
  const fallback = (fallbacks || []).filter(Boolean).join('|')
  const onerror = "if(typeof window.handleAtlasImgError==='function')return;var f=this.getAttribute('data-fallbacks');if(f){var a=f.split('|');this.setAttribute('data-fallbacks',a.slice(1).join('|'));this.src=a[0]}else{this.onerror=null;this.style.display='none'}"
  return `<span class="ar-art ${className}" data-initial="${esc(initial)}"><img src="${esc(art)}" alt="${esc(name)}立绘" loading="lazy" decoding="async" referrerpolicy="no-referrer" data-fallbacks="${esc(fallback)}" onerror="${esc(onerror)}"></span>`
}
const renderServantImage = (row, name, artClass, faceClass, imageModeValue) => {
  const imageMode = normalizeAccountImageMode(imageModeValue)
  if (!row || imageMode === 'none') return ''
  if (imageMode === 'face') return avatarHtml(row.face, row.faceFallbacks, name, faceClass)
  return artHtml(row.art, row.artFallbacks, name, artClass)
}

export function accountReportRosterRowsHtml(model, { imageMode: imageModeValue = 'art' } = {}) {
  const imageMode = normalizeAccountImageMode(imageModeValue)
  return (model?.roster || []).map((row) => `<tr><td><span class="ar-roster-name">${renderServantImage(row, row.name, 'ar-roster-art', 'ar-roster-avatar', imageMode)}<strong>${esc(row.name)}</strong>${row.grand ? ' <span class="ar-badge">冠位</span>' : ''}</span></td><td>${esc(row.classLabel)}</td><td class="ar-num">${esc(row.rarity)}★</td><td class="ar-num">Lv.${fmt(row.level)}</td><td class="ar-num">${row.np}</td><td class="ar-num">${row.friendship}</td><td class="ar-num">${row.skills.join('/')}${row.append.length ? `<small> / 追 ${row.append.join('/')}</small>` : ''}</td><td class="ar-num">${row.grails || '—'}</td><td class="ar-num">${fmt(row.totalGet)}</td></tr>`).join('')
}

export function accountReportHtml(model, { hasAccount = false, imageMode: imageModeValue = 'art', deferRoster = false } = {}) {
  if (!model) return hasAccount
    ? `<div class="ar-empty"><strong>这份账号没有可用的统计明细</strong><p>Chaldea userdata 或旧版本保存的账号不包含抽卡、资源和关卡等原始统计表。请重新导入原始抓包（.raw.php / login.php / toplogin 完整文件）；文件会原样留在本机，之后可以从这里重算。</p></div>`
    : `<div class="ar-empty"><strong>还没有可生成的账号纪念册</strong><p>先在「区服与账号」导入原始抓包（.raw.php / login.php / toplogin）或 Chaldea 用户数据；再回到「更多工具 → 账号纪念册」。只有原始抓包包含完整统计明细。</p></div>`
  const m = model
  const imageMode = normalizeAccountImageMode(imageModeValue)
  const servantImage = (row, name = row?.name, artClass = '', faceClass = '') => {
    if (!row || imageMode === 'none') return ''
    if (imageMode === 'face') return avatarHtml(row.face, row.faceFallbacks, name, faceClass)
    return artHtml(row.art, row.artFallbacks, name, artClass)
  }
  const classBars = bars(m.classRows, m.maxClass, 'count', 'ratio')
  const levelBars = bars(m.levelRows, m.maxLevelBucket, 'count')
  const npBars = bars(m.npRows, m.maxNpBucket, 'count')
  const bondBars = bars(m.bondBuckets, m.maxBondBucket, 'count')
  const ceBars = bars(m.ce.rarityRows, m.ce.maxRarity, 'count')
  const yearBars = m.bonds.yearRows.map((row) => `<div class="ar-year"><div class="ar-year-track"><i style="height:${Math.max(4, row.width * 0.72).toFixed(1)}%"></i></div><b>${fmt(row.count)}</b><span>${row.year}</span></div>`).join('')
  const kpis = [['已契约英灵', fmt(m.ownedCount), '位'], ['羁绊 15', fmt(m.bonds.lv15Plus), '位'], ['累计抽卡', fmt(m.gacha.pulls), '抽'], ['持有羁绊礼装', fmt(m.bonds.heldCes), '张']]
    .map(([label, value, unit]) => `<div class="ar-kpi"><span>${esc(label)}</span><strong>${esc(value)}</strong><small>${esc(unit)}</small></div>`).join('')
  const resourceCards = m.resources.map((row) => `<div class="ar-resource"><span class="ar-glyph">${esc(row.glyph)}</span><div><span>${esc(row.label)}</span><strong>${row.stock == null ? '未提供' : esc(fmt(row.stock))}</strong><small>${esc(row.detail)}</small></div></div>`).join('')
  const gachaRows = m.gacha.top.map((row, index) => `<li><span class="ar-list-no">${String(index + 1).padStart(2, '0')}</span><span class="ar-list-name">${esc(row.name || `卡池 #${row.gachaId}`)}</span><strong>${fmt(row.pulls)}<small> 抽</small></strong></li>`).join('') || '<li class="ar-muted">暂无卡池累计记录</li>'
  const gachaYearRows = m.gacha.yearTop.map((row, index) => `<li><span class="ar-list-no">${String(index + 1).padStart(2, '0')}</span><span class="ar-list-name">${esc(row.name)}</span><strong>${fmt(row.pulls)}<small> 抽</small></strong></li>`).join('') || '<li class="ar-muted">当前年份卡池记录需要卡池元数据；已加载后自动显示</li>'
  const luckyRows = m.gacha.luckyBags.map((row) => `<li><span class="ar-list-name">${esc(row.name)}</span><strong>${fmt(row.pulls)}<small> 抽</small></strong></li>`).join('') || '<li class="ar-muted">未识别到福袋 / 有偿石限定卡池</li>'
  const ratePercent = m.gacha.rate == null ? 0 : Math.max(0, Math.min(100, m.gacha.rate))
  const luckyShare = m.gacha.pulls > 0 ? m.gacha.luckyBagPulls / m.gacha.pulls * 100 : 0
  const rateChart = `<div class="ar-gacha-charts">
    <div class="ar-chart-card"><div class="ar-donut" style="background:conic-gradient(#2f6dc2 0 ${ratePercent}%, #e7eff8 ${ratePercent}% 100%)"><div><strong>${m.gacha.rate == null ? '—' : m.gacha.rate.toFixed(2) + '%'}</strong><small>五星估算出率</small></div></div><div class="ar-chart-copy"><h4>普通卡池出率</h4><p>${fmt(m.gacha.ssrAfterGuarantee)} 位五星 / ${fmt(m.gacha.adjustedPulls)} 次可比抽数</p><p>已剔除福袋保底 ${fmt(m.gacha.luckyBagRecords)} 位，以及活动赠送 / 通关赠送 / 不可获得五星 ${m.gacha.obtainsReady ? fmt(m.gacha.excludedWelfare) + ' 位' : '尚未加载赠送过滤'}。</p><p>卡池参考：普通池五星基础概率 1%。这里是账户累计记录的估算，不是逐抽精确记录。</p></div></div>
    <div class="ar-chart-card ar-pull-chart"><h4>抽数构成 <small>包含卡池类型区分</small></h4><div class="ar-stack" role="img" aria-label="普通卡池 ${fmt(m.gacha.ordinaryPulls)} 抽，福袋 ${fmt(m.gacha.luckyBagPulls)} 抽"><i style="width:${(100 - luckyShare).toFixed(3)}%"></i><i style="width:${luckyShare.toFixed(3)}%"></i></div><div class="ar-chart-legend"><span><i class="ordinary"></i>普通卡池 <b>${fmt(m.gacha.ordinaryPulls)}</b> 抽</span><span><i class="lucky"></i>福袋 / 有偿石限定 <b>${fmt(m.gacha.luckyBagPulls)}</b> 抽 · ${fmt(m.gacha.luckyBagRecords)} 次</span></div><p class="ar-chart-note">福袋共抽了 ${fmt(m.gacha.luckyBagPulls)} 抽，其中每次含 1 个保底五星，共 ${fmt(m.gacha.luckyBagRecords)} 位。计算普通池出率时只扣除保底的那 1 抽与对应的保底五星，其余福袋抽数仍留在可比抽数中。</p></div>
  </div>`
  const favoriteText = m.favorites.length ? m.favorites.map((row) => `${row.role}：${row.name}`).join(' · ') : '未设置单推 / 中意从者'
  const favoriteCards = m.favorites.map((row) => `<div class="ar-favorite">${servantImage(row, row.name, 'ar-favorite-art', '')}<div class="ar-favorite-copy"><span>${esc(row.role)}从者</span><strong>${esc(row.name)}</strong><small>${esc(row.rarity)}★ · Lv.${fmt(row.level)} · 宝具 ${row.np} · 羁绊 ${row.bond}${row.grand ? ' · 戴冠' : ''}</small></div></div>`).join('')
  const supportCards = m.supports.map((deck) => {
    const rows = deck.slots.map((slot) => `<li>${servantImage(slot, slot.servantName, 'ar-row-art', 'ar-row-face')}<span class="ar-support-class">${esc(slot.classLabel)}</span><span class="ar-list-name">${esc(slot.servantName)} <small>Lv.${fmt(slot.level)} · 宝具 ${slot.np} · 技能 ${esc(slot.skills.join('/'))}${slot.grand ? ' · 冠位' : ''}</small></span><strong>${slot.ceName ? esc(slot.ceName) : '未装备礼装'}<small>${slot.ce ? ` Lv.${fmt(slot.ce.level)} 突破${slot.ce.limitCount}` : ''}</small></strong></li>`).join('')
    return `<div class="ar-panel ar-support-card"><h4>${esc(deck.name || `助战编组 #${deck.id}`)} <small>${deck.slots.length} 个已配置栏位</small></h4>${rows ? `<ul class="ar-list">${rows}</ul>` : '<p class="ar-muted">该助战编组未配置从者</p>'}</div>`
  }).join('') || '<p class="ar-muted">这份抓包没有保存助战编组数据</p>'
  const teamCards = m.teams.map((team) => `<div class="ar-panel ar-team-card"><h4>${esc(team.name || `队伍 ${team.no}`)} <small>队伍 ${String(team.no).padStart(2, '0')}</small></h4><ul class="ar-list">${team.members.map((member) => `<li>${servantImage(member, member.name, 'ar-row-art', 'ar-row-face')}<span class="ar-list-name">${esc(member.name)} <small>${member.svtId ? `Lv.${fmt(member.level)} · 宝具 ${member.np}` : '助战位'}</small></span><strong>${member.ceNames.length ? esc(member.ceNames.join(' / ')) : '未装备礼装'}</strong></li>`).join('')}</ul></div>`).join('') || '<p class="ar-muted">这份抓包没有保存普通队伍编成</p>'
  const grandCards = m.grandServants.map((row) => `<div class="ar-panel ar-grand-card">${servantImage(row, row.name, 'ar-grand-art', 'ar-grand-face')}<h4>${esc(row.name)} <small>星图 ${row.graphId} · ${row.exceed > 10 ? '超限' : '冠位'}</small></h4><p>Lv.${fmt(row.level)} · 宝具 ${row.np} · 技能 ${esc(row.skills.join('/'))}</p><p class="ar-muted">${row.equips.length ? row.equips.map((equip) => `${esc(equip.name)} Lv.${fmt(equip.level)}`).join(' · ') : '未装备冠位礼装'}</p></div>`).join('')
  const boardRows = m.classBoards.map((row) => `<tr><td>${esc(row.label)}</td><td class="ar-num">${fmt(row.unlocked)}</td><td class="ar-num">${fmt(row.locked)}</td><td class="ar-num">${fmt(row.unlocked + row.locked)}</td></tr>`).join('')

  const servantRows = deferRoster ? '' : accountReportRosterRowsHtml(m, { imageMode })
  const rosterHeaders = ['从者', '职阶', '稀有度', '等级', '宝具', '羁绊', '技能 / 追加', '圣杯', '累计获得']
  const rosterTable = deferRoster
    ? `<div class="ar-table-wrap"><table class="ar-table"><thead><tr>${rosterHeaders.map((h) => `<th>${esc(h)}</th>`).join('')}</tr></thead><tbody data-ar-roster-body><tr><td colspan="9" class="ar-muted">展开后加载全部从者名册…</td></tr></tbody></table></div>`
    : table(rosterHeaders, servantRows)
  const rosterDetails = deferRoster
    ? `<details class="ar-fold ar-roster-fold" data-ar-roster-fold><summary><span>全部从者名册</span><small>${fmt(m.roster.length)} 位 · 点击展开</small></summary><div class="ar-fold-body">${rosterTable}</div></details>`
    : details(`<span>全部从者名册</span><small>${fmt(m.roster.length)} 位 · 点击展开</small>`, rosterTable, 'ar-roster-fold')
  const ceRows = m.ce.roster.map((row) => `<tr><td><strong>${esc(row.name)}</strong>${row.isBond ? ' <span class="ar-badge">羁绊礼装</span>' : ''}</td><td class="ar-num">${esc(row.rarity)}★</td><td class="ar-num">Lv.${fmt(row.maxLevel)}</td><td class="ar-num">${['未突破', '1 阶段', '2 阶段', '3 阶段', '满破'][Math.min(4, Number(row.maxLimitCount) || 0)] || row.maxLimitCount}</td><td class="ar-num">${fmt(row.copies)}</td></tr>`).join('')
  const itemRowsHtml = m.inventoryItems.map((row) => `<tr><td>${esc(row.name)}</td><td>${esc(row.type)}</td><td class="ar-num">${fmt(row.count)}</td></tr>`).join('')
  const equipRowsHtml = m.mysticCodes.map((row) => `<tr><td>${row.equipped ? '<span class="ar-badge">当前</span> ' : ''}${esc(row.name)}</td><td class="ar-num">Lv.${fmt(row.level)}</td><td class="ar-num">${fmt(row.exp)}</td></tr>`).join('')
  const commandRowsHtml = m.commandCodes.map((row) => `<tr><td>${esc(row.name)}</td><td class="ar-num">${row.rarity ? row.rarity + '★' : '—'}</td><td class="ar-num">${fmt(row.count)}</td></tr>`).join('')
  const coinRowsHtml = m.coins.slice(0, 30).map((row) => `<li>${servantImage(row, row.name, 'ar-row-art', 'ar-row-face')}<span class="ar-list-name">${esc(row.name)}</span><strong>${fmt(row.count)}<small> 枚</small></strong></li>`).join('')
  const grailText = m.grailRecipients.length ? m.grailRecipients.map((row) => `${row.name} ×${row.grails}`).join(' · ') : '暂无圣杯使用记录'
  const lanternText = m.lanternRecipients.length ? m.lanternRecipients.map((row) => `${row.name} ×${row.lanterns}`).join(' · ') : '暂无梦火使用记录'
  const grailRowsHtml = m.grailRecipients.map((row) => `<li>${servantImage(row, row.name, 'ar-row-art', 'ar-row-face')}<span class="ar-list-name">${esc(row.name)}</span><strong>×${fmt(row.grails)}</strong></li>`).join('') || '<li class="ar-muted">暂无圣杯使用记录</li>'
  const lanternRowsHtml = m.lanternRecipients.map((row) => `<li>${servantImage(row, row.name, 'ar-row-art', 'ar-row-face')}<span class="ar-list-name">${esc(row.name)}</span><strong>×${fmt(row.lanterns)}</strong></li>`).join('') || '<li class="ar-muted">暂无梦火使用记录</li>'
  const bondTopRows = m.bonds.top.map((row, index) => `<li>${servantImage(row, row.name, 'ar-row-art', 'ar-row-face')}<span class="ar-list-no">${String(index + 1).padStart(2, '0')}</span><span class="ar-list-name">${esc(row.name)} <small>${row.classLabel} · Lv.${fmt(row.level)} · 宝具 ${row.np}</small></span><strong>羁绊 ${row.friendship}</strong></li>`).join('') || '<li class="ar-muted">暂无羁绊 10 以上的从者</li>'
  const questGroups = [
    ['permanent_free', '常驻周回', '普通 / 主线 / 修炼场等当前常驻关卡'],
    ['event_free', '活动自由本', '活动期间开放的周回关卡'],
    ['repeat_raid', '反复周回战', '冠位研钻战等反复挑战关卡'],
    ['failed_attempts', '挑战未通关', '按快照中挑战次数与通关次数推算的失败次数'],
  ].map(([key, label, note]) => {
    const rows = m.quests.buckets[key]
    const html = rows.map((row, index) => `<li><span class="ar-list-no">${String(index + 1).padStart(2, '0')}</span><span class="ar-list-name">${esc(row.name)}${row.phase > 1 ? ` <small>第 ${row.phase} 阶段</small>` : ''}</span><strong>${fmt(key === 'failed_attempts' ? row.failed : row.clears)}<small> ${key === 'failed_attempts' ? '次失败' : '次'}</small></strong></li>`).join('') || '<li class="ar-muted">暂无记录</li>'
    return `<div class="ar-panel ar-quest-card"><h4>${esc(label)} <small>${esc(note)}</small></h4><ol class="ar-list">${html}</ol></div>`
  }).join('')
  const topQuestRows = m.quests.top.slice(0, 5).map((row, index) => `<li><span class="ar-list-no">${String(index + 1).padStart(2, '0')}</span><span class="ar-list-name">${esc(row.name)}${row.phase > 1 ? ` <small>第 ${row.phase} 阶段</small>` : ''}</span><strong>${fmt(row.clears)}<small> 次</small></strong></li>`).join('')
  const favoriteNames = m.favorites.map((row) => `${row.role}：${row.name}`).join(' · ')

  return `<div class="ar-sheet ar-full-sheet">
    <header class="ar-hero">
      <div class="ar-hero-copy"><p class="ar-kicker">FGO · MASTER KEEPSAKE</p><h2>御主纪念册</h2><p class="ar-hero-line">把每一次相遇，收进这一本。</p><p class="ar-owner"><strong>${esc(m.master.name)}</strong><span>${esc(m.regionName)} · Lv.${esc(fmt(m.master.level))}</span></p><p class="ar-hero-date">启程 ${esc(m.master.createdDay || '—')} · 成为御主 ${fmt(m.master.tenureDays)} 天</p></div>
      <dl class="ar-hero-numbers"><div><dt>累计登录</dt><dd>${fmt(m.master.totalLoginDays)}<small>天</small></dd></div><div><dt>连续登录</dt><dd>${fmt(m.master.consecutiveLoginDays)}<small>天</small></dd></div><div><dt>圣晶石</dt><dd>${m.master.quartz == null ? '—' : fmt(m.master.quartz)}<small>个</small></dd></div></dl>
    </header>
    <div class="ar-kpis">${kpis}</div>
    <nav class="ar-nav" aria-label="纪念册目录"><button type="button" data-ar-jump="ar-profile">御主档案</button><button type="button" data-ar-jump="ar-servants">从者图鉴</button><button type="button" data-ar-jump="ar-ces">概念礼装</button><button type="button" data-ar-jump="ar-bonds">羁绊记录</button><button type="button" data-ar-jump="ar-gacha">召唤记录</button><button type="button" data-ar-jump="ar-resources">成长资源</button><button type="button" data-ar-jump="ar-equips">礼装与纹章</button><button type="button" data-ar-jump="ar-support">助战与星图</button><button type="button" data-ar-jump="ar-quests">关卡足迹</button><button type="button" data-ar-jump="ar-notes">数据口径</button></nav>
    <div class="ar-body">
      <section class="ar-section" id="ar-profile">${sectionHead('01', '御主档案', 'MASTER PROFILE', '来自本次抓包的御主信息与当前状态')}
        <div class="ar-two-col">
          <div class="ar-panel"><h4>身份与启程</h4><dl class="ar-facts">${fact('御主昵称', m.master.name)}${fact('好友 ID', m.master.friendCode || '—')}${fact('区服 / 等级', `${m.regionName} · Lv.${fmt(m.master.level)}`)}${fact('经验值', fmt(m.master.exp))}${fact('生日', m.master.birthday)}${fact('性别', m.master.gender)}${fact('启程日期', m.master.createdDay)}${fact('累计登录 / 连续登录', `${fmt(m.master.totalLoginDays)} 天 / ${fmt(m.master.consecutiveLoginDays)} 天`)}${fact('最近登录', m.master.lastLoginDay)}</dl></div>
          <div class="ar-panel"><h4>此刻的迦勒底</h4><dl class="ar-facts">${fact('当前魔术礼装', m.master.equippedMysticCode || '未提供')}${fact('当前助战编组', m.master.mainSupportDeck || '未提供')}${fact('行动力上限', m.master.actMax == null ? '—' : `${fmt(m.master.actMax)} AP`)}${fact('QP', groupDigits(m.master.qp))}${fact('魔力棱镜', fmt(m.master.mana))}${fact('稀有棱镜', fmt(m.master.rarePri))}${fact('友情点', fmt(m.master.friendPoint))}${fact('圣晶石（免费 + 付费）', `${m.master.quartzFree == null ? '—' : fmt(m.master.quartzFree)} + ${m.master.quartzPaid == null ? '—' : fmt(m.master.quartzPaid)}`)}</dl></div>
        </div>
        <div class="ar-favorite-row">${favoriteCards || `<p class="ar-muted">${esc(favoriteText)}</p>`}</div>
      </section>
      <section class="ar-section" id="ar-servants">${sectionHead('02', '英灵图鉴', 'COLLECTION', `已契约 ${m.ownedCount} 位${m.ownedUnknown ? `（另有 ${m.ownedUnknown} 位当前数据未收录）` : ''} / 当前已实装 ${m.releasedCount} 位`)}
        <div class="ar-two-col"><div class="ar-panel"><h4>稀有度分布 <small>持有 / 已实装</small></h4>${bars(m.rarityRows, m.maxRarity, 'owned', 'ratio')}</div><div class="ar-panel"><h4>职阶分布 <small>持有 / 已实装</small></h4>${classBars}</div></div>
        ${chips([['已契约', m.ownedCount], ['五星从者', m.rarityRows.find((r) => r.label === '5★')?.owned || 0], ['Lv.100+', m.skills.lv100], ['Lv.120', m.skills.lv120], ['主动技能 Lv.10', m.skills.active10], ['三技能 Lv.10', m.skills.all10], ['追加技能 Lv.10', m.skills.append10], ['五星宝具合计', m.ssrCurrentNp], ['已使用圣杯', m.skills.grailUsed], ['追加技能解锁', m.skills.appendUnlocked]])}
        <div class="ar-three-col"><div class="ar-panel"><h4>等级分布</h4>${levelBars}</div><div class="ar-panel"><h4>宝具等级</h4>${npBars}</div><div class="ar-panel"><h4>羁绊等级</h4>${bondBars}</div></div>
        ${rosterDetails}
      </section>
      <section class="ar-section" id="ar-ces">${sectionHead('03', '概念礼装', 'CRAFT ESSENCES', `${fmt(m.ce.types)} 种 · ${fmt(m.ce.copies)} 张实例`)}
        ${chips([['持有种类', m.ce.types], ['持有张数', m.ce.copies], ['满破种类', m.ce.maxLb], ['Lv.100', m.ce.lv100], ['羁绊礼装', m.ce.bondTypes]])}
        <div class="ar-panel ar-ce-panel"><h4>稀有度分布</h4>${ceBars}</div>
        ${details(`<span>全部概念礼装名册</span><small>${fmt(m.ce.roster.length)} 种 · 点击展开</small>`, table(['礼装', '稀有度', '最高等级', '最高突破', '持有张数'], ceRows), 'ar-roster-fold')}
      </section>
      <div class="ar-unpair">
        <section class="ar-section ar-bond" id="ar-bonds">${sectionHead('04', '羁绊记录', 'BONDS')}
          <div class="ar-mini-grid"><div><span>羁绊 10+</span><strong>${fmt(m.bonds.lv10Plus)}<small> 位</small></strong></div><div><span>羁绊 15</span><strong>${fmt(m.bonds.lv15Plus)}<small> 位</small></strong></div><div><span>持有羁绊礼装</span><strong>${fmt(m.bonds.heldCes)}<small> 张</small></strong></div><div><span>可持有种类</span><strong>${fmt(m.bonds.eligible)}<small> / ${fmt(m.bonds.catalog)} 种</small></strong></div></div>
          <h4>羁绊礼装 · 获得年份</h4><div class="ar-years">${yearBars || '<span class="ar-muted">暂无带时间的羁绊礼装记录</span>'}</div>
          <h4>羁绊 10 以上从者 <small>最多显示 20 位</small></h4><ol class="ar-list">${bondTopRows}</ol>
        </section>
        <section class="ar-section ar-summon" id="ar-gacha">${sectionHead('05', '召唤记录', 'SUMMON')}
          <div class="ar-summon-grid"><div><span>累计抽卡<small>不含友情池</small></span><strong>${fmt(m.gacha.pulls)}<small> 抽</small></strong></div><div><span>普通卡池抽数<small>不含福袋 / 有偿石限定</small></span><strong>${fmt(m.gacha.ordinaryPulls)}<small> 抽</small></strong></div><div><span>福袋召唤<small>有偿石限定</small></span><strong>${fmt(m.gacha.luckyBagRecords)}<small> 次 / ${fmt(m.gacha.luckyBagPulls)} 抽</small></strong></div><div><span>五星累计获得<small>抽卡可计入，不含赠送</small></span><strong>${fmt(m.ssrAcquired)}<small> 次</small></strong></div><div><span>其中福袋保底五星</span><strong>${fmt(m.gacha.luckyBagRecords)}<small> 位</small></strong></div><div><span>普通池估算出率<small>扣保底后</small></span><strong>${m.gacha.rate == null ? '—' : m.gacha.rate.toFixed(2) + '%'}</strong></div><div><span>友情池累计</span><strong>${fmt(m.gacha.friendPulls)}<small> 抽</small></strong></div><div><span>已剔除赠送五星</span><strong>${fmt(m.gacha.excludedWelfare)}<small> 位</small></strong></div></div>
          ${rateChart}
          <h4>普通卡池 · 累计抽数排行 <small>不含福袋</small></h4><ol class="ar-list">${gachaRows}</ol>
          <h4>${m.gacha.year} 年普通卡池 <small>按卡池开启或关闭年份</small></h4><ol class="ar-list">${gachaYearRows}</ol>
          <div class="ar-two-col ar-gacha-lists"><div><h4>福袋 / 有偿石限定 <small>${fmt(m.gacha.luckyBagRecords)} 次 · ${fmt(m.gacha.luckyBagPulls)} 抽</small></h4><ol class="ar-list">${luckyRows}</ol></div><div><h4>已剔除的赠送 / 不可获得五星 <small>${m.gacha.obtainsReady ? fmt(m.gacha.excludedWelfare) + ' 位' : '尚未加载'}</small></h4><p class="ar-note-text">${m.gacha.excludedWelfare ? esc(m.gacha.excludedWelfareNames.join(' · ')) : m.gacha.obtainsReady ? '这次抓包中没有需要剔除的五星赠送从者。' : '赠送过滤数据加载中，稍后会自动更新。'}</p><p class="ar-footnote">赠送过滤使用 Chaldea 的 obtain 分类：活动赠送 eventReward、通关赠送 clearReward、不可获得 unavailable。</p></div></div>
          ${details(`<span>历次卡池记录</span><small>${fmt(m.gacha.all.length)} 个卡池 · 含福袋类型 · 点击展开</small>`, table(['卡池', '类型', '累计抽数'], m.gacha.all.map((row) => `<tr><td>${esc(row.name)}</td><td>${esc(row.typeLabel)}</td><td class="ar-num">${fmt(row.pulls)}</td></tr>`).join('')))}
        </section>
      </div>
      <section class="ar-section" id="ar-resources">${sectionHead('06', '成长资源', 'RESOURCES')}
        <div class="ar-resource-grid">${resourceCards}</div>
        <p class="ar-footnote">资源使用量按当前可追溯记录计算，并非完整的终身消耗账本。${m.master.qp ? ` 当前 QP：${esc(groupDigits(m.master.qp))}。` : ''}</p>
 <div class="ar-two-col ar-resource-details"><div class="ar-panel"><h4>圣杯去向 <small>按当前记录</small></h4><ul class="ar-list ar-recipient-list">${grailRowsHtml}</ul><h4>梦火去向</h4><ul class="ar-list ar-recipient-list">${lanternRowsHtml}</ul></div><div class="ar-panel"><h4>全部持有素材 <small>${fmt(m.inventoryItems.length)} 种</small></h4>${details(`<span>展开素材库存</span><small>${fmt(m.inventoryItems.length)} 种</small>`, table(['素材', '类型', '数量'], itemRowsHtml))}</div></div>
        <div class="ar-panel"><h4>从者硬币 <small>按英灵币种统计，前 30 位</small></h4><ol class="ar-list ar-coin-list">${coinRowsHtml || '<li class="ar-muted">暂无硬币记录</li>'}</ol></div>
      </section>
      <section class="ar-section" id="ar-equips">${sectionHead('07', '魔术礼装与指令纹章', 'MYSTIC CODES & COMMAND CODES', `魔术礼装 ${fmt(m.mysticCodes.length)} 件 · 纹章 ${fmt(m.commandCodes.length)} 种`)}
        <div class="ar-two-col"><div class="ar-panel"><h4>魔术礼装 <small>当前装备标为「当前」</small></h4>${table(['魔术礼装', '等级', '经验'], equipRowsHtml)}</div><div class="ar-panel"><h4>指令纹章 <small>${fmt(m.commandCodes.length)} 种 / ${fmt(sum(m.commandCodes, (row) => row.count))} 枚</small></h4>${details('<span>展开纹章名册</span><small>按稀有度排序</small>', table(['纹章', '稀有度', '持有'], commandRowsHtml))}</div></div>
      </section>
      <section class="ar-section" id="ar-support">${sectionHead('08', '助战与星图', 'SUPPORT, GRAND & CLASS BOARD', '助战编成、冠位从者和职阶星图都来自同一份抓包快照')}
        <h4>助战编成</h4><div class="ar-support-grid">${supportCards}</div>
        <h4>冠位从者</h4><div class="ar-grand-grid">${grandCards || '<p class="ar-muted">未记录冠位从者</p>'}</div>
        <div class="ar-two-col"><div class="ar-panel"><h4>职阶星图</h4>${table(['星图', '已点亮', '代币锁', '合计'], boardRows)}</div><div class="ar-panel"><h4>普通队伍编成 <small>已保存队伍 ${fmt(m.teams.length)} 支</small></h4><div class="ar-team-grid">${teamCards}</div></div></div>
      </section>
      <section class="ar-section ar-quests" id="ar-quests">${sectionHead('09', '关卡足迹', 'BATTLE FOOTPRINTS', `快照记录 ${fmt(m.quests.recorded)} 个关卡阶段 · 累计通关 ${fmt(m.quests.totalClears)} 次`)}
        <div class="ar-two-col"><div class="ar-panel"><h4>通关最多的关卡</h4><ol class="ar-list">${topQuestRows || '<li class="ar-muted">暂无通关记录</li>'}</ol></div><div class="ar-panel"><h4>按类型统计 <small>仅统计快照记录</small></h4><dl class="ar-facts">${fact('常驻周回', `${fmt(m.quests.counts.permanent_free)} 个 · ${fmt(m.quests.clears.permanent_free)} 次`)}${fact('活动自由本', `${fmt(m.quests.counts.event_free)} 个 · ${fmt(m.quests.clears.event_free)} 次`)}${fact('反复周回战', `${fmt(m.quests.counts.repeat_raid)} 个 · ${fmt(m.quests.clears.repeat_raid)} 次`)}${fact('有失败记录的关卡', `${fmt(m.quests.counts.failed_attempts)} 个 · ${fmt(m.quests.clears.failed_attempts)} 次失败`)}</dl></div></div>
        <div class="ar-two-col ar-quest-groups">${questGroups}</div>
      </section>
      <section class="ar-section" id="ar-notes">${sectionHead('10', '数据口径', 'SNAPSHOT & COVERAGE')}
        <div class="ar-panel ar-notes-panel"><p>本纪念册完全由本机导入的原始抓包生成。数据快照时间：${esc(dayInRegion(m.capturedAt, m.region))}。生成时间：${esc(dayInRegion(Math.floor(m.generatedAt / 1000), m.region))}。</p><p>与 fgo-stat-exporter / Chaldea 年度报告对齐的口径：英灵召唤、英灵图鉴、召唤记录 TOP、成长资源、助战编成、羁绊礼装、关卡之最；同时加入抓包快照中可得的完整从者、礼装、素材、纹章、队伍、冠位从者与职阶星图。</p><p>数字为当前快照推算的历史整理，并非官方终身统计。 SSR 出率按图鉴累计获得数估算；福袋调整需要卡池元数据，若卡池名或类型显示为编号/未知，则表示尚未下载到卡池信息。关卡分类依赖当前本地关卡目录，未收录关卡只参与总数。${m.hasPartialStats ? ' 本次有部分可选字段或从者尚未收录，缺失项按「— / 未提供」显示。' : ''}</p><p>数据提示：${m.warnings.length ? esc(m.warnings.join('、')) : '该快照必需表完整。'}</p></div>
      </section>
      <footer class="ar-footer"><span>御主纪念册 · 本地生成</span><span>内容整合自 FGO 抓包统计工具与 Chaldea 年度报告口径</span></footer>
    </div>
  </div>`
}
