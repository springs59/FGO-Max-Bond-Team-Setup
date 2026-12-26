import { createLearnedSearch, searchPolicyKey, searchFeatures } from './solver/ai-search.js'
import { createQuerySession } from './solver/query-ai.js'
import { fixedBonusUpperBound } from './solver/fixed-bonus-bound.js'
import { servantCost } from './servant-cost.js'
import { availableSystemSupports, minimumOwnCount, questPartyRules } from './quest-party-rules.js'
import { applyRate as applyRateMilli, calcParty } from './bond.js'
import { lookupJoinedEffects } from './solver/joined-effects.js'
import { getEffectiveBondBonus, liveBondBonusCatalog, resolveSlotEventPassives } from './bond/bonus.js'
import { applyCraftEssences, ceMatchesServant, classLabel, pickCeSkill } from './atlas.js'
import { isPlayableServant } from './game-data.js'
import { filterCes, filterServants, matchRosterForm, matchRosterServant, rosterFilterActive } from './filter.js'
import { defaultBondCap, isBond15, isBondMaxed, resolvedBondCap } from './account.js'
import { mainBondOf, priorityScore } from './priority.js'
import { clearSolverPrunerMemo, eachCombination, eachPrefixCombos, formStateKey, groupCandsByEffect, loadoutMemoKey, partyBranchUpperBound, pruneDominatedCands, remainingCostFeasible } from './solver-pruner.js'
import { createAccountData, createGameData, solverInputs } from './data-layer.js'
import { buildSolverIndex, ceMilliLive, hydrateSolverIndex, milliFromIndex, solverIndexCoversCatalog } from './solver/solver-index.js'
import { createSearchState, noteBestPlan, searchProgress } from './solver/search-state.js'
import { readSolverCache, solverCacheKey, writeSolverCache } from './solver/cache.js'
import { applyIndexQuery } from './solver/query.js'
import { emptyQueryStats, filterSolutionHits, querySolutionIndex, queryKeyOf, TOP_N, SOLUTION_INDEX_VERSION } from './solver/solution-index.js'
import { compileBondCurve, evaluateBondCurve, BOND_CURVE_VERSION } from './solver/bond-curve.js'
import { resolveCurrentActivity } from './rules/activity-rules.js'
import { lookupActivityScores } from './solver/activity-score-index.js'
import { factorsMatch, projectFactorMembers } from './solver/combination-factors.js'
import { activityEffectKey } from './solver/activity-template.js'
import { RULE_VERSION } from './rules/versions.js'
import { solveDefaultCurves } from './solver/default-curve-solver.js'
import { solveInventoryCurves } from './solver/inventory-curve-solver.js'
import {needsExtendedPartyRules} from './quest-party-constraints.js'
import {prepareQuestPartyDomain} from './solver/quest-party-domain.js'
import {enumerateQuestPartyTeams} from './solver/quest-party-enumerator.js'
import { enumerateScoreTeams,equivalentScoreDomain } from './solver/score-team-enumerator.js'
import {enumerateScoreTeamPhases} from './solver/score-team-phases.js'
import {prioritizeScoreTeamDomain} from './solver/score-team-priority-search.js'
import {scoreFamilyInfo,compileScoreEquivalence} from './solver/score-team-equivalence.js'
import {familyRecord} from './solver/score-team-record.js'
import {localMemberTeams,packedTeamOf} from './solver/score-team-diversity.js'
import {localEquipmentTeams} from './solver/score-team-equipment-variants.js'
import {resolveGrandSelection} from './grand-selection.js'
import {evaluateReuseDomain} from './solver/reuse-domain.js'
import {accountGrandIds,grandCandidatePolicy,markGrandRecommendation,createGrandRecommendationMarker} from './solver/grand-policy.js'
import {createScoreEffects,positiveBondUpper,trimScoreEquipment} from './solver/score-team-effects.js'
import {proveScoreTeamsCeFirst} from './solver/score-team-ce-first.js'

let currentSolverIndex = null
let milliMemo = new Map()

export function blankRecommendSlot(position, filled) {
  return {
    position,
    filled,
    isSupport: false,
    bond15: false,
    bondMaxed: false,
    lunch: 0,
    bondLv: 0,
    bondCap: 10,
    teaSelf: 0,
    supportTea: 0,
    holmes: 0,
    condCe: 0,
    eventPassive: 0,
    customPercent: 0,
    portrait: false,
    label: '',
    svtId: 0,
    face: '',
    className: '',
    attribute: '',
    traitIds: [],
    ceId: 0,
    ceMlb: true,
    isGrand: false,
    ceBondId: 0,
    ceRewardId: 0,
    ceBondMlb: true,
    ceRewardMlb: true,
    ceLines: [],
    ceMiss: '',
    svtQuery: '',
    ceQuery: '',
    svtArts: [],
    svtArtKey: '',
    svtImgOk: true,
    ceImgOk: true,
    formLabel: '默认灵基',
    ceBondQuery: '',
    ceRewardQuery: '',
    ceBondImgOk: true,
    ceRewardImgOk: true,
    spriteReason: '',
    pinned: false,
    anySvt: false,
    altSvtIds: [],
    altSvtForms: [],
  }
}

function mlbFunc(ce) {
  if (!ce) return null
  if (Object.prototype.hasOwnProperty.call(ce, '_mlbFn')) return ce._mlbFn
  const skill = pickCeSkill(ce, true)
  const fn = (skill && skill.funcs && skill.funcs[0]) || null
  Object.defineProperty(ce,'_mlbFn',{value:fn,writable:true,configurable:true})
  return fn
}

function isPortrait(ce) {
  const fn = mlbFunc(ce)
  return Boolean(fn && fn.add >= 50)
}

export function svtCostOf(svt, form = null) {
  return servantCost(svt, form)
}

export function ceCostOf(ce) {
  if (!ce) return 0
  if (ce.cost != null && ce.cost !== '') return Number(ce.cost) || 0
  return [0, 1, 3, 5, 9, 12][ce.rarity] ?? 12
}

export function partyCostOf(slots, servants, ces, catalogMaps = null) {
  const svtMap = catalogMaps?.servants || new Map((servants || []).map((item) => [item.id, item]))
  const ceMap = catalogMaps?.ces || new Map((ces || []).map((item) => [item.id, item]))
  let sum = 0
  for (const slot of slots || []) {
    if (!slot.filled || slot.isSupport) continue
    const rec = svtMap.get(slot.svtId)
    const form = rec && slot.svtArtKey ? (rec.forms || []).find((item) => item.key === slot.svtArtKey) : null
    sum += svtCostOf(rec, form)
    sum += ceCostOf(ceMap.get(Number(slot.ceId) || slot.ceId))
  }
  return sum
}

const EXTRA_I = new Set(['ruler', 'avenger', 'moonCancer', 'shielder'])
const EXTRA_II = new Set(['alterEgo', 'foreigner', 'pretender', 'beast', 'unBeast', 'beastEresh', 'unBeastOlgaMarie'])

function classOk(svt, questClass) {
  if (!questClass) return true
  if (!svt) return false
  if (questClass === 'extra1') return EXTRA_I.has(svt.className)
  if (questClass === 'extra2') return EXTRA_II.has(svt.className)
  return svt.className === questClass
}

function isBondCe(ce) {
  const fn = mlbFunc(ce)
  return Boolean(fn && (fn.rate > 0 || fn.add > 0) && !fn.eventId)
}

function uniqueCesById(list) {
  const out = []
  const seen = new Set()
  for (const ce of list || []) {
    if (!ce || seen.has(ce.id)) continue
    seen.add(ce.id)
    out.push(ce)
  }
  return out
}

function uniqueCeCands(cands) {
  const out = []
  const seen = new Set()
  for (const cand of cands || []) {
    const ce = cand && cand.ce
    if (!ce || seen.has(ce)) continue
    seen.add(ce)
    out.push(cand)
  }
  return out
}

function hasCondition(fn) {
  return Boolean((fn.tvals && fn.tvals.length) || (fn.andTvals && fn.andTvals.length))
}

function ownedIds(account, key) {
  return new Set(((account && account[key]) || []).map((item) => item.id))
}

function ownedCeCopyCount(account, ceId) {
  const raw = account && account.raw ? account.raw : account
  const recs = ((raw && raw.ces) || []).filter((item) => item && item.id === ceId)
  if (recs.length) return recs.reduce((sum, rec) => sum + Math.max(1, Number(rec.count) || 1), 0)
  const owned = account && account.craftEssencesOwned ? account.craftEssencesOwned.filter((item) => item.id === ceId) : []
  return owned.length
}

function mlbCopyCount(account, ceId) {
  const raw = account && account.raw ? account.raw : account
  const recs = ((raw && raw.ces) || []).filter((item) => item && item.id === ceId)
  if (recs.length) {
    return recs.reduce((sum, rec) => {
      if (rec.mlbCount != null) return sum + Math.max(0, Number(rec.mlbCount) || 0)
      return sum + (rec.mlb ? Math.max(1, Number(rec.count) || 1) : 0)
    }, 0)
  }
  return ownedCeCopyCount(account, ceId)
}

function farmerPool(servants, account, mode, bond15Aura = true) {
  if (account && account.virtual) return servants.slice()
  if (mode !== 'account') return servants.slice()
  const owned = account && account.servantsOwned
    ? new Set(account.servantsOwned.map((item) => item.id))
    : ownedIds(account && account.raw ? account.raw : account, 'servants')
  const raw = account && account.raw ? account.raw : account
  return servants.filter((svt) => {
    if (!owned.has(svt.id)) return false
    if (!svtMaxed(svt, raw)) return true
    // A capped servant can still raise the team's gain through an aura.
    return (bond15Aura !== false && svtBond15(svt, raw)) ||
      (Number(svt.solverEventPartyMilli) || 0) > 0
  })
}

function cePool(ces, account, mode, supportSlot, filter, includeInactive = false) {
  const list =
    supportSlot || mode !== 'account' || (account && account.virtual)
      ? ces.filter((ce) => includeInactive || isBondCe(ce))
      : (() => {
          const out = []
          const seen = new Set()
          for (const ce of ces || []) {
            if (!ce || seen.has(ce.id)) continue
            seen.add(ce.id)
            if (!includeInactive && !isBondCe(ce)) continue
            const copies = ownedCeCopyCount(account, ce.id)
            const mlbN = Math.min(copies, mlbCopyCount(account, ce.id))
            for (let i = 0; i < copies; i++) out.push({ ...ce, accountMlb: i < mlbN, copyIndex: i })
          }
          return out
        })()
  return filterCes(list, filter)
}

export function equipmentDomainForParty({ slots, servants = [], ces, account, mode, filter, costLimit,
  lockSupportCeId = 0, bond15Aura = true }) {
  return { slots, ces, costLimit, bond15Aura,
    servantCost: slots.filter(s => s.filled && !s.isSupport).reduce((sum,s) => {
      const svt = servants.find(v => v.id === s.svtId)
      const form = svt && servantBondForms(svt).find(f => f.key === (s.svtArtKey || 'default'))
      return sum + svtCostOf(svt,form)
    },0),
    ownCopies: cePool(ces, account, mode, false, filter).map(ce => ({ ce, mlb: mlbOf(ce,account,mode,false) })),
    supportLocked: Boolean(lockSupportCeId),
    supportCes: cePool(ces, account, mode, true, filter).filter(ce => !lockSupportCeId || ce.id === Number(lockSupportCeId)) }
}

function mlbOf(ce, account, mode, supportSlot) {
  if (supportSlot || mode !== 'account' || !account || account.virtual) return true
  if (ce && Object.prototype.hasOwnProperty.call(ce, 'accountMlb')) return Boolean(ce.accountMlb)
  if (account.mlb && Object.prototype.hasOwnProperty.call(account.mlb, ce.id)) return Boolean(account.mlb[ce.id])
  const raw = account.raw || account
  const rec = (raw.ces || []).find((item) => item.id === ce.id)
  return rec ? Boolean(rec.mlb) : true
}

function recOf(svt, account) {
  if (!account || !svt) return null
  return (account.servants || []).find((item) => item.id === svt.id) || null
}

function grandSvtIdOf(account, farmers, grand) {
  if (!grand) return 0
  const ids = accountGrandIds(account)
  if (!ids.size) return 0
  const hit = (farmers || []).find((row) => row && row.svt && ids.has(row.svt.id))
  return hit ? hit.svt.id : 0
}

// Returns the explicit grand seat only when the user checked a position.
// 0 (unchecked) means "do not pin": the grand position is decided by gain.
function pinnedGrandSeat(grandPosition, n) {
  const pos = Number(grandPosition) || 0
  if (pos < 1 || pos > n) return -1
  return pos - 1
}

function formIndexOfSvt(forms, svtId) {
  if (!svtId) return -1
  return (forms || []).findIndex((form) => form && form.svtId === svtId)
}

function placeGrandFirst(farmers, account, grand, grandPosition = 0) {
  if (!grand) return farmers
  const ids = accountGrandIds(account)
  if (!ids.size) return farmers
  const i = (farmers || []).findIndex((row) => row && row.svt && ids.has(row.svt.id))
  if (i < 0) return farmers
  const seat = pinnedGrandSeat(grandPosition, (farmers || []).length)
  if (seat < 0) return farmers
  if (i === seat) return farmers
  const next = farmers.slice()
  const [row] = next.splice(i, 1)
  next.splice(Math.min(seat, next.length), 0, row)
  return next
}

function svtMaxed(svt, account) {
  return isBondMaxed(recOf(svt, account))
}

function svtBond15(svt, account) {
  return isBond15(recOf(svt, account))
}

export function formUnlocked(form, rec, mode = 'free') {
  if (mode !== 'account') return true
  if (!form) return true
  const key = form.key || ''
  if (key.startsWith('c')) {
    const costumeId = Number(key.slice(1)) || 0
    return (rec && rec.unlockedCostumes || []).some((id) => Number(id) === costumeId)
  }
  if (rec == null || rec.maxAscension == null || rec.maxAscension === '') return true
  const asc = Number(rec.maxAscension) || 0
  if (key === 'a1' || key === 'ascension_1') return asc >= 1
  if (key === 'a2' || key === 'a3' || key === 'ascension_2') return asc >= 3
  return true
}

// The account's currently selected battle sprite is the form that actually
// carries ascension trait/attribute/cost differences. `dispLimitCount` is the
// battle-stage selector (1..3, 4→stage3, 11+ costumeId); when it is 0 the game
// derives the stage from max ascension (0→1, 1–2→2, 3–4→3). imageLimitCount is
// only a last-resort equivalent display preference (card art). Never let this
// preference change which form earns the best bond total.
export function accountDisplayForm(svt, rec) {
  if (!rec) return null
  const disp = Number(rec.dispLimitCount) || 0
  const asc = Number(rec.maxAscension) || 0
  let value = disp || (asc <= 0 ? 1 : asc <= 2 ? 2 : 3)
  if (disp === 0 && rec.maxAscension == null) value = Number(rec.imageLimitCount) || 0
  if (value === 4) value = 3
  if (!value) return null
  const forms = servantBondForms(svt)
  return value > 10
    ? forms.find((form) => Number(form.costumeId) === value) || null
    : forms.find((form) => form.key === `a${value}`) || null
}

function traitsOf(item) {
  if (!item) return []
  if (Array.isArray(item.traitIds)) return item.traitIds
  if (item.form && Array.isArray(item.form.traitIds)) return item.form.traitIds
  return []
}

function findSvts(list, ids) {
  const out = []
  const missing = []
  for (const raw of ids || []) {
    const id = Number(raw)
    const svt = (list || []).find((item) => item.id === id)
    if (svt) out.push(svt)
    else missing.push(id)
  }
  return { out, missing }
}

function missingOnlyFiltered(ids, catalog, filter) {
  if (!rosterFilterActive(filter) || !(ids || []).length) return false
  return ids.every((id) => {
    const svt = (catalog || []).find((item) => item.id === id)
    return svt && !matchRosterServant(svt, filter)
  })
}

function formPinOf(svt, pinSprites) {
  if (!svt) return null
  const pin = (pinSprites || []).find((item) => Number(item && item.svtId) === svt.id)
  if (!pin || !pin.formKey) return null
  return servantBondForms(svt).find((form) => form.key === pin.formKey) || null
}

function sanitizePinSprites(list) {
  const map = new Map()
  for (const pin of list || []) {
    const svtId = Number(pin && pin.svtId) || 0
    const formKey = String((pin && pin.formKey) || '')
    if (!svtId || !formKey) continue
    map.set(svtId, { svtId, formKey })
  }
  return [...map.values()].slice(0, 5)
}

function expandFormRows(svts, filter, spriteMode = 'bond_first', account = null, mode = 'free', pinSprites = [], preserveForms = false) {
  const out = []
  for (const svt of svts || []) {
    const rec = mode === 'account' ? recOf(svt, account) : null
    const pinned = formPinOf(svt, pinSprites)
    if (pinned) {
      if (!formUnlocked(pinned, rec, mode)) continue
      if (!matchRosterForm(svt, pinned, filter)) continue
      out.push({ svt, form: pinned })
      continue
    }
    if (spriteMode === 'strict_order') {
      const form = formForAnchor(svt, null, filter, 'strict_order', rec, mode, pinSprites)
      if (!matchRosterForm(svt, form, filter)) continue
      out.push({ svt, form })
      continue
    }
    const seen = new Set()
    const preferred = mode === 'account' ? accountDisplayForm(svt, rec) : null
    const allForms = servantBondForms(svt)
    const orderedForms = preferred
      ? [preferred, ...allForms.filter((form) => form.key !== preferred.key)]
      : allForms
    for (const form of orderedForms) {
      if (!preserveForms && svt.solverFactorForms && !svt.solverFactorForms.includes(form.key)) continue
      if (!formUnlocked(form, rec, mode)) continue
      if (!matchRosterForm(svt, form, filter)) continue
      const sig = [
        form.rarity,
        form.cost,
        form.attribute,
        (form.traitIds || []).slice().sort((a, b) => a - b).join(','),
      ].join('|')
      if (!preserveForms && seen.has(sig)) continue
      seen.add(sig)
      out.push({ svt, form })
    }
  }
  return out
}

export function formSpriteRank(form) {
  const key = (form && form.key) || 'default'
  if (key === 'a3' || key === 'a2' || key === 'ascension_2') return 0
  if (key.startsWith('c') || key === 'costume') return 1
  if (key === 'a1' || key === 'ascension_1') return 2
  return 3
}

export function pickSpriteForm(forms, mode = 'bond_first') {
  const list = forms || []
  if (!list.length) return null
  if (mode === 'strict_order') {
    return list.slice().sort((a, b) => formSpriteRank(a) - formSpriteRank(b))[0]
  }
  return list[0]
}

function formForAnchor(svt, ce, filter, spriteMode = 'bond_first', rec = null, mode = 'free', pinSprites = []) {
  const pinned = formPinOf(svt, pinSprites)
  if (pinned && formUnlocked(pinned, rec, mode) && matchRosterForm(svt, pinned, filter)) return pinned
  const forms = servantBondForms(svt).filter((form) => formUnlocked(form, rec, mode))
  const usable = forms.filter((form) => matchRosterForm(svt, form, filter))
  if (!usable.length) return { key: 'default', name: '默认灵基', traitIds: svt.traitIds || [] }
  if (spriteMode === 'strict_order') return pickSpriteForm(usable, 'strict_order')
  const preferred = mode === 'account' ? accountDisplayForm(svt, rec) : null
  const ordered = preferred && usable.some((form) => form.key === preferred.key)
    ? [preferred, ...usable.filter((form) => form.key !== preferred.key)]
    : usable
  if (!ce) return pickSpriteForm(ordered, 'bond_first')
  let best = ordered[0]
  let bestScore = formScore(best, [ce])
  for (const form of ordered.slice(1)) {
    const score = formScore(form, [ce])
    if (score.rate > bestScore.rate || (score.rate === bestScore.rate && score.hits > bestScore.hits)) {
      best = form
      bestScore = score
    }
  }
  return best
}

function orderFarmers(preferRows, lockRows, fillerRows, account) {
  const out = []
  const seen = new Set()
  for (const row of [...preferRows, ...lockRows, ...fillerRows]) {
    if (!row || !row.svt || seen.has(row.svt.id)) continue
    seen.add(row.svt.id)
    out.push(row)
  }
  const live = out.filter((row) => !svtMaxed(row.svt, account))
  const dead = out.filter((row) => svtMaxed(row.svt, account))
  return [...live, ...dead]
}

function layoutSlots(farmers, useSupport, grand, grandSvtId = 0, grandPosition = 0) {
  const slots = [1, 2, 3, 4, 5, 6].map((position) => blankRecommendSlot(position, false))
  const ownCap = useSupport ? 5 : 6
  const seated = (farmers || []).slice(0, ownCap)
  seated.slice(0, 3).forEach((row, index) => applySvt(slots[index], row.svt, row.form))
  seated.slice(3).forEach((row, index) => applySvt(slots[3 + index], row.svt, row.form))
  if (useSupport) applySupportSlot(slots[5], grand)
  if (grand) {
    const grandSlot = pickGrandSlot(slots, grandSvtId, grandPosition)
    if (grandSlot) grandSlot.isGrand = true
  }
  return slots
}

export function sanitizeGrandPosition(raw, useSupport = true) {
  const pos = Number(raw) || 0
  if (pos < 1 || pos > 6) return 0
  if (useSupport && pos === 6) return 0
  return pos
}

function pickGrandSlot(slots, grandSvtId = 0, grandPosition = 0) {
  if (grandPosition) {
    const pinned = (slots || []).find((slot) => !slot.isSupport && slot.position === grandPosition && slot.filled)
    if (pinned) return pinned
  }
  let grandSlot = grandSvtId ? (slots || []).find((slot) => !slot.isSupport && slot.svtId === grandSvtId && slot.filled) : null
  if (!grandSlot) grandSlot = (slots || []).find((slot) => slot.filled && !slot.isSupport && slot.position <= 3)
  return grandSlot || null
}

