// Benchmark a real special-rule domain (JP activeGrandBoard memorial battle).
// Usage: node scripts/benchmark-quest-party-special-rules.mjs <aiMode> <budgetMs> [questId] [costLimit] [retainAllSettled]
import fs from 'node:fs'
import { createGameData } from '../src/data-layer.js'
import { createScoreTeamSearch } from '../src/recommend.js'
import { SEARCH_MODEL } from '../src/solver/ai-model.js'

const [aiMode = 'off', rawBudget = '15000', rawQuestId = '4000806', rawCost = 'null', rawRetain = 'false'] = process.argv.slice(2)
const budget = Number(rawBudget)
const jp = JSON.parse(fs.readFileSync('src/data/jp/bundle.json', 'utf8'))
const quest = jp.quests.find(q => q.id === Number(rawQuestId))
if (!quest) throw Error('quest not found: ' + rawQuestId)
const game = createGameData({ servants: jp.servants, craftEssences: jp.ces, quests: jp.quests, version: jp.version })
const costLimit = rawCost === 'null' ? null : Number(rawCost)
const opts = {
  servants: jp.servants, ces: jp.ces, game, region: 'JP', mode: 'free', account: null,
  base: quest.bond, quest, bondBonuses: jp.bondBonuses, allowSupport: true, costLimit,
  questType: 'normal', grandPosition: 0, aiMode: aiMode === 'on' ? 'on' : 'off',
  ...(aiMode === 'on' ? { aiModel: SEARCH_MODEL } : {}),
  retainAllSettled: rawRetain === 'true', useInventoryCurveSolver: true,
}
const t0 = performance.now()
const q = createScoreTeamSearch(opts)
console.log(JSON.stringify({ event: 'created', ok: q.ok, error: q.error, ms: Math.round(performance.now() - t0) }))
let firstBest = null, lastBest = null, bestChanges = []
let lastPrint = 0
for (const e of q.iterator) {
  const ms = performance.now() - t0
  if (e.type === 'best') {
    firstBest ??= { ms: Math.round(ms), score: e.score }
    if (e.score !== lastBest?.score) { lastBest = { ms: Math.round(ms), score: e.score }; bestChanges.push(lastBest) }
  }
  if (ms - lastPrint >= 5000) {
    lastPrint = ms
    console.log(JSON.stringify({ event: 'progress', ms: Math.round(ms), best: q.state.bestScore, maximumProven: q.state.maximumProven, complete: q.state.complete, nodes: q.state.stats.nodes, evaluated: q.state.stats.evaluated, scorePruned: q.state.stats.scorePruned, budgetPruned: q.state.stats.budgetPruned, constraintPruned: q.state.stats.constraintPruned, guidance: q.state.stats.guidanceNodes }))
  }
  if (ms >= budget) break
  if (e.type === 'phase') break
}
const end = performance.now() - t0
console.log(JSON.stringify({ event: 'final', aiMode, questId: quest.id, name: quest.name, costLimit, budgetMs: budget, totalMs: Math.round(end), best: q.state.bestScore, maximumProven: q.state.maximumProven, complete: q.state.complete, firstBest, bestChanges, maxRssMiB: Math.round(process.resourceUsage().maxRSS / 1024), stats: q.state.stats }))
