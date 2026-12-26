import { servantCost } from './servant-cost.js'
import { normalizeRegion, REGION_JP } from './region.js'
import { permanentEnd } from './quest-availability.js'

const PLAYABLE_TYPES = new Set(['normal', 'heroine'])
const PLAYABLE_CLASSES = new Set([
  'saber',
  'archer',
  'lancer',
  'rider',
  'caster',
  'assassin',
  'berserker',
  'ruler',
  'avenger',
  'moonCancer',
  'shielder',
  'alterEgo',
  'foreigner',
  'pretender',
  'beast',
  'unBeast',
  'beastEresh',
  'unBeastOlgaMarie',
])

export function isPlayableServant(svt) {
  if (!svt || !(Number(svt.collectionNo) > 0)) return false
  if (svt.type === 'normal' || svt.type === 'heroine') return true
  if (svt.type) return false
  return PLAYABLE_CLASSES.has(svt.className)
}

export function slimServants(list) {
  return (list || [])
    .filter(isPlayableServant)
    .map((svt) => ({
      id: svt.id,
      collectionNo: svt.collectionNo,
      name: svt.name,
      originalName: svt.originalName || svt.name,
      className: svt.className,
      attribute: svt.attribute,
      rarity: svt.rarity,
      cost: servantCost(svt),
      face: svt.face,
      traitIds: (svt.traits || []).map((trait) => trait.id || trait),
      forms: slimForms(svt),
      abilities: slimAbilities(svt),
      atk: Number(svt.atkMax || svt.atk) || 0,
      hp: Number(svt.hpMax || svt.hp) || 0,
    }))
}

const GENERIC_ALIASES = new Set(
  [
    'saber',
    'archer',
    'lancer',
    'rider',
    'caster',
    'assassin',
    'berserker',
    'ruler',
    'avenger',
    'mooncancer',
    'alterego',
    'foreigner',
    'pretender',
    'shielder',
    'beast',
    'servant',
    '从者',
    '剑',
    '弓',
    '枪',
    '骑',
    '术',
    '杀',
    '狂',
    '裁',
    '仇',
    '月',
    '盾',
  ].map((name) => name.toLowerCase()),
)

function slimAbilities(svt) {
  const slim = (s, group, field) => ({ id: s.id, name: s.name, detail: s.detail || '', group,
    script: { tdTypeChangeIDs: s.script?.tdTypeChangeIDs || [] },
    num: s.num, priority: s.priority, condLimitCount: s.condLimitCount,
    releaseConditions: s.releaseConditions || [],
    ...(field ? { [field]: (s[field] || []).filter(b => Number(b.svtId) === Number(svt.id)).map(b => ({
      svtId: b.svtId, num: b.num, priority: b.priority, condLimitCount: b.condLimitCount,
      releaseConditions: b.releaseConditions || [] })) } : {}) })
  return [...(svt.skills || []).map(s => slim(s, '主动技能', 'skillSvts')),
    ...(svt.classPassive || []).map(s => slim(s, '职阶技能')),
    ...(svt.formPassives || []).map(s => slim(s, '形态职阶技能')),
    ...(svt.noblePhantasms || []).map(s => slim(s, '宝具', 'npSvts'))]
}

export function keepAlias(value) {
  const text = String(value || '').trim()
  if (!text) return false
  return !GENERIC_ALIASES.has(text.toLowerCase())
}

function slimForms(svt) {
  const forms = new Map()
  const add = svt.ascensionAdd || {}
  const costumes = svt.costume || svt.profile?.costume || {}
  for (const [id, rec] of Object.entries(costumes)) {
    if (rec.shortName || rec.name) forms.set(`c${id}`, { key: `c${id}`, name: rec.shortName || rec.name, costumeId: rec.id })
  }
  const fields = { individuality: 'traitIds', attribute: 'attribute', overwriteCost: 'cost', overwriteRarity: 'rarity', rarity: 'rarity',
    overwriteAtkMax: 'atk', overwriteHpMax: 'hp', overwriteClassPassive: 'passiveIds' }
  for (const [source, target] of Object.entries(fields)) {
    for (const kind of ['ascension', 'costume']) {
      for (const [id, value] of Object.entries(add[source]?.[kind] || {})) {
        if (source === 'individuality' && !value.length) continue
        // overwriteCost/overwriteRarity use costume.id (e.g. 17), while
        // assets, individuality and attribute use battleCharaId (e.g. 800190).
        const mappedId = kind === 'costume' && source.startsWith('overwrite') && !costumes[id]
          ? Object.entries(costumes).find(([, rec]) => String(rec.id) === id)?.[0]
          : id
        if (mappedId == null) throw new Error(`unmapped costume override ${svt.id}/${source}/${id}`)
        const key = `${kind === 'costume' ? 'c' : 'a'}${mappedId}`
        const form = forms.get(key) || { key, name: kind === 'costume' ? `灵衣 ${id}` : `第${id}阶段` }
        if (source === 'individuality') form[target] = idsOfTraits(value)
        else if (!(target === 'rarity' && source === 'rarity' && form.rarity != null)) form[target] = value
        forms.set(key, form)
      }
    }
  }
  return [...forms.values()].map(form => form.attribute
    ? { ...form, traitIds: attributeTraits(form.traitIds || idsOfTraits(svt.traits), form.attribute) }
    : form)
}

