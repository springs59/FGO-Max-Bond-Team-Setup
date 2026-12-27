import assert from 'node:assert/strict'
import fs from 'node:fs'

const css = fs.readFileSync(new URL('../style.css', import.meta.url), 'utf8')
const phone = css.slice(css.lastIndexOf('@media (max-width: 640px)'))

assert.match(phone, /\.account-bar \.account-bar-actions \{[^}]*flex-wrap: wrap/)
assert.doesNotMatch(phone, /\.account-bar \.account-bar-actions \{[^}]*flex-wrap: nowrap/)
assert.match(phone, /\.top-actions \{[^}]*flex-wrap: wrap/)
assert.doesNotMatch(phone, /\.top-actions \{[^}]*overflow-x: auto/)
assert.match(css, /\.quest-categories \{ display: grid/)
assert.doesNotMatch(css, /\.quest-categories \{[^}]*overflow-x: auto/)
console.log('mobile-wrapping regression tests passed')
