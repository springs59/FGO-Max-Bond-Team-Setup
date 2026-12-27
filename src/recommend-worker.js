import { createCatalogReceiver } from './worker-catalog.js'
const receiveCatalog=createCatalogReceiver()
import { recommendTeam } from './recommend.js'
import { createScoreTeamController } from './solver/score-team-worker.js'
const scoreTeams=createScoreTeamController({post:value=>self.postMessage(value)})
import { recommendFarm } from './farming.js'
import { solveQuest } from './quest-solver.js'
import { cloneSolverResult, restoreSolverCache, flushSolverCache } from './solver/cache.js'

function cloneResult(value) {
  if (!value || typeof value !== 'object') return value
  if (value.bond || value.team) {
    return {
      ...value,
      bond: value.bond ? cloneSolverResult(value.bond) : value.bond,
      team: value.team ? cloneSolverResult(value.team) : value.team,
    }
  }
  return cloneSolverResult(value)
}

self.onmessage = async (event) => {
  const msg = event.data || {}
  const id = msg.id
  if(msg.type==='score-page'){await scoreTeams.page(msg);return}
  if(msg.type==='score-cancel'){scoreTeams.cancel(id);return}
  if(msg.type==='score-export'){await scoreTeams.exportTeams(msg);return}
  if(msg.type==='score-variant'){await scoreTeams.variant(msg);return}
  if(msg.type==='score-variant-cancel'){scoreTeams.cancelVariant(id,msg.request,msg.reset);return}
  try {
    const opts = receiveCatalog(msg).opts
    if(opts.allScoreTeams&&(!msg.solverMode||msg.solverMode==='bond')){
      await scoreTeams.start(id,opts);return
    }
    await restoreSolverCache()
    let kind = 'bond'
    let value
    if (msg.solverMode === 'farm') {
      kind = 'farm'
      value = recommendFarm(opts)
    } else if (msg.solverMode === 'quest') {
      kind = 'quest'
      value = solveQuest(opts)
    } else {
      value = recommendTeam({
        ...opts,
        onSolverProgress: (progress) => {
          self.postMessage({ id, type: 'progress', progress })
        },
      })
    }
    await flushSolverCache()
    self.postMessage({ id, ok: true, type: 'result', result: { kind, value: cloneResult(value) } })
  } catch (err) {
    const message = String((err && err.message) || err || '求解失败')
    self.postMessage({ id, ok: false, type: 'error', error: message,
      errorDetail: err && err.stack
        ? { name: err.name || 'Error', message: String(err.message || message), stack: String(err.stack).split('\n').slice(0, 16).join('\n') }
        : null })
  }
}
