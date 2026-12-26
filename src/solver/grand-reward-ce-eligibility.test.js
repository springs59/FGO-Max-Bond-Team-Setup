import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { recommendTeam } from '../recommend.js'
import { createGameData } from '../data-layer.js'
import { pickCeSkill } from '../atlas.js'

// The 60 CEs of JP 4000806's active bond pool. Audited against the raw Atlas
// JP nice_equip export: every function at every limit-break threshold is a
// quest-reward function, so none would be excluded from the Grand reward slot
// by 「最大解放時に報酬アップ以外の効果が追加される」. If the pool changes,
// rerun scripts/audit-grand-reward-ces.mjs on a fresh raw export and update this
// list before accepting the new candidates.
const AUDITED_REWARD_CE_IDS = [
  9308100, 9308110, 9308120, 9308130, 9308140, 9308150, 9308160,
  9311310, 9311320, 9311330, 9311340, 9311350, 9311360, 9311370, 9311380, 9311390, 9311400, 9311410,
  9311420, 9311430, 9311440, 9311450, 9311460, 9311470, 9311480, 9311490, 9311500, 9311510,
  9400970, 9400980, 9400990, 9401000, 9401010, 9401020, 9401030, 9401040, 9401050, 9401060,
  9401970, 9403520, 9403990, 9404180, 9404360, 9405170, 9406010, 9406200, 9406740, 9407480,
  9407740, 9407850, 9408060, 9408220, 9408390, 9408590, 9408800, 9408990, 9409210, 9409320,
  9409490, 9409790,
]

const jp = JSON.parse(readFileSync(new URL('../data/jp/bundle.json', import.meta.url), 'utf8'))
const quest = jp.quests.find(q => q.id === 4000806)
assert.ok(quest, 'JP 4000806 must be in the bundle')
assert.ok((quest.restrictions || []).length, 'the fixture quest must still exercise the special-rule domain')
const game = createGameData({ servants: jp.servants, craftEssences: jp.ces, quests: jp.quests, version: jp.version })

let domain
const prepared = recommendTeam({
  servants: jp.servants, ces: jp.ces, game, region: 'JP', mode: 'free', account: null,
  base: quest.bond, quest, bondBonuses: jp.bondBonuses, allowSupport: true, costLimit: null,
  questType: 'normal', grandPosition: 0, aiMode: 'off', retainAllSettled: false,
  useInventoryCurveSolver: true, scoreTeamPrepareOnly: true, onScoreTeamDomain: d => { domain = d },
})
assert.equal(prepared.ok, true, prepared.error)
assert.ok(domain && domain.partyConstraints, 'got the trimmed special-rule Grand domain')
assert.equal(domain.grand, true)

const ids = domain.ownCes.map(ce => ce.id).sort((a, b) => a - b)
assert.equal(domain.ownCes.length, 60)
assert.deepEqual(ids, [...AUDITED_REWARD_CE_IDS].sort((a, b) => a - b))

// The automatic pool is exactly the positive active bond-gain CEs of the bundle;
// trimScoreEquipment did not silently add or drop a candidate.
const activeBondIds = jp.ces.filter(ce => ((pickCeSkill(ce, true)?.funcs) || [])
  .some(f => !f.eventId && ((f.rate || 0) > 0 || (f.add || 0) > 0)))
  .map(ce => ce.id).sort((a, b) => a - b)
assert.deepEqual(ids, activeBondIds)

for (const ce of domain.ownCes) {
  const funcs = pickCeSkill(ce, true)?.funcs || []
  assert.ok(funcs.some(f => f.target === 'ptFull' || f.rate > 0 || f.add > 0), `${ce.id} carries a bond gain`)
  // Acquisition flags are source categories only; they are never used as a
  // reward-up eligibility signal (both flags also occur on non-bond CEs).
  assert.ok(ce.flag === 'svtEquipCampaign' || ce.flag === 'svtEquipManaExchange', `${ce.id} source flag`)
}

console.log(JSON.stringify({ passed: true, questId: quest.id, rewardCeCount: ids.length,
  auditedIds: ids, note: 'JP 4000806 active bond pool is wholly reward-only per raw Atlas JP nice_equip' }))