// Atlas Trait enum: 200 sky, 201 earth, 202 human, 203 star, 204 beast.
// Attribute overrides replace the base attribute even when individuality lists it.
export function attributeTraits(traitIds, attribute) {
  const id = { sky: 200, earth: 201, human: 202, star: 203, beast: 204 }[attribute]
  if (id == null) return traitIds
  return [...new Set(traitIds.filter(value => value < 200 || value > 204).concat(id))]
}

function idsOfTraits(traits) {
  return (traits || []).map((trait) => (trait && typeof trait === 'object' ? trait.id : trait)).filter((id) => id != null)
}

function formTraitIds(svt, kind, rawId) {
  const base = idsOfTraits(svt.traits)
  const bag = (svt.ascensionAdd && svt.ascensionAdd.individuality) || {}
  let extra
  if (kind === 'costume') extra = (bag.costume || {})[rawId]
  else extra = (bag.ascension || {})[rawId]
  if (extra && extra.length) return idsOfTraits(extra)
  return base
}

function sameTraitIds(left, right) {
  if (left.length !== right.length) return false
  const a = left.slice().sort((x, y) => x - y)
  const b = right.slice().sort((x, y) => x - y)
  return a.every((id, index) => id === b[index])
}

function uniqueStrings(values) {
  const out = []
  const seen = new Set()
  for (const raw of values || []) {
    const text = String(raw || '').trim()
    if (!text || seen.has(text)) continue
    seen.add(text)
    out.push(text)
  }
  return out
}

export function applyAliases(list, aliasMap) {
  const map = aliasMap || {}
  return (list || []).map((svt) => ({
    ...svt,
    aliases: uniqueStrings([
      ...(svt.aliases || []),
      ...aliasNamesOf(map[svt.collectionNo]),
      ...aliasNamesOf(map[String(svt.collectionNo)]),
      ...[map[svt.collectionNo]?.name].filter(name => name && name !== svt.name),
    ]),
  }))
}

export function applyAliasDisplayNames(list, aliasMap) {
  const map = aliasMap || {}
  return (list || []).map((svt) => {
    const entry = map[svt.collectionNo] || map[String(svt.collectionNo)]
    const label = aliasLabelOf(entry)
    if (!label || label === svt.name) return svt
    return {
      ...svt,
      name: label,
      aliases: uniqueStrings([...(svt.aliases || []), svt.name, svt.originalName]),
    }
  })
}

function aliasNamesOf(entry) {
  if (Array.isArray(entry)) return uniqueStrings(entry)
  if (entry && typeof entry === 'object') return uniqueStrings(entry.aliases)
  return []
}

function aliasLabelOf(entry) {
  if (entry && typeof entry === 'object' && !Array.isArray(entry)) {
    const name = String(entry.name || '').trim()
    if (name) return name
    return aliasNamesOf(entry)[0] || ''
  }
  return ''
}

export function mergeAliasBook(local = {}, remote = {}, servants = []) {
  const names = new Map()
  for (const svt of servants || []) {
    const no = svt && svt.collectionNo
    if (!no) continue
    names.set(String(no), svt.name || '')
  }
  const keys = new Set([
    ...Object.keys(local || {}),
    ...Object.keys(remote || {}),
    ...names.keys(),
  ])
  const out = {}
  for (const key of [...keys].sort((a, b) => Number(a) - Number(b))) {
    if (!Number(key)) continue
    const aliases = uniqueStrings([
      ...aliasNamesOf(remote[key] || remote[Number(key)]),
      ...aliasNamesOf(local[key] || local[Number(key)]),
    ])
    const name =
      names.get(key) ||
      aliasLabelOf(local[key] || local[Number(key)]) ||
      aliasLabelOf(remote[key] || remote[Number(key)])
    if (!aliases.length && !name) continue
    out[key] = { name, aliases }
  }
  return out
}