export function sanitizeSlotPins(raw, useSupport = true, supportPosition = 6) {
  const ownCap = useSupport ? 5 : 6
  const seenPos = new Set()
  const seenSvt = new Set()
  const pins = []
  for (const item of raw || []) {
    const position = Number(item && item.position) || 0
    if (position < 1 || position > 6 || seenPos.has(position)) continue
    seenPos.add(position)
    if (item.empty === true) {
      if (useSupport && position === supportPosition) return { ok: false, error: '关卡助战位置已锁定为空，当前条件无法编队' }
      pins.push({ position, svtId: 0, ceId: 0, ceBondId: 0, ceRewardId: 0, formKey: '', support: false, empty: true })
      continue
    }
    const svtId = Number(item && item.svtId) || 0
    const ceId = Number(item && item.ceId) || 0
    const ceBondId = Number(item && item.ceBondId) || 0
    const ceRewardId = Number(item && item.ceRewardId) || 0
    const formKey = String((item && item.formKey) || '')
    const supportSlot = Boolean(useSupport && position === supportPosition)
    if (supportSlot) {
      if (!ceId && !ceRewardId) continue
      pins.push({ position, svtId: 0, ceId, ceBondId: 0, ceRewardId, formKey: '', support: true })
      continue
    }
    if (position > ownCap && supportPosition === 6) continue
    if (!svtId) continue
    if (seenSvt.has(svtId)) return { ok: false, error: '站位钉住不能重复从者' }
    seenSvt.add(svtId)
    pins.push({ position, svtId, ceId, ceBondId, ceRewardId, formKey, support: false })
  }
  return { ok: true, pins }
}

function slotPinFrontIds(slotPins, frontIds) {
  return [0, 1, 2].map((pos) => {
    const pinned = (slotPins || []).find((pin) => pin.position === pos + 1 && pin.svtId)
    return (pinned && pinned.svtId) || Number(frontIds && frontIds[pos]) || 0
  })
}

function forceGrandFrontIdx(frontIdx, forms, grandSvtId, grandSeat) {
  const g = formIndexOfSvt(forms, grandSvtId)
  if (g < 0 || grandSeat < 0) return frontIdx
  const next = (frontIdx || []).filter((i) => Number.isInteger(i) && i >= 0)
  if (grandSeat >= 3) return next.filter((i) => i !== g)
  while (next.length < 3) next.push(-1)
  const at = next.indexOf(g)
  if (at !== grandSeat) {
    if (at >= 0) {
      next[at] = next[grandSeat]
      next[grandSeat] = g
    } else {
      next[grandSeat] = g
    }
  }
  const seen = new Set()
  const out = []
  for (const i of next) {
    if (i < 0 || seen.has(i)) continue
    seen.add(i)
    out.push(i)
    if (out.length === 3) break
  }
  return out
}

function bestFrontByGain({ forms, add, state15, maxed, base, useSupport, grandSvtId, grandSeat, eventMilli = [] }) {
  const g = formIndexOfSvt(forms, grandSvtId)
  const second = forms.map((_, i) => add[i] + state15Milli(state15, forms[i].svtId) + (eventMilli[i] || 0))
  const scored = []
  for (let i = 0; i < forms.length; i++) {
    if (maxed && maxed[i]) continue
    if (i === g && grandSeat >= 3) continue
    const front = applyRateMilli(applyRateMilli(base, useSupport ? 240 : 200), second[i])
    const back = applyRateMilli(applyRateMilli(base, useSupport ? 40 : 0), second[i])
    scored.push({ i, gain: front - back })
  }
  scored.sort((a, b) => b.gain - a.gain)
  if (g >= 0 && grandSeat >= 0 && grandSeat < 3) {
    const others = []
    for (const row of scored) {
      if (row.i === g) continue
      others.push(row.i)
      if (others.length >= 2) break
    }
    const need = Math.min(3, forms.length)
    const front = []
    let oi = 0
    for (let pos = 0; pos < need; pos++) {
      if (pos === grandSeat) front.push(g)
      else if (oi < others.length) front.push(others[oi++])
    }
    return front
  }
  return scored.slice(0, 3).map((row) => row.i)
}

function seatGrandAt(seats, list, grandSvtId, grandSeat, slotPins, ownCap) {
  if (!grandSvtId || grandSeat < 0 || grandSeat >= ownCap) return
  const pin = (slotPins || []).find((item) => item.position === grandSeat + 1 && item.svtId)
  if (pin && pin.svtId !== grandSvtId) return
  const cur = seats.findIndex((row) => row && row.svt && row.svt.id === grandSvtId)
  if (cur === grandSeat) return
  const row = cur >= 0 ? seats[cur] : (list || []).find((item) => item && item.svt && item.svt.id === grandSvtId)
  if (!row) return
  if (cur >= 0) {
    const tmp = seats[grandSeat]
    seats[grandSeat] = seats[cur]
    seats[cur] = tmp
    return
  }
  if (seats[grandSeat]) {
    const empty = seats.findIndex((item) => !item)
    const bumped = seats[grandSeat]
    seats[grandSeat] = row
    if (empty >= 0) seats[empty] = bumped
  } else {
    seats[grandSeat] = row
  }
}

function seatOwnFarmers(farmers, useSupport, frontIdx, slotPins, grandSvtId = 0, grandPosition = 0, supportPosition = 6) {
  const ownCap = useSupport && supportPosition === 6 ? 5 : 6
  const seats = Array(ownCap).fill(null)
  const list = farmers || []
  const empty = new Set((slotPins || []).filter(pin => pin.empty).map(pin => pin.position - 1))
  const byId = new Map(list.map((row) => [row.svt.id, row]))
  for (const pin of slotPins || []) {
    if (!pin.svtId || pin.position < 1 || pin.position > ownCap) continue
    const row = byId.get(pin.svtId)
    if (row) seats[pin.position - 1] = row
  }
  if (frontIdx && frontIdx.length) {
    frontIdx.forEach((idx, i) => {
      if (i >= 3 || empty.has(i) || seats[i] || idx < 0 || idx >= list.length) return
      const row = list[idx]
      if (!row || seats.some((seat) => seat && seat.svt.id === row.svt.id)) return
      seats[i] = row
    })
  }
  const used = new Set(seats.filter(Boolean).map((row) => row.svt.id))
  const rest = list.filter((row) => !used.has(row.svt.id))
  let ri = 0
  for (let i = 0; i < ownCap; i++) {
    if (!empty.has(i) && !seats[i] && rest[ri]) seats[i] = rest[ri++]
  }
  const filled = seats.filter(Boolean).length
  const grandSeat = grandSvtId ? pinnedGrandSeat(grandPosition, filled) : -1
  if (!empty.has(grandSeat)) seatGrandAt(seats, list, grandSvtId, grandSeat, slotPins, ownCap)
  return seats
}

function layoutSeatedSlots(seats, useSupport, grand, grandSvtId = 0, grandPosition = 0, supportPosition = 6) {
  const slots = [1, 2, 3, 4, 5, 6].map((position) => blankRecommendSlot(position, false))
  const ownCap = useSupport && supportPosition === 6 ? 5 : 6
  for (let i = 0; i < ownCap; i++) {
    const row = seats && seats[i]
    if (row) applySvt(slots[i], row.svt, row.form)
  }
  if (useSupport) applySupportSlot(slots[supportPosition - 1], grand)
  if (grand) {
    const grandSlot = pickGrandSlot(slots, grandSvtId, grandPosition)
    if (grandSlot) grandSlot.isGrand = true
  }
  return slots
}

function frontCombos(n) {
  if (n <= 0) return [[]]
  if (n <= 3) return [Array.from({ length: n }, (_, i) => i)]
  const out = []
  for (let i = 0; i < n; i++) {
    for (let j = i + 1; j < n; j++) {
      for (let k = j + 1; k < n; k++) out.push([i, j, k])
    }
  }
  return out
}

export function frontLayouts(farmers, frontIds, slotPins = []) {
  const n = (farmers || []).length
  const ids = slotPinFrontIds(slotPins, frontIds)
  const empty = new Set(slotPins.filter(pin => pin.empty && pin.position <= 3).map(pin => pin.position - 1))
  if (empty.size) {
    const back = new Set(slotPins.filter(pin => !pin.empty && pin.position > 3 && pin.svtId).map(pin => pin.svtId))
    const pinAt = [0, 1, 2].map(i => ids[i] ? farmers.findIndex(row => row.svt.id === ids[i]) : -1)
    if (pinAt.some((idx, i) => ids[i] && (idx < 0 || empty.has(i)))) return []
    const need = Math.min(3 - empty.size, farmers.filter(row => !back.has(row.svt.id)).length)
    const out = [], selected = [-1, -1, -1]
    function visit(pos, filled) {
      if (pos === 3) { if (filled === need) out.push(selected.slice()); return }
      if (empty.has(pos)) { visit(pos + 1, filled); return }
      if (pinAt[pos] >= 0) {
        if (selected.includes(pinAt[pos])) return
        selected[pos] = pinAt[pos]; visit(pos + 1, filled + 1); selected[pos] = -1; return
      }
      if (filled < need) for (let i = 0; i < n; i++) {
        if (back.has(farmers[i].svt.id) || selected.includes(i) || pinAt.includes(i)) continue
        selected[pos] = i; visit(pos + 1, filled + 1); selected[pos] = -1
      }
      if (filled + (2 - pos) >= need) visit(pos + 1, filled)
    }
    visit(0, 0)
    return out
  }
  const backPinned = new Set((slotPins || []).filter((pin) => pin.position >= 4 && pin.svtId).map((pin) => pin.svtId))
  const pins = [0, 1, 2].map((pos) => {
    const id = ids[pos]
    if (!id) return -1
    return (farmers || []).findIndex((row) => row.svt && row.svt.id === id)
  })
  if (pins.some((idx, pos) => ids[pos] && idx < 0)) return []
  const freeN = (farmers || []).filter((row) => row && row.svt && !backPinned.has(row.svt.id)).length
  if (pins.every((idx) => idx < 0) && !backPinned.size) return frontCombos(n)
  const need = Math.min(3, freeN)
  if (pins.some((idx, pos) => idx >= 0 && pos >= need)) return []
  const out = []
  const chosen = []
  function rec() {
    if (chosen.length === need) {
      if (pins.every((idx, pos) => idx < 0 || chosen[pos] === idx)) out.push(chosen.slice())
      return
    }
    for (let i = 0; i < n; i++) {
      if (chosen.includes(i)) continue
      if (backPinned.has(farmers[i].svt.id)) continue
      chosen.push(i)
      rec()
      chosen.pop()
    }
  }
  rec()
  return out
}

function farmersForFront(farmers, frontIdx) {
  const n = (farmers || []).length
  if (!frontIdx || !frontIdx.length || n <= 3) return farmers
  const seen = new Set()
  const front = []
  for (const i of frontIdx) {
    if (i < 0 || i >= n || seen.has(i)) continue
    seen.add(i)
    front.push(farmers[i])
  }
  const back = farmers.filter((_, i) => !seen.has(i))
  return [...front, ...back]
}

export function comparePlans(left, right) {
  const mode = left.optimizeBy || right.optimizeBy || 'total'
  const mainL = mainBondOf(left, mode)
  const mainR = mainBondOf(right, mode)
  if (mainL !== mainR) return mainR - mainL
  const secondL = mode === 'prefer' ? left.total || 0 : left.preferBond || 0
  const secondR = mode === 'prefer' ? right.total || 0 : right.preferBond || 0
  if (secondL !== secondR) return secondR - secondL
  if (left.bond15Count !== right.bond15Count) return left.bond15Count - right.bond15Count
  const gapL = Math.abs((left.costLimit || 0) - (left.costUsed || 0))
  const gapR = Math.abs((right.costLimit || 0) - (right.costUsed || 0))
  if (gapL !== gapR) return gapL - gapR
  return (right.priorityScore || 0) - (left.priorityScore || 0)
}

export function betterTarget(left, right) {
  const mode = left.optimizeBy || right.optimizeBy || 'total'
  const mainL = mainBondOf(left, mode)
  const mainR = mainBondOf(right, mode)
  if (mainL !== mainR) return mainL > mainR
  const secondL = mode === 'prefer' ? left.total || 0 : left.preferBond || 0
  const secondR = mode === 'prefer' ? right.total || 0 : right.preferBond || 0
  if (secondL !== secondR) return secondL > secondR
  if ((left.bond15Count || 0) !== (right.bond15Count || 0)) return (left.bond15Count || 0) < (right.bond15Count || 0)
  return false
}

export function paretoByCost(plans) {
  const bestAt = new Map()
  for (const plan of uniquePlans(plans)) {
    const cost = plan.costUsed || 0
    const prev = bestAt.get(cost)
    if (!prev || comparePlans(plan, prev) < 0) bestAt.set(cost, plan)
  }
  const ordered = [...bestAt.keys()].sort((a, b) => a - b).map((cost) => bestAt.get(cost))
  const out = []
  for (const plan of ordered) {
    if (!out.length || betterTarget(plan, out[out.length - 1])) out.push(plan)
  }
  out.reverse()
  return out
}

export function pickCostPlan(plans, focusCost) {
  if (!plans.length) return 0
  if (!Number.isInteger(focusCost) || focusCost < 0) return 0
  let best = -1
  for (let i = 0; i < plans.length; i++) {
    if ((plans[i].costUsed || 0) > focusCost) continue
    if (best < 0 || comparePlans(plans[i], plans[best]) < 0) {
      best = i
    }
  }
  if (best >= 0) return best
  let minI = 0
  for (let i = 1; i < plans.length; i++) {
    const cost = plans[i].costUsed || 0
    const minCost = plans[minI].costUsed || 0
    if (cost < minCost || (cost === minCost && comparePlans(plans[i], plans[minI]) < 0)) minI = i
  }
  return minI
}

function supportCeIdOf(plan) {
  const slot = (plan.slots || []).find((item) => item.isSupport)
  return slot && slot.ceId ? Number(slot.ceId) : 0
}

function planAssistKey(plan) {
  return `${plan.costUsed || 0}:${supportCeIdOf(plan)}`
}

export function assistCandidates(plans, ces) {
  const best = new Map()
  for (const plan of plans || []) {
    const id = supportCeIdOf(plan)
    if (!id) continue
    const prev = best.get(id)
    if (!prev || plan.total > prev.total) {
      const ce = (ces || []).find((item) => Number(item.id) === id)
      best.set(id, { id, name: (ce && ce.name) || String(id), total: plan.total })
    }
  }
  return [...best.values()].sort((a, b) => b.total - a.total || a.id - b.id)
}

export function filterRecommendBySupportCe(rec, ceId) {
  if (!rec || !rec.ok) return rec
  const all = (rec.allPlans || rec.plans || []).filter(plan =>
    !Number.isInteger(rec.focusCost) || rec.focusCost < 0 || (plan.costUsed || 0) <= rec.focusCost)
  const id = Number(ceId) || 0
  const matched = id ? all.filter((plan) => supportCeIdOf(plan) === id) : all
  if (!matched.length) {
    return {
      ...rec,
      ok: false,
      error: '没有使用该助战礼装的方案',
      lockSupportCeId: id,
      assist: rec.assist,
      allPlans: all,
    }
  }
  const uniq = uniquePlans(matched).sort(comparePlans)
  const best = uniq[0]
  return {
    ...best,
    ok: true,
    error: '',
    plans: keepTopPlans(uniq, best),
    chosen: 0,
    assist: rec.assist,
    allPlans: all,
    focusCost: rec.focusCost,
    lockSupportCeId: id,
  }
}

function retainSettledCandidate(plan, {base,teapot=false,bond15Aura=true,onComputedCandidate}) {
  if (!plan?.ok || !onComputedCandidate) return
  onComputedCandidate({engine:'settled-plan',base,teapot,total:plan.total,cost:plan.costUsed,
    preferBond:plan.preferBond,priorityScore:plan.priorityScore,
    plan:{ok:true,slots:plan.slots.map(s=>({position:s.position,filled:s.filled,isSupport:s.isSupport,isGrand:s.isGrand,
      svtId:s.svtId,svtArtKey:s.svtArtKey||'default',ceId:s.ceId,ceMlb:s.ceMlb,
      ceBondId:s.ceBondId,ceBondMlb:s.ceBondMlb,ceRewardId:s.ceRewardId,ceRewardMlb:s.ceRewardMlb}))},
    curve:plan.curve || compileBondCurve(plan.slots,{bond15Aura})})
}
export function hydrateSolutionHits(hits, ctx) {
  const plans = []
  const servantsById = ctx.servantsById || new Map((ctx.servants || []).map(item => [Number(item.id), item]))
  const cesById = ctx.cesById || new Map((ctx.ces || []).map(item => [Number(item.id), item]))
  const preferSet = new Set((ctx.preferIds || []).map(Number).filter(Boolean))
  const lockSet = new Set((ctx.lockIds || []).map(Number).filter(Boolean))
  for (const compact of hits || []) {
    const slots = [1, 2, 3, 4, 5, 6].map((position) => blankRecommendSlot(position, false))
    let valid = true
    for (const row of compact.slots || []) {
      const pos = Number(row.p || row.position) || 0
      const slot = slots[pos - 1]
      if (!slot) continue
      slot.filled = Boolean(row.f)
      slot.isSupport = Boolean(row.s)
      slot.isGrand = Boolean(row.g)
      slot.svtId = Number(row.svt) || 0
      slot.svtArtKey = row.art || ''
      slot.ceId = Number(row.ce) || 0
      slot.ceBondId = Number(row.bond) || 0
      slot.ceRewardId = Number(row.reward) || 0
      slot.ceBondMlb = row.bondMlb !== false
      slot.ceRewardMlb = row.rewardMlb !== false
      const svt = servantsById.get(slot.svtId)
      if (svt) {
        const form = servantBondForms(svt).find(item => item.key === (slot.svtArtKey && slot.svtArtKey !== 'd' ? slot.svtArtKey : 'default'))
        const rec = ctx.mode === 'account' ? recOf(svt, ctx.account) : null
        if (!form || !formUnlocked(form, rec, ctx.mode) || !matchRosterForm(svt, form, ctx.filter)) valid = false
        slot.label = svt.name
        slot.className = svt.className
        slot.face = svt.face
        slot.rarity = form?.rarity ?? svt.rarity
        slot.formLabel = !slot.svtArtKey || slot.svtArtKey === 'd' || slot.svtArtKey === 'default'
          ? '第3阶段' : form?.name || '默认灵基'
        slot.attribute = form?.attribute || svt.attribute
        slot.traitIds = form?.traitIds || svt.traitIds || []
        slot.bondLv = rec ? Number(rec.bondLv) || 0 : 0
        slot.bondCap = rec ? resolvedBondCap(rec, svt.id) : defaultBondCap(svt.id)
        slot.bond15 = Boolean(rec && isBond15(rec))
        slot.bondMaxed = Boolean(rec && isBondMaxed(rec))
      } else if (slot.filled && !slot.isSupport) {
        valid = false
      }
    }
    if (!valid) continue
    const ceUsage = new Map()
    for (const slot of slots.filter(row => row.filled)) {
      const ce = cesById.get(slot.ceId)
      if (slot.ceId && !ce) { valid = false; break }
      const used = ceUsage.get(slot.ceId) || 0
      const compactRow = (compact.slots || []).find(row => Number(row.p || row.position) === slot.position)
      slot.ceMlb = compactRow?.mlb != null ? Boolean(compactRow.mlb) : slot.isSupport || ctx.mode !== 'account' || ctx.account?.virtual ||
        used < mlbCopyCount(ctx.account, slot.ceId)
      if (!slot.isSupport) ceUsage.set(slot.ceId, used + 1)
    }
    if (!valid) continue
    if(ctx.quest?.systemSupport)applySystemSupport(slots.find(s=>s.isSupport),ctx.quest.systemSupport)
    for(const external of ctx.quest?.external||[])if(external.support)applySystemSupport(slots[external.position-1],external.support)
    applyCraftEssences(slots, ctx.ces, cesById)
    resolveSlotEventPassives(slots, { quest: ctx.quest, catalog: ctx.bondBonuses })
    const output = calcParty(ctx.base, ctx.teapot, slots, { bond15Aura: ctx.bond15Aura })
    if (!output.ok) continue
    let preferBond = 0
    let lockBond = 0
    for (const slot of slots) {
      const result = (output.results || []).find((item) => item.position === slot.position)
      if (result && result.eligible) {
        if (preferSet.has(slot.svtId)) preferBond += result.final
        if (lockSet.has(slot.svtId)) lockBond += result.final
      }
    }
    const curve = compileBondCurve(slots, { bond15Aura: ctx.bond15Aura })
    const value = evaluateBondCurve(curve, ctx.base, { teapot: ctx.teapot, preferIds: ctx.preferIds || [] })
    if(ctx.preciseScore){
      for(const result of output.results)result.final=value.results.find(r=>r.position===result.position)?.final||0
      preferBond=value.results.filter(r=>preferSet.has(slots.find(s=>s.position===r.position)?.svtId)).reduce((n,r)=>n+r.final,0)
      lockBond=value.results.filter(r=>lockSet.has(slots.find(s=>s.position===r.position)?.svtId)).reduce((n,r)=>n+r.final,0)
    }
    plans.push({
      ok: true,
      error: '',
      slots,
      summary: 'Solution Index 命中后精确结算。',
      total: output.results.reduce((sum, result) => sum + (Number(result.final) || 0), 0),
      preferBond,
      lockBond,
      optimizeBy: ctx.optimizeBy || 'total',
      bond15Count: slots.filter(slot => slot.filled && !slot.isSupport && slot.bond15).length,
      priorityScore: priorityScore(slots.filter(slot => slot.filled && !slot.isSupport).map(slot => ({
        ...servantsById.get(slot.svtId), traitIds: slot.traitIds, attribute: slot.attribute,
        bondLevel: slot.bondLv, bondCap: slot.bondCap,
      })), ctx.priorities || []),
      costLimit: ctx.costLimit,
      gain: value.gain,
      eligibleCount: value.eligibleCount,
      curve,
      output,
      useSupport: ctx.allowSupport,
      costUsed: partyCostOf(slots, ctx.servants, ctx.ces, { servants: servantsById, ces: cesById }),
      questType: ctx.questType,
      questClass: ctx.questClass,
    })
    const plan = plans[plans.length - 1]
    retainSettledCandidate(plan,ctx)
    plan.rows = slots.filter(slot => slot.filled && !slot.isSupport).map(slot =>
      explainFormBonuses(slot, slots, ctx.ces, output.results.find(row => row.position === slot.position)))
  }
  return plans
}

