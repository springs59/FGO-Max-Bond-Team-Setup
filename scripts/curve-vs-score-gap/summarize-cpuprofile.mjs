// Read a V8 .cpuprofile and print top self/inclusive sample times by function.
// Usage: node scripts/curve-vs-score-gap/summarize-cpuprofile.mjs <file.cpuprofile>
import fs from 'node:fs'
const file = process.argv[2]
if (!file) throw Error('usage: summarize-cpuprofile.mjs <file.cpuprofile>')
const p = JSON.parse(fs.readFileSync(file, 'utf8'))
const byId = new Map(p.nodes.map(n => [n.id, n]))
const parent = new Map()
for (const n of p.nodes) for (const c of n.children || []) parent.set(c, n.id)
const label = n => `${n.callFrame.functionName || '(anonymous)'} @ ${(n.callFrame.url || '').replace(/^.*[\\/]/, '')}:${n.callFrame.lineNumber + 1}`
const samples = p.samples || [], deltas = p.timeDeltas || []
const total = deltas.reduce((a, b) => a + b, 0)
const self = new Map(), inclusive = new Map()
for (let i = 0; i < samples.length; i++) {
  const n = byId.get(samples[i]); if (!n) continue
  const dt = deltas[i] || 0, k = label(n)
  self.set(k, (self.get(k) || 0) + dt)
  const seen = new Set(); let id = samples[i]
  while (id != null && !seen.has(id)) {
    seen.add(id)
    const x = byId.get(id); if (x) { const kk = label(x); inclusive.set(kk, (inclusive.get(kk) || 0) + dt) }
    id = parent.get(id)
  }
}
console.log('total sampled ms', Math.round(total / 1000), 'samples', samples.length)
console.log('\nTop self time:')
for (const [k, v] of [...self].sort((a, b) => b[1] - a[1]).slice(0, 25)) console.log(String((v / 1000).toFixed(0)).padStart(8), 'ms', (100 * v / total).toFixed(1).padStart(5) + '%', k)
console.log('\nTop inclusive time (same function on the stack can be counted more than once if recursive):')
for (const [k, v] of [...inclusive].sort((a, b) => b[1] - a[1]).slice(0, 25)) console.log(String((v / 1000).toFixed(0)).padStart(8), 'ms', (100 * v / total).toFixed(1).padStart(5) + '%', k)
