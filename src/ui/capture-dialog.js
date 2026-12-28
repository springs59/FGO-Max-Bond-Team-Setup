import { createFgoCapture } from '../capture/fgo-sdk.js'
import { createNativeCaptureTransport } from '../capture/native-transport.js'
import { hasCaptureFiles, captureFolderPath } from '../capture/capture-file-store.js'
import qrcode from '../vendor/qrcode.js'

let activeClose = null
export function closeCaptureDialog() { if (activeClose) activeClose() }

export async function openCaptureDialog({ onRaw, requireCN = false } = {}) {
  if (document.querySelector('dialog.capture-dialog')) return
  const dialog = document.createElement('dialog')
  dialog.className = 'capture-dialog'
  dialog.setAttribute('aria-label', '国服在线抓包')
  dialog.innerHTML = `<header class="capture-head"><div><span class="capture-kicker">FGO · CN CAPTURE</span><h2>国服在线抓包</h2></div><button type="button" data-capture-close>关闭</button></header>
    <div class="capture-body"><p class="capture-note">由官方 B 站 SDK 获取一次性登录授权。只读取这次授权得到的原始登录响应，不保存密码或 access_key，也不会把账号凭据写入本机。仅支持国服安卓区 / iOS 区服务器。</p>
      <p class="capture-hint" data-capture-folder></p>
      <div class="capture-row"><label>角色所在区服<select data-capture-server><option value="android">安卓区</option><option value="ios">iOS 区</option></select></label><button type="button" data-capture-start class="primary">生成扫码登录</button></div>
      <div class="capture-progress" hidden><p data-capture-state role="status" aria-live="polite"></p><div class="capture-qr" data-capture-qr hidden></div></div>
      <p class="capture-error" data-capture-error role="alert"></p>
      <p class="capture-hint">扫码：用手机哔哩哔哩客户端扫描上方二维码并确认。扫码完成前不要关闭本窗口。</p>
      <section class="capture-password"><h3>也可以使用 B 站账号密码登录</h3><p>账号密码只用于向官方 B 站 SDK 发起本次登录，不保存、不写日志；如果触发安全验证，请在下方完成。</p><label>B 站账号<input type="text" data-capture-account maxlength="256" autocomplete="off" autocapitalize="off" spellcheck="false" /></label><label>密码<input type="password" data-capture-password-input maxlength="256" autocomplete="off" /></label><button type="button" data-capture-password class="primary">账号密码登录并抓包</button></section>
      <iframe class="capture-captcha" data-capture-captcha sandbox="allow-scripts" referrerpolicy="no-referrer" title="安全验证" hidden></iframe></div>`
  document.body.append(dialog)
  const errorBox = dialog.querySelector('[data-capture-error]')
  const stateBox = dialog.querySelector('[data-capture-state]')
  const folderBox = dialog.querySelector('[data-capture-folder]')
  const progress = dialog.querySelector('.capture-progress')
  const start = dialog.querySelector('[data-capture-start]')
  const passwordStart = dialog.querySelector('[data-capture-password]')
  const accountInput = dialog.querySelector('[data-capture-account]')
  const passwordInput = dialog.querySelector('[data-capture-password-input]')
  const qrBox = dialog.querySelector('[data-capture-qr]')
  const captchaFrame = dialog.querySelector('[data-capture-captcha]')
  let stopped = false, timer = 0, loginUrl = '', session = null, user = null, captchaCleanup = () => {}
  const fail = (error) => { errorBox.textContent = error?.message || String(error || '抓包失败') }
  const stop = () => { stopped = true; clearTimeout(timer); captchaCleanup(); captchaCleanup = () => {}; session = null; user = null; loginUrl = ''; passwordInput.value = '' }
  activeClose = stop
  if (hasCaptureFiles()) captureFolderPath().then((folder) => { if (!stopped && folder) folderBox.textContent = `原始响应体会完整保存到本机文件夹：${folder}；同名文件只保留最新。` }).catch(() => {})
  const close = () => { if (dialog.open) dialog.close() }
  dialog.querySelector('[data-capture-close]').addEventListener('click', close)
  dialog.addEventListener('close', () => { stop(); activeClose = null; dialog.remove() })
  dialog.addEventListener('click', (event) => { if (event.target === dialog) close() })
  if (requireCN) { start.disabled = passwordStart.disabled = true; fail(new Error('请先把顶部区服切换到国服，再打开在线抓包')) }

  let configPromise = null
  const loadProfile = async () => {
    if (!configPromise) configPromise = (async () => {
      const response = await fetch(new URL('../../game-protocol.json', import.meta.url), { cache: 'no-store' })
      if (!response.ok) throw new Error('这个安装包没有包含国服登录协议配置，不能在线抓包；仍可导入已有原始抓包文件')
      return JSON.parse((await response.text()).replace(/^\uFEFF/, ''))
    })()
    return configPromise
  }
  const newSession = async () => {
    const profile = await loadProfile()
    return createFgoCapture({ profile, server: dialog.querySelector('[data-capture-server]').value, request: createNativeCaptureTransport() })
  }
  const finishCapture = async (currentSession, currentUser) => {
    if (stopped || !currentSession) return
    stateBox.textContent = '已授权，正在获取游戏原始回包…'
    const captured = await currentSession.captureAfterScan(currentUser)
    if (stopped) return
    if (!captured.raw?.length) throw new Error('没有拿到游戏原始回包')
    await onRaw?.({ raw: captured.raw, parseError: captured.parseError, server: dialog.querySelector('[data-capture-server]').value })
    if (stopped) return
    stateBox.textContent = captured.parseError ? `已拿到原始回包并保留；统计解析提示：${captured.parseError}` : '在线抓包完成：原始回包已保留并导入账号'
    session = null; user = null; loginUrl = ''; passwordInput.value = ''
    qrBox.hidden = true
  }
  const askCaptcha = (challenge) => new Promise((resolve, reject) => {
    captchaCleanup()
    const nonce = (crypto.randomUUID().replaceAll('-', '') + '0'.repeat(32)).slice(0, 64)
    const cleanup = () => { window.removeEventListener('message', onMessage); captchaFrame.hidden = true; captchaFrame.removeAttribute('src'); captchaFrame.onload = null }
    const onMessage = (event) => {
      if (event.source !== captchaFrame.contentWindow || !event.data || event.data.nonce !== nonce) return
      if (event.data.status === 'success' && event.data.result) { cleanup(); resolve(event.data.result) }
      else if (event.data.status === 'error') { cleanup(); reject(new Error('安全验证未完成，请重试')) }
    }
    captchaCleanup = cleanup
    window.addEventListener('message', onMessage)
    captchaFrame.hidden = false
    captchaFrame.onload = () => { captchaFrame.contentWindow.postMessage({ type: 'start', nonce, gt: challenge.gt, challenge: challenge.challenge }, '*'); setTimeout(() => captchaFrame.scrollIntoView({ block: 'nearest' }), 150) }
    captchaFrame.src = `${new URL('../../native/captcha-frame.html', import.meta.url)}?parent=${encodeURIComponent(location.origin)}`
    stateBox.textContent = '请完成下方的安全验证'
  })
  const passwordFlow = async () => {
    const account = accountInput.value.trim(), password = passwordInput.value
    if (!account || !password) throw new Error('请输入 B 站账号和密码')
    let verification = null
    for (let attempt = 0; attempt < 3; attempt++) {
      progress.hidden = false; qrBox.hidden = true
      const result = await session.passwordLogin(account, password, verification)
      if (result.state === 'authorized') { await finishCapture(session, result.user); return }
      if (result.state !== 'challenge') throw new Error('账号密码登录失败')
      progress.hidden = false
      const solved = await askCaptcha(result)
      verification = { captchaType: result.captchaType, ctoken: result.ctoken, ...solved }
    }
    throw new Error('安全验证未通过，请重新尝试')
  }
  start.addEventListener('click', async () => {
    errorBox.textContent = ''; start.disabled = true; progress.hidden = true
    try {
      session = await newSession()
      const qr = await session.generateQr()
      loginUrl = qr.loginUrl
      progress.hidden = false; stateBox.textContent = '等待扫码…请在官方授权页确认登录'
      const qrImage = qrcode(0, 'M'); qrImage.addData(loginUrl); qrImage.make()
      qrBox.innerHTML = qrImage.createSvgTag({ cellSize: 4, margin: 8, scalable: true })
      qrBox.hidden = false
      const poll = async () => {
        if (stopped || !session) return
        try {
          const status = await session.pollQr(qr.ticket)
          if (stopped) return
          if (status.state === 'waiting_scan') { stateBox.textContent = '等待扫码…请在手机官方客户端确认'; timer = setTimeout(poll, 1800); return }
          if (status.state === 'waiting_confirm') { stateBox.textContent = '已扫码，请在手机上确认登录'; timer = setTimeout(poll, 1800); return }
          if (status.state === 'expired') { stateBox.textContent = '二维码已过期，请重新生成'; start.disabled = false; return }
          await finishCapture(session, status.user)
        } catch (error) { if (!stopped) { fail(error); start.disabled = false } }
      }
      timer = setTimeout(poll, 600)
    } catch (error) { fail(error); start.disabled = false }
  })
  passwordStart.addEventListener('click', async () => {
    errorBox.textContent = ''; passwordStart.disabled = true; progress.hidden = true; qrBox.hidden = true
    try { session = await newSession(); await passwordFlow() }
    catch (error) { if (!stopped) { fail(error); passwordStart.disabled = false } }
  })
  dialog.showModal()
  dialog.querySelector('[data-capture-close]')?.focus()
}