export function planFingerprint(plan) {
  return (plan.slots || [])
    .map((slot) =>
      slot.filled
        ? `${slot.position}:${slot.svtId}:${slot.svtArtKey || 'd'}:${slot.isSupport ? 1 : 0}:${slot.ceId}:${slot.ceBondId || 0}:${slot.ceRewardId || 0}`
        : `${slot.position}:0`,
    )
    .join('|')
}

function uniquePlans(plans) {
  const seen = new Set()
  const out = []
  for (const plan of plans || []) {
    const key = planFingerprint(plan)
    if (seen.has(key)) continue
    seen.add(key)
    out.push(plan)
  }
  return out
}

const MAX_KEPT_PLANS = TOP_N

function keepTopPlans(plans, chosen, limit = MAX_KEPT_PLANS) {
  const out = []
  const seen = new Set()
  let cutoffTotal = null
  for (const plan of plans || []) {
    const key = planFingerprint(plan)
    if (seen.has(key)) continue
    seen.add(key)
    if (out.length >= limit) {
      if (cutoffTotal == null) cutoffTotal = out[out.length - 1].total || 0
      if ((plan.total || 0) !== cutoffTotal) break
    }
    out.push(plan)
  }
  if (!chosen) return out
  const chosenKey = planFingerprint(chosen)
  if (out.some((plan) => planFingerprint(plan) === chosenKey)) return out
  out.unshift(chosen)
  return out
}

function ceNameOf(ces, id) {
  const ce = (ces || []).find((item) => item.id === id)
  return ce ? ce.name : '礼装'
}

function grandCeLine(slots, ces) {
  const grands = (slots || []).filter((item) => item.isGrand && item.filled)
  if (!grands.length) return ''
  return `${grands
    .map((slot) => {
      const who = slot.isSupport ? '助战冠位' : `冠位 ${slot.label || '从者'}`
      const parts = [who]
      if (slot.ceId) parts.push(`普通礼装 ${ceNameOf(ces, slot.ceId)}`)
      if (!slot.isSupport) parts.push('羁绊礼装为该从者10绊礼装，通关羁绊不加')
      if (slot.ceRewardId) parts.push(`报酬礼装 ${ceNameOf(ces, slot.ceRewardId)}（免费）`)
      return parts.join(' · ')
    })
    .join('。')}。`
}

function condBondCes(available) {
  const seen = new Set()
  const out = []
  for (const ce of available || []) {
    if (!ce) continue
    const fn = mlbFunc(ce)
    if (!fn || !hasCondition(fn) || !(fn.rate > 0)) continue
    const key = condKey(fn)
    if (seen.has(key)) continue
    seen.add(key)
    out.push(ce)
  }
  return out
}

function condKey(fn) {
  const tvals = (fn.tvals || []).map((item) => item.id || item.value || item.name).join(',')
  const ands = (fn.andTvals || [])
    .map((group) => (group || []).map((item) => item.id || item.value || item.name).join('+'))
    .join('|')
  return `${fn.rate || 0}:${tvals}:${ands}`
}

function coverCount(row, ces) {
  const form = (row && row.form) || { traitIds: (row && row.svt && row.svt.traitIds) || [] }
  return formScore(form, ces).hits
}

function fillDensity(row, ces) {
  const hits = coverCount(row, ces)
  const cost = svtCostOf(row && row.svt, row && row.form)
  if (cost <= 0) return hits * 1000 + 1
  return hits / cost
}

function byCoverThenCost(rows, ces) {
  return (rows || [])
    .map((row) => ({
      row,
      dens: fillDensity(row, ces),
      cost: svtCostOf(row.svt, row.form),
      no: row.svt.collectionNo,
      form: formRank(row),
    }))
    .sort((a, b) => b.dens - a.dens || a.cost - b.cost || a.no - b.no || a.form - b.form)
    .map((item) => item.row)
}

function uniqueBestRows(rows, ces, account) {
  const seen = new Set()
  const out = []
  for (const row of byCoverThenCost(rows, ces)) {
    const id = row && row.svt && row.svt.id
    if (id == null) continue
    const key = `${id}:${rowEffectSig(row, ces, account)}`
    if (seen.has(key)) continue
    seen.add(key)
    out.push(row)
  }
  return out
}

function rowEffectSig(row, ces, account) {
  const form = (row && row.form) || { traitIds: (row && row.svt && row.svt.traitIds) || [] }
  const rates = (ces || []).map((ce) => ceMilliOn(ce, form, false))
  const maxed = row && row.svt && svtMaxed(row.svt, account) ? 1 : 0
  const b15 = row && row.svt && svtBond15(row.svt, account) ? 1 : 0
  return `${rates.join(',')}:${maxed}:${b15}:${(row && row.svt && row.svt.solverEventSignature) || ''}`
}

// Two servants are interchangeable in a slot when every own and support CE gives
// them the same hit rate, their bond state (maxed / 15-bond aura) matches, and
// their cost matches. Inside a class the objective is identical, so any member
// can fill the slot without changing the plan total.
function interchangeSig(row, ownCes, supportCes, account) {
  const form = (row && row.form) || { traitIds: (row && row.svt && row.svt.traitIds) || [] }
  const rates = []
  for (const ce of ownCes || []) rates.push(ceMilliOn(ce, form, false))
  for (const ce of supportCes || []) rates.push(ceMilliOn(ce, form, true))
  const maxed = row && row.svt && svtMaxed(row.svt, account) ? 1 : 0
  const b15 = row && row.svt && svtBond15(row.svt, account) ? 1 : 0
  return `${rates.join(',')}:${maxed}:${b15}:${(row && row.svt && row.svt.solverEventSignature) || ''}#${svtCostOf(row && row.svt, row && row.form)}`
}

function formKeyOf(row) {
  const key = row && row.form && row.form.key
  return key && key !== 'default' ? key : 'default'
}

function slotFormKey(slot) {
  const key = slot && slot.svtArtKey
  return key && key !== 'default' ? key : 'default'
}

function createInterchangeAnnotator(freeRows, ownCes, supportCes, account, {identitiesOnly=false}={}) {
  const membersByClass=new Map(),rowClasses=new Map(),alternatives=new Map()
  for(const row of freeRows||[]){
    if(!row?.svt)continue
    const key=interchangeSig(row,ownCes,supportCes,account)
    rowClasses.set(`${row.svt.id}:${formKeyOf(row)}`,key)
    if(!membersByClass.has(key))membersByClass.set(key,[])
    const members=membersByClass.get(key)
    if(!members.some(r=>r.svt.id===row.svt.id&&formKeyOf(r)===formKeyOf(row)))members.push(row)
  }
  return plans=>{
    for(const plan of plans||[])for(const slot of plan.slots||[]){
      if(!slot.filled||slot.isSupport||!slot.svtId)continue
      const rowKey=`${slot.svtId}:${slotFormKey(slot)}`
      if(!alternatives.has(rowKey)){
        const ids=[],forms=[],seen=new Set()
        for(const item of membersByClass.get(rowClasses.get(rowKey))||[]){
          const id=item.svt.id,form=item.form||{key:'default',name:'默认灵基'},formKey=formKeyOf(item)
          if(id===slot.svtId&&(identitiesOnly||formKey===slotFormKey(slot)))continue
          if(identitiesOnly&&seen.has(id))continue
          seen.add(id)
          forms.push({id,formKey,formLabel:!form.key||form.key==='default'?'第3阶段':form.name||'默认灵基'})
          if(id!==slot.svtId&&!ids.includes(id))ids.push(id)
        }
        alternatives.set(rowKey,{ids,forms})
      }
      const alt=alternatives.get(rowKey)
      if(alt.forms.length){slot.anySvt=true;slot.altSvtIds=alt.ids;slot.altSvtForms=alt.forms}
    }
    return plans
  }
}
function annotateInterchange(plans,freeRows,ownCes,supportCes,account){
  if(!plans?.length||!freeRows?.length)return plans
  return createInterchangeAnnotator(freeRows,ownCes,supportCes,account)(plans)
}

function compressEquivalentRows(rows, ces, keep, account) {
  const limit = Math.max(1, keep)
  const groups = new Map()
  for (const row of rows || []) {
    const sig = rowEffectSig(row, ces, account)
    if (!groups.has(sig)) groups.set(sig, [])
    groups.get(sig).push(row)
  }
  const out = []
  for (const group of groups.values()) {
    group.sort(
      (a, b) =>
        svtCostOf(a.svt, a.form) - svtCostOf(b.svt, b.form) ||
        (a.svt.collectionNo || 0) - (b.svt.collectionNo || 0) ||
        a.svt.id - b.svt.id,
    )
    for (let i = 0; i < group.length && i < limit; i++) out.push(group[i])
  }
  return uniqueBestRows(out, ces, account)
}

// Query-local theorem: without a COST ceiling or identity-dependent objective,
// a team has at most cap identities. For any omitted member of an effect group,
// at least one of the cheapest cap DISTINCT identities is unused and can replace
// it with the same score and no greater cost. Keep the full bank for other queries.
export function reduceUnconstrainedRows(rows, ownCes, supportCes, cap) {
  const groups = new Map()
  for (const row of rows) {
    const form = row.form || row.svt
    const signature = JSON.stringify([
      ownCes.map(ce => ceMilliLive(ce, form, false, true)),
      supportCes.map(ce => ceMilliLive(ce, form, true, true)),
      row.svt.solverEventSignature || '',
    ])
    if (!groups.has(signature)) groups.set(signature, [])
    groups.get(signature).push(row)
  }
  const out = []
  for (const group of groups.values()) {
    group.sort((a, b) => svtCostOf(a.svt, a.form) - svtCostOf(b.svt, b.form) ||
      (a.svt.collectionNo || 0) - (b.svt.collectionNo || 0))
    const used = new Set()
    for (const row of group) {
      if (used.has(row.svt.id)) continue
      used.add(row.svt.id)
      out.push(row)
      if (used.size === cap) break
    }
  }
  return out
}

function visitHitFillers(hits, miss, m, visit) {
  const n = (hits || []).length
  if (m < 0 || m > n) return
  if (m === 0) {
    visit(miss || [])
    return
  }
  eachCombination(hits, m, (pick) => visit(pick.concat(miss || [])))
}

function formRank(row) {
  const key = row && row.form && row.form.key
  return !key || key === 'default' ? 0 : 1
}

function clusterRowsByEffectCost(rows, ces, account, cap, priorities = []) {
  const limit = Math.max(1, cap)
  const groups = new Map()
  for (const row of rows || []) {
    const key = `${rowEffectSig(row, ces, account)}#${svtCostOf(row.svt, row.form)}`
    if (!groups.has(key)) groups.set(key, [])
    groups.get(key).push(row)
  }
  const out = []
  for (const group of groups.values()) {
    const byId = new Map()
    for (const row of group) {
      const id = row && row.svt && row.svt.id
      if (id == null || byId.has(id)) continue
      byId.set(id, row)
    }
    const uniq = [...byId.values()]
    uniq.sort(
      (a, b) =>
        priorityScore([b.svt], priorities) - priorityScore([a.svt], priorities) ||
        (a.svt.collectionNo || 0) - (b.svt.collectionNo || 0) ||
        a.svt.id - b.svt.id,
    )
    out.push(uniq.slice(0, limit))
  }
  return out
}

function splitByAnchor(rows, ce) {
  if (!ce) return { hit: (rows || []).slice(), miss: [] }
  const fn = mlbFunc(ce)
  const hit = []
  const miss = []
  for (const row of rows || []) {
    const ok = ceMatchesServant(fn, (row.form && row.form.traitIds) || [])
    if (ok) hit.push(row)
    else miss.push(row)
  }
  return { hit, miss }
}

export function servantBondForms(svt) {
  const base = svt.traitIds || []
  const forms = [
    {
      key: 'default',
      name: '默认灵基',
      traitIds: base.slice(),
      rarity: svt.rarity,
      cost: svtCostOf(svt),
      attribute: svt.attribute,
    },
  ]
  const seen = new Set(['default'])
  for (const form of svt.forms || []) {
    const key = form.key || ''
    if (!key || seen.has(key)) continue
    seen.add(key)
    const traitIds = form.traitIds && form.traitIds.length ? form.traitIds : base
    forms.push({
      key,
      name: form.name || key,
      traitIds: traitIds.slice(),
      rarity: form.rarity != null ? form.rarity : svt.rarity,
      cost: form.cost != null ? form.cost : svtCostOf(svt),
      attribute: form.attribute || svt.attribute,
      costumeId: form.costumeId,
    })
  }
  for (const item of [
    { key: 'a1', name: '第1阶段' },
    { key: 'a3', name: '第3阶段' },
  ]) {
    if (seen.has(item.key)) continue
    seen.add(item.key)
    forms.push({
      key: item.key,
      name: item.name,
      traitIds: base.slice(),
      rarity: svt.rarity,
      cost: svtCostOf(svt),
      attribute: svt.attribute,
    })
  }
  return forms
}

// User-facing explanation groups: forms/costumes with the same recipient
// trait profile, rarity, attribute and COST are bonus-equivalent and can be
// swapped freely; other groups remain distinct options the solver compares.
export function servantFormGroups(svt) {
  if (!Array.isArray(svt?.forms) || !svt.forms.length) return []
  const groups = new Map()
  for (const form of servantBondForms(svt)) {
    if (form.key === 'default') continue
    const signature = JSON.stringify([form.rarity, form.cost, form.attribute || '',
      (form.traitIds || []).slice().sort((a, b) => a - b)])
    if (!groups.has(signature)) groups.set(signature, [])
    groups.get(signature).push(form)
  }
  return [...groups.values()]
}

export function bestBondForm(svt, ces) {
  const cond = (ces || []).filter((ce) => hasCondition(mlbFunc(ce)))
  let best = null
  for (const form of servantBondForms(svt)) {
    const score = formScore(form, cond)
    if (!best || score.rate > best.score.rate || (score.rate === best.score.rate && score.hits > best.score.hits)) {
      best = { form, score }
    }
  }
  return best.form
}

function formScore(form, ces) {
  let rate = 0
  let hits = 0
  for (const ce of ces || []) {
    const fn = mlbFunc(ce)
    if (!fn || !hasCondition(fn)) continue
    if (!ceMatchesServant(fn, form.traitIds)) continue
    rate += fn.rate || 0
    hits += 1
  }
  return { rate, hits }
}

function spriteReasonOf(svt, form, ces, pinSprites = [], spriteMode = 'bond_first') {
  if (!svt || !form) return ''
  const pinned = formPinOf(svt, pinSprites)
  if (pinned && pinned.key === form.key) return `已钉形象：${form.name}`
  const key = form.key || 'default'
  if (key === 'default') return ''
  const base = servantBondForms(svt).find((item) => item.key === 'default') || servantBondForms(svt)[0]
  const extra = []
  for (const ce of ces || []) {
    const fn = mlbFunc(ce)
    if (!fn || !hasCondition(fn)) continue
    if (ceMatchesServant(fn, form.traitIds) && !ceMatchesServant(fn, base.traitIds)) extra.push(ce.name)
  }
  if (extra.length) return `${form.name}命中${extra.slice(0, 2).join('、')}`
  if (spriteMode === 'strict_order') return `严格顺序：${form.name}`
  return ''
}

function applySvt(slot, svt, form) {
  const picked = form || { key: 'default', name: '默认灵基', traitIds: svt.traitIds || [] }
  slot.svtId = svt.id
  slot.label = svt.name
  slot.face = svt.face
  slot.className = svt.className
  slot.attribute = picked.attribute || svt.attribute
  slot.rarity = picked.rarity != null ? picked.rarity : svt.rarity
  slot.traitIds = picked.traitIds || []
  const isDefault = !picked.key || picked.key === 'default'
  slot.formLabel = isDefault ? '第3阶段' : picked.name || '默认灵基'
  slot.svtArtKey = picked.key && picked.key !== 'default' ? picked.key : ''
  slot.filled = true
}

function applySupportSlot(slot, grand) {
  slot.filled = true
  slot.isSupport = true
  slot.isGrand = Boolean(grand)
  slot.svtId = 0
  slot.label = '助战'
  slot.face = ''
  slot.className = ''
  slot.attribute = ''
  slot.traitIds = []
  slot.formLabel = ''
  slot.svtArtKey = ''
}

function applySystemSupport(slot, support) {
  if (!slot) return
  slot.svtId = Number(support.svtId) || 0
  slot.label = support.name || '系统助战'
  slot.className = support.className || ''
  slot.traitIds = support.detailTraits?.length?support.detailTraits:support.traitIds||[]
  slot.ceId = support.equips?.[0]?.ceId || 0
  slot.ceMlb = Boolean(support.equips?.[0]?.ceMlb)
  slot.ceRewardId = 0
  slot.ceBondId = 0
  slot.supportKind = 'system'
  if(support.equips?.length)slot.fixedEquips=support.equips.map(e=>({id:e.ceId,name:e.ce?.name||'固定礼装',ce:e.ce,mlb:e.ceMlb,slot:'fixed'}))
}

function applyCe(slot, ce, mlb) {
  slot.ceId = ce.id
  slot.ceMlb = mlb
}

function condNeed(fn) {
  const names = []
  for (const trait of fn.tvals || []) names.push(trait.name)
  for (const group of fn.andTvals || []) {
    for (const trait of group) names.push(trait.name)
  }
  return names.join(' + ')
}

export function explainFormBonuses(slot, partySlots, ces, result) {
  const catalog = new Map(ces.map((ce) => [ce.id, ce]))
  const hits = (result && result.lines) || []
  const misses = []
  if (slot.isSupport) {
    return {
      title: `${slot.label || '助战'} · ${classLabel(slot.className)} · ${slot.formLabel}`,
      hits,
      misses,
      final: 0,
      anySvt: false,
      altSvtIds: [],
    }
  }
  for (const wearer of partySlots) {
    if (!wearer.filled) continue
    for (const ceId of [wearer.ceId, wearer.ceBondId, wearer.ceRewardId]) {
      if (!ceId) continue
      const ce = catalog.get(ceId)
      const fn = mlbFunc(ce)
      if (!fn || !hasCondition(fn)) continue
      if (ceMatchesServant(fn, slot.traitIds)) continue
      misses.push(`${ce.name}${wearer.isSupport ? '（助战）' : ''} 未对上（需要 ${condNeed(fn)}，当前灵基没有）`)
    }
  }
  return {
    title: `${slot.label} · ${classLabel(slot.className)} · ${slot.formLabel}${slot.spriteReason ? ` · ${slot.spriteReason}` : ''}`,
    hits,
    misses,
    final: result && result.eligible ? result.final : 0,
    anySvt: Boolean(slot.anySvt),
    altSvtIds: slot.altSvtIds || [],
    altSvtForms: slot.altSvtForms || [],
  }
}

export function recommendTeam(opts = {}) {
  const grandSelection=resolveGrandSelection(opts)
  if(grandSelection.automatic)opts={...opts,grandPosition:grandSelection.position}
  if(opts.reuseOnly){
    const evaluate=createReuseEvaluator(opts)
    if(opts.prepareReuseEvaluator)return {ok:true,evaluate}
    const plans=evaluate(opts.reusePlans||[]).sort(comparePlans)
    if(!plans.length)return {ok:false,error:'方案库中没有符合当前账号与配队条件的队伍。'}
    const best=plans[0]
    return {...best,plans,allPlans:plans,chosen:0,summary:'方案库中的合法队伍已按当前条件重新结算；未进行全局搜索。',
      resultStatus:{source:'shared-plan-library',optimality:'candidate',reusedPlans:plans.length},queryStats:{...emptyQueryStats(),aiInferenceCalls:0}}
  }
  if(!opts._basicParty&&needsExtendedPartyRules(opts.quest||{})){
    if(opts.reuseOnly)return {ok:false,error:'特殊编队需要按当前规则重新求解。',evaluate:()=>[]}
    if(opts.scoreTeamPrepareOnly)return prepareQuestPartyDomain(opts,recommendTeam,opts.onScoreTeamDomain||(()=>{}))
    const q=createScoreTeamSearch(opts)
    if(!q.ok)return {ok:false,error:q.error}
    let best=null
    for(const event of q.iterator){
      if(event.type==='best'){best=q.hydrate(event.record);opts.onCheckpointPlan?.(best)}
      if(event.type==='tick')opts.onSolverProgress?.({...q.state.stats,phase:'quest-party'})
    }
    return best?{...best,ok:true,plans:[best],chosen:0}:{ok:false,error:'当前关卡规则与账号条件下没有合法配队。'}
  }
  const prevIndex = currentSolverIndex
  // One session spans system-support alternatives AND compact/general fallback.
  const querySession = createQuerySession()
  opts = {...opts,querySession}
  const finish = result => {
    if(!result||typeof result!=='object')return result
    for(const plan of new Set([result,...(result.plans||[]),...(result.allPlans||[])]))markGrandRecommendation(plan,opts)
    result.queryStats={...result.queryStats,aiInferenceCalls:querySession.inferenceCalls,aiInferenceMs:querySession.inferenceMs}
    for(const ai of [result.resultStatus?.ai,result.solverStats?.ai])if(ai){
      ai.inferenceCalls=querySession.inferenceCalls;ai.inferenceMs=querySession.inferenceMs
    }
    return result
  }
  try {
    const rules = questPartyRules(opts.quest || {})
    if (!opts.quest?._supportResolved && !rules.noSupport && ['system', 'either'].includes(rules.supportPolicy)) {
      const systems = availableSystemSupports(opts.quest, opts.account)
      if (systems.filter(s => s.required).length > 1) return { ok: false, error: '该关卡要求多名固定系统助战，当前尚不能准确求解该编成。' }
      if (rules.supportPolicy === 'system' && !systems.length) return { ok: false, error: '该关卡限定系统助战，但缺少可验证的助战详情或解锁状态。请刷新关卡数据并重新导入账号。' }
      const choices = rules.supportPolicy === 'system' ? systems : [null, ...systems]
      const results = choices.map(systemSupport => recommendTeamRun({ ...opts,
        quest: { ...opts.quest, _supportResolved: true, systemSupport },
        solverAudit: systemSupport ? { ...opts.solverAudit, ub: false, dominance: false } : opts.solverAudit,
      })).filter(result => result?.ok)
      if (!results.length) return finish(recommendTeamRun({ ...opts, quest: { ...opts.quest, _supportResolved: true, systemSupport: systems[0] } }))
      results.sort(comparePlans)
      return finish(results[0])
    }
    return finish(recommendTeamRun(opts))
  } finally {
    currentSolverIndex = prevIndex
  }
}

