import { saveBlob } from '../../native/shared/file-save.js'
import { renderAccountReportCanvas } from './account-report-canvas.js'
import {
  ACCOUNT_REPORT_VERSION, buildAccountReportModel, accountReportHtml, accountReportRosterRowsHtml, configureAccountReportCatalog,
} from './account-report-model.js'
import { loadAccountImageMode, normalizeAccountImageMode, saveAccountImageMode } from './account-image-mode.js'

export { ACCOUNT_REPORT_VERSION, buildAccountReportModel, accountReportHtml, accountReportRosterRowsHtml, configureAccountReportCatalog }

const atlasRegion = (region) => region === 'JP' ? 'JP' : 'CN'
const bulkCache = new Map()
const equipCache = new Map()
const gachaNameCache = new Map()
const questNameCache = new Map()

async function fetchJson(url, timeout = 15000) {
  const response = await fetch(url, { signal: AbortSignal.timeout(timeout), credentials: 'omit' })
  if (!response.ok) throw new Error(`HTTP ${response.status}`)
  return response.json()
}
async function loadBulk(region, file) {
  const key = `${region}:${file}`
  if (!bulkCache.has(key)) bulkCache.set(key, fetchJson(`https://api.atlasacademy.io/export/${atlasRegion(region)}/${file}`, 20000).then((rows) => new Map(rows.map((row) => [Number(row.id), row]))))
  return bulkCache.get(key)
}
export async function loadItemCatalog(region = 'CN') { return loadBulk(region, 'nice_item.json') }
export async function loadCommandCodeCatalog(region = 'CN') { return loadBulk(region, 'nice_command_code.json') }
export async function loadGachaCatalog(region = 'CN') { return loadBulk(region, 'nice_gacha.json') }
let obtainsPromise = null
export async function loadObtainsCatalog() {
  if (!obtainsPromise) obtainsPromise = (async () => {
    const chunks = await Promise.all([1, 2, 3, 4, 5].map((part) => fetchJson(`https://raw.githubusercontent.com/chaldea-center/chaldea-data/main/dist/wiki.servants.${part}.json`, 20000)))
    const map = new Map()
    for (const row of chunks.flat()) {
      const no = Number(row.collectionNo)
      if (no && Array.isArray(row.obtains)) map.set(no, row.obtains)
    }
    return map
  })().catch(() => new Map())
  return obtainsPromise
}
export async function loadEquipCatalog(ids, region = 'CN') {
  await Promise.allSettled([...new Set(ids.filter(Boolean).map(Number))].map(async (id) => {
    const key = `${region}:${id}`
    if (equipCache.has(key)) return
    try { equipCache.set(key, await fetchJson(`https://api.atlasacademy.io/nice/${atlasRegion(region)}/equip/${id}`, 8000)) }
    catch { equipCache.set(key, null) }
  }))
  return new Map([...new Set(ids.filter(Boolean).map(Number))].map((id) => [id, equipCache.get(`${region}:${id}`)]).filter(([, row]) => row?.name))
}
export async function loadGachaNames(ids = [], region = 'CN') {
  const catalog = await loadGachaCatalog(region).catch(() => new Map())
  return new Map(ids.filter(Boolean).map((id) => [Number(id), catalog.get(Number(id))?.name || gachaNameCache.get(`${region}:${id}`)]).filter(([, name]) => name))
}
export async function loadQuestNames(ids = [], region = 'CN') {
  await Promise.allSettled(ids.filter(Boolean).map(async (id) => {
    const key = `${region}:${Number(id)}`
    if (questNameCache.has(key)) return
    try { const info = await fetchJson(`https://api.atlasacademy.io/nice/${atlasRegion(region)}/quest/${Number(id)}`, 7000); if (info?.name) questNameCache.set(key, String(info.name)) }
    catch { /* optional labels; the local quest catalog is the primary source */ }
  }))
  return new Map(ids.map((id) => [Number(id), questNameCache.get(`${region}:${Number(id)}`)]).filter(([, name]) => name))
}

const rawBarHtml = (record) => record
  ? `<div class="ar-raw-info"><span class="ar-raw-kicker">原始抓包</span><div><strong>${String(record.name || 'capture.raw.php').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]))}</strong><p>${new Intl.NumberFormat('en-US').format(record.size || 0)} 字节 · 已原样保留在本机${record.sha256 ? ` · SHA-256 <code title="${record.sha256}">${record.sha256.slice(0, 16)}…</code>` : ''}</p></div></div>
    <div class="ar-raw-actions"><button type="button" data-ar-download>下载原始抓包</button><button type="button" data-ar-reparse>按当前规则重算</button><button type="button" data-ar-delete-raw>删除保留</button></div>`
  : `<div class="ar-raw-info"><span class="ar-raw-kicker">原始抓包</span><div><strong>未保留这个账号的原始文件</strong><p>用原始抓包（.raw.php）重新导入一次，即可在本机保留原件，供未来重新解析或导出。文件不会上传。</p></div></div>`

