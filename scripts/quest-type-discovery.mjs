// Discover quest entry points from Atlas' own type enum instead of hardcoding
// one list per release. `event` is loaded separately because events have their
// own live/permanent availability metadata; every other type is fetched.
export const FALLBACK_NICE_QUEST_TYPES = Object.freeze([
  'main', 'free', 'friendship', 'event', 'heroballad', 'warBoard', 'autoExecute',
])

export async function discoverNiceQuestTypes(pull) {
  const found = []
  try {
    const spec = await pull('/openapi.json')
    const schema = spec?.components?.schemas?.NiceQuestType
    const values = Array.isArray(schema?.enum) ? schema.enum : schema?.anyOf?.flatMap?.(s => s?.enum || []) || []
    for (const value of values) if (typeof value === 'string' && value) found.push(value)
  } catch {
    // Schema discovery is an accelerator for newly added enum values. The
    // built-in list still keeps snapshots refreshing if the docs route is down.
  }
  return [...new Set([...found, ...FALLBACK_NICE_QUEST_TYPES])]
}

export async function loadNonEventQuestTypes(pull, region) {
  const types = await discoverNiceQuestTypes(pull)
  const rows = []
  for (const type of types) {
    if (type === 'event') continue
    const list = await pull(`/basic/${region}/quest/phase/search?type=${encodeURIComponent(type)}`)
    if (Array.isArray(list) && list.length) rows.push(...list)
  }
  return { types, rows }
}

// Atlas puts growth/interlude/advanced/trial-like quests under ordinary
// `event` war records without an eventId. Discover those by war metadata
// rather than by translated names or a hardcoded war id list (the old
// `warId=1001` shortcut). New war records with the same shape are included
// on the next snapshot automatically.
export function specialWarIds(wars) {
  return (wars || [])
    .filter(war => !Number(war?.eventId) && !(war?.flags || []).includes('isEvent') && !(war?.flags || []).includes('mainScenario'))
    .map(war => Number(war?.id))
    .filter(id => Number.isSafeInteger(id) && id > 0)
}

export async function loadSpecialWarQuests(pull, region, wars) {
  const ids = specialWarIds(wars)
  const rows = []
  for (const id of ids) {
    const list = await pull(`/basic/${region}/quest/phase/search?warId=${id}`)
    if (Array.isArray(list) && list.length) rows.push(...list)
  }
  return { warIds: ids, rows }
}