function servantCatalogSig(servants) {
  return (servants || [])
    .map((svt) => {
      const forms = (svt.forms || [])
        .map((form) => `${form.key || ''}:${form.cost ?? ''}:${form.attribute || ''}:${(form.traitIds || []).join('.')}`)
        .join(';')
      return `${svt.id}:${svt.cost ?? ''}:${svt.attribute || ''}:${(svt.traitIds || []).join('.')}:${forms}`
    })
    .join(',')
}

function ceCatalogSig(ces) {
  return (ces || []).map((ce) => `${ce.id}:${ce.cost ?? ''}:${JSON.stringify(ce.skills || [])}`).join(',')
}

function recommendTeamRun({
  base,
  _allowEmptyParty = false,
  teapot = false,
  servants = [],
  ces = [],
  account = null,
  mode = 'free',
  allowSupport = true,
  preferSvtIds = [],
  lockSvtIds = [],
  questType = 'normal',
  questClass = '',
  costLimit = null,
  filter = null,
  bond15Aura = true,
  lockSupportCeId = 0,
  optimizeBy = 'total',
  priorities = [],
  frontIds = [],
  pinCes = [],
  spriteMode = 'bond_first',
  pinSprites = [],
  slotPins: slotPinsIn = [],
  game: gameIn = null,
  solverAudit = null,
  solverIndex: solverIndexIn = null,
  solutionIndex: solutionIndexIn = null,
  factorIndex = null,
  joinedEffectIndex = null,
  accountProjection = null,
  accountProfileId = '',
  curveIndex = null,
  useDefaultCurveSolver = false,
  useInventoryCurveSolver = false,
  skipSolutionLookup = false,
  onSolverProgress = null,
  onComputedCandidate = null,
  onCheckpointPlan = null,
  aiMode = 'auto', aiModel, querySession,
  aiFramework = 'auto', aiDiagnostics = false,
  scoreTeamPrepareOnly = false, onScoreTeamDomain = null, _basicParty = false,
  grandPosition: grandPositionIn = 0,
  region: regionIn = '',
  quest = null,
  bondBonuses = null,
  skipResultCache = false,
} = {}) {
  const selectedRegion = regionIn || gameIn?.version?.region || 'CN'
  const partyRules = questPartyRules(quest || {})
  if (!partyRules.supported) return { ok: false, error: `该关卡含尚未支持的编成限制：${partyRules.unsupported.join('、')}。请核对游戏内编成。` }
  if (partyRules.noSupport) allowSupport = false
  else if (partyRules.requiresSupport || quest?.systemSupport) allowSupport = true
  else if (slotPinsIn.some(pin => pin.empty && Number(pin.position) === partyRules.supportPosition)) allowSupport = false
  if (partyRules.ownCount || partyRules.partyCount || quest?.systemSupport || partyRules.supportPosition !== 6) {
    // Existing reusable envelopes allow smaller parties. Route count-limited
    // quests through the search which enforces the required own-slot count.
    skipSolutionLookup = true
    useDefaultCurveSolver = false
    curveIndex = null
    solutionIndexIn = null
  }
  const systemSupport = quest?.systemSupport || null
  if (allowSupport && (partyRules.requiresSupport || systemSupport) && slotPinsIn.some(pin =>
    Number(pin.position) === partyRules.supportPosition && Number(pin.svtId))) {
    return { ok: false, error: '关卡规定的助战位置不能同时锁定己方从者' }
  }
  if (systemSupport?.equips?.length > 1) return { ok: false, error: '该系统助战包含多件固定装备，当前尚不能准确结算。' }
  const originalCeIds = new Set(ces.map(ce => ce.id))
  if (systemSupport) {
    const systemCes = (systemSupport.equips || []).map(eq => eq.ce).filter(ce => ce?.id)
    ces = [...ces.filter(ce => !systemCes.some(eq => eq.id === ce.id)), ...systemCes]
  }
  if (gameIn?.version?.region && gameIn.version.region !== selectedRegion)
    return { ok: false, error: '图鉴数据与当前区服不一致。' }
  if (mode === 'account' && account?.region && account.region !== selectedRegion)
    return { ok: false, error: '账号区服与当前区服不一致，请切换区服或重新导入。' }
  if ((bondBonuses?.region && bondBonuses.region !== selectedRegion) ||
      (quest?.region && quest.region !== selectedRegion))
    return { ok: false, error: '活动或关卡数据与当前区服不一致。' }
  const optimizeMode = optimizeBy === 'prefer' ? 'prefer' : 'total'
  const useMemo = !solverAudit || solverAudit.memo !== false
  const liveBonuses = liveBondBonusCatalog(bondBonuses, quest)
  const baseDataVersion = gameIn?.version?.baseDataVersion || gameIn?.version?.dataVersion
  const scoreVersion = solverIndexIn?.activityScores?.gameDataVersion || solverIndexIn?.gameDataVersion
  const questEvent = (bondBonuses?.events || []).find(event => Number(event.id) === Number(quest?.eventId || quest?.event_id))
  const nowSeconds = Math.floor(Date.now() / 1000)
  const eventOpen = !questEvent || ((!questEvent.startedAt || nowSeconds >= questEvent.startedAt) && (!questEvent.endedAt || nowSeconds <= questEvent.endedAt))
  const joined = lookupJoinedEffects(joinedEffectIndex, { region: selectedRegion, version: gameIn?.version, quest, bondBonuses })
  const activityLookup = joined?.scores || (eventOpen && scoreVersion && scoreVersion === baseDataVersion &&
    (regionIn || gameIn?.version?.region || 'CN') === 'CN'
    ? lookupActivityScores(solverIndexIn.activityScores, quest, bondBonuses) : null)
  if (activityLookup) liveBonuses._scoreLookup = activityLookup
  const hasLiveBondBonus = liveBonuses.extraPassives.length > 0 || liveBonuses.questFriendships.length > 0
  const useUb = !solverAudit || solverAudit.ub !== false
  const useCompression = !solverAudit || solverAudit.compression !== false
  const useDominance = !solverAudit || solverAudit.dominance !== false
  if (!Number.isInteger(base) || base < 0) {
    return { ok: false, error: '请输入非负整数作为关卡基础羁绊' }
  }
  const catalog = (servants || []).filter(isPlayableServant).map((svt) => {
    const bonus = activityLookup
      ? (activityLookup[svt.id] || { totalSecondLayer: 0, party: 0, partyApplySupport: 1 })
      : getEffectiveBondBonus({ servantId: svt.id, catalog: liveBonuses, quest })
    return {
      ...svt,
      solverEventSignature: `${bonus.totalSecondLayer}:${bonus.party}:${bonus.partyApplySupport}`,
      solverEventSelfMilli: Math.round(Math.max(0, bonus.totalSecondLayer) * 1000),
      solverEventPartyMilli: Math.round(Math.max(0, bonus.party) * 1000),
    }
  })
  // The physical score-team domain builds rows and stock directly. Building
  // the legacy coefficient index here duplicates work and can dominate a
  // constrained query's preparation without contributing to its proof.
  if (scoreTeamPrepareOnly || solverAudit && solverAudit.index === false) {
    currentSolverIndex = null
  } else {
    const rawIndex = solverIndexIn?.region === selectedRegion && solverIndexCoversCatalog(solverIndexIn, catalog) ? solverIndexIn : null
    currentSolverIndex = hydrateSolverIndex(
      rawIndex ||
        buildSolverIndex({
          servants: catalog,
          ces,
          version: gameIn && gameIn.version,
          formsOf: servantBondForms,
        }),
    )
  }
  milliMemo = new Map()
  clearSolverPrunerMemo()
  servants = rosterFilterActive(filter) ? filterServants(catalog, filter) : catalog
  let factorProjection = null
  if (!scoreTeamPrepareOnly && factorsMatch(factorIndex, gameIn?.version) && (!factorIndex.region || factorIndex.region === selectedRegion)) {
    if (joined && mode === 'account' && accountProjection?.accountId === accountProfileId &&
      accountProjection.region === selectedRegion && accountProjection.inputSignature === joinedEffectIndex.inputSignature &&
      accountProjection.accountSignature === JSON.stringify(account)) {
      factorIndex = { ...factorIndex, members: accountProjection.members.map(i => factorIndex.members[i]).filter(Boolean) }
    }
    factorProjection = projectFactorMembers(factorIndex, { servants, mode, account,
      accepts: (member, svt) => {
        const form = { key: member.art, rarity: member.rarity, attribute: member.attribute, traitIds: member.traits }
        return formUnlocked(form, mode === 'account' ? recOf(svt, account) : null, mode) && matchRosterForm(svt, form, filter)
      } })
    servants = factorProjection.servants
  }
  const focusCost = Number.isInteger(costLimit) && costLimit >= 0 ? costLimit : null
  if (questType === 'grand' && !questClass) {
    return { ok: false, error: '冠位战请选择职阶' }
  }
  if (mode === 'account' && !account) {
    return { ok: false, error: '账号配队请先导入 Chaldea JSON 或登录回包 PHP，或改用自由配队' }
  }
  const preferIds = (preferSvtIds || []).map(Number).filter((id) => id)
  const slotPinCheck = sanitizeSlotPins(slotPinsIn, allowSupport !== false, partyRules.supportPosition)
  if (!slotPinCheck.ok) return slotPinCheck
  const slotPins = slotPinCheck.pins
  if (allowSupport && partyRules.supportPosition !== 6) slotPins.push({ position: partyRules.supportPosition, empty: true, reserved: true })
  if (systemSupport && slotPins.some(pin => pin.support && pin.ceId && pin.ceId !== systemSupport.equips?.[0]?.ceId)) return { ok: false, error: '锁定礼装与关卡系统助战的固定礼装不一致' }
  if ([1, 2, 3].every(position => slotPins.some(pin => pin.empty && !pin.reserved && pin.position === position))) {
    return { ok: false, error: '前排全部锁定为空，当前条件不能组成可出战队伍' }
  }
  const frontPinIds = slotPinFrontIds(slotPins, frontIds).filter((id) => id)
  if (frontPinIds.length && new Set(frontPinIds).size !== frontPinIds.length) {
    return { ok: false, error: '前排预设不能重复' }
  }
  const pins = sanitizePinSprites(pinSprites)
  const pinSvtIds = (pinCes || []).map((item) => Number(item && item.svtId)).filter((id) => id)
  const pinSpriteIds = pins.map((pin) => pin.svtId)
  const slotPinSvtIds = slotPins.map((pin) => pin.svtId).filter((id) => id)
  const lockIds = [...new Set([...(lockSvtIds || []).map(Number), ...frontPinIds, ...pinSvtIds, ...pinSpriteIds, ...slotPinSvtIds].filter((id) => id))]
  if (preferIds.length > 5) return { ok: false, error: '练度从者最多 5 名' }
  if (lockIds.length > (allowSupport !== false ? 5 : 6)) return { ok: false, error: '锁定超出编队上限' }
  const banSvtIds = (filter && filter.banSvtIds) || []
  const banCeIds = (filter && filter.banCeIds) || []
  if ([...preferIds, ...lockIds].some((id) => banSvtIds.some((item) => Number(item) === id))) {
    return { ok: false, error: '练度或锁定从者在屏蔽名单里' }
  }
  if ((pinCes || []).some((pin) => banCeIds.some((item) => Number(item) === Number(pin && pin.ceId)))) {
    return { ok: false, error: '钉选礼装在屏蔽名单里' }
  }
  const mergedPinCes = [...(pinCes || [])]
  for (const pin of slotPins) {
    if (pin.svtId && pin.ceId) mergedPinCes.push({ svtId: pin.svtId, ceId: pin.ceId })
    if (pin.ceId && banCeIds.some((item) => Number(item) === pin.ceId)) {
      return { ok: false, error: '钉选礼装在屏蔽名单里' }
    }
    if (pin.svtId && pin.formKey) pins.push({ svtId: pin.svtId, formKey: pin.formKey })
  }
  pinCes = mergedPinCes
  const supportCePin = slotPins.find((pin) => pin.support && pin.ceId)
  if (supportCePin) lockSupportCeId = supportCePin.ceId
  if (mode === 'account' && account && !account.virtual) {
    const ownedCe = account.craftEssencesOwned
      ? new Set(account.craftEssencesOwned.map((item) => item.id))
      : ownedIds(account.raw || account, 'ces')
    for (const pin of slotPins) {
      if (pin.support) continue
      for (const ceId of [pin.ceId, pin.ceBondId, pin.ceRewardId]) {
        if (ceId && !ownedCe.has(ceId)) return { ok: false, error: '该锁定无法满足' }
      }
    }
  }
  for (const pin of pins) {
    const svt = catalog.find((item) => item.id === pin.svtId)
    if (!svt) return { ok: false, error: '该锁定无法满足' }
    const form = servantBondForms(svt).find((item) => item.key === pin.formKey)
    if (!form) return { ok: false, error: '该形象不存在' }
    const rec = mode === 'account' ? recOf(svt, account) : null
    if (!formUnlocked(form, rec, mode)) return { ok: false, error: '该形象未解锁' }
  }
  for (const id of [...preferIds, ...lockIds]) {
    const svt = servants.find((item) => item.id === id)
    if (svt && !classOk(svt, questClass || '')) {
      return { ok: false, error: '该从者无法在此副本上场' }
    }
  }

  const className = questClass || ''
  let indexQueryMeta = null
  if (currentSolverIndex && (!solverAudit || solverAudit.skipIndexFilter !== true)) {
    const looked = applyIndexQuery(currentSolverIndex, {
      servants,
      ces,
      quest,
      questClass: className,
      questType,
      lockSvtIds: lockIds,
      excludeSvtIds: banSvtIds,
      excludeCeIds: banCeIds,
      mode,
      account,
    })
    servants = looked.servants
    indexQueryMeta = looked.query
  }
  const game = createGameData({
    servants: catalog,
    craftEssences: ces,
    quests: (gameIn && gameIn.quests) || [],
    enemies: (gameIn && gameIn.enemies) || [],
    traits: (gameIn && gameIn.traits) || [],
    skills: (gameIn && gameIn.skills) || [],
    noblePhantasms: (gameIn && gameIn.noblePhantasms) || [],
    version: gameIn && gameIn.version,
  })
  const accountData = createAccountData(game, { mode, account })
  const inputs = solverInputs(game, accountData)
  const pool = farmerPool(servants, accountData, inputs.mode, bond15Aura).filter((svt) => classOk(svt, className))
  const ownedSet = new Set((accountData.servantsOwned || []).map((item) => item.id))
  const owned = (inputs.mode === 'account' ? servants.filter((svt) => ownedSet.has(svt.id)) : servants).filter(
    (svt) => classOk(svt, className),
  )

  for (const id of preferIds) {
    const svt = servants.find((item) => item.id === id)
    if (svt && svtMaxed(svt, account) && mode === 'account') {
      return { ok: false, error: '该从者本人拿不到羁绊' }
    }
  }

  const preferHit = findSvts(pool, preferIds)
  if (preferHit.missing.length && !missingOnlyFiltered(preferHit.missing, catalog, filter)) {
    return { ok: false, error: '该练度从者无法上场' }
  }
  const lockHit = findSvts(owned, lockIds)
  if (lockHit.missing.length && !missingOnlyFiltered(lockHit.missing, catalog, filter)) {
    return { ok: false, error: '该锁定无法满足' }
  }
  const grandMust = []
  if (questType === 'grand' && mode === 'account' && !account?.virtual) {
    const gids = accountGrandIds(account)
    for (const svt of owned) {
      if (gids.has(svt.id)) grandMust.push(svt)
    }
  }
  const lockFarmers = []
  const seenLock = new Set()
  for (const svt of [...lockHit.out, ...grandMust]) {
    if (!svt || seenLock.has(svt.id)) continue
    seenLock.add(svt.id)
    lockFarmers.push(svt)
  }
  if (!pool.length && !lockFarmers.length && !_allowEmptyParty) {
    return { ok: false, error: rosterFilterActive(filter) ? '筛选后没有可拿羁绊的从者' : '没有可拿羁绊的从者' }
  }

  const ownCes = cePool(ces.filter(ce => originalCeIds.has(ce.id)), accountData, mode, false, filter, scoreTeamPrepareOnly)
  const availableSupportCes = systemSupport
    ? (systemSupport.equips || []).filter(eq => eq.ce?.id).map(eq => ({ ...eq.ce, supportMlb: eq.ceMlb }))
    : cePool(ces, accountData, mode, true, filter, scoreTeamPrepareOnly)
  const supportCes = lockSupportCeId
    ? availableSupportCes.filter(ce => ce.id === Number(lockSupportCeId)) : availableSupportCes
  if (scoreTeamPrepareOnly) {
    // Unrelated live campaigns must not disable ordinary score bounds for
    // this owned roster. Any applicable source retains the exact fallback.
    const relevantLiveBondBonus=hasLiveBondBonus&&owned.some(svt=>getEffectiveBondBonus({servantId:svt.id,catalog:liveBonuses,quest}).sources.length>0)
    const passiveBounds=new Map(),passiveUpperFor=id=>{
      if(!passiveBounds.has(id))passiveBounds.set(id,positiveBondUpper(liveBonuses,quest,id))
      return passiveBounds.get(id)
    }
    const rows=expandFormRows(owned,filter,spriteMode,account,mode,pins,true).map(r=>({...r,
      cost:svtCostOf(r.svt,r.form),maxed:mode==='account'&&svtMaxed(r.svt,account),
      self:r.svt.solverEventSelfMilli||0,ownAura:mode==='account'&&bond15Aura&&svtBond15(r.svt,account)?250:0,
      upperSelf:passiveUpperFor(r.svt.id).self,
      upperContribution:passiveUpperFor(r.svt.id).party+(mode==='account'&&bond15Aura&&svtBond15(r.svt,account)?250:0),
      contribution:(r.svt.solverEventPartyMilli||0)+(mode==='account'&&bond15Aura&&svtBond15(r.svt,account)?250:0)}))
    const fixedPositions=Object.fromEntries([...frontIds.map((id,i)=>[Number(id),i+1]),
      ...slotPins.filter(p=>p.svtId).map(p=>[p.svtId,p.position])].filter(([id])=>id))
    const fixedSupport=slotPins.find(pin=>pin.support)?.position||((quest?.restrictions||[]).some(row=>(row.restriction||row).type==='fixedSupportPosition')?partyRules.supportPosition:0)
    const layouts=allowSupport===false?[0]:fixedSupport?[fixedSupport]:[1,2,3,4,5,6]
    const context={servants:catalog,ces,base,teapot,bondBonuses:liveBonuses,quest,bond15Aura,preciseScore:true,
      allowSupport:allowSupport!==false,questType,questClass:className,costLimit:focusCost,mode,account,filter,
      optimizeBy:optimizeMode,preferIds:optimizeMode==='prefer'?[...new Set([...preferIds,...lockIds])]:preferIds,
      lockIds,priorities,servantsById:new Map(catalog.map(s=>[s.id,s])),cesById:new Map(ces.map(c=>[c.id,c]))}
    let annotate=null
    const annotatePlans=plans=>{
      annotate??=createInterchangeAnnotator(rows,ownCes.filter(isBondCe),supportCes.filter(isBondCe),account,{identitiesOnly:true})
      annotate(plans)
      for(const plan of plans)for(const slot of plan.slots)if(slot.isGrand||preferIds.includes(slot.svtId)||lockIds.includes(slot.svtId)){
        slot.anySvt=false;slot.altSvtIds=[];slot.altSvtForms=[]
      }
      return plans
    }
    const grandPolicy=grandCandidatePolicy(rows,{mode,account,servants:catalog},{enabled:questType==='grand',required:questType==='grand'})
    const markGrand=createGrandRecommendationMarker({mode,account,servants:catalog})
    onScoreTeamDomain?.((_basicParty?d=>d:trimScoreEquipment)({rows,ownCes,supportCes:questType==='grand'?availableSupportCes:supportCes,base,teapot,costLimit:focusCost,
      // Multiple account Grands are alternatives. The enumerator requires
      // an eligible Grand in the selected seat; only a unique candidate can
      // also be propagated as a mandatory identity.
      requiredIds:[...new Set([...preferIds,...lockIds,...(questType==='grand'&&grandPolicy.grandIds.length===1?grandPolicy.grandIds:[])])],fixedPositions,
      layouts,pins:slotPins,pinCes:pinCes.map(p=>({svtId:Number(p.svtId)||0,ceId:Number(p.ceId)||0})),lockSupportCeId:lockSupportCeId||systemSupport?.equips?.[0]?.ce?.id||0,optimizeBy:optimizeMode,preferIds:context.preferIds,arithmeticBounds:!relevantLiveBondBonus,passiveUpperFor,
      guidanceAI:aiMode==='off'||aiMode!=='on'&&rows.length<12?null:features=>createLearnedSearch({
        ...features,mode:aiMode,model:aiModel,querySession,size:rows.length,minimum:12}),
      minimumOwn:Math.max(1,minimumOwnCount(partyRules,allowSupport!==false)),
      grand:questType==='grand',grandPosition:sanitizeGrandPosition(grandPositionIn,allowSupport!==false),
      ...grandPolicy,systemSupport,ceById:context.cesById,
      hydrate:packed=>{const plan=hydrateSolutionHits([packed],context)[0];return plan?markGrand(annotatePlans([plan])[0]):null},
      hydrateParty:(packed,quest,extraCes=[])=>{
        const merged=[...context.ces,...extraCes],ctx={...context,quest,ces:merged,cesById:new Map(merged.map(c=>[c.id,c]))}
        return hydrateSolutionHits([packed],ctx)[0]||null
      },
      annotatePlans,
      seed:()=>{
        if(aiMode==='off'||optimizeMode==='prefer'||pinCes.length||slotPins.some(p=>p.ceId||p.ceBondId||p.ceRewardId)||questType==='grand'||systemSupport)return null
        const seedCe=c=>{const fs=pickCeSkill(c,c.accountMlb!==false)?.funcs||[];return fs.length===1&&!fs[0].eventId&&fs[0].target==='ptFull'&&
          ((!fs[0].add&&fs[0].rate>0)||(fs[0].add===50&&!fs[0].rate&&!fs[0].tvals?.length&&!fs[0].andTvals?.length))}
        const seedOwn=ownCes.filter(seedCe),seedSupport=supportCes.filter(seedCe)
        const start=solveInventoryCurves({servants:owned,ownCes:seedOwn,supportCes:seedSupport,base,costLimit:focusCost,aiFramework:'on',
          formsOf:s=>rows.filter(r=>r.svt.id===s.id).map(r=>r.form),
          stateOf:s=>({maxed:mode==='account'&&svtMaxed(s,account),aura:mode==='account'&&bond15Aura&&svtBond15(s,account)?250:0}),
          bonuses:Object.fromEntries(catalog.map(s=>[s.id,{totalSecondLayer:s.solverEventSelfMilli/1000,party:s.solverEventPartyMilli/1000}])),
          requiredIds:[...new Set([...preferIds,...lockIds])],fixedPositions,
          requiredSeats:Object.fromEntries(Object.entries(fixedPositions).map(([id,p])=>[id,p<=3?'front':'back'])),
          emptyPositions:slotPins.filter(p=>p.empty&&!p.reserved).map(p=>p.position),layouts,
          minimumOwn:Math.max(1,minimumOwnCount(partyRules,allowSupport!==false)),
          requireSupportEquipment:Boolean(lockSupportCeId),allSupportAlternatives:false,
          aiMode,aiModel,querySession,warmStartOnly:true})
        return start?{plan:hydrateSolutionHits([start],context)[0],ai:start.ai}:null
      }}))
    return {ok:true,prepared:true}
  }
  const tStart = Date.now()
  // A filtered top-N list is not an optimality proof for a constrained account.
  // Only reuse the exact unconstrained problem that was solved offline.
  const activityMatches = solutionIndexIn?.activityState === resolveCurrentActivity({ catalog: bondBonuses }).activityState
  const questTime = Math.floor(Date.now() / 1000)
  const questAvailable = !quest || ((!Number(quest.openedAt) || questTime >= Number(quest.openedAt)) &&
    (!Number(quest.closedAt) || questTime <= Number(quest.closedAt)))
  const precomputeRow = solutionIndexIn?.version === SOLUTION_INDEX_VERSION &&
    solutionIndexIn?.queries?.find(row => row.questId === quest?.id && row.base === base &&
      row.key === queryKeyOf({ questId: quest?.id, questPhase: quest?.phase, questClass: className,
        questType, allowSupport: true, eventId: Number(quest?.eventId || quest?.event_id) || 0 }))
  const precomputeEligible = activityMatches && questAvailable && mode === 'free' && !account && focusCost == null && !teapot &&
    bond15Aura && allowSupport !== false && optimizeMode === 'total' && questType === 'normal' &&
    !rosterFilterActive(filter) && !preferIds.length && !lockIds.length && !frontPinIds.length &&
    !pinCes.length && !pins.length && !slotPins.length && !priorities.length && !lockSupportCeId &&
    spriteMode === 'bond_first' && (regionIn || gameIn?.version?.region || 'CN') === 'CN' &&
    Boolean(baseDataVersion) && (solutionIndexIn?.baseDataVersion || solutionIndexIn?.gameDataVersion) === baseDataVersion &&
    Boolean(precomputeRow)
  const exactPrecompute = precomputeEligible && precomputeRow.complete !== false &&
    precomputeRow.proof?.scope === 'normal-party-inventory-cost-both-support-positions'
  if (!skipSolutionLookup && exactPrecompute) {
    const hits = querySolutionIndex(solutionIndexIn, {
      questId: quest?.id,
      questPhase: quest?.phase,
      questClass: className,
      questType,
      teapot,
      allowSupport: allowSupport !== false,
      eventId: Number(quest && (quest.eventId || quest.event_id)) || 0,
    })
    const filtered = filterSolutionHits(
      hits,
      {
        filter,
        mode,
        account,
        preferSvtIds: preferIds,
        lockSvtIds: lockIds,
        frontIds,
        pinCes,
        pinSprites: pins,
        slotPins,
        allowSupport: allowSupport !== false,
      },
      { servants: catalog, ces },
    )
    let looked = hydrateSolutionHits(filtered, {
      onComputedCandidate,
      servants: catalog,
      ces,
      base,
      teapot,
      bondBonuses: liveBonuses,
      quest,
      bond15Aura,
      questType,
      questClass: className,
      allowSupport: allowSupport !== false,
      preferIds,
      lockIds,
    })
    const lockedSupport = Number(lockSupportCeId) || 0
    if (lockedSupport) looked = looked.filter((plan) => supportCeIdOf(plan) === lockedSupport)
    if (looked.length) {
      const uniq = uniquePlans(looked).sort(comparePlans)
      const chosen = pickCostPlan(uniq, Number.isInteger(costLimit) ? costLimit : null)
      const best = uniq[chosen] || uniq[0]
      const plansOut = keepTopPlans(uniq, best)
      best.plans = plansOut
      best.chosen = 0
      best.allPlans = plansOut
      best.queryStats = {
        ...emptyQueryStats(),
        timing: { totalMs: Date.now() - tStart, indexMs: 0, searchMs: 0 },
        candidates: { raw: hits.length, legal: filtered.length },
        results: { assembled: looked.length, unique: uniq.length, returned: plansOut.length },
      }
      best.solverStats = { nodes: 0, pruned: 0, bestScore: best.total || 0, elapsed: Date.now() - tStart, memoHits: 0, memoMisses: 0 }
      annotateInterchange(plansOut, expandFormRows([...pool,...lockFarmers], filter, spriteMode, account, mode, pins),ownCes,supportCes,account)
      best.resultStatus = { source: 'default-index', optimality: 'default-query-complete',
        curveCoverage: 'default-base-only', base }
      return best
    }
  }
  // Incomplete offline rows are legal lower bounds. They start the exact
  // search but never replace its result or claim to prove optimality.
  let seedPlans = !skipSolutionLookup && precomputeEligible && precomputeRow.complete === false
    ? hydrateSolutionHits(precomputeRow.plans, {
      onComputedCandidate,
      servants: catalog, ces, base, teapot, bondBonuses: liveBonuses, quest,
      bond15Aura, questType, questClass: className, allowSupport: true,
    }) : []
  // A curve bank supplies lower bounds, never a filtered top-N proof.
  const curvesValid = curveIndex?.version === BOND_CURVE_VERSION && curveIndex.ruleVersion === RULE_VERSION &&
    curveIndex.baseDataVersion === baseDataVersion &&
    curveIndex.activityState === resolveCurrentActivity({ catalog: bondBonuses }).activityState &&
    (regionIn || gameIn?.version?.region || 'CN') === 'CN'
  if (!skipSolutionLookup && curvesValid && questAvailable && questType === 'normal' &&
      allowSupport !== false && !slotPins.length && !pinCes.length && !pins.length &&
      spriteMode === 'bond_first') {
    const effectKey = activityEffectKey(Object.fromEntries(catalog.map(svt => [svt.id, {
      totalSecondLayer: svt.solverEventSelfMilli / 1000, party: svt.solverEventPartyMilli / 1000,
      partyApplySupport: Number(svt.solverEventSignature.split(':')[2]),
    }])))
    const scenario = curveIndex.scenarios.find(row => row.questType === questType &&
      row.questClass === className && row.allowSupport && row.effectKey === effectKey)
    if (scenario) {
      const hits = filterSolutionHits(scenario.candidates.map(row => row.plan), {
        mode, account, filter, preferSvtIds: preferIds, lockSvtIds: lockIds,
        frontIds, allowSupport: true,
      }, { servants: catalog, ces })
      const candidates = hydrateSolutionHits(hits, { onComputedCandidate, servants: catalog, ces, base, teapot,
        mode, account, filter, bondBonuses: liveBonuses, quest, bond15Aura, questType,
        questClass: className, allowSupport: true, preferIds, lockIds,
        optimizeBy: optimizeMode, priorities, costLimit }).filter(plan =>
          (focusCost == null || plan.costUsed <= focusCost) &&
          (!lockSupportCeId || supportCeIdOf(plan) === Number(lockSupportCeId)))
      candidates.sort(comparePlans)
      if (candidates.length) seedPlans = [candidates[0]]
    }
  }
  const cacheKey =
    solverAudit || skipResultCache
      ? ''
      : solverCacheKey({
          aiPolicy: searchPolicyKey(aiMode, aiModel),
          aiFramework: aiMode==='off'?'off':aiFramework,
          aiDiagnostics: aiMode!=='off'&&aiDiagnostics,
          gameDataVersion: (gameIn && gameIn.version && gameIn.version.dataVersion) || '',
          mode,
          base,
          teapot,
          costLimit,
          optimizeBy: optimizeMode,
          priorities,
          spriteMode,
          preferSvtIds: preferIds,
          lockSvtIds: lockIds,
          allowSupport: allowSupport !== false,
          questType,
          questClass: className,
          bond15Aura,
          frontIds,
          pinCes,
          pinSprites: pins,
          slotPins,
          grandPosition: sanitizeGrandPosition(grandPositionIn, allowSupport !== false),
          filter,
          servantSig: servantCatalogSig(catalog),
          ceSig: ceCatalogSig(ces),
          accountSig:
            mode === 'account' && account && !account.virtual
              ? `${(account.servants || []).map((svt) => `${svt.id}:${svt.bondLv || 0}:${svt.bondCap || ''}:${svt.isGrand ? 1 : 0}:${svt.grandGraphId || 0}:${svt.maxAscension ?? ''}:${(svt.unlockedCostumes || []).map(Number).sort((a, b) => a - b).join('.')}`).join(',')}|${(account.ces || []).map((ce) => `${ce.id}:${ce.count || 1}:${ce.mlb ? 1 : 0}:${ce.mlbCount || 0}`).join(',')}`
              : '',
          accountProfileId,
          region: regionIn || (gameIn && gameIn.version && gameIn.version.region) || '',
          eventId: Number(quest && (quest.eventId || quest.event_id)) || 0,
          questId: quest?.id || 0,
          lockSupportCeId,
          exactDomain: curveIndex || useDefaultCurveSolver || useInventoryCurveSolver ? 'both-support-positions' : 'legacy-general',
          activitySig: JSON.stringify([partyRules, quest?.restrictions || [], systemSupport, catalog.map(s => [s.id, s.solverEventSignature])]),
        })
  if (cacheKey) {
    const cached = readSolverCache(cacheKey)
    if (cached && cached.ok) {
      cached.queryStats = { ...cached.queryStats, cacheHit: true, timing: { totalMs: Date.now() - tStart },
        search:{nodes:0,pruned:0,memoHits:0,memoMisses:0} }
      return cached
    }
  }
  if ((curveIndex || useDefaultCurveSolver || useInventoryCurveSolver) && (!solverAudit || solverAudit.defaultDp === true) &&
      !systemSupport && base >= 0 && questType === 'normal' &&
      optimizeMode === 'total' && !preferIds.length &&
      !pinCes.length && !slotPins.some(pin => pin.ceBondId || pin.ceRewardId || pin.ceId && !pin.support) &&
      !priorities.some(rule => rule && rule.enabled !== false) && spriteMode === 'bond_first') {
    const fixedPositions = Object.fromEntries([
      ...frontIds.map((id, i) => [Number(id), i + 1]).filter(([id]) => id),
      ...slotPins.filter(pin => pin.svtId).map(pin => [pin.svtId, pin.position]),
    ])
    const requiredSeats = Object.fromEntries([
      ...frontPinIds.map(id => [id, 'front']),
      ...slotPins.filter(pin => pin.svtId).map(pin => [pin.svtId, pin.position <= 3 ? 'front' : 'back']),
    ])
    const fixedSupport = supportCePin?.position || (quest?.restrictions || []).some(row =>
      (row.restriction || row).type === 'fixedSupportPosition') && partyRules.supportPosition
    const compact = solveInventoryCurves({ aiMode, aiModel, aiFramework, aiDiagnostics, querySession,
      onCheckpointPlan: onCheckpointPlan ? packed => {
        const plans=hydrateSolutionHits([packed],{servants:catalog,ces,base,teapot,bondBonuses:liveBonuses,quest,
          bond15Aura,allowSupport:allowSupport!==false,questType,questClass:className,costLimit,mode,account,filter})
        if(plans[0]?.ok)onCheckpointPlan(plans[0])
      } : null,
      servants: [...new Map([...pool, ...lockFarmers].map(s => [s.id, s])).values()], ownCes,
      onEvaluatedPlan: onComputedCandidate ? candidate => onComputedCandidate({engine:'inventory-dp',base,teapot,
        total:candidate.score*(teapot?2:1),cost:candidate.cost,curve:candidate.curve,
        plan:{ok:true,slots:candidate.slots.map(s=>({position:s.p,filled:Boolean(s.f),isSupport:Boolean(s.s),isGrand:Boolean(s.g),
          svtId:s.svt,svtArtKey:s.art||'default',ceId:s.ce,ceMlb:s.mlb!==false,ceBondId:s.bond,ceRewardId:s.reward}))}}) : null,
      supportCes: lockSupportCeId ? supportCes.filter(ce => ce.id === Number(lockSupportCeId)) : supportCes, base,
      costLimit: focusCost, onProgress: onSolverProgress ? p => onSolverProgress({ ...p, bestScore: p.bestScore * (teapot ? 2 : 1),
        ...(Number.isFinite(p.initialLowerBound)?{initialLowerBound:p.initialLowerBound*(teapot?2:1)}:{}) }) : null,
      requiredIds: lockIds, requiredSeats, fixedPositions,
      emptyPositions: slotPins.filter(pin => pin.empty && !pin.reserved).map(pin => pin.position),
      layouts: allowSupport === false ? [0] : fixedSupport ? [fixedSupport] : [6, 3],
      minimumOwn: minimumOwnCount(partyRules, allowSupport !== false) || 1,
      allSupportAlternatives: false, requireSupportEquipment: Boolean(lockSupportCeId),
      stateOf: svt => ({ maxed: mode === 'account' && svtMaxed(svt, account),
        aura: mode === 'account' && bond15Aura && svtBond15(svt, account) ? 250 : 0 }),
      formsOf: svt => servantBondForms(svt).filter(form =>
        (!svt.solverFactorForms || svt.solverFactorForms.includes(form.key)) &&
        (!pins.some(pin => pin.svtId === svt.id) || pins.some(pin => pin.svtId === svt.id && pin.formKey === form.key)) &&
        formUnlocked(form, mode === 'account' ? recOf(svt, account) : null, mode) && matchRosterForm(svt, form, filter)),
      bonuses: Object.fromEntries(catalog.map(svt => [svt.id, {
        totalSecondLayer: svt.solverEventSelfMilli / 1000, party: svt.solverEventPartyMilli / 1000,
      }])) })
    if (compact) {
      const compactPlans = compact.plans || [compact]
      const hydrated = hydrateSolutionHits(compactPlans, { onComputedCandidate, servants: catalog, ces, base, teapot,
        bondBonuses: liveBonuses, quest, bond15Aura, allowSupport: allowSupport !== false, questType,
        questClass: className, costLimit, mode, account, filter })
      for (let i=0;i<hydrated.length;i++) {
        if (hydrated[i].total !== compactPlans[i].score*(teapot?2:1) || hydrated[i].costUsed !== compactPlans[i].cost)
          throw new Error('CE-vector alternative differs from live bond settlement')
      }
      const plansOut=uniquePlans(hydrated).filter(plan=>!lockSupportCeId || supportCeIdOf(plan)===Number(lockSupportCeId)).sort(comparePlans).slice(0,TOP_N)
      if (!plansOut.length) return { ok:false, error:'没有使用该助战礼装的方案' }
      const best=plansOut[0]
      if (!best || best.total !== compact.score * (teapot ? 2 : 1)) {
        throw new Error('CE-vector DP differs from live bond settlement')
      }
      best.summary = '在当前持有、满破、灵基解锁、羁绊上限和 COST 条件下，枚举礼装加成组合并分配从者；同时比较前排与后排助战，逐层取整后核对最终结算。活动自身加成和全队光环均参与比较。'
      annotateInterchange(plansOut, expandFormRows([...pool,...lockFarmers], filter, spriteMode, account, mode, pins),
        ownCes, supportCes, account)
      for (const plan of plansOut) for (const slot of plan.slots) if (lockIds.includes(slot.svtId)) {
        slot.anySvt = false; slot.altSvtIds = []; slot.altSvtForms = []
      }
      best.resultStatus = { source: 'curve-dp', optimality: 'search-complete', base,
        engine:'2.1', ai:{...compact.certificate.ai,scoreMultiplier:teapot?2:1},
        curveCoverage: 'query-factor-expansion-complete', certificate: compact.certificate,
        factorMembers: factorProjection?.members.length || 0 }
      for (const plan of plansOut) if (plan !== best) plan.resultStatus = {
        source: 'curve-dp', optimality: plan.total === best.total ? 'search-complete' : 'candidate', base,
        curveCoverage: 'query-factor-expansion-complete',
      }
      best.solverStats = { nodes: compact.certificate.evaluated, pruned: 0,
        bestScore: best.total, elapsed: Date.now() - tStart }
      best.plans = plansOut; best.allPlans = plansOut; best.chosen = 0
      best.lockSupportCeId = Number(lockSupportCeId) || 0
      best.assist = assistCandidates(plansOut, ces)
      best.queryStats = { ...emptyQueryStats(), timing: { totalMs: Date.now()-tStart },
        candidates: { raw: catalog.length, legal: servants.length },
        search: { nodes: compact.certificate.evaluated }, results: { assembled: compactPlans.length, unique: plansOut.length, returned: plansOut.length } }
      if (cacheKey) writeSolverCache(cacheKey, best)
      return best
    }
  }
  const plans = []
  let lastStats = null
  let lastError = '锁定超出编队上限'
  const trySupport = allowSupport ? [true] : [false]
  for (const useSupport of trySupport) {
    const cap = useSupport ? 5 : 6
    const mustIds = new Set([...preferHit.out, ...lockFarmers].map((svt) => svt.id))
    if (mustIds.size > cap) continue
    const plan = buildPlan({
      base,
      teapot,
      servants,
      ces,
      account,
      mode,
      useSupport,
      pool,
      ownCes,
      supportCes,
      preferSvts: preferHit.out,
      lockSvts: lockFarmers,
      questType,
      questClass: className,
      costLimit,
      filter,
      bond15Aura,
      optimizeBy: optimizeMode,
      priorities,
      frontIds,
      pinCes,
      spriteMode,
      pinSprites: pins,
      slotPins,
      game,
      useMemo,
      useUb,
      useCompression,
      useDominance,
      grandPosition: sanitizeGrandPosition(grandPositionIn, useSupport),
      onSolverProgress,
      onComputedCandidate,
      onCheckpointPlan, aiMode, aiModel, querySession,
      quest,
      bondBonuses: liveBonuses,
      seedPlans,
      requiredOwnCount: minimumOwnCount(partyRules, useSupport),
    })
    if (plan && plan.ok) {
      plans.push(...(plan.plans || [plan]))
      if (plan.solverStats) lastStats = plan.solverStats
    }
    else if (plan && plan.error) lastError = plan.error
  }
  if (!plans.length) return { ok: false, error: lastError }
  if (focusCost != null) {
    const feasible = plans.filter(plan => (plan.costUsed || 0) <= focusCost)
    plans.splice(0, plans.length, ...feasible)
    if (!plans.length) return { ok: false, error: '当前 COST 上限没有可用方案' }
  }
  const assist = assistCandidates(plans, ces)
  const lockedId = Number(lockSupportCeId) || 0
  const poolForCost = lockedId ? plans.filter((plan) => supportCeIdOf(plan) === lockedId) : plans
  if (!poolForCost.length) return { ok: false, error: '没有使用该助战礼装的方案', assist }
  const uniq = uniquePlans(poolForCost).sort(comparePlans)
  let pickPool = uniq
  if (Number.isInteger(focusCost) && focusCost >= 0) {
    const feasible = uniquePlans(poolForCost.filter((plan) => (plan.costUsed || 0) <= focusCost))
    if (feasible.length) pickPool = feasible
  }
  const chosen = pickCostPlan(pickPool, focusCost)
  const best = pickPool[chosen]
  best.rows = best.slots
    .filter((slot) => slot.filled && !slot.isSupport)
    .map((slot) => {
      const svt = servants.find((item) => item.id === slot.svtId)
      if (svt) slot.label = svt.name
      const result = best.output.results.find((item) => item.position === slot.position)
      return explainFormBonuses(slot, best.slots, ces, result)
    })
  const chosenKey = planFingerprint(best)
  let plansOut = uniq
  if (!plansOut.some((plan) => planFingerprint(plan) === chosenKey)) plansOut = [best, ...plansOut]
  plansOut = keepTopPlans(plansOut, best)
  best.plans = plansOut
  best.chosen = Math.max(0, plansOut.findIndex((plan) => planFingerprint(plan) === chosenKey))
  best.focusCost = focusCost
  best.assist = assistCandidates(plansOut, ces)
  best.allPlans = plansOut
  best.lockSupportCeId = lockedId
  best.eligibleCount = best.output.results.filter(row => row.eligible).length
  best.gain = best.total - best.eligibleCount * base
  best.resultStatus = { source: 'exact-search', optimality: 'search-complete', base,
    curveCoverage: curvesValid ? 'candidate-only' : 'unavailable',
    engine:'2.1', ai:lastStats?.ai, curveSeeded: seedPlans.length, factorMembers: factorProjection?.members.length || 0 }
  if (rosterFilterActive(filter) && best.summary) best.summary += '已按筛选屏蔽从者。'
  if (lastStats) best.solverStats = lastStats
  if (best.solverStats && indexQueryMeta) {
    best.solverStats.indexQueryMs = indexQueryMeta.ms
    best.solverStats.indexServants = (indexQueryMeta.servantIds || []).length
    best.solverStats.indexCes = (indexQueryMeta.ceIds || []).length
  } else if (!best.solverStats && indexQueryMeta) {
    best.solverStats = {
      indexQueryMs: indexQueryMeta.ms,
      indexServants: (indexQueryMeta.servantIds || []).length,
      indexCes: (indexQueryMeta.ceIds || []).length,
    }
  }
  if (cacheKey) writeSolverCache(cacheKey, best)
  best.queryStats = {
    timing: {
      totalMs: Date.now() - tStart,
      indexMs: (indexQueryMeta && indexQueryMeta.ms) || 0,
      searchMs: (lastStats && lastStats.elapsed) || 0,
    },
    candidates: {
      raw: catalog.length,
      legal: pool.length,
    },
    search: {
      nodes: (lastStats && lastStats.nodes) || 0,
      pruned: (lastStats && lastStats.pruned) || 0,
      memoHits: (lastStats && lastStats.memoHits) || 0,
      memoMisses: (lastStats && lastStats.memoMisses) || 0,
    },
    results: {
      assembled: plans.length,
      unique: uniq.length,
      returned: plansOut.length,
    },
  }
  return best
}

