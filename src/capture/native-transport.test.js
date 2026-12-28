import assert from 'node:assert/strict'
import { createNativeCaptureTransport } from './native-transport.js'

// Android's @JavascriptInterface methods must be called on the injected
// FgoAndroid object. A detached method causes Chromium's "non-injected object"
// error, so assert the receiver is preserved for both Android and Electron.
let androidCall = null
const androidScope = {
  FgoAndroid: {
    marker: 'android',
    captureRequest(url, body, userAgent) {
      assert.equal(this, androidScope.FgoAndroid, 'Android bridge receiver must remain FgoAndroid')
      androidCall = { url, body, userAgent }
      return JSON.stringify({ status: 200, body: btoa('android-fixture') })
    },
  },
}
const sendAndroid = createNativeCaptureTransport(androidScope)
const androidResult = await sendAndroid('https://appassets.androidplatform.net/proxy', {
  method: 'POST', headers: { 'User-Agent': 'fixture-agent' }, body: 'a=1',
})
assert.deepEqual(androidCall, { url: 'https://appassets.androidplatform.net/proxy', body: 'a=1', userAgent: 'fixture-agent' })
assert.equal(androidResult.status, 200)
assert.equal(new TextDecoder().decode(androidResult.body), 'android-fixture')
await assert.rejects(() => sendAndroid('https://appassets.androidplatform.net/proxy', { method: 'GET' }), /不支持的抓包请求方法/)

let desktopCall = null
const desktopScope = {
  fgoDesktop: {
    captureRequest(payload) {
      assert.equal(this, desktopScope.fgoDesktop, 'Electron bridge receiver must remain fgoDesktop')
      desktopCall = payload
      return Promise.resolve({ status: 201, body: btoa('desktop-fixture') })
    },
  },
}
const sendDesktop = createNativeCaptureTransport(desktopScope)
const desktopResult = await sendDesktop('https://line3-sdk-center-login-sh.biligame.net/api', {
  method: 'POST', headers: { 'Content-Type': 'text/plain' }, body: 'b=2',
})
assert.deepEqual(desktopCall, {
  url: 'https://line3-sdk-center-login-sh.biligame.net/api', method: 'POST',
  headers: { 'Content-Type': 'text/plain' }, body: 'b=2',
})
assert.equal(desktopResult.status, 201)
assert.equal(desktopResult.body.length, 'desktop-fixture'.length)
assert.throws(() => createNativeCaptureTransport({}), /仅支持 Windows \/ Android 安装版/)

console.log('native capture transport tests passed')
