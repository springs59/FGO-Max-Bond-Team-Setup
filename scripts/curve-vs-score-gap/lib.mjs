// Shared helpers for the 2026-12-27 curve-vs-score gap analysis.
// These scripts are diagnostics only: no product code, index or cache is written.
import fs from 'node:fs'
import { buildFormationDomain, formationScene } from '../../src/solver/formation-domain.js'
import { anonymousCatalog, anonymousSupports } from '../../src/solver/anonymous-effects.js'

export const QUEST_ID = 4000806
export const JP_BUNDLE = 'src/data/jp/bundle.json'
export const questSignature = q => JSON.stringify([q.partyScript, q.restrictions, q.supportServants, q.flags, q.isNpcOnly])

export function loadJp() {
  const jp = JSON.parse(fs.readFileSync(JP_BUNDLE, 'utf8'))
  const quest = jp.quests.find(q => q.id === QUEST_ID)
  if (!quest) throw Error('JP quest not found: ' + QUEST_ID)
  return { jp, quest }
}

// The formation domain deduplicates quests by rules+activity+phase signature.
// 4000806 has no profile of its own; find the profile whose quest signature is
// identical (first quest that created the template is 4000801 on this snapshot).
export function buildQuestScene(now = Date.now()) {
  const { jp, quest } = loadJp()
  const domain = buildFormationDomain(jp, { now })
  const sig = questSignature(quest)
  const profile = domain.profiles.find(p => p.specialQuest && questSignature(p.specialQuest) === sig)
  if (!profile) throw Error('no formation profile has the 4000806 quest signature')
  const scene = formationScene(domain, profile.tag)
  return { jp, quest, domain, profile, scene, activity: domain.activity[profile.tag] || [] }
}

const flatItems = items => items.map(t => ({ rate: t.rate, flat: t.flat }))

function uniqSupports(meta) {
  const out = new Map()
  for (const s of anonymousSupports(meta)) {
    const rate = s.types.reduce((n, t) => n + t.rate, 0)
    const flat = s.types.reduce((n, t) => n + t.flat, 0)
    const key = JSON.stringify([s.layout, s.frontShare, s.front, s.back, rate, flat])
    if (!out.has(key)) out.set(key, { layout: s.layout, fs: s.frontShare, front: s.front, back: s.back, rate, flat, label: s.label })
  }
  return [...out.values()]
}

function feasibleFront(n, k, nf, frontCap, backCap) {
  const live = n - k
  const nb = live - nf
  if (nf < 0 || nf > Math.min(live, frontCap) || nb < 0 || nb > backCap) return false
  for (let cf = 0; cf <= k; cf++) {
    if (nf + cf > frontCap) continue
    if (k - cf > backCap - nb) continue
    if (nf + cf >= 1) return true
  }
  return false
}

// Safe but very loose all-hit anonymous upper bound at one base.
// Compared with sources/formation-curves/review-worker.js this additionally
// includes the no-friend branch that the score solver allows and the current
// formation-curve source is missing. Cost is unlimited (the score benchmark
// uses costLimit:null), portraits are uncapped, and all n eligible Grand seats
// can be reward slots (the score solver restricts Grand seats by class bucket).
export function anonymousUpperBound(scene, activity, base) {
  const meta = scene.meta
  const types = anonymousCatalog(meta)
  const items = types.flatMap(t => Array.from({ length: t.items.length }, () => ({ rate: t.rate, flat: t.flat })))
  const party = activity.length === 1 && activity[0].available >= 1 && activity[0].party > 0 &&
    activity[0].self === 0 && activity[0].campaign === 0 && !activity[0].helperAllowed ? activity[0].party : null
  if (party == null) throw Error('this bound script expects the single party-aura activity profile of 4000806')
  const supports = uniqSupports(meta)
  const noFriend = { layout: 0, fs: 0, front: 3, back: 3, rate: 0, flat: 0, label: 'no friend' }

  // dp[c][rate] = maximum flat from c own CE copies whose all-hit rate sum is rate.
  const maxRate = items.reduce((n, i) => n + i.rate, 0), maxCount = 12
  const dp = Array.from({ length: maxCount + 1 }, () => new Int16Array(maxRate + 1).fill(-30000))
  dp[0][0] = 0
  for (const it of items) {
    for (let c = maxCount - 1; c >= 0; c--) for (let r = maxRate - it.rate; r >= 0; r--) {
      if (dp[c][r] < 0) continue
      const v = dp[c][r] + it.flat
      if (v > dp[c + 1][r + it.rate]) dp[c + 1][r + it.rate] = v
    }
  }

  const best = { withFriend: { value: -1 }, noFriend: { value: -1 } }
  for (const withFriend of [false, true]) {
    const branch = withFriend ? supports : [noFriend]
    const maxOwn = withFriend ? 5 : 6
    for (const s of branch) {
      for (let n = 1; n <= maxOwn; n++) for (let k = 0; k <= Math.min(5, n - 1); k++) {
        const live = n - k
        for (let nf = 0; nf <= Math.min(live, s.front); nf++) {
          if (!feasibleFront(n, k, nf, s.front, s.back)) continue
          for (let c = 0; c <= Math.min(2 * n, maxCount); c++) for (let rate = 0; rate <= maxRate; rate++) {
            const flat = dp[c][rate]
            if (flat < 0) continue
            const second = 1000 + 250 * k + party + rate + s.rate
            let value = 0
            for (let i = 0; i < live; i++) value += Math.floor(Math.floor(base * ((i < nf ? 1200 : 1000) + s.fs) / 1000) * second / 1000) + flat + s.flat
            const slot = withFriend ? best.withFriend : best.noFriend
            if (value > slot.value) Object.assign(slot, { value, n, k, nf, fs: s.fs, layout: s.layout, support: s.label, c, rate, flat, srate: s.rate, sflat: s.flat })
          }
        }
      }
    }
  }
  return { best, party, types: types.map(t => ({ key: t.key, rate: t.rate, flat: t.flat, conditional: t.conditional, items: t.items.length })) }
}