function takeWithinCost(mustRows, fillerRows, cap, costLimit) {
  const out = []
  let spent = 0
  for (const row of [...mustRows, ...fillerRows]) {
    if (out.length >= cap) break
    if (out.some((item) => item.svt.id === row.svt.id)) continue
    const c = svtCostOf(row.svt, row.form)
    if (!remainingCostFeasible(spent, costLimit, c)) {
      if (mustRows.some((item) => item.svt.id === row.svt.id)) return { ok: false, spent, farmers: out }
      continue
    }
    out.push(row)
    spent += c
  }
  return { ok: true, farmers: out, spent }
}

function rowsBySvtId(rows) {
  const map = new Map()
  for (const row of rows || []) {
    if (!row || !row.svt) continue
    const id = row.svt.id
    if (!map.has(id)) map.set(id, [])
    map.get(id).push(row)
  }
  return map
}

function eachCartesianRows(groups, visit) {
  const acc = []
  function rec(i) {
    if (i >= groups.length) {
      visit(acc)
      return
    }
    const list = groups[i] || []
    if (!list.length) return
    for (const row of list) {
      acc.push(row)
      rec(i + 1)
      acc.pop()
    }
  }
  rec(0)
}

function eachFarmerMixes(mustRows, fillerRows, n, visit) {
  const mustMap = rowsBySvtId(mustRows)
  const mustIds = [...mustMap.keys()]
  if (mustIds.length > n) return
  const fillerMap = rowsBySvtId(fillerRows)
  for (const id of mustIds) fillerMap.delete(id)
  const fillerIds = [...fillerMap.keys()]
  const need = n - mustIds.length
  if (need < 0 || need > fillerIds.length) return

  const emit = (extraIds) => {
    const groups = [...mustIds.map((id) => mustMap.get(id)), ...extraIds.map((id) => fillerMap.get(id))]
    eachCartesianRows(groups, visit)
  }

  if (need === 0) {
    emit([])
    return
  }
  eachCombination(fillerIds, need, (pick) => emit(pick.slice()))
}