export async function openAccountReportDialog({
  account = null, servants = [], ces = [], quests = [], rawRecord = null,
  onReparse = null, onDeleteRaw = null,
} = {}) {
  if (document.querySelector('dialog.account-report-dialog')) return
  configureAccountReportCatalog({ quests })
  const dialog = document.createElement('dialog')
  dialog.className = 'account-report-dialog'
  dialog.setAttribute('aria-label', '账号纪念册')
  let imageMode = loadAccountImageMode()
  dialog.innerHTML = `<header class="ar-dialog-head"><div><span class="ar-dialog-kicker">ACCOUNT KEEPSAKE</span><h2>账号纪念册</h2></div>
    <div class="ar-dialog-actions"><label class="ar-image-mode"><span>从者图片</span><select data-ar-image-mode aria-label="从者图片显示方式"><option value="art"${imageMode === 'art' ? ' selected' : ''}>立绘</option><option value="face"${imageMode === 'face' ? ' selected' : ''}>头像</option><option value="none"${imageMode === 'none' ? ' selected' : ''}>不显示</option></select></label><button type="button" data-ar-export="json">统计 JSON</button><button type="button" data-ar-export="png" class="primary">保存 PNG</button><button type="button" data-ar-close>关闭</button></div></header>
    <div class="ar-raw-bar"></div><div class="ar-status" role="status" aria-live="polite"></div>
    <div class="ar-scroll"><div class="ar-report-host"></div></div>`
  document.body.append(dialog)
  const rawBar = dialog.querySelector('.ar-raw-bar')
  const status = dialog.querySelector('.ar-status')
  const scroll = dialog.querySelector('.ar-scroll')
  const host = dialog.querySelector('.ar-report-host')
  let currentAccount = account
  let currentRaw = rawRecord
  let labels = { gachaNames: new Map(), questNames: new Map() }
  let catalogs = { itemCatalog: new Map(), equipCatalog: new Map(), commandCodeCatalog: new Map(), gachaCatalog: new Map(), obtainsCatalog: new Map() }
  let loadingToken = 0
  let model = null

  const paint = () => {
    const openDetails = [...host.querySelectorAll('details')].map((details, index) => details.open ? index : -1).filter((index) => index >= 0)
    model = buildAccountReportModel(currentAccount, { servants, ces, quests, ...labels, ...catalogs })
    dialog.__accountReportModel = model
    host.innerHTML = accountReportHtml(model, { hasAccount: Boolean(currentAccount), imageMode, deferRoster: true })
    const loadRoster = (details) => {
      if (!details.open || details.dataset.loaded || !model) return
      const body = details.querySelector('[data-ar-roster-body]')
      if (!body) return
      body.innerHTML = accountReportRosterRowsHtml(model, { imageMode })
      details.dataset.loaded = '1'
    }
    host.querySelectorAll('[data-ar-roster-fold]').forEach((details) => {
      details.addEventListener('toggle', () => loadRoster(details))
    })
    for (const index of openDetails) {
      const details = host.querySelectorAll('details')[index]
      if (!details) continue
      details.open = true
      if (details.hasAttribute('data-ar-roster-fold')) loadRoster(details)
    }
    dialog.querySelectorAll('[data-ar-export]').forEach((button) => { button.disabled = !model })
    rawBar.innerHTML = rawBarHtml(currentRaw)
    rawBar.classList.toggle('has-file', Boolean(currentRaw))
  }
  const setStatus = (text) => { status.textContent = text || '' }
  const reportFileName = (suffix, ext) => {
    const day = new Date().toISOString().slice(0, 10)
    return `FGO-account-keepsake-${day}-${model?.master.name ? 'master' : 'account'}.${ext}`
  }
  paint()
  dialog.showModal()
  dialog.querySelector('[data-ar-close]')?.focus()

  const repaint = () => {
    if (!dialog.isConnected) return
    const oldScroll = scroll.scrollTop
    paint()
    scroll.scrollTop = oldScroll
  }
  const loadSupplemental = async () => {
    const token = ++loadingToken
    if (!currentAccount?.statistics) return
    const region = currentAccount?.region || currentAccount?.statistics?.region || 'CN'
    const s = currentAccount.statistics
    const gachaIds = (s.gacha?.allGachas || s.gacha?.topGachas || []).map((row) => row.gachaId)
    const questIds = (s.quests?.top || []).map((row) => row.questId)
    const equipIds = (s.resources?.equips || []).map((row) => row.equipId || row.id)
    const tasks = [
      loadGachaCatalog(region).then((map) => { if (token === loadingToken) catalogs.gachaCatalog = map }),
      loadGachaNames(gachaIds, region).then((map) => { if (token === loadingToken) labels.gachaNames = map }),
      loadQuestNames(questIds, region).then((map) => { if (token === loadingToken) labels.questNames = map }),
      loadEquipCatalog(equipIds, region).then((map) => { if (token === loadingToken) catalogs.equipCatalog = map }),
      loadItemCatalog(region).then((map) => { if (token === loadingToken) catalogs.itemCatalog = map }),
      loadCommandCodeCatalog(region).then((map) => { if (token === loadingToken) catalogs.commandCodeCatalog = map }),
      loadObtainsCatalog().then((map) => { if (token === loadingToken) catalogs.obtainsCatalog = map }),
    ]
    await Promise.allSettled(tasks)
    // Rebuild once after all optional catalog requests settle. Rebuilding on
    // every response recreated every servant <img> and made opening the report
    // choppy, especially on mobile.
    if (token === loadingToken) repaint()
  }
  loadSupplemental()

  dialog.querySelector('[data-ar-close]')?.addEventListener('click', () => dialog.close())
  dialog.addEventListener('click', (event) => { if (event.target === dialog) dialog.close() })
  dialog.addEventListener('close', () => dialog.remove())
  dialog.querySelector('[data-ar-image-mode]')?.addEventListener('change', (event) => {
    imageMode = normalizeAccountImageMode(event.target.value)
    saveAccountImageMode(imageMode)
    repaint()
    setStatus(imageMode === 'none' ? '已隐藏所有从者图片' : imageMode === 'face' ? '已切换为从者头像' : '已切换为从者立绘')
  })

  dialog.addEventListener('click', async (event) => {
    const target = event.target.closest('button')
    if (!target) return
    if (target.matches('[data-ar-jump]')) {
      const section = host.querySelector(`#${target.dataset.arJump}`)
      if (section) section.scrollIntoView({ behavior: 'smooth', block: 'start' })
      return
    }
    if (target.matches('[data-ar-download]')) {
      if (!currentRaw?.bytes) return
      setStatus('')
      try {
        const original = String(currentRaw.name || 'capture.raw.php').trim()
        const downloadName = /^FGO-[A-Za-z0-9._-]{1,150}\.raw\.php$/.test(original)
          ? original
          : `FGO-${original.replace(/[^A-Za-z0-9._-]/g, '_').replace(/\.raw\.php$/i, '')}.raw.php`
        const result = await saveBlob(new Blob([currentRaw.bytes], { type: 'application/octet-stream' }), downloadName)
        setStatus(result?.saved === false ? '已取消保存原始抓包' : '原始抓包已按原字节保存')
      } catch (error) { setStatus(`原始抓包保存失败：${error.message}`) }
    }
    if (target.matches('[data-ar-reparse]')) {
      if (!currentRaw?.bytes || typeof onReparse !== 'function') return
      target.disabled = true; const label = target.textContent; target.textContent = '正在重算…'
      try {
        const fresh = await onReparse(currentRaw)
        if (fresh?.account) currentAccount = fresh.account
        if (fresh?.rawRecord !== undefined) currentRaw = fresh.rawRecord
        paint(); loadSupplemental(); setStatus('已用当前解析规则重新读取原始抓包')
      } catch (error) { setStatus(`重新解析失败：${error.message}`) }
      finally { if (target.isConnected) { target.disabled = false; target.textContent = label } }
    }
    if (target.matches('[data-ar-delete-raw]')) {
      if (!currentRaw || typeof onDeleteRaw !== 'function') return
      if (!window.confirm('删除本机保留的这份原始抓包？账号库存不会被删除，但原始文件需要重新导入才能恢复。')) return
      target.disabled = true
      try { await onDeleteRaw(currentRaw); currentRaw = null; paint(); setStatus('已删除本机保留的原始抓包；账号库存仍保留') }
      catch (error) { setStatus(`删除失败：${error.message}`) }
    }
    if (target.matches('[data-ar-export="png"]')) {
      if (!model) return
      target.disabled = true; const label = target.textContent; target.textContent = '正在出图…'; setStatus('')
      try {
        const canvas = await renderAccountReportCanvas(model)
        const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'))
        if (!blob) throw new Error('无法生成图片')
        const result = await saveBlob(blob, reportFileName('master', 'png'))
        setStatus(result?.saved === false ? '已取消保存统计图' : '统计图已保存为 PNG')
      } catch (error) { setStatus(`统计图保存失败：${error.message}`) }
      finally { if (target.isConnected) { target.disabled = false; target.textContent = label } }
    }
    if (target.matches('[data-ar-export="json"]')) {
      if (!model) return
      try {
        const json = JSON.stringify({ format: 'fgo-account-keepsake', version: ACCOUNT_REPORT_VERSION, generatedAt: new Date(model.generatedAt).toISOString(), ...model }, null, 2)
        const result = await saveBlob(new Blob([json], { type: 'application/json' }), reportFileName('master', 'json'))
        setStatus(result?.saved === false ? '已取消保存统计 JSON' : '统计摘要已保存为 JSON（不含原始抓包）')
      } catch (error) { setStatus(`统计 JSON 保存失败：${error.message}`) }
    }
  })
}
