// Audit Grand reward-slot eligibility for the active bond CE pool.
//
// Official rule (https://news.fate-go.jp/2025/grand_graph_system/):
//   「報酬アップ礼装」= filter categories FPアップ / マスターEXPアップ /
//   魔術礼装EXPアップ / 絆アップ / QPアップ / ドロップアップ / 効果なし
//   that actually have a reward-up effect; CEs that gain a non-reward effect
//   at max limit break are excluded.
//
// Atlas NiceEquip has no reward-up flag. The bundled slim snapshots keep only
// servantFriendshipUp functions, so eligibility has to be checked against a
// raw Atlas nice_equip export. This script never changes data or solver state.
//
// Usage: node scripts/audit-grand-reward-ces.mjs <nice_equip_JP.json>
import { readFileSync } from 'node:fs'
import { pickCeSkill } from '../src/atlas.js'

// Quest-reward function families from the official filter categories. Event
// drop/point/fortification functions are intentionally NOT guessed here: this
// audit only needs to prove the 60 active bond CEs are reward-only.
const REWARD_UP_FUNCTION_TYPES = new Set([
  'servantFriendshipUp', 'expUp', 'userEquipExpUp', 'friendPointUp', 'friendPointUpDuplicate',
  'qpUp', 'qpDropUp', 'eventDropUp', 'eventDropRateUp', 'classDropUp',
  'enemyEncountCopyRateUp', 'enemyEncountRateUp',
])

const rawPath = process.argv[2]
if (!rawPath) {
  console.error('usage: node scripts/audit-grand-reward-ces.mjs <nice_equip_JP.json>')
  process.exit(2)
}
const bundle = JSON.parse(readFileSync('src/data/jp/bundle.json', 'utf8'))
const raw = JSON.parse(readFileSync(rawPath, 'utf8'))
const rawById = new Map(raw.map(ce => [ce.id, ce]))

// Same predicate as trimScoreEquipment's automatic (non-pinned) equipment.
const activeBondCes = bundle.ces.filter(ce => ((pickCeSkill(ce, true)?.funcs) || [])
  .some(f => !f.eventId && ((f.rate || 0) > 0 || (f.add || 0) > 0)))

const violations = []
const audited = []
for (const ce of activeBondCes) {
  const rawCe = rawById.get(ce.id)
  if (!rawCe) { violations.push({ id: ce.id, reason: 'missing from raw export' }); continue }
  const funcs = (rawCe.skills || []).flatMap(skill => (skill.functions || []).map(fn => ({
    cond: skill.condLimitCount || 0, type: fn.funcType, eventId: fn.svals?.[0]?.EventId || 0,
    rate: fn.svals?.[0]?.RateCount || 0, add: fn.svals?.[0]?.AddCount || 0,
  })))
  const nonRewardAny = [...new Set(funcs.filter(f => !REWARD_UP_FUNCTION_TYPES.has(f.type)).map(f => f.type))]
  const nonRewardAtLimitBreak = [...new Set(funcs
    .filter(f => f.cond > 0 && !REWARD_UP_FUNCTION_TYPES.has(f.type)).map(f => f.type))]
  const activeBond = funcs.some(f => f.type === 'servantFriendshipUp' && !f.eventId && (f.rate > 0 || f.add > 0))
  if (nonRewardAny.length || nonRewardAtLimitBreak.length || !activeBond) {
    violations.push({ id: ce.id, nonRewardAny, nonRewardAtLimitBreak, activeBond })
  } else {
    audited.push({ id: ce.id, cond: [...new Set(funcs.map(f => f.cond))], types: [...new Set(funcs.map(f => f.type))] })
  }
}

const hasBond = ce => (ce.skills || []).some(skill => (skill.functions || []).some(fn => fn.funcType === 'servantFriendshipUp'))
const allReward = ce => {
  const funcs = (ce.skills || []).flatMap(skill => skill.functions || [])
  return funcs.length > 0 && funcs.every(fn => REWARD_UP_FUNCTION_TYPES.has(fn.funcType))
}
const nonBondReward = raw.filter(ce => Number(ce.collectionNo) > 0 && !hasBond(ce) && allReward(ce))
const examples = Object.fromEntries(['expUp', 'userEquipExpUp', 'friendPointUp', 'friendPointUpDuplicate', 'qpUp', 'qpDropUp']
  .map(type => [type, nonBondReward.filter(ce => (ce.skills || []).flatMap(skill => skill.functions || [])
    .some(fn => fn.funcType === type)).slice(0, 3).map(ce => ({ id: ce.id, name: ce.name }))]))

console.log(JSON.stringify({
  quest: 'JP 4000806 (audited pool: active non-event positive bond functions)',
  bundleCount: bundle.ces.length,
  rawCount: raw.length,
  activeBondCeCount: activeBondCes.length,
  flags: activeBondCes.reduce((m, ce) => (m[ce.flag || '(none)'] = (m[ce.flag || '(none)'] || 0) + 1, m), {}),
  functionTypes: [...new Set(audited.flatMap(ce => ce.types))],
  limitBreakConditions: [...new Set(audited.flatMap(ce => ce.cond))],
  violations,
  auditedCount: audited.length,
  auditedIds: audited.map(ce => ce.id).sort((a, b) => a - b),
  nonBondRewardOnlyCeCount: nonBondReward.length,
  nonBondRewardExamples: examples,
}, null, 2))

if (violations.length) process.exit(1)