export function warmStartMix(mustRows, freeRows, ownCes, cap) {
  return takeWithinCost(mustRows, byCoverThenCost(freeRows, ownCes), cap, Infinity)
}

function applyRateMilliUb(value, milli) {
  if (!milli) return value
  return (value * (1000 + milli)) / 1000
}

function sharedSlotSeconds(forms, maxed, ces, asSupport, k) {
  const live = []
  for (let i = 0; i < forms.length; i++) {
    if (!maxed[i]) live.push(i)
  }
  const seconds = live.map(() => 0)
  if (!k || !ces || !ces.length || !live.length) return { live, seconds }
  const scored = []
  for (let c = 0; c < ces.length; c++) {
    const hits = forms.map((form, i) => (maxed[i] ? 0 : ceMilliOn(ces[c], form, asSupport)))
    let sum = 0
    for (let j = 0; j < live.length; j++) sum += hits[live[j]] || 0
    scored.push({ hits, sum })
  }
  scored.sort((a, b) => b.sum - a.sum)
  const take = Math.min(k, scored.length)
  for (let t = 0; t < take; t++) {
    const hits = scored[t].hits
    for (let j = 0; j < live.length; j++) seconds[j] += hits[live[j]] || 0
  }
  return { live, seconds }
}

export function createState15(farmers, account, bond15Aura = true) {
  const rows = farmers || []
  const own15Servants = rows.filter((row) => svtBond15(row.svt, account)).map((row) => row.svt && row.svt.id)
  const activeAura = bond15Aura !== false && own15Servants.length > 0
  const affectedOwnForms = {}
  for (const row of rows) {
    const id = row.svt && row.svt.id
    if (id == null) continue
    const self = own15Servants.includes(id)
    affectedOwnForms[id] = activeAura ? 250 * (own15Servants.length - (self ? 1 : 0)) : 0
  }
  return {
    own15Servants,
    activeAura,
    affectedOwnForms,
    supportExcluded: true,
  }
}

export function state15Milli(state15, svtId) {
  if (!state15 || !state15.activeAura) return 0
  return state15.affectedOwnForms[svtId] || 0
}

export function mixUpperBound({
  farmers,
  base,
  teapot = false,
  ownCes = [],
  supportCes = [],
  useSupport = true,
  grand = false,
  bond15Aura = true,
  account = null,
} = {}) {
  const live = (farmers || []).filter((row) => !svtMaxed(row.svt, account))
  if (!live.length) return 0
  const n = (farmers || []).length
  const ownSlots = n + (grand ? 1 : 0)
  const rows = farmers || []
  const maxed = rows.map((row) => svtMaxed(row.svt, account))
  const forms = rows.map((row) => row.form || { traitIds: (row.svt && row.svt.traitIds) || [] })
  const aura =
    bond15Aura === false ? 0 : 250 * rows.filter((row) => svtBond15(row.svt, account)).length
  const eventParty = rows.reduce((sum, row) => sum + (row.svt?.solverEventPartyMilli || 0), 0)
  const ownHits = (ownCes || []).map((ce) => forms.map((form, i) => (maxed[i] ? 0 : ceMilliOn(ce, form, false))))
  const supHits = useSupport
    ? (supportCes || []).map((ce) => forms.map((form, i) => (maxed[i] ? 0 : ceMilliOn(ce, form, true))))
    : []
  const supCount = useSupport ? (grand ? 2 : 1) : 0
  const flatUpper = fixedBonusUpperBound(ownCes,supportCes,ownSlots,supCount)
  const teapotMul = teapot ? 2 : 1
  const scored = []
  for (let i = 0; i < rows.length; i++) {
    if (maxed[i]) continue
    const ownBest = ownHits.map((hits) => hits[i] || 0).sort((a, b) => b - a).slice(0, ownSlots)
    const ownSum = ownBest.reduce((sum, milli) => sum + milli, 0)
    const supBest = supHits.map((hits) => hits[i] || 0).sort((a, b) => b - a).slice(0, supCount)
    const supSum = supBest.reduce((sum, milli) => sum + milli, 0)
    const selfAura = bond15Aura === false ? 0 : svtBond15(rows[i].svt, account) ? 250 : 0
    const second = ownSum + supSum + aura - selfAura + eventParty + (rows[i].svt?.solverEventSelfMilli || 0)
    const frontMilli = useSupport ? 240 : 200
    const backMilli = useSupport ? 40 : 0
    const front = applyRateMilli(applyRateMilli(base, frontMilli), second) + flatUpper
    const back = applyRateMilli(applyRateMilli(base, backMilli), second) + flatUpper
    scored.push({ front, back, gain: front - back })
  }
  scored.sort((a, b) => b.gain - a.gain)
  const frontSet = new Set(scored.slice(0, 3).map((_, i) => i))
  let total = 0
  for (let i = 0; i < scored.length; i++) {
    total += frontSet.has(i) ? scored[i].front : scored[i].back
  }
  const independentUb = total * teapotMul
  const ownShared = sharedSlotSeconds(forms, maxed, ownCes || [], false, ownSlots)
  const supShared = useSupport
    ? sharedSlotSeconds(forms, maxed, supportCes || [], true, supCount)
    : { live: ownShared.live, seconds: ownShared.live.map(() => 0) }
  const scoredShared = []
  for (let j = 0; j < ownShared.live.length; j++) {
    const i = ownShared.live[j]
    const selfAura = bond15Aura === false ? 0 : svtBond15(rows[i].svt, account) ? 250 : 0
    const second = ownShared.seconds[j] + (supShared.seconds[j] || 0) + aura - selfAura + eventParty + (rows[i].svt?.solverEventSelfMilli || 0)
    const frontMilli = useSupport ? 240 : 200
    const backMilli = useSupport ? 40 : 0
    const front = applyRateMilliUb(applyRateMilliUb(base, frontMilli), second) + flatUpper
    const back = applyRateMilliUb(applyRateMilliUb(base, backMilli), second) + flatUpper
    scoredShared.push({ front, back, gain: front - back })
  }
  scoredShared.sort((a, b) => b.gain - a.gain)
  let sharedTotal = 0
  for (let i = 0; i < scoredShared.length; i++) {
    sharedTotal += i < 3 ? scoredShared[i].front : scoredShared[i].back
  }
  const sharedUb = Math.ceil(sharedTotal) * teapotMul
  return Math.min(independentUb, sharedUb)
}

export function mixUpperBound0({ farmers, account = null } = {}) {
  // No equipment catalog is available to this zero-order relaxation.
  return (farmers || []).some(row => !svtMaxed(row.svt,account)) ? Infinity : 0
}

export function mixUpperBound2(opts = {}) {
  const remainingCost = opts.remainingCost
  const ownCes = (opts.ownCes || []).filter(
    (ce) => opts.grand || remainingCostFeasible(0, remainingCost, ceCostOf(ce)),
  )
  return mixUpperBound({ ...opts, ownCes })
}

function ceMilliOn(ce, form, asSupport, mlb = true) {
  const traits = (form && form.traitIds) || []
  const key = `${ce && ce.id}|${asSupport ? 1 : 0}|${mlb ? 1 : 0}|${traits.join(',')}`
  const cached = milliMemo.get(key)
  if (cached !== undefined) return cached
  let value = 0
  if (currentSolverIndex) {
    const indexed = milliFromIndex(currentSolverIndex, ce, form, asSupport, mlb)
    value = indexed != null ? indexed : ceMilliLive(ce, form, asSupport, mlb)
  } else {
    value = ceMilliLive(ce, form, asSupport, mlb)
  }
  milliMemo.set(key, value)
  return value
}

function eachSubset(arr, maxK, visit) {
  const pick = []
  function rec(start) {
    visit(pick)
    if (pick.length >= maxK) return
    for (let i = start; i < arr.length; i++) {
      pick.push(arr[i])
      rec(i + 1)
      pick.pop()
    }
  }
  rec(0)
}

function dedupeById(cands) {
  const best = new Map()
  for (const cand of cands) {
    const key = cand.ce && cand.ce.id
    if (key == null) continue
    const prev = best.get(key)
    if (!prev || cand.cost < prev.cost || (cand.cost === prev.cost && cand.ce.collectionNo < prev.ce.collectionNo)) {
      best.set(key, cand)
    }
  }
  return [...best.values()]
}

function hitSum(cand) {
  return (cand.hits || []).reduce((sum, milli) => sum + milli, 0)
}

function splitOwnCands(cands) {
  const uncond = []
  const cond = []
  for (const cand of cands || []) {
    const fn = mlbFunc(cand.ce)
    if (hasCondition(fn)) cond.push(cand)
    else uncond.push(cand)
  }
  uncond.sort(
    (a, b) => hitSum(b) - hitSum(a) || a.cost - b.cost || a.ce.collectionNo - b.ce.collectionNo,
  )
  cond.sort((a, b) => hitSum(b) - hitSum(a) || a.cost - b.cost || a.ce.collectionNo - b.ce.collectionNo)
  return { uncond: pruneDominatedCands(uncond), cond: pruneDominatedCands(cond) }
}

function makeCeCands(ces, forms, asSupport, maxed, account, mode, useDominance = true) {
  const out = []
  for (const ce of ces || []) {
    const mlb = asSupport ? ce.supportMlb !== false : mlbOf(ce, account, mode || 'free', false)
    const hits = forms.map((form, index) => (maxed && maxed[index] ? 0 : ceMilliOn(ce, form, asSupport, mlb)))
    const flats = forms.map((form, index) => (maxed?.[index] ? 0 : (pickCeSkill(ce, mlb)?.funcs || []).filter(fn => !fn.eventId && fn.target === 'ptFull' && !(asSupport && fn.applySupport === 0) && ceMatchesServant(fn, form.traitIds)).reduce((sum, fn) => sum + (Number(fn.add) || 0), 0)))
    if (useDominance && !hits.some((milli) => milli > 0) && !flats.some(Boolean)) continue
    out.push({ ce, hits, flats, cost: asSupport ? 0 : ceCostOf(ce) })
  }
  return asSupport ? dedupeById(out) : out
}

function eachGrandOwnSplits(ownPick, ownSlotCount, grand, visit) {
  if (!grand || !ownPick.length) {
    visit({ normal: ownPick, reward: null })
    return
  }
  if (ownPick.length <= 1) {
    visit({ normal: ownPick, reward: null })
    return
  }
  for (let i = 0; i < ownPick.length; i++) {
    const rest = ownPick.filter((_, index) => index !== i)
    if (rest.length > ownSlotCount) continue
    visit({ normal: rest, reward: ownPick[i] })
  }
}

