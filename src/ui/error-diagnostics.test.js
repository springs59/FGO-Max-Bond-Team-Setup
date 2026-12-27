import assert from 'node:assert/strict'
import { recommendErrorView } from './error-diagnostics.js'

const base = {
  quest: { id: 4000806, name: '追忆战' },
  partyRules: { requiresSupport: true, noSupport: false, ownMin: 1, ownMax: 6, totalMin: 1, totalMax: 6, supportPositions: [1, 2, 3] },
  mode: 'account', account: { servants: new Array(3), ces: new Array(2) }, costLimit: 116, costLocked: true, allowSupport: true,
}
const unsupported = recommendErrorView('该关卡含尚未支持的编成限制：totalCost', { ...base, partyRules: { ...base.partyRules, unsupported: ['totalCost'] } })
assert.equal(unsupported.category, 'unsupported')
assert.ok(unsupported.hints.some(line => line.includes('totalCost')))
assert.ok(unsupported.facts.some(([, value]) => String(value).includes('4000806')))
assert.ok(unsupported.facts.some(([label, value]) => label === '账号库存' && value.includes('3 名从者')))

const noTeam = recommendErrorView('COST 限制下没有可行队伍', base)
assert.equal(noTeam.category, 'cost')
assert.ok(noTeam.facts.some(([label, value]) => label === 'COST 上限' && value.includes('116')))

const support = recommendErrorView('必须助战', { ...base, allowSupport: false })
assert.equal(support.category, 'support')
assert.ok(support.hints.some(line => line.includes('允许助战')))

const unknown = recommendErrorView('Cannot read properties of undefined', base)
assert.equal(unknown.category, 'unknown')
assert.ok(unknown.hints.length > 0)

console.log('recommend error diagnostics tests passed')
