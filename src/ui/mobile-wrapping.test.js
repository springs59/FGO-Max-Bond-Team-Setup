import assert from 'node:assert/strict'
import fs from 'node:fs'

const css = fs.readFileSync(new URL('../style.css', import.meta.url), 'utf8')

assert.match(css, /\.account-bar \.account-bar-actions \{[^}]*flex-wrap: wrap/)
assert.doesNotMatch(css, /\.account-bar \.account-bar-actions \{[^}]*flex-wrap: nowrap/)
assert.match(css, /\.top-actions \{[^}]*flex-wrap: wrap/)
assert.doesNotMatch(css, /\.top-actions \{[^}]*overflow-x: auto/)
assert.match(css, /\.quest-categories \{ display: grid/)
assert.doesNotMatch(css, /\.quest-categories \{[^}]*overflow-x: auto/)
assert.match(css, /@media \(max-width: 640px\) \{ \.ar-gacha-charts \{ grid-template-columns: 1fr; \}/)
assert.doesNotMatch(css, /(?:^|\n)\.ar-gacha-charts \{ grid-template-columns: 1fr 1fr; \}/)
console.log('mobile-wrapping regression tests passed')