function searchCeLoadouts({
  base,
  teapot,
  quest = null,
  bondBonuses = null,
  farmers,
  useSupport,
  ownCes,
  supportCes,
  grand,
  preferSvts,
  servants,
  ces,
  account = null,
  mode = 'free',
  bond15Aura = true,
  lockSvts = [],
  optimizeBy = 'total',
  frontIds = [],
  pinCes = [],
  spriteMode = 'bond_first',
  pinSprites = [],
  costLimit = null,
  slotPins = [],
  useDominance = true,
  onComputedCandidate = null,
  onCheckpointPlan = null,
  aiMode = 'auto', aiModel,
  grandPosition: grandPositionIn = 0,
}) {
  const grandPosition = sanitizeGrandPosition(grandPositionIn, useSupport)
  const formed = placeGrandFirst(
    farmers.map((row) => ({
      svt: row.svt,
      form: row.form || formForAnchor(row.svt, null, null, spriteMode, recOf(row.svt, account), mode, pinSprites),
    })),
    account,
    grand,
    grandPosition,
  )
  const slots0 = layoutSlots(formed, useSupport, grand, grandSvtIdOf(account, formed, grand), grandPosition)
  if (quest?.systemSupport) applySystemSupport(slots0.find(slot => slot.isSupport), quest.systemSupport)
  resolveSlotEventPassives(slots0, { quest, catalog: bondBonuses })
  const ownSlots = slots0.filter((slot) => slot.filled && !slot.isSupport)
  const eventMilli = ownSlots.map((slot) => Math.round((Number(slot.eventPassive) || 0) * 1000))
  const forms = ownSlots.map((slot) => ({ traitIds: slot.traitIds, svtId: slot.svtId }))
  const fronts = frontLayouts(formed, frontIds, slotPins)
  const state15 = createState15(formed, account, bond15Aura)
  const preferSet = new Set((preferSvts || []).map((svt) => svt.id))
  if (optimizeBy === 'prefer') {
    for (const svt of lockSvts || []) preferSet.add(svt.id)
  }
  const teapotMul = teapot ? 2 : 1
  const svtCost = formed.reduce((sum, row) => sum + svtCostOf(row.svt, row.form), 0)
  const maxed = formed.map((row) => svtMaxed(row.svt, account))
  const ownCands = makeCeCands(ownCes, forms, false, maxed, account, mode, useDominance)
  const supCands = useSupport ? makeCeCands(supportCes, forms, true, maxed, account, mode, useDominance) : []
  const ownCap = ownSlots.length + (grand && ownSlots.some((slot) => slot.isGrand) ? 1 : 0)
  if (!fronts.length) return []
  const best = new Map()
  let champRow = null
  const grandSvtId = grandSvtIdOf(account, formed, grand)
  const grandSeat = grand && grandSvtId ? pinnedGrandSeat(grandPosition, forms.length) : -1

  function consider(ownPick, sup, sup2) {
    if (sup && sup2) {
      const sumA = sup.hits.reduce((sum, milli) => sum + milli, 0)
      const sumB = sup2.hits.reduce((sum, milli) => sum + milli, 0)
      if (sumB > sumA) {
        const swap = sup
        sup = sup2
        sup2 = swap
      }
    }
    const flats = forms.map((_, i) => [...ownPick, sup, sup2].reduce((sum, cand) => sum + (cand?.flats?.[i] || 0), 0))
    const add = forms.map(() => 0)
    for (const cand of ownPick) {
      for (let i = 0; i < add.length; i++) {
        add[i] += (cand.hits && cand.hits[i]) || 0
      }
    }
    if (sup) {
      for (let i = 0; i < add.length; i++) {
        add[i] += (sup.hits && sup.hits[i]) || 0
      }
    }
    if (sup2) {
      for (let i = 0; i < add.length; i++) {
        add[i] += (sup2.hits && sup2.hits[i]) || 0
      }
    }
    eachGrandOwnSplits(ownPick, ownSlots.length, grand, (split) => {
      const ceCost = split.normal.reduce((sum, cand) => sum + cand.cost, 0)
      const costUsed = svtCost + ceCost
      if (Number.isInteger(costLimit) && costLimit >= 0 && costUsed > costLimit) return
      const pinFront = (frontIds || []).some((id) => Number(id) > 0) ||
        (slotPins || []).some((pin) => pin && (pin.svtId || pin.empty))
      let frontIdxList = fronts
      const supportInFront = Boolean(useSupport && questPartyRules(quest || {}).supportPosition <= 3)
      if (!pinFront && forms.length > 3) {
        frontIdxList = [
          bestFrontByGain({
            forms,
            add,
            state15,
            maxed,
            base,
            useSupport: supportInFront,
            grandSvtId,
            grandSeat,
            eventMilli,
          }),
        ]
      } else if (grandSeat >= 0) {
        frontIdxList = fronts.map((idx) => forceGrandFrontIdx(idx, forms, grandSvtId, grandSeat))
      }
      for (const frontIdx of frontIdxList) {
        const frontMilli = supportInFront ? 240 : 200
        const backMilli = supportInFront ? 40 : 0
        const afterFront = forms.map((_, i) => applyRateMilli(base, frontIdx.includes(i) ? frontMilli : backMilli))
        let total = 0
        let preferBond = 0
        for (let i = 0; i < forms.length; i++) {
          if (maxed[i]) continue
          const bond = (applyRateMilli(afterFront[i], add[i] + state15Milli(state15, forms[i].svtId) + (eventMilli[i] || 0)) + flats[i]) * teapotMul
          total += bond
          if (preferSet.has(forms[i].svtId)) preferBond += bond
        }
        const next = {
          total,
          preferBond,
          bond15Count: formed.filter((row) => svtBond15(row.svt, account)).length,
          costUsed,
          optimizeBy,
          ownNormal: split.normal.map((cand) => cand.ce),
          ownReward: split.reward ? split.reward.ce : null,
          support: sup ? sup.ce : null,
          supportReward: sup2 ? sup2.ce : null,
          frontIdx,
        }
        if (onComputedCandidate) onComputedCandidate({engine:'loadout-score',base,teapot,total,cost:costUsed,preferBond,
          // This is a CE ranking observation, before pinned-slot settlement.
          members:formed.map(r=>({id:r.svt.id,form:r.form?.key||'default'})), useSupport, grand, frontIdx,
          ownNormal:next.ownNormal.map(c=>({id:c.id,mlb:c.accountMlb!==false})),
          ownReward:next.ownReward?.id||0,support:next.support?.id||0,supportReward:next.supportReward?.id||0,
          curve:{terms:forms.map((form,i)=>({svtId:form.svtId,eligible:!maxed[i],
            front:1000+(frontIdx.includes(i)?frontMilli:backMilli),
            second:1000+add[i]+state15Milli(state15,form.svtId)+(eventMilli[i]||0),flat:flats[i]}))}})
        const prev = best.get(costUsed)
        if (!prev || betterTarget(next, prev)) best.set(costUsed, next)
        if (!champRow || betterTarget(next, champRow)) champRow = next
      }
    })
  }

  function considerOwn(ownPick) {
    if (!useSupport || !supCands.length) {
      consider(ownPick, null, null)
      return
    }
    if (grand) {
      const groups = groupCandsByEffect(supCands)
      eachPrefixCombos(groups, 2, (pick) => {
        if (!pick.length) return
        consider(ownPick, pick[0], pick[1] || null)
      })
      return
    }
    // Conditional support effects can favor different front rows; compare actual scores.
    for (const cand of supCands) consider(ownPick, cand, null)
  }

  const pinCeIds = [...new Set((pinCes || []).map((item) => Number(item && item.ceId)).filter((id) => id))]
  const required = []
  const requiredIds = new Set()
  for (const ceId of pinCeIds) {
    const existing = ownCands.find((cand) => cand.ce.id === ceId)
    if (existing) {
      required.push(existing)
      requiredIds.add(ceId)
      continue
    }
    const ce = (ownCes || []).find((item) => item.id === ceId)
    const catalogCe = ce || (ces || []).find((item) => item.id === ceId)
    if (!catalogCe) return []
    required.push({
      ce: catalogCe,
      hits: forms.map((form, index) => (maxed && maxed[index] ? 0 : ceMilliOn(catalogCe, form, false))),
      cost: ceCostOf(catalogCe),
    })
    requiredIds.add(ceId)
  }
  if (required.length > ownCap) return []
  const restPool = ownCands.filter((cand) => !requiredIds.has(cand.ce.id))
  const rest = useDominance ? pruneDominatedCands(restPool) : restPool
  const groups = groupCandsByEffect(rest)
  const requiredCost = required.reduce((sum, cand) => sum + (Number(cand.cost) || 0), 0)
  const auraMilli = forms.map((form, i) => state15Milli(state15, form.svtId) + (eventMilli[i] || 0))
  const add0 = forms.map(() => 0)
  for (const cand of required) {
    for (let i = 0; i < add0.length; i++) add0[i] += (cand.hits && cand.hits[i]) || 0
  }
  const supportInFront0 = false
  const frontMilli0 = supportInFront0 ? 240 : 200
  const backMilli0 = supportInFront0 ? 40 : 0
  let bestSupHits = forms.map(() => 0)
  if (useSupport && supCands.length) {
    const supCount = grand ? 2 : 1
    if (grand) {
      bestSupHits = forms.map((_, i) => {
        const vals = supCands.map((cand) => (cand.hits && cand.hits[i]) || 0).sort((a, b) => b - a)
        let sum = 0
        for (let k = 0; k < supCount && k < vals.length; k++) sum += vals[k]
        return sum
      })
    } else {
      bestSupHits = forms.map((_, i) => Math.max(0, ...supCands.map((cand) => cand.hits[i] || 0)))
    }
  }
  function leftoverUb(add, gi, left) {
    const flatUpper = fixedBonusUpperBound(ownCes,supportCes,ownCap,useSupport?(grand?2:1):0)
    const second = add.slice()
    // A coordinate-wise relaxation is admissible even when effect groups cross.
    const remaining = groups.slice(gi).flat()
    for (let i = 0; i < second.length; i++) {
      const rates = remaining.map((cand) => (cand.hits && cand.hits[i]) || 0).sort((a, b) => b - a)
      for (let k = 0; k < Math.min(Math.max(0, left), rates.length); k++) second[i] += rates[k]
    }
    const scored = []
    for (let i = 0; i < second.length; i++) {
      if (maxed[i]) continue
      const milli = second[i] + (bestSupHits[i] || 0) + (auraMilli[i] || 0)
      const front = applyRateMilliUb(applyRateMilliUb(base, frontMilli0), milli) + flatUpper
      const back = applyRateMilliUb(applyRateMilliUb(base, backMilli0), milli) + flatUpper
      scored.push({ front, back, gain: front - back })
    }
    scored.sort((a, b) => b.gain - a.gain)
    let total = 0
    for (let i = 0; i < scored.length; i++) total += i < 3 ? scored[i].front : scored[i].back
    return Math.ceil(total) * teapotMul
  }
  function recCe(gi, left, pick, add, spent, rewardUsed = false) {
    if (gi >= groups.length || left <= 0) {
      considerOwn(required.length ? required.concat(pick) : pick.slice())
      return
    }
    if (champRow && optimizeBy !== 'prefer' && leftoverUb(add, gi, left) < champRow.total) {
      considerOwn(required.length ? required.concat(pick) : pick.slice())
      return
    }
    const items = uniqueCeCands(groups[gi] || [])
    if (items.length === 1) {
      const cand = items[0]
      const addCost = Number(cand.cost) || 0
      const nextAdd = add.map((value, i) => value + ((cand.hits && cand.hits[i]) || 0))
      if (remainingCostFeasible(spent, costLimit, addCost)) {
        pick.push(cand)
        recCe(gi + 1, left - 1, pick, nextAdd, spent + addCost, rewardUsed)
        pick.pop()
      } else if (grand && !rewardUsed) {
        pick.push(cand)
        recCe(gi + 1, left - 1, pick, nextAdd, spent, true)
        pick.pop()
      }
      recCe(gi + 1, left, pick, add, spent, rewardUsed)
      return
    }
    const hi = Math.min(Math.max(0, left), items.length)
    const sameCost = items.length <= 1 || items.every((cand) => cand.cost === items[0].cost)
    for (let k = hi; k >= 1; k--) {
      if (sameCost) {
        const combo = items.slice(0, k)
        const addCost = combo.reduce((sum, cand) => sum + (Number(cand.cost) || 0), 0)
        const nextAdd = add.map((value, i) => value + combo.reduce((sum, cand) => sum + ((cand.hits && cand.hits[i]) || 0), 0))
        if (remainingCostFeasible(spent, costLimit, addCost)) {
          recCe(gi + 1, left - k, pick.concat(combo), nextAdd, spent + addCost, rewardUsed)
        } else if (grand && !rewardUsed) {
          const seenFree = new Set()
          for (const reward of combo) {
            const free = Number(reward.cost) || 0
            if (seenFree.has(free)) continue
            seenFree.add(free)
            recCe(gi + 1, left - k, pick.concat(combo), nextAdd, spent + addCost - free, true)
          }
        }
        continue
      }
      eachCombination(items, k, (combo) => {
        const addCost = combo.reduce((sum, cand) => sum + (Number(cand.cost) || 0), 0)
        const nextAdd = add.map((value, i) => value + combo.reduce((sum, cand) => sum + ((cand.hits && cand.hits[i]) || 0), 0))
        if (remainingCostFeasible(spent, costLimit, addCost)) {
          recCe(gi + 1, left - k, pick.concat(combo), nextAdd, spent + addCost, rewardUsed)
        } else if (grand && !rewardUsed) {
          const seenFree = new Set()
          for (const reward of combo) {
            const free = Number(reward.cost) || 0
            if (seenFree.has(free)) continue
            seenFree.add(free)
            recCe(gi + 1, left - k, pick.concat(combo), nextAdd, spent + addCost - free, true)
          }
        }
      })
    }
    recCe(gi + 1, left, pick, add, spent, rewardUsed)
  }
  recCe(0, ownCap - required.length, [], add0, svtCost + requiredCost)

  return [...best.values()]
}

function buildPlan({
  base,
  teapot,
  servants,
  ces,
  account,
  mode,
  useSupport,
  pool,
  ownCes,
  supportCes,
  preferSvts,
  lockSvts,
  questType = 'normal',
  questClass = '',
  costLimit = 113,
  filter = null,
  bond15Aura = true,
  optimizeBy = 'total',
  priorities = [],
  frontIds = [],
  pinCes = [],
  spriteMode = 'bond_first',
  pinSprites = [],
  game = null,
  slotPins = [],
  useMemo = true,
  useUb = true,
  useCompression = true,
  useDominance = true,
  onSolverProgress = null,
  onComputedCandidate = null,
  onCheckpointPlan = null,
  aiMode = 'auto', aiModel, querySession,
  grandPosition: grandPositionIn = 0,
  quest = null,
  bondBonuses = null,
  seedPlans = [],
  requiredOwnCount = 0,
}) {
  const cap = (useSupport ? 5 : 6) - (slotPins || []).filter(pin => pin.empty && !pin.reserved).length
  const grand = questType === 'grand'
  const grandPosition = sanitizeGrandPosition(grandPositionIn, useSupport)
  const mustSvts = [
    ...preferSvts,
    ...lockSvts.filter((svt) => !preferSvts.some((item) => item.id === svt.id)),
  ]
  const exclude = new Set(mustSvts.map((svt) => svt.id))
  if (exclude.size > cap) return { ok: false, error: '锁定超出编队上限' }
  const minN = Math.max(mustSvts.length, requiredOwnCount)
  if (minN > cap) return { ok: false, error: '关卡要求的己方人数超过当前编成容量' }
  const startN = minN === 0 ? 1 : minN
  const foundByAssist = new Map()
  let lastError = '没有可拿羁绊的从者'
  const seenMix = new Set()
  const bondAcc = mode === 'account' ? account : null
  const freeRows = expandFormRows(
    pool.filter((svt) => !exclude.has(svt.id)),
    filter,
    spriteMode,
    bondAcc,
    mode,
    pinSprites,
  )
  const loadoutCache = new Map()
  const catalogMaps = {
    servants: new Map(servants.map((svt) => [svt.id, svt])),
    ces: new Map(ces.map((ce) => [ce.id, ce])),
  }
  const searchState = createSearchState({ cap, minN, costLimit })
  const hasEventBonus = servants.some((svt) => svt.solverEventSelfMilli || svt.solverEventPartyMilli)
  let lastCheckpointPlan=null
  let learnedSearch=null
  function pingProgress() {
    if (!onSolverProgress && !onCheckpointPlan) return
    const now = Date.now()
    if (now - searchState.lastPing < 200) return
    searchState.lastPing = now
    onSolverProgress?.(searchProgress(searchState))
    if(searchState.bestPlan&&lastCheckpointPlan!==searchState.bestPlan){
      lastCheckpointPlan=searchState.bestPlan;onCheckpointPlan?.(lastCheckpointPlan)
    }
  }
  function cachedLoadouts(farmers) {
    const formKey = formStateKey(
      farmers.map((row) => ({
        svtId: row.svt.id,
        traitIds: (row.form && row.form.traitIds) || row.svt.traitIds || [],
        cost: svtCostOf(row.svt, row.form),
      })),
      farmers.map((row) => svtMaxed(row.svt, bondAcc)),
      farmers.map((row) => svtBond15(row.svt, bondAcc)),
    )
    const memoKey = loadoutMemoKey({
      formKey,
      useSupport,
      grand,
      bond15Aura,
      optimizeBy,
      pinCeIds: (pinCes || []).map((item) => Number(item && item.ceId) || 0),
      ownCap: farmers.length + (grand ? 1 : 0),
      costLimit,
      frontIds,
      slotPins,
      grandPosition,
    })
    if (useMemo) {
      const hit = loadoutCache.get(memoKey)
      if (hit) {
        searchState.memoHits += 1
        return hit
      }
      searchState.memoMisses += 1
    }
    const loadouts = searchCeLoadouts({
      quest,
      bondBonuses,
      base,
      teapot,
      farmers,
      useSupport,
      ownCes,
      supportCes,
      grand,
      preferSvts,
      servants,
      ces,
      account: bondAcc,
      mode,
      bond15Aura,
      lockSvts,
      optimizeBy,
      frontIds,
      pinCes,
      spriteMode,
      pinSprites,
      costLimit,
      slotPins,
      useDominance,
      onComputedCandidate,
      grandPosition,
    })
    if (useMemo) loadoutCache.set(memoKey, loadouts)
    return loadouts
  }
  function keepFound(plan) {
    if (!plan || !plan.ok) return
    if (Number.isInteger(costLimit) && costLimit >= 0 && plan.costUsed > costLimit) return
    const key = planAssistKey(plan)
    const prev = foundByAssist.get(key)
    if (!prev || comparePlans(plan, prev) < 0) foundByAssist.set(key, plan)
  }
  const bestExactAtN = new Map()
  function noteExact(plan, n) {
    if (!plan || !plan.ok) return
    const prev = bestExactAtN.get(n)
    const costUsed = plan.costUsed || 0
    if (!prev || plan.total > prev.total || (plan.total === prev.total && costUsed < prev.costUsed)) {
      bestExactAtN.set(n, { total: plan.total, costUsed })
    }
  }
  for (const seed of seedPlans) {
    if (!seed?.ok || Boolean(seed.useSupport) !== useSupport) continue
    if (Number.isInteger(costLimit) && costLimit >= 0 && seed.costUsed > costLimit) continue
    if (seed.slots.filter(slot => slot.filled && !slot.isSupport).length < minN) continue
    keepFound(seed)
    noteExact(seed, seed.slots.filter(slot => slot.filled && !slot.isSupport).length)
    noteBestPlan(searchState, seed, comparePlans)
    searchState.seeded += 1
  }
  function skipMixByUb(farmers) {
    if (!useUb) return false
    if (optimizeBy === 'prefer') return false
    const svtCost = farmers.reduce((sum, row) => sum + svtCostOf(row.svt, row.form), 0)
    const same = bestExactAtN.get(farmers.length)
    let champTotal = null
    if (same && svtCost >= same.costUsed) champTotal = same.total
    if (champTotal == null) return false
    if (!hasEventBonus) {
      const ub0 = mixUpperBound0({ farmers, base, teapot, account: bondAcc })
      if (ub0 < champTotal) return true
    }
    const ub1 = mixUpperBound({
      farmers,
      base,
      teapot,
      ownCes,
      supportCes,
      useSupport,
      grand,
      bond15Aura,
      account: bondAcc,
    })
    if (ub1 < champTotal) return true
    if (!Number.isInteger(costLimit) || costLimit < 0) return false
    const remain = Math.max(0, costLimit - svtCost)
    const ub2 = mixUpperBound2({
      farmers,
      base,
      teapot,
      ownCes,
      supportCes,
      useSupport,
      grand,
      bond15Aura,
      account: bondAcc,
      remainingCost: remain,
    })
    return ub2 < champTotal
  }
  function evaluateFarmers(farmers) {
    if (!farmers || farmers.length < Math.max(1, minN)) return
    if (!remainingCostFeasible(farmers.reduce((sum, row) => sum + svtCostOf(row.svt, row.form), 0), costLimit, 0)) return
    const mixKey = farmers.map((row) => `${row.svt.id}:${(row.form && row.form.key) || 'd'}`).join(',')
    if (seenMix.has(mixKey)) return
    seenMix.add(mixKey)
    if (bondAcc && !farmers.some((row) => !svtMaxed(row.svt, bondAcc))) return
    if (skipMixByUb(farmers)) return
    let feasible=0
    for (const loadout of cachedLoadouts(farmers)) {
      const plan = assemblePlan({
        base,
        teapot,
        servants,
        ces,
        account,
        mode,
        useSupport,
        farmers,
        loadout,
        preferSvts,
        questType,
        questClass,
        costLimit,
        grand,
        bond15Aura,
        lockSvts,
        optimizeBy,
        priorities,
        pinCes,
        spriteMode,
        pinSprites,
        game,
        slotPins,
        grandPosition,
        quest,
        bondBonuses,
        catalogMaps,
      })
      retainSettledCandidate(plan,{base,teapot,bond15Aura,onComputedCandidate})
      keepFound(plan)
      if (!plan?.ok || Number.isInteger(costLimit) && costLimit >= 0 && plan.costUsed > costLimit) continue
      feasible++
      noteExact(plan, farmers.length)
      noteBestPlan(searchState, plan, comparePlans)
    }
    return feasible
  }
  {
    const seedMust = mustSvts.map((svt) => ({
      svt,
      form: formForAnchor(svt, null, filter, spriteMode, recOf(svt, bondAcc), mode, pinSprites),
    }))
    const seed = warmStartMix(seedMust, freeRows, ownCes, cap)
    if (seed.ok && seed.farmers.length >= Math.max(1, minN)) {
      evaluateFarmers(orderFarmers(seedMust, [], seed.farmers, bondAcc))
    }
    const greedy = seedMust.slice()
    const greedyUsed = new Set(greedy.map((row) => row && row.svt && row.svt.id))
    const greedyPool = uniqueBestRows(freeRows, ownCes, bondAcc)
    while (greedy.length < cap) {
      let best = null
      let bestUb = -1
      for (const row of greedyPool) {
        const id = row && row.svt && row.svt.id
        if (id == null || greedyUsed.has(id)) continue
        const ub = mixUpperBound({
          farmers: greedy.concat([row]),
          base,
          teapot,
          ownCes,
          supportCes,
          useSupport,
          grand,
          bond15Aura,
          account: bondAcc,
        quest,
        bondBonuses,
      })
        if (ub > bestUb) {
          bestUb = ub
          best = row
        }
      }
      if (!best) break
      greedy.push(best)
      greedyUsed.add(best.svt.id)
    }
    if (greedy.length >= Math.max(1, minN)) {
      evaluateFarmers(orderFarmers(seedMust, [], greedy, bondAcc))
    }
  }
  function walkMixes(mustRows, fillerRows, requireHitIds) {
    const mustMap = rowsBySvtId(mustRows)
    const mustIds = [...mustMap.keys()]
    if (mustIds.length > cap) return
    const fillerMap = rowsBySvtId(fillerRows)
    for (const id of mustIds) fillerMap.delete(id)
    const ubOpts = {
      base,
      teapot,
      ownCes,
      supportCes,
      useSupport,
      grand,
      bond15Aura,
      milliOn: (ce, form, asSupport) => ceMilliOn(ce, form, asSupport),
      isMaxed: (row) => svtMaxed(row.svt, bondAcc),
      isBond15: (row) => svtBond15(row.svt, bondAcc),
    }
    const fillerFlat = []
    for (const rows of fillerMap.values()) fillerFlat.push(...rows)
    let fillerGroups = (
      useCompression ? clusterRowsByEffectCost(fillerFlat, ownCes, bondAcc, cap, priorities) : [...fillerMap.values()]
    ).sort((a, b) => {
      const scoreOf = (group) =>
        Math.max(
          0,
          ...(group || []).map((row) => partyBranchUpperBound({ selected: [row], leftover: [], need: 0, ...ubOpts })),
        )
      return scoreOf(b) - scoreOf(a)
    })
    const featuresOf = row => searchFeatures({
      rates:[...ownCes.map(ce=>ceMilliOn(ce,row.form,false,mlbOf(ce,bondAcc,mode,false))),
        ...(useSupport?supportCes.map(ce=>ceMilliOn(ce,row.form,true,true)):[])],
      cost:svtCostOf(row.svt,row.form),live:Number(!svtMaxed(row.svt,bondAcc)),
      self:row.svt.solverEventSelfMilli||0,
      party:(row.svt.solverEventPartyMilli||0)+(bond15Aura&&svtBond15(row.svt,bondAcc)?250:0),
      base,budget:costLimit,cap,preferred:mustIds.includes(row.svt.id)})
    learnedSearch=createLearnedSearch({mode:aiMode,model:aiModel,size:fillerGroups.length,minimum:6,querySession,
      queryContext:{costLimit,minimumOwn:minN,requiredIds:mustIds,layouts:useSupport?[6,3]:[0],identitiesCount:fillerMap.size+mustMap.size},
      servantFeatures:aiMode==='off'?[]:fillerGroups.flatMap(group=>group.map(featuresOf))})
    if(learnedSearch.stats.enabled) {
      const scores=new Map()
      for(const group of fillerGroups)scores.set(group,Math.max(...group.map(row=>learnedSearch.score('servant',featuresOf(row)))))
      fillerGroups.sort((a,b)=>scores.get(b)-scores.get(a))
    }
    // Suffix sets are built AFTER reordering; every original identity and form
    // remains reachable, and the existing 2.0.0 upper bound remains unchanged.
    const mustSet = new Set(mustIds)
    let leftoverFrom = []
    function rebuildLeftoverFrom() {
      leftoverFrom = new Array(fillerGroups.length + 1)
      leftoverFrom[fillerGroups.length] = []
      for (let i = fillerGroups.length - 1; i >= 0; i--) {
        leftoverFrom[i] = (fillerGroups[i] || []).concat(leftoverFrom[i + 1])
      }
    }
    function emit(selected) {
      if (!selected.length || selected.length < minN || selected.length < startN) return
      if (requireHitIds && requireHitIds.size && selected.length > mustIds.length) {
        const extraHit = selected.some((row) => !mustSet.has(row.svt.id) && requireHitIds.has(row.svt.id))
        if (!extraHit) return
      }
      evaluateFarmers(orderFarmers(selected, [], [], bondAcc))
    }
    function dfs(selected, spent, gi, startInGroup, slotsLeft) {
      searchState.nodes += 1
      pingProgress()
      emit(selected)
      if (slotsLeft <= 0 || gi >= fillerGroups.length) return
      if (useUb && searchState.bestPlan && optimizeBy !== 'prefer') {
        const leftoverRows = leftoverFrom[gi] || []
        const ub = partyBranchUpperBound({
          selected,
          leftover: leftoverRows,
          need: slotsLeft,
          ...ubOpts,
        })
        if (ub < (searchState.bestPlan.total || 0)) {
          searchState.pruned += 1
          if (!selected.length && slotsLeft > 1) {
            dfs(selected, spent, gi, 0, 1)
            return
          }
          if (selected.length) return
        }
      }
      const group = fillerGroups[gi] || []
      const used = new Set(selected.map((row) => row.svt.id))
      for (let i = startInGroup; i < group.length; i++) {
        const row = group[i]
        if (!row || used.has(row.svt.id)) continue
        const cost = svtCostOf(row.svt, row.form)
        if (!remainingCostFeasible(spent, costLimit, cost)) continue
        selected.push(row)
        dfs(selected, spent + cost, gi, i + 1, slotsLeft - 1)
        selected.pop()
      }
      dfs(selected, spent, gi + 1, 0, slotsLeft)
    }
    rebuildLeftoverFrom()
    eachCartesianRows(
      mustIds.map((id) => mustMap.get(id)),
      (mustPick) => {
        const spent = mustPick.reduce((sum, row) => sum + svtCostOf(row.svt, row.form), 0)
        if (!remainingCostFeasible(spent, costLimit, 0)) return
        if(learnedSearch.stats.enabled) {
          const began=performance.now(),selected=mustPick.slice(),used=new Set(mustIds)
          let seedCost=spent
          for(const group of fillerGroups)for(const row of group) {
            if(selected.length>=cap||used.has(row.svt.id))continue
            const cost=svtCostOf(row.svt,row.form)
            if(!remainingCostFeasible(seedCost,costLimit,cost))continue
            selected.push(row);used.add(row.svt.id);seedCost+=cost
          }
          if(!requireHitIds?.size||selected.some(row=>!mustSet.has(row.svt.id)&&requireHitIds.has(row.svt.id))) {
            learnedSearch.stats.seedAttempts++
            if(evaluateFarmers(orderFarmers(selected,[],[],bondAcc))>0)learnedSearch.stats.seedFeasible++
          }
          learnedSearch.stats.seedBestScore=searchState.bestPlan?.total??null
          learnedSearch.stats.seedMs+=performance.now()-began
        }
        dfs(mustPick.slice(), spent, 0, 0, cap - mustPick.length)
      },
    )
  }
  const mustRows = expandFormRows(mustSvts, filter, spriteMode, bondAcc, mode, pinSprites)
  let allRows = useCompression
    ? compressEquivalentRows(uniqueBestRows(freeRows, ownCes, bondAcc), ownCes, Infinity, bondAcc)
    : uniqueBestRows(freeRows, ownCes, bondAcc)
  if (useCompression && mode === 'free' && !grand && !Number.isInteger(costLimit) &&
      !mustSvts.length && !slotPins.length && !pinCes.length && !pinSprites.length &&
      !(priorities || []).some(rule => rule && rule.enabled !== false) &&
      [...ownCes, ...supportCes].every(ce => mlbFunc(ce)?.target === 'ptFull')) {
    allRows = reduceUnconstrainedRows(allRows, ownCes, useSupport ? supportCes : [], cap)
  }
  walkMixes(mustRows, allRows, null)
  const plans = uniquePlans([...foundByAssist.values()])
  if (!plans.length) return { ok: false, error: Number.isInteger(costLimit) && costLimit >= 0
    ? 'COST 限制下没有可行队伍' : lastError, solverStats: {...searchProgress(searchState),ai:learnedSearch?.stats} }
  plans.sort(comparePlans)
  annotateInterchange(plans, freeRows, ownCes, useSupport ? supportCes : [], bondAcc)
  return { ok: true, error: '', plans, solverStats: {...searchProgress(searchState),ai:learnedSearch?.stats} }
}

