// Audit which Atlas quest restriction types actually occur in the bundled
// snapshots, and optionally compare them with the public OpenAPI enum. Run this
// after every data refresh instead of relying on a hand-maintained list.
//   node scripts/audit-quest-rules.mjs --schema
import fs from 'node:fs'
import {QUEST_RESTRICTION_TYPES} from '../src/quest-party-constraints.js'

const read = path => JSON.parse(fs.readFileSync(path, 'utf8'))
const phases = {
  CN: read('src/data/quests.json'),
  JP: read('src/data/jp/bundle.json').quests,
}
const used = new Map()
for (const [region, quests] of Object.entries(phases)) for (const quest of quests) for (const row of quest.restrictions || []) {
  const r = row.restriction || row
  if (!r?.type) continue
  if (!used.has(r.type)) used.set(r.type, {regions: new Set(), count: 0, sample: quest.id})
  const entry = used.get(r.type)
  entry.regions.add(region)
  entry.count++
}
const handled = new Set(QUEST_RESTRICTION_TYPES)
const usedTypes = [...used.keys()].sort()
const unsupportedUsed = usedTypes.filter(type => !handled.has(type))
console.log(JSON.stringify({phaseCount: Object.fromEntries(Object.entries(phases).map(([region, list]) => [region, list.length])), usedTypes, unsupportedUsed,
  unknown: usedTypes.filter(type => !handled.has(type)).map(type => ({type, ...used.get(type), regions: [...used.get(type).regions]}))}, null, 2))
if (process.argv.includes('--schema')) {
  const response = await fetch('https://api.atlasacademy.io/openapi.json')
  if (!response.ok) throw Error('OpenAPI ' + response.status)
  const spec = await response.json()
  const schema = spec.components?.schemas?.NiceRestrictionType
  const enumTypes = (schema?.enum || []).filter(type => typeof type === 'string')
  console.log(JSON.stringify({schema: 'NiceRestrictionType', enumTypes, enumWithoutHandler: enumTypes.filter(type => !handled.has(type)),
    handlerWithoutEnum: [...handled].filter(type => !enumTypes.includes(type)), usedWithoutEnum: usedTypes.filter(type => !enumTypes.includes(type))}, null, 2))
}
