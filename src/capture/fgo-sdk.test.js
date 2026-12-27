import assert from 'node:assert/strict'
import { gzipSync } from 'node:zlib'
import crypto from 'node:crypto'
import { createFgoCapture, decodeGameResponse, fgoCaptureInternals, qrLoginPage, validateCaptureProfile } from './fgo-sdk.js'

for (const text of ['', 'abc', '12345678901234567890123456789012345678901234567890', '天地玄黄']) {
  assert.equal(fgoCaptureInternals.md5(text), crypto.createHash('md5').update(text).digest('hex'))
}
const profile = {
  version: '2.129.1',
  sdk_base: { merchant_id: '1', game_id: '112', app_id: '112', server_id: '248', version: '3', sdk_type: '1' },
  sdk_key: 'test-key', development_code: 'test-dev-code', session_prefix: 'test-prefix',
}
assert.equal(validateCaptureProfile(profile), profile)
assert.throws(() => validateCaptureProfile({ ...profile, sdk_key: undefined }), /不完整/)
assert.match(qrLoginPage({ ticket: 'abc', redirect_url: 'https://game.bilibili.com/sdk/scanH5/' }), /ticket=abc/)
assert.throws(() => qrLoginPage({ ticket: 'abc', redirect_url: 'https://evil.example/' }), /不受信任/)

// Multi-layer response decoding: gzip -> base64 -> JSON.
const payload = JSON.stringify({ response: [{ resCode: '00', success: { ok: true } }] })
assert.deepEqual(await decodeGameResponse(gzipSync(Buffer.from(Buffer.from(payload).toString('base64')))), { response: [{ resCode: '00', success: { ok: true } }] })

const calls = []
const request = async (url, options) => {
  calls.push({ url, options })
  let body
  if (url.includes('/qrcode.login/generate/')) body = { code: 0, data: { ticket: 'ticket-123', redirect_url: 'https://game.bilibili.com/sdk/scanH5/', game_base_id: 49 } }
  else if (url.includes('/qrcode.login/status/')) body = { code: 710000, message: '等待扫码' }
  else if (url.includes('/logintomembercenter.php')) body = { response: [{ resCode: '00', fail: {}, success: { dateVer: 100, dataVer: 200, rguid: 'guid', rgusk: 'usk' } }] }
  else if (url.includes('/login.php')) body = { response: [{ resCode: '00', fail: {}, success: { sguid: '123', sgusk: 'secret', nickname: 'n', sgtype: '1', sgtag: '2' } }] }
  else if (url.includes('ac.php')) body = { response: [{ resCode: '00', fail: {}, success: { raw: 'ok' } }] }
  return { status: 200, body: new TextEncoder().encode(typeof body === 'string' ? body : JSON.stringify(body)) }
}
const capture = createFgoCapture({ profile, server: 'ios', request, now: () => 1700000000000 })
const qr = await capture.generateQr()
assert.equal(qr.ticket, 'ticket-123')
assert.match(qr.loginUrl, /^https:\/\/game\.bilibili\.com\/sdk\/scanH5\//)
assert.deepEqual(await capture.pollQr(qr.ticket), { state: 'waiting_scan' })
assert.match(calls[0].options.body, /timestamp=1700000000000/)
assert.match(calls[0].options.body, /sign=/)
assert.equal(calls[0].options.headers['Content-Type'], 'application/x-www-form-urlencoded')
const raw = await capture.captureAfterScan({ uid: '123456789', access_key: 'access', uname: 'master' })
assert.equal(raw.parseError, '')
assert.deepEqual(JSON.parse(new TextDecoder().decode(raw.raw)), { response: [{ resCode: '00', fail: {}, success: { raw: 'ok' } }] })
assert.equal(calls.filter((call) => call.url.includes('bilibiligame.net')).length, 3)
assert.equal(calls[2].url.includes('line3-s2-ios-fate'), true)
assert.throws(() => createFgoCapture({ profile, server: 'jp', request }), /安卓区或 iOS 区/)

console.log('fgo-sdk capture tests passed')