function attachSlotCombat(slot, svt, game) {
  const skillsFromSvt = Array.isArray(svt && svt.skills) ? svt.skills : []
  const skillsFromGame = ((game && game.skills) || []).filter((skill) => skill && skill.svtId === (svt && svt.id))
  const np = ((game && game.noblePhantasms) || []).find((item) => item && item.svtId === (svt && svt.id))
  slot.atk = Number((svt && (svt.atk || svt.atkMax)) || 0) || 0
  slot.hp = Number((svt && (svt.hp || svt.hpMax)) || 0) || 0
  slot.np = Number((svt && svt.np) || 0) || 0
  slot.npMultiplier = Number((svt && svt.npMultiplier) || (np && np.npMultiplier) || 0) || 0
  slot.npGain = Number((svt && svt.npGain) || (np && np.npGain) || 0) || 0
  slot.skills = skillsFromSvt.length ? skillsFromSvt : skillsFromGame
}

export function assemblePlan({
  base,
  teapot,
  servants,
  ces,
  account,
  mode,
  useSupport,
  farmers,
  loadout,
  preferSvts,
  questType,
  questClass,
  costLimit,
  grand,
  bond15Aura = true,
  lockSvts = [],
  optimizeBy = 'total',
  priorities = [],
  pinCes = [],
  spriteMode = 'bond_first',
  pinSprites = [],
  game = null,
  slotPins = [],
  grandPosition: grandPositionIn = 0,
  quest = null,
  bondBonuses = null,
  catalogMaps = null,
}) {
  const grandPosition = sanitizeGrandPosition(grandPositionIn, useSupport)
  const formed = placeGrandFirst(
    farmers.map((row) => ({
      svt: row.svt,
      form: row.form || formForAnchor(row.svt, null, null, spriteMode, recOf(row.svt, mode === 'account' ? account : null), mode, pinSprites),
    })),
    account,
    grand,
    grandPosition,
  )
  const grandSvtId = grandSvtIdOf(account, formed, grand)
  const supportPosition = questPartyRules(quest || {}).supportPosition
  const seated = seatOwnFarmers(formed, useSupport, loadout && loadout.frontIdx, slotPins, grandSvtId, grandPosition, supportPosition)
  const slots = layoutSeatedSlots(seated, useSupport, grand, grandSvtId, grandPosition, supportPosition)
  if (slotPins.some(pin => pin.empty && !pin.reserved && slots[pin.position - 1]?.filled)) return null
  if (slots.filter(slot => slot.filled && !slot.isSupport).length !== farmers.length) return null
  const own = slots.filter((slot) => slot.filled && !slot.isSupport)
  for (const slot of own) {
    const row = formed.find((item) => item.svt.id === slot.svtId)
    if (!row) continue
    const rec = mode === 'account' ? recOf(row.svt, account) : null
    slot.bondLv = rec ? Number(rec.bondLv) || 0 : 0
    slot.bondCap = rec ? resolvedBondCap(rec, row.svt.id) : defaultBondCap(row.svt.id)
    slot.bond15 = rec ? svtBond15(row.svt, account) : false
    slot.bondMaxed = rec ? svtMaxed(row.svt, account) : false
    slot.spriteReason = spriteReasonOf(row.svt, row.form, ces, pinSprites, spriteMode)
    attachSlotCombat(slot, row.svt, game)
  }
  const picked = (loadout && loadout.ownNormal) || []
  const seenOwnCe = new Set()
  picked.forEach((ce, index) => {
    if (!own[index] || !ce) return
    if (seenOwnCe.has(ce)) return
    seenOwnCe.add(ce)
    applyCe(own[index], ce, mlbOf(ce, account, mode, false))
  })
  for (const pin of pinCes || []) {
    const svtId = Number(pin && pin.svtId) || 0
    const ceId = Number(pin && pin.ceId) || 0
    if (!svtId || !ceId) continue
    const target = own.find((slot) => slot.svtId === svtId)
    if (!target) continue
    if (target.ceId === ceId) continue
    const source = own.find((slot) => slot.ceId === ceId)
    const ce = (ces || []).find((item) => item.id === ceId) || picked.find((item) => item.id === ceId)
    if (source) {
      const tmpId = target.ceId
      const tmpMlb = target.ceMlb
      target.ceId = source.ceId
      target.ceMlb = source.ceMlb
      source.ceId = tmpId
      source.ceMlb = tmpMlb
    } else if (ce) {
      applyCe(target, ce, mlbOf(ce, account, mode, false))
    }
  }
  if (loadout && loadout.ownReward) {
    const grandOwn = slots.find((slot) => slot.isGrand && slot.filled && !slot.isSupport)
    if (grandOwn) {
      grandOwn.ceRewardId = loadout.ownReward.id
      grandOwn.ceRewardMlb = mlbOf(loadout.ownReward, account, mode, false)
      seenOwnCe.add(loadout.ownReward)
    }
  }
  const supportSlot = slots.find((slot) => slot.isSupport)
  if (supportSlot && loadout && loadout.support) applyCe(supportSlot, loadout.support, true)
  if (supportSlot && loadout && loadout.supportReward) supportSlot.ceRewardId = loadout.supportReward.id
  if (supportSlot) {
    supportSlot.supportKind = quest?.systemSupport ? 'system' : 'friend'
    supportSlot.label = quest?.systemSupport?.name || '助战'
    if (quest?.systemSupport) applySystemSupport(supportSlot, quest.systemSupport)
  }
  for (const pin of slotPins || []) {
    const slot = slots[pin.position - 1]
    if (!slot) continue
    if (pin.ceBondId) slot.ceBondId = pin.ceBondId
    if (pin.ceRewardId) slot.ceRewardId = pin.ceRewardId
  }
  applyCraftEssences(slots, ces, catalogMaps?.ces)
  resolveSlotEventPassives(slots, { quest, catalog: bondBonuses })
  const output = calcParty(base, teapot, slots, { bond15Aura })
  const preferSet = new Set((preferSvts || []).map((svt) => svt.id))
  const lockSet = new Set((lockSvts || []).map((svt) => svt.id))
  let total = 0
  let preferBond = 0
  let lockBond = 0
  let bond15Count = 0
  for (const slot of slots) {
    if (slot.bond15 && slot.filled && !slot.isSupport) bond15Count += 1
    const result = output.results.find((item) => item.position === slot.position)
    if (result && result.eligible) {
      total += result.final
      if (preferSet.has(slot.svtId)) preferBond += result.final
      if (lockSet.has(slot.svtId)) lockBond += result.final
    }
  }
  const support = slots.find((slot) => slot.isSupport && slot.filled)
  const preferFront = slots.filter((slot) => preferSet.has(slot.svtId) && slot.position <= 3).map((slot) => slot.label)
  const preferBack = slots
    .filter((slot) => preferSet.has(slot.svtId) && slot.position > 3 && !slot.isSupport)
    .map((slot) => slot.label)
  const costUsed = partyCostOf(slots, servants, ces, catalogMaps)
  const empty = slots.filter((slot) => !slot.filled).length
  const ownCount = slots.filter((slot) => slot.filled && !slot.isSupport).length
  const mashHolder = slots.some((slot) => {
    if (!slot.filled || slot.isSupport || !slot.bond15 || !slot.bondMaxed) return false
    const svt = (servants || []).find((item) => item.id === slot.svtId)
    if (!svt || svt.collectionNo !== 1) return false
    const form = (svt.forms || []).find((item) => item.key === slot.svtArtKey)
    return svtCostOf(svt, form) === 0
  })
  const spriteNotes = slots
    .filter((slot) => slot.spriteReason)
    .map((slot) => `${slot.label}：${slot.spriteReason}`)
  const summary = [
    optimizeBy === 'prefer'
      ? '一键推荐：主练羁绊最高，再全队总羁绊。锁定从者必须上场。'
      : preferSvts.length
        ? '一键推荐：总羁绊最高，再练度羁绊。锁定从者必须上场。'
        : '一键推荐：按总羁绊从高到低列出帕累托方案。',
    grand
      ? `冠位战 · ${classLabel(questClass) || questClass}。${questClass === 'extra1' || questClass === 'extra2' ? 'Extra 冠位栏己方只上 1 骑。' : ''}冠位 3 礼装位可叠 8 张。羁绊礼装为该从者10绊礼装，通关羁绊不加。${grandCeLine(slots, ces)}`
      : questClass
        ? `职阶限制 ${classLabel(questClass)}。`
        : '普通编队。',
    `上场 ${ownCount} 人。COST ${costUsed}。`,
    empty ? `空槽 ${empty}。` : '',
    mashHolder ? '玛修 15绊 0 COST 占位：给队友光环并带礼装，本人无羁绊。' : '',
    useSupport
      ? grand
        ? `助战冠位后排不上从者，普通+报酬礼装光环给己方，只算己方羁绊，前排己方 +20%。`
        : `助战固定后排不上从者，只给${support && support.ceId ? ceNameOf(ces, support.ceId) : '助战礼装'}（按助战倍率给己方），只算己方最多 5 人羁绊，前排己方 +20%。`
      : '不开助战，先填前排再填后排。',
    preferFront.length ? `练度从者前排：${preferFront.join('、')}。` : '',
    preferBack.length ? `练度超出前排，后排：${preferBack.join('、')}。` : '',
    '条件礼装按上场队伍结算：20% 命中过半时优先于午餐 10%。',
    '己方与助战的同名礼装各记一笔，分开展示和加算。',
    '礼装按 ID 去重，同倍率不同卡可叠；助战按该队命中加总现算。',
    '填人按特质覆盖率/COST，优先能叠多张 20% 的从者。',
    '礼装可不上；填写 COST 时只在范围内取羁绊最高。',
    '前排三人按总羁绊枚举。',
    bond15Aura === false ? '15绊光环已关。' : '',
    spriteMode === 'strict_order' ? '形象按严格顺序：3破 > 灵衣 > 1破 > 初始。' : '形象羁绊优先。',
    spriteNotes.length ? `形象：${spriteNotes.join('；')}。` : '',
    (priorities || []).some((rule) => rule && rule.enabled !== false) ? '羁绊相同再用从者优先级决胜。' : '',
    '每个灵基/灵衣是一套独立特性；编队按特性进组，礼装按已上场形态的特质结算。同一从者不同形态会作为不同方案竞争。',
    preferSvts.length ? `练度羁绊 ${preferBond}，总羁绊 ${total}。` : `总羁绊 ${total}。`,
  ]
    .filter(Boolean)
    .join('')
  const teamSvts = slots.filter((slot) => slot.filled && !slot.isSupport).map((slot) => {
    const svt = (servants || []).find((item) => item.id === slot.svtId) || { id: slot.svtId }
    return {
      ...svt,
      rarity: slot.rarity != null ? slot.rarity : svt.rarity,
      attribute: slot.attribute || svt.attribute,
      traitIds: slot.traitIds && slot.traitIds.length ? slot.traitIds : svt.traitIds,
      bondLevel: slot.bondLv,
      bondCap: slot.bondCap,
    }
  })
  return {
    ok: true,
    error: '',
    slots,
    summary,
    total,
    preferBond,
    lockBond,
    optimizeBy,
    priorityScore: priorityScore(teamSvts, priorities),
    bond15Count,
    output,
    useSupport,
    costUsed,
    costLimit,
    questType,
    questClass,
  }
}

// Compile the current domain once, then settle only physical library batches.
// No search, candidate journal or arbitrary COST ceiling is involved here.
export function createReuseEvaluator(opts) {
  if(needsExtendedPartyRules(opts.quest||{}))return ()=>[]
  const domains=[]
  const prepared=recommendTeam({...opts,reuseOnly:false,prepareReuseEvaluator:false,scoreTeamPrepareOnly:true,
    onScoreTeamDomain:d=>domains.push(d),skipResultCache:true,onComputedCandidate:null,onSolverProgress:null})
  return prepared.ok?plans=>domains.flatMap(d=>evaluateReuseDomain(d,plans)):()=>[]
}

// Full-score search retains all highest-score equivalence families. Pools
// preserve identities/forms, CE stock and allowed seat permutations without
// physically enumerating every variant. No top-N or COST dominance is used.
export function createScoreTeamSearch(opts={}) {
  const domains=[]
  const prepared=recommendTeam({...opts,scoreTeamPrepareOnly:true,onScoreTeamDomain:d=>domains.push(d),
    skipResultCache:true,skipSolutionLookup:true})
  const state={bestScore:-Infinity,collectSettled:opts.retainAllSettled===true,complete:false,maximumProven:false,phase:'optimizing',recoveries:0,useBounds:opts.scoreTeamAudit?.bounds!==false,compact:opts.scoreTeamAudit?.compact!==false,
    stats:{nodes:0,evaluated:0,scorePruned:0,budgetPruned:0,constraintPruned:0,incidental:0},ai:null}
  let initial=null
  const seeds=[]
  if(prepared.ok)for(const d of domains){
    const seed=d.seed()
    if(seed?.plan?.ok){
      d.annotatePlans([seed.plan])
      const score=d.optimizeBy==='prefer'?seed.plan.preferBond:seed.plan.total
      if(state.collectSettled)seeds.push({domain:domains.indexOf(d),score,packed:{slots:packedTeamOf(seed.plan),cost:seed.plan.costUsed}})
      if(score>state.bestScore){state.bestScore=score;initial={...seed.plan,summary:'AI 提供的可行起点；最高分及全部同分队伍仍在搜索。'}}
      if(seed.ai)state.ai=seed.ai
    }
  }
  function* iterate(){
    if(!prepared.ok)return
    for(const record of seeds)yield {type:'settled',record}
    const infeasibleDomains=new Set()
    // Without an AI seed (off, pins, preferred objective, Grand or NPC),
    // prioritize one legal witness before proving the full optimum. Use the
    // same literal enumerator and exact settlement, with no model call or
    // archived duplicate. Bound the extra work and keep cancellation yields.
    if(!initial){
      const startNodes=state.stats.nodes
      let activeMs=0,resumedAt=performance.now()
      checkpoint:for(let domain=0;domain<domains.length;domain++){
        const d=domains[domain],probe={compact:false,useBounds:false,checkpointOnly:true,bestScore:-Infinity,stats:state.stats}
        for(const event of (d.partyConstraints?enumerateQuestPartyTeams:enumerateScoreTeams)({...d,arithmeticBounds:false},probe)){
          if(event.type==='tick'){
            activeMs+=performance.now()-resumedAt
            yield event
            resumedAt=performance.now()
            if(activeMs>=50||state.stats.nodes-startNodes>=2048)break checkpoint
            continue
          }
          const plan=d.hydrate(event.packed)
          if(!plan?.ok)continue
          const score=d.optimizeBy==='prefer'?plan.preferBond:plan.total
          if(!Number.isSafeInteger(score))throw Error('配队得分超出精确整数范围')
          state.bestScore=score
          yield {type:'best',score,record:{domain,score,packed:event.packed},checkpoint:true}
          break checkpoint
        }
        // A fully exhausted literal probe is already a feasibility proof.
        // Do not rebuild equivalence signatures for an empty domain. Budget
        // exits and legal witnesses leave the labelled loop before this line.
        infeasibleDomains.add(domain)
      }
    }
    yield* enumerateScoreTeamPhases({domains,state,infeasibleDomains,
      enumerateDomain:function* (d,state){
        if(opts.scoreTeamAudit?.ceFirst!==false&&state.phase==='optimizing'&&state.useBounds&&!state.recoveries){
          if(yield* proveScoreTeamsCeFirst(d,state,{force:opts.scoreTeamAudit?.ceFirst==='force'}))return
        }
        yield* prioritizeScoreTeamDomain(d,state,d.partyConstraints?enumerateQuestPartyTeams:enumerateScoreTeams,
          {enabled:opts.scoreTeamAudit?.guidance!==false})
      }})
  }
  return {ok:prepared.ok,error:prepared.error,initial,state,settledSeeds:seeds,iterator:iterate(),
    grandSearchScope:{includesRecommendations:domains.some(d=>d.grandSuggestionIds?.length),required:domains.some(d=>d.grandRecommendationRequired),suggestionIds:[...new Set(domains.flatMap(d=>d.grandSuggestionIds||[]))]},
    get equivalenceCatalogs(){return domains.map(d=>d.equivalenceCatalog||null)},
    archiveRecord(record){
      const d=domains[record.domain]
      if(state.compact!==false&&!d.partyConstraints&&d.arithmeticBounds!==false&&equivalentScoreDomain(d)){
        if(!d.equivalenceCatalog)compileScoreEquivalence(d,{ordinary:true,grand:d.grand,effectsFor:createScoreEffects(d)})
        return familyRecord(record,d.equivalenceCatalog)
      }
      return record
    },
    memberAlternatives(record){return localMemberTeams(record,domains[record.domain])},
    equipmentAlternatives(record){return localEquipmentTeams(record,domains[record.domain])},
    hydrate(record){
      const d=domains[record.domain],plan=d?.hydrate(record.packed)
      if(!plan?.ok)throw Error('已枚举配队无法按当前条件结算')
      const score=d.optimizeBy==='prefer'?plan.preferBond:plan.total
      if(score!==record.score)throw Error('配队枚举值与精确结算不一致')
      return {...plan,equivalence:scoreFamilyInfo(record,d.equivalenceCatalog),summary:score===state.bestScore?(state.complete?'当前条件下的最高分配队。':state.maximumProven?'最高分已证明，正在补全全部同分配队。':'当前已找到的最高分配队，正在优先寻找更高收益并证明最高分。'):'搜索途中得到的其他合法配队。',resultStatus:{source:'all-score-teams',...(state.collectSettled?{fullySettled:true,nonMaximum:score<state.bestScore}:{}),optimality:score===state.bestScore?(state.complete?'search-complete':state.maximumProven?'maximum-proven':'candidate'):'candidate',
        allScoreTeamsComplete:state.complete,maximumProven:state.maximumProven,primaryScore:state.bestScore}}
    }}
}