export function parseMooncellAliases(text) {
  const map = {}
  const lines = String(text || '')
    .split(/\r?\n/)
    .filter((line) => line.trim())
  if (!lines.length) return map
  const header = lines[0].split(',')
  const col = (name, fallback) => {
    const index = header.indexOf(name)
    return index >= 0 ? index : fallback
  }
  const iId = col('id', 0)
  const iCn = col('name_cn', 2)
  const iJp = col('name_jp', 3)
  const iEn = col('name_en', 4)
  const iLink = col('name_link', 5)
  const iOther = col('name_other', 6)
  const needed = Math.max(iId, iCn, iJp, iEn, iLink, iOther) + 1
  for (const line of lines.slice(1)) {
    const cols = line.split(',', needed)
    const no = Number(cols[iId])
    if (!Number.isFinite(no) || no <= 0) continue
    const nicknames = String(cols[iOther] || '')
      .split(/[&＆]/)
      .map((part) => part.trim())
      .filter(Boolean)
    const names = []
    const cn = String(cols[iCn] || '').trim()
    const link = String(cols[iLink] || '').trim()
    if (link && link !== cn) names.push(link)
    for (const value of [cols[iJp], cols[iEn]]) {
      const t = String(value || '').trim()
      if (keepAlias(t)) names.push(t)
    }
    const uniq = []
    const seen = new Set()
    for (const t of [...nicknames, ...names]) {
      if (!t || seen.has(t)) continue
      seen.add(t)
      uniq.push(t)
    }
    if (uniq.length) map[no] = uniq
  }
  return map
}
function faceOf(ce) {
  const faces = ce.extraAssets?.faces?.equip || {}
  return faces[String(ce.id)] || faces[ce.id] || ''
}

function slimFunc(fn) {
  const s0 = (fn.svals || [{}])[0] || {}
  const f0 = (fn.followerVals || [])[0] || {}
  const andGroups = (fn.overWriteTvalsList && fn.overWriteTvalsList.length
    ? fn.overWriteTvalsList
    : fn.script?.overwriteTvals) || []
  return {
    target: fn.funcTargetType,
    rate: s0.RateCount || 0,
    add: s0.AddCount || 0,
    eventId: s0.EventId || 0,
    indiv: s0.Individuality || 0,
    applySupport: s0.ApplySupportSvt ?? fn.script?.ApplySupportSvt ?? fn.script?.ApplySupport ?? null,
    followerRate: f0.RateCount ?? null,
    tvals: (fn.functvals || []).map((trait) => ({ id: trait.id, name: trait.name })),
    andTvals: andGroups.map((group) =>
      (group || []).map((trait) => ({ id: trait.id, name: trait.name })),
    ),
  }
}

export function slimBondCes(equips) {
  return slimCes(equips).filter(ceHasBondGain)
}

export function ceHasBondGain(ce) {
  return ((ce && ce.skills) || []).some((skill) =>
    (skill.funcs || []).some((fn) => {
      if (Number(fn.eventId) || 0) return false
      return (Number(fn.rate) || 0) > 0 || (Number(fn.add) || 0) > 0
    }),
  )
}

export function isSvtBondCe(ce) {
  if (!ce) return false
  const flag = String(ce.flag || '')
  return flag === 'svtEquipFriendShip' || flag.includes('svtEquipFriendShip') || Boolean(ce.bondEquipOwner)
}

export function slimCes(equips) {
  return (equips || [])
    .filter((ce) => Number(ce.collectionNo) > 0)
    .map((ce) => {
      const skills = (ce.skills || [])
        .map((skill) => ({
          name: skill.name,
          condLimitCount: skill.condLimitCount,
          funcs: (skill.functions || []).filter((fn) => fn.funcType === 'servantFriendshipUp').map(slimFunc),
        }))
        .filter((skill) => skill.funcs.length)
      const row = {
        id: ce.id,
        collectionNo: ce.collectionNo,
        name: ce.name,
        rarity: ce.rarity,
        cost: Number(ce.cost) || 0,
        face: faceOf(ce) || ce.face || '',
        skills,
      }
      if (ce.flag) row.flag = ce.flag
      if (ce.bondEquipOwner) row.bondEquipOwner = ce.bondEquipOwner
      return row
    })
}

const WEEKDAY_PREFIX = /^(?:周[一二三四五六日]|星期[一二三四五六日天])\s+/
const EVENT_WRAP = /^【[^】]+】\s*/
const DAILY_SWAP = /^每日替换\s+/
const DL_MEMORIAL = /^\d+万(?:DL)?(?:突破)?纪念\s+/
const TRAINING = /((?:剑|弓|枪|骑|术|杀|狂|暗)之修炼场)\s*((?:初级|中级|上级|超级|极级))/
const VAULT = /(?:打开)?宝物库(?:之门)?\s*((?:初级|中级|上级|超级|极级))/

export function questDisplayName(name) {
  const raw = String(name || '').trim()
  const training = raw.match(TRAINING)
  if (training) return `${training[1]} ${training[2]}`
  const vault = raw.match(VAULT)
  if (vault) return `宝物库 ${vault[1]}`
  let text = raw
  let prev = ''
  while (text && text !== prev) {
    prev = text
    text = text.replace(DAILY_SWAP, '').replace(EVENT_WRAP, '').replace(DL_MEMORIAL, '').replace(WEEKDAY_PREFIX, '').trim()
  }
  return text
}

