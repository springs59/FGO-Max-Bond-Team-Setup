import { createFgoCapture } from '../capture/fgo-sdk.js'
import { createNativeCaptureTransport, openCapturePage } from '../capture/native-transport.js'

let activeClose = null
export function closeCaptureDialog() {
  if (activeClose) activeClose()
}

export async function openCaptureDialog({ onRaw, requireCN = false } = {}) {
  if (document.querySelector('dialog.capture-dialog')) return
  const dialog = document.createElement('dialog')
  dialog.className = 'capture-dialog'
  dialog.setAttribute('aria-label', '国服在线抓包')
  dialog.innerHTML = `<header class="capture-head"><div><span class="capture-kicker">FGO · CN CAPTURE</span><h2>国服在线抓包</h2></div><button type="button" data-capture-close>关闭</button></header>
    <div class="capture-body"><p class="capture-note">由官方 B 站 SDK 获取一次性登录授权。只读取这次授权得到的登录响应，不保存密码或 access_key。仅支持国服安卓区 / iOS 区服务器。</p>
      <div class="capture-row"><label>角色所在区服<select data-capture-server><option value="android">安卓区</option><option value="ios">iOS 区</option></select></label><button type="button" data-capture-start class="primary">生成扫码登录</button></div>
      <div class="capture-progress" hidden><p data-capture-state role="status" aria-live="polite"></p><button type="button" data-capture-open>重新打开官方扫码页</button></div>
      <p class="capture-error" data-capture-error role="alert"></p>
      <p class="capture-hint">需要用手机官方客户端扫描新打开的 B 站授权页面二维码，并确认登录。扫码完成前不要关闭本窗口。</p></div>`
  document.body.append(dialog)
  const errorBox = dialog.querySelector('[data-capture-error]')
  const stateBox = dialog.querySelector('[data-capture-state]')
  const progress = dialog.querySelector('.capture-progress')
  const start = dialog.querySelector('[data-capture-start]')
  let stopped = false, timer = 0, loginUrl = '', session = null, user = null
  const fail = (error) => { errorBox.textContent = error?.message || String(error || '抓包失败') }
  const stop = () => { stopped = true; clearTimeout(timer); session = null; user = null; loginUrl = '' }
  activeClose = stop
  const close = () => { if (dialog.open) dialog.close() }
  dialog.querySelector('[data-capture-close]').addEventListener('click', close)
  dialog.addEventListener('close', () => { stop(); activeClose = null; dialog.remove() })
  dialog.addEventListener('click', (event) => { if (event.target === dialog) close() })
  if (requireCN) { start.disabled = true; fail(new Error('请先把顶部区服切换到国服，再打开在线抓包')) }

  let configPromise = null
  const loadProfile = async () => {
    if (!configPromise) configPromise = (async () => {
      const response = await fetch(new URL('../../game-protocol.json', import.meta.url), { cache: 'no-store' })
      if (!response.ok) throw new Error('这个安装包没有包含国服登录协议配置，不能在线抓包；仍可导入已有原始抓包文件')
      return JSON.parse((await response.text()).replace(/^\uFEFF/, ''))
    })()
    return configPromise
  }
  dialog.querySelector('[data-capture-open]').addEventListener('click', () => { if (loginUrl) openCapturePage(loginUrl) })
  start.addEventListener('click', async () => {
    errorBox.textContent = ''; start.disabled = true; progress.hidden = true
    try {
      const profile = await loadProfile()
      const request = createNativeCaptureTransport()
      session = createFgoCapture({ profile, server: dialog.querySelector('[data-capture-server]').value, request })
      const qr = await session.generateQr()
      loginUrl = qr.loginUrl
      progress.hidden = false; stateBox.textContent = '等待扫码…请在官方授权页确认登录'
      openCapturePage(loginUrl)
      const poll = async () => {
        if (stopped || !session) return
        try {
          const status = await session.pollQr(qr.ticket)
          if (stopped) return
          if (status.state === 'waiting_scan') { stateBox.textContent = '等待扫码…请在手机官方客户端确认'; timer = setTimeout(poll, 1800); return }
          if (status.state === 'waiting_confirm') { stateBox.textContent = '已扫码，请在手机上确认登录'; timer = setTimeout(poll, 1800); return }
          if (status.state === 'expired') { stateBox.textContent = '二维码已过期，请重新生成'; start.disabled = false; return }
          user = status.user
          stateBox.textContent = '已授权，正在获取游戏原始回包…'
          const captured = await session.captureAfterScan(user)
          if (stopped) return
          if (!captured.raw?.length) throw new Error('没有拿到游戏原始回包')
          await onRaw?.({ raw: captured.raw, parseError: captured.parseError, server: dialog.querySelector('[data-capture-server]').value })
          stateBox.textContent = captured.parseError ? `已拿到原始回包并保留；统计解析提示：${captured.parseError}` : '在线抓包完成：原始回包已保留并导入账号'
          session = null; user = null; loginUrl = ''
        } catch (error) { if (!stopped) { fail(error); start.disabled = false } }
      }
      timer = setTimeout(poll, 600)
    } catch (error) { fail(error); start.disabled = false }
  })
  dialog.showModal()
  dialog.querySelector('[data-capture-close]')?.focus()
}
