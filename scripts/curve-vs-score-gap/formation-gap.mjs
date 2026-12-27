// Read-only: show why the live formation curve domain is not the score solver's
// 4000806 domain, and compute the (very loose) anonymous theoretical upper bound.
// Usage: node scripts/curve-vs-score-gap/formation-gap.mjs [--expansion-ms=3000]
import { buildQuestScene, anonymousUpperBound, QUEST_ID } from './lib.mjs'
import { formationOptions } from '../../src/solver/formation-effects.js'
import { anonymousSupports } from '../../src/solver/anonymous-effects.js'
import { createGlobalExpansion } from '../../src/solver/global-curve-expand.js'
import fs from 'node:fs'

const arg = process.argv.slice(2).find(a => a.startsWith('--expansion-ms='))
const expansionMs = arg ? Number(arg.split('=')[1]) : 0
const t0 = performance.now()
const { quest, profile, scene, activity } = buildQuestScene()
const meta = scene.meta
console.log('build+scene ms', Math.round(performance.now() - t0))
console.log('quest', JSON.stringify({ id: quest.id, phase: quest.phase, name: quest.name, bond: quest.bond, flags: quest.flags, restrictions: quest.restrictions.map(r => (r.restriction || r).type + '=' + JSON.stringify((r.restriction || r).targetVals)) }))
console.log('quest profile', JSON.stringify({ tag: profile.tag, label: profile.label, specialQuestId: profile.specialQuest?.id, family: profile.family }), ' // 4000806 is deduped to the first quest with this signature')
console.log('rules', JSON.stringify(meta.rules))
console.log('meta', JSON.stringify({ sourceRows: scene.source.rows.length, metaRows: meta.rows.length, groups: meta.groups.length, items: meta.groups.reduce((n, g) => n + g.items.length, 0), supports: meta.supports.length, anonymousSupportClasses: anonymousSupports(meta).length, guestPartyMax: meta.guestPartyMax }))
console.log('activity profiles', JSON.stringify(activity))

const opts = formationOptions(meta, {})
const byOwn = new Map(), byHelpers = new Map()
for (const o of opts) { byOwn.set(o.own, (byOwn.get(o.own) || 0) + 1); byHelpers.set(o.helpers, (byHelpers.get(o.helpers) || 0) + 1) }
console.log('formationOptions', opts.length, 'own values', JSON.stringify([...byOwn].sort((a, b) => a[0] - b[0])), 'helper values', JSON.stringify([...byHelpers]))
const ext = new Map()
for (const s of meta.supports) { const k = `${s.external?.length ?? '?'}/${s.layout}`; ext.set(k, (ext.get(k) || 0) + 1) }
console.log('meta.support external/layout histogram', JSON.stringify([...ext]))
console.log('=> current formationOptions exclude own=6 / helpers=0. The score benchmark also has the no-friend branch (externalLayoutFactory yields []).')

const bound = anonymousUpperBound(scene, activity, quest.bond)
const best = Math.max(bound.best.noFriend.value, bound.best.withFriend.value)
console.log('\nanonymous all-hit upper bound at B=' + quest.bond)
console.log(' NO friend (own<=6):', JSON.stringify(bound.best.noFriend), 'gap', bound.best.noFriend.value - 80123)
console.log(' WITH friend (own<=5):', JSON.stringify(bound.best.withFriend), 'gap', bound.best.withFriend.value - 80123)
console.log(' relaxed max', best, 'gap', best - 80123, 'ratio', (best / 80123).toFixed(3))
console.log(' own CE types', JSON.stringify(bound.types))

if (expansionMs > 0) {
  console.log('\nactual-data global-curve expansion probe (cost=168, portraitCap=10, capped=-1):')
  const t = performance.now()
  const ex = createGlobalExpansion(scene.source, { cost: 168, portraitCap: 10, capped: -1, layout: -1, support: -1, requiredIds: [] })
  console.log(' expansion created ms', Math.round(performance.now() - t), 'meta rows', ex.meta.rows.length, 'groups', ex.meta.groups.length, 'supports', ex.meta.supports.length)
  let yielded = 0
  for (const c of ex.iterate()) {
    yielded++
    if (yielded % 1000 === 0 && performance.now() - t >= expansionMs) break
    if (performance.now() - t >= expansionMs * 4) break
  }
  console.log(' elapsed ms', Math.round(performance.now() - t), 'yielded coefficient records', yielded, 'stats', JSON.stringify(ex.stats))
  console.log(' (equipment=1 means still inside the FIRST equipment multiset; compare with ~154k emitEquipment calls / 30s in the score solver)')
}