export function compactEventName(name) {
  return String(name || '').replace(/\s+/g, ' ').trim()
}

export function liveLimitedEventWars(eventsNice, now = Date.now() / 1000, region = 'CN') {
  const ts = Number(now) || 0
  const rows = []
  const seen = new Set()
  for (const ev of eventsNice || []) {
    if (!ev || ev.type !== 'eventQuest') continue
    const eventId = Number(ev.id || ev.eventId) || 0
    const endedAt = Number(ev.endedAt) || 0
    if (!eventId || !endedAt || endedAt >= permanentEnd(region) || endedAt < ts) continue
    const name = compactEventName(ev.name)
    for (const warId of ev.warIds || []) {
      const id = Number(warId) || 0
      if (!id || seen.has(id)) continue
      seen.add(id)
      rows.push({ eventId, warId: id, name })
    }
  }
  return rows
}

export function stampEventQuests(list, meta = {}) {
  const eventId = Number(meta.eventId) || 0
  const war = compactEventName(meta.name)
  return (list || []).map((quest) => ({
    ...quest,
    eventId: Number(quest.eventId || quest.event_id) || eventId || 0,
    ...(war ? { warLongName: war } : {}),
  }))
}

export function isBattleQuest(quest) {
  if ((quest.flags || []).includes('noBattle')) return false
  // Atlas also exposes developer-only setup quests with nominal bond values.
  return !/^(主线设定用|メイン設定用)$/.test(String(quest.spotName || quest.spot || '').trim())
}

export function slimQuests(list) {
  return (list || [])
    .filter(isBattleQuest)
    .filter((quest) => Number(quest.bond) > 0)
    .map((quest) => ({
      id: quest.id,
      phase: quest.phase,
      name: quest.name,
      display: questDisplayName(quest.name),
      spot: quest.spotName || quest.spot || '',
      war: quest.warLongName || quest.war || '',
      type: quest.type,
      eventId: Number(quest.eventId || quest.event_id) || 0,
      ap: Number(quest.consume || quest.ap) || 0,
      bond: Number(quest.bond) || 0,
      openedAt: Number(quest.openedAt) || 0,
      closedAt: Number(quest.closedAt) || 0,
      ...(Array.isArray(quest.flags) ? { flags: quest.flags } : {}),
      ...(Array.isArray(quest.restrictions) ? { restrictions: quest.restrictions } : {}),
      ...(quest.npcSupportCount != null ? { npcSupportCount: quest.npcSupportCount } : {}),
      ...(Array.isArray(quest.supportServants) ? { supportServants: quest.supportServants } : {}),
      ...(quest.partyMetadataComplete ? { partyMetadataComplete: true } : {}),
      ...(quest.partyMetadataDetailed ? { partyMetadataDetailed: true, partyScript: quest.partyScript || {}, isNpcOnly: Boolean(quest.isNpcOnly) } : {}),
    }))
}

export function keepLatestPhases(list) {
  const byId = new Map()
  for (const quest of list || []) {
    const prev = byId.get(quest.id)
    if (!prev || quest.phase > prev.phase) byId.set(quest.id, quest)
  }
  return [...byId.values()]
}

export function isLiveQuest(quest, now = Date.now() / 1000) {
  const opened = Number(quest && quest.openedAt) || 0
  const closed = Number(quest && quest.closedAt) || 0
  const ts = Number(now) || 0
  if (opened && ts < opened) return false
  return closed === 0 || ts <= closed
}

export function isLimitedEventQuest(quest) {
  if (quest?.availabilityKind && quest.availabilityKind !== 'limited-event') return false
  const eventId = Number(quest && quest.eventId) || 0
  if (!eventId) return false
  const closed = Number(quest && quest.closedAt) || 0
  if (!closed || closed >= permanentEnd(quest.region)) return false
  const label = questGroupLabel(quest)
  if (['每日修炼场', '宝物库', '冠位研钻战', '每日其他', '强化关卡', '幕间物语'].includes(label)) return false
  return true
}

export function collapseQuests(list, now = Date.now() / 1000) {
  const groups = new Map()
  for (const quest of list || []) {
    const party = JSON.stringify([Number(quest.eventId) || 0, quest.flags || [], quest.restrictions || [],
      quest.supportServants || [], quest.partyScript || null, !!quest.isNpcOnly])
    const key = `${quest.display}|${quest.ap}|${quest.bond}|${Number(quest.phase) || 0}|${party}`
    const prev = groups.get(key)
    if (!prev) {
      groups.set(key, quest)
      continue
    }
    const live = isLiveQuest(quest, now)
    const prevLive = isLiveQuest(prev, now)
    if (live !== prevLive) groups.set(key, live ? quest : prev)
    else if (quest.bond !== prev.bond) groups.set(key, quest.bond > prev.bond ? quest : prev)
    else if (quest.id > prev.id) groups.set(key, quest)
  }
  return [...groups.values()]
}

export function snapshotQuests(list, now = Date.now() / 1000) {
  return collapseQuests(keepLatestPhases(slimQuests(list)), now)
}

export const GRAND_QUEST_CLASSES = [
  ['saber', '剑'],
  ['archer', '弓'],
  ['lancer', '枪'],
  ['rider', '骑'],
  ['caster', '术'],
  ['assassin', '杀'],
  ['berserker', '狂'],
  ['extra1', 'Extra I'],
  ['extra2', 'Extra II'],
]

export function grandQuestCatalog() {
  return GRAND_QUEST_CLASSES.map(([questClass, label], index) => ({
    id: 83951001 + index,
    phase: 1,
    name: `冠位研钻战 ${label} 100★★★`,
    display: `冠位研钻战 ${label} 100★★★`,
    spot: '冠位研钻',
    war: '冠位研钻战',
    type: 'grand',
    ap: 40,
    bond: 4748,
    openedAt: 1,
    closedAt: 2145888000,
    questType: 'grand',
    questClass,
    aliases: ['冠位战', '戴冠战', '戴冠戦', '研钻', '研鑽', label, `${label}阶`],
  }))
}

export function mergeGrandQuests(list) {
  const catalog = grandQuestCatalog()
  const seen = new Set(
    (list || [])
      .filter((quest) => quest.type === 'grand' || quest.questType === 'grand')
      .map((quest) => quest.display),
  )
  return [...catalog.filter((quest) => !seen.has(quest.display)), ...(list || [])]
}

const CLASS_FROM_QUEST = [
  ['剣の修練場', 'saber'], ['弓の修練場', 'archer'], ['槍の修練場', 'lancer'],
  ['騎の修練場', 'rider'], ['術の修練場', 'caster'], ['殺の修練場', 'assassin'], ['狂の修練場', 'berserker'],
  ['剑之修炼场', 'saber'],
  ['弓之修炼场', 'archer'],
  ['枪之修炼场', 'lancer'],
  ['骑之修炼场', 'rider'],
  ['术之修炼场', 'caster'],
  ['暗之修炼场', 'assassin'],
  ['杀之修炼场', 'assassin'],
  ['狂之修炼场', 'berserker'],
]

const CLASS_FROM_GRAND = [
  ['エクストラII', 'extra2'], ['エクストラI', 'extra1'],
  ['セイバー', 'saber'], ['アーチャー', 'archer'], ['ランサー', 'lancer'], ['ライダー', 'rider'],
  ['キャスター', 'caster'], ['アサシン', 'assassin'], ['バーサーカー', 'berserker'],
  ['剣', 'saber'], ['槍', 'lancer'], ['騎', 'rider'], ['術', 'caster'], ['殺', 'assassin'],
  ['Extra II', 'extra2'],
  ['Extra I', 'extra1'],
  ['剑', 'saber'],
  ['弓', 'archer'],
  ['枪', 'lancer'],
  ['骑', 'rider'],
  ['术', 'caster'],
  ['杀', 'assassin'],
  ['暗', 'assassin'],
  ['狂', 'berserker'],
]

export function questLimits(quest) {
  if (quest?.questType === 'grand' || quest?.type === 'grand') {
    return { questType: 'grand', questClass: quest.questClass || classFromGrandText(quest) }
  }
  const text = `${quest?.display || ''} ${quest?.name || ''} ${quest?.war || ''}`
  const grand = /冠位研钻|冠位研鑽|戴冠戦|戴冠战/.test(text)
  let questClass = ''
  for (const [key, cls] of CLASS_FROM_QUEST) {
    if (text.includes(key)) {
      questClass = cls
      break
    }
  }
  if (grand && !questClass) questClass = classFromGrandText(quest)
  return { questType: grand ? 'grand' : 'normal', questClass }
}

// A training ground's class describes its enemies/selector, not a restriction
// on the player's roster. Only Grand quests currently restrict party class.
export function solverQuestClass(questType, selectedClass) {
  return questType === 'grand' ? (selectedClass || '') : ''
}

function classFromGrandText(quest) {
  const text = `${quest?.display || ''} ${quest?.name || ''} ${quest?.questClass || ''}`
  for (const [key, cls] of CLASS_FROM_GRAND) {
    if (text.includes(key)) return cls
  }
  return quest?.questClass || ''
}

const TRAIN_CLASS_ORDER = ['剑之', '弓之', '枪之', '骑之', '术之', '暗之', '杀之', '狂之']
const DIFF_ORDER = ['初级', '中级', '上级', '超级', '极级']

export function questSelectKey(quest) {
  return `${quest.id}:${quest.phase}`
}

export function questGroupLabel(quest) {
  if (quest?.type === 'grand' || quest?.questType === 'grand' || /冠位研钻|冠位研鑽/.test(`${quest?.name || ''} ${quest?.war || ''}`)) return '冠位研钻战'
  if (quest?.type === 'warBoard') return '圣杯战线'
  if (quest?.type === 'heroballad') return '英灵传承'
  if (quest?.type === 'friendship' || /幕间物语|幕間物語/.test(`${quest?.war || ''} ${quest?.spot || ''}`)) return '幕间物语'
  if (/强化关卡|強化クエスト/.test(quest?.war || '') || /强化任务|強化任務/.test(quest?.spot || '')) return '强化关卡'
  if (/进阶关卡|アドバンスドクエスト/.test(`${quest?.war || ''} ${quest?.spot || ''}`)) return '进阶关卡'
  if (/アズライールの廟|阿兹拉尔之庙/.test(`${quest?.war || ''} ${quest?.spot || ''}`)) return '试炼关卡'
  const display = `${quest?.display || ''} ${quest?.name || ''}`
  if (/修炼场|修練場/.test(display)) return '每日修炼场'
  if (/宝物库|宝物庫/.test(display)) return '宝物库'
  if (/每日|カルデアゲート|迦勒底之门|Chaldea Gate|曜日|日替わり/.test(quest?.war || '')) return '每日其他'
  return String(quest?.war || '自由本').replace(/\s+/g, ' ')
}

function rankByNeedles(text, needles) {
  const index = needles.findIndex((key) => text.includes(key))
  return index < 0 ? 99 : index
}

function sortGroupQuests(label, quests) {
  return [...quests].sort((a, b) => {
    const da = String(a.display || a.name || '')
    const db = String(b.display || b.name || '')
    if (label === '每日修炼场') {
      return rankByNeedles(da, TRAIN_CLASS_ORDER) - rankByNeedles(db, TRAIN_CLASS_ORDER) || rankByNeedles(da, DIFF_ORDER) - rankByNeedles(db, DIFF_ORDER)
    }
    if (label === '宝物库' || label === '每日其他') {
      return rankByNeedles(da, DIFF_ORDER) - rankByNeedles(db, DIFF_ORDER) || da.localeCompare(db, 'zh')
    }
    if (label === '冠位研钻战') return (a.id || 0) - (b.id || 0)
    return da.localeCompare(db, 'zh') || (a.id || 0) - (b.id || 0)
  })
}

const GROUP_HEAD = ['每日修炼场', '宝物库', '冠位研钻战', '强化关卡', '幕间物语', '圣杯战线', '英灵传承', '进阶关卡', '试炼关卡', '每日其他']

export function questSelectGroups(list) {
  const buckets = new Map()
  for (const quest of list || []) {
    const label = questGroupLabel(quest)
    if (!buckets.has(label)) buckets.set(label, [])
    buckets.get(label).push(quest)
  }
  const labels = [...GROUP_HEAD.filter((label) => buckets.has(label)), ...[...buckets.keys()].filter((label) => !GROUP_HEAD.includes(label)).sort((a, b) => a.localeCompare(b, 'zh'))]
  return labels.map((label) => ({ label, quests: sortGroupQuests(label, buckets.get(label) || []) }))
}

export const QUEST_KINDS = [
  ['train', '每日修炼场'],
  ['vault', '宝物库'],
  ['grand', '冠位研钻战'],
  ['event', '活动副本'],
  ['strengthen', '强化关卡'],
  ['interlude', '幕间物语'],
  ['warboard', '圣杯战线'],
  ['heroballad', '英灵传承'],
  ['advanced', '进阶关卡'],
  ['azrael', '试炼关卡'],
  ['daily', '每日其他'],
  ['main', '主线剧情'],
  ['free', '自由本'],
  ['other', '其他关卡'],
]

export const TRAIN_CLASSES = [
  ['saber', '剑'],
  ['archer', '弓'],
  ['lancer', '枪'],
  ['rider', '骑'],
  ['caster', '术'],
  ['assassin', '暗'],
  ['berserker', '狂'],
]

export const QUEST_DIFFS = ['初级', '中级', '上级', '超级', '极级']

export function questKindOf(quest) {
  // Structured type is authoritative: a future Atlas type must not silently
  // fall through to 自由本 just because its display name has no known word.
  const label = questGroupLabel(quest)
  if (label === '每日修炼场') return 'train'
  if (label === '宝物库') return 'vault'
  if (label === '冠位研钻战') return 'grand'
  if (label === '强化关卡') return 'strengthen'
  if (label === '幕间物语') return 'interlude'
  if (label === '圣杯战线') return 'warboard'
  if (label === '英灵传承') return 'heroballad'
  if (label === '进阶关卡') return 'advanced'
  if (label === '试炼关卡') return 'azrael'
  if (label === '每日其他') return 'daily'
  if (isLimitedEventQuest(quest)) return 'event'
  if (quest?.type === 'main') return 'main'
  if (quest?.type === 'event') return 'event'
  if (quest?.type && quest.type !== 'free') return 'other'
  return 'free'
}

export function questDiffOf(quest) {
  const text = `${quest?.display || ''} ${quest?.name || ''}`
  return QUEST_DIFFS.find((diff) => text.includes(diff)) || ''
}

export function questsOfKind(list, kind) {
  return (list || []).filter((quest) => questKindOf(quest) === kind)
}

function warLabel(quest, fallback = '自由本') {
  return String((quest && quest.war) || fallback).replace(/\s+/g, ' ')
}

export function liveQuestsOfKind(list, kind, now = Date.now() / 1000) {
  const pool = questsOfKind(list, kind)
  if (kind !== 'event') return pool
  return pool.filter((quest) => isLiveQuest(quest, now))
}

export function visibleQuestKinds(list, now = Date.now() / 1000) {
  return QUEST_KINDS.filter(([kind]) => kind !== 'event' || liveQuestsOfKind(list, 'event', now).length > 0)
}

export function freeWars(list) {
  return sortQuestWarsByStart(list, [...new Set(questsOfKind(list, 'free').map((quest) => warLabel(quest, '自由本')))])
}

export function eventWars(list, now = Date.now() / 1000) {
  return sortQuestWarsByStart(list, [...new Set(liveQuestsOfKind(list, 'event', now).map((quest) => warLabel(quest, '活动副本')))])
}

// In-game release order is the stable way to browse chapters/events. Newest
// first; a war's start is the earliest openedAt among its quests, unknown last.
export function sortQuestWarsByStart(list, names) {
  const starts = new Map()
  for (const quest of list || []) {
    const name = warLabel(quest)
    const at = Number(quest.openedAt) || 0
    if (!starts.has(name) || at < starts.get(name)) starts.set(name, at)
  }
  return [...names].sort((a, b) => (starts.get(b) ?? -Infinity) - (starts.get(a) ?? -Infinity) || a.localeCompare(b, 'zh'))
}

export function questsInWar(list, war, kind = 'free', now = Date.now() / 1000) {
  const name = String(war || '').replace(/\s+/g, ' ')
  const fallback = kind === 'event' ? '活动副本' : '自由本'
  const pool = kind === 'event' ? liveQuestsOfKind(list, kind, now) : questsOfKind(list, kind)
  return pool.filter((quest) => warLabel(quest, fallback) === name)
}

export function findCascadeQuest(list, pick, now = Date.now() / 1000) {
  const kind = pick?.kind
  const pool = kind === 'event' ? liveQuestsOfKind(list, kind, now) : questsOfKind(list, kind)
  if (kind === 'train') {
    return pool.find((quest) => questLimits(quest).questClass === pick.questClass && questDiffOf(quest) === pick.diff) || null
  }
  if (kind === 'vault') {
    return pool.find((quest) => questDiffOf(quest) === pick.diff) || null
  }
  if (kind === 'grand') {
    return pool.find((quest) => (quest.questClass || questLimits(quest).questClass) === pick.questClass) || null
  }
  if (pick?.key) return pool.find((quest) => questSelectKey(quest) === pick.key) || null
  return null
}

export function availableDiffs(list, kind, questClass) {
  if (kind === 'vault') return QUEST_DIFFS.filter((diff) => findCascadeQuest(list, { kind, diff }))
  if (kind === 'train') return QUEST_DIFFS.filter((diff) => findCascadeQuest(list, { kind, questClass, diff }))
  return []
}

export function availableTrainClasses(list) {
  const have = new Set(questsOfKind(list, 'train').map((quest) => questLimits(quest).questClass))
  return TRAIN_CLASSES.filter(([id]) => have.has(id))
}

export const LIVING_HUMAN_TRAIT = 2654

const SNAPSHOT_CE_NAMES = ['迦勒底之晨', '检查报告', '手稿之翼', '秘密任务', '至诚的一针']

function unionIds(a, b) {
  const out = []
  const seen = new Set()
  for (const id of [...(a || []), ...(b || [])]) {
    const n = Number(id)
    if (!n || seen.has(n)) continue
    seen.add(n)
    out.push(n)
  }
  return out
}

export function mergeJpTraits(cnList, jpList) {
  const jpById = new Map((jpList || []).map((svt) => [svt.id, svt]))
  return (cnList || []).map((svt) => {
    const jp = jpById.get(svt.id)
    if (!jp) return svt
    const forms = (svt.forms || []).map((form) => {
      const jpForm = (jp.forms || []).find((item) => item.key === form.key)
      return { ...form, traitIds: unionIds(form.traitIds, jpForm && jpForm.traitIds) }
    })
    const seen = new Set(forms.map((form) => form.key).filter(Boolean))
    for (const jpForm of jp.forms || []) {
      if (!jpForm || !jpForm.key || seen.has(jpForm.key)) continue
      seen.add(jpForm.key)
      forms.push({ ...jpForm })
    }
    return { ...svt, traitIds: unionIds(svt.traitIds, jp.traitIds), forms }
  })
}

export function mergeCatalogById(base, extra) {
  const map = new Map()
  for (const item of base || []) {
    if (item && item.id != null) map.set(item.id, item)
  }
  for (const item of extra || []) {
    if (!item || item.id == null) continue
    if (!map.has(item.id)) map.set(item.id, item)
  }
  return [...map.values()]
}

export function catalogExtrasById(base, extra) {
  const seen = new Set((base || []).map((item) => item && item.id).filter((id) => id != null))
  return (extra || []).filter((item) => item && item.id != null && !seen.has(item.id))
}

export function composeRegionCatalog({ region, servants = [], ces = [], quests = [], catalogs = {} } = {}) {
  const key = normalizeRegion(region)
  const selected = catalogs[key]
  if (selected?.region === key && selected?.version?.region === key) {
    return { region: key, servants: selected.servants || [], ces: selected.ces || [], quests: selected.quests || [], available: true }
  }
  if (key !== REGION_JP) return { region: 'CN', servants, ces, quests, available: true }
  return { region: 'JP', servants: [], ces: [], quests: [], available: false }
}

export function analyzeSnapshot(servants = [], ces = [], extra = {}) {
  const check = validateSnapshot(servants, ces)
  return {
    lastUpdated: extra.lastUpdated || new Date().toISOString(),
    region: extra.region || 'CN',
    jpServantCount: extra.jpServantCount || 0,
    jpExtraServantCount: extra.jpExtraServantCount || 0,
    livingHuman: check.living,
    servantCount: check.servantCount,
    ceCount: check.ceCount,
    ok: check.ok,
    errors: check.errors,
    schemaVersion: extra.schemaVersion || 1,
    dataVersion: extra.dataVersion || extra.lastUpdated || new Date().toISOString(),
    sourceVersion: extra.sourceVersion || `atlas-${(extra.region || 'CN').toLowerCase()}`,
    updatedAt: extra.updatedAt || extra.lastUpdated || new Date().toISOString(),
  }
}

export function validateSnapshot(servants = [], ces = []) {
  const errors = []
  const living = servants.filter((svt) => (svt.traitIds || []).includes(LIVING_HUMAN_TRAIT)).length
  if (living < 20) errors.push(`livingHuman 覆盖数异常: ${living}`)
  for (const name of SNAPSHOT_CE_NAMES) {
    if (!(ces || []).some((ce) => String(ce.name || '').includes(name))) {
      errors.push(`缺失关键礼装: ${name}`)
    }
  }
  if (servants.length < 400) errors.push(`从者数异常: ${servants.length}`)
  return { ok: !errors.length, errors, living, servantCount: servants.length, ceCount: ces.length }
}

export function slimTraits(servants = []) {
  const map = new Map()
  for (const svt of servants || []) {
    for (const id of svt.traitIds || []) {
      const n = Number(id)
      if (!n || map.has(n)) continue
      map.set(n, { id: n, name: String(n) })
    }
    for (const form of svt.forms || []) {
      for (const id of form.traitIds || []) {
        const n = Number(id)
        if (!n || map.has(n)) continue
        map.set(n, { id: n, name: String(n) })
      }
    }
  }
  return [...map.values()].sort((a, b) => a.id - b.id)
}

export function validateGameBundle({ servants, ces, version, enemies, traits, skills, noblePhantasms } = {}) {
  const snap = validateSnapshot(servants || [], ces || [])
  const errors = snap.errors.slice()
  if (version) {
    if (!version.schemaVersion) errors.push('version.schemaVersion 缺失')
    if (!version.updatedAt && !version.dataVersion) errors.push('version.updatedAt 缺失')
  }
  for (const [name, list] of [
    ['enemies', enemies],
    ['traits', traits],
    ['skills', skills],
    ['noblePhantasms', noblePhantasms],
  ]) {
    if (list != null && !Array.isArray(list)) errors.push(`${name} 必须是数组`)
  }
  return { ok: !errors.length, errors, living: snap.living, servantCount: snap.servantCount, ceCount: snap.ceCount }
}
