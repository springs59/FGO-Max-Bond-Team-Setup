import { saveBlob } from '../../native/shared/file-save.js'
import { renderAccountReportCanvas } from './account-report-canvas.js'

export const ACCOUNT_REPORT_VERSION = 1
let questsCache = []

const fmt = (value) => value == null ? '—' : new Intl.NumberFormat('en-US').format(Number(value) || 0)
const pct = (a, b) => b > 0 ? `${(a / b * 100).toFixed(1)}%` : '—'
const esc = (value) => String(value ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]))
const CLASS_NAMES = {
  saber: '剑士', archer: '弓兵', lancer: '枪兵', rider: '骑兵', caster: '术阶', assassin: '杀阶', berserker: '狂阶',
  shielder: '盾阶', ruler: '裁定者', avenger: '复仇者', moonCancer: '月癌', alterEgo: 'AE', foreigner: '降临者',
  pretender: '伪阶', beast: '兽阶', beastEresh: '兽阶', unBeastOlgaMarie: '兽阶',
}
const dayInRegion = (timestamp, region) => {
  if (!timestamp) return ''
  try {
    return new Intl.DateTimeFormat('zh-CN', {
      timeZone: region === 'JP' ? 'Asia/Tokyo' : 'Asia/Shanghai', year: 'numeric', month: '2-digit', day: '2-digit',
    }).format(new Date(timestamp * 1000))
  } catch { return '' }
}
const groupDigits = (text) => String(text || '').replace(/\B(?=(\d{3})+(?!\d))/g, ',')
const bars = (rows, max, countKey = 'count') => rows.map((row) => {
  const count = row[countKey] || 0
  const width = max > 0 ? Math.max(0, Math.min(100, count / max * 100)) : 0
  return `<div class="ar-bar-row"><span class="ar-bar-label">${esc(row.label)}</span><div class="ar-bar-track" aria-hidden="true"><i style="width:${width.toFixed(2)}%"></i></div><span class="ar-bar-value">${esc(row.display ?? fmt(count))}</span></div>`
}).join('')

/**
 * Turn the small capture summary and the current, auto-updated game catalog
 * into a renderable keepsake. Catalog entries missing from the current bundle
 * are reported separately rather than being guessed.
 */
export function buildAccountReportModel(account, { servants = [], ces = [], quests = questsCache, gachaNames = new Map(), questNames = new Map(), now = Date.now() } = {}) {
  const stats = account?.statistics
  if (!stats) return null
  const region = account.region || stats.region || 'CN'
  const regionName = region === 'JP' ? '日服' : '国服'
  const servantMap = new Map(servants.map((servant) => [Number(servant.id), servant]))
  const ceMap = new Map(ces.map((ce) => [Number(ce.id), ce]))
  const ownedIds = [...new Set([
    ...(stats.collection.ownedIds || []).map(Number),
    ...(account.servants || []).map((servant) => Number(servant.id)).filter((id) => id > 0 && id < 9300000),
  ])].sort((a, b) => a - b)
  const owned = ownedIds.map((id) => servantMap.get(Number(id))).filter(Boolean)
  const ownedSet = new Set(owned.map((servant) => Number(servant.id)))
  const unknownIds = ownedIds.filter((id) => !servantMap.has(Number(id)))
  const rarityRows = [5, 4, 3, 2, 1, 0].map((rarity) => {
    const ownedCount = owned.filter((servant) => Number(servant.rarity) === rarity).length
    return { label: `${rarity}★`, owned: ownedCount, released: servants.filter((servant) => Number(servant.rarity) === rarity).length }
  }).filter((row) => row.owned || row.released)
  const maxRarity = Math.max(1, ...rarityRows.map((row) => row.released))
  const classGroups = new Map()
  for (const servant of servants) {
    const key = servant.className || 'other'
    classGroups.set(key, (classGroups.get(key) || 0) + 1)
  }
  const classRows = [...classGroups].map(([key, released]) => ({
    label: CLASS_NAMES[key] || key,
    count: owned.filter((servant) => (servant.className || 'other') === key).length,
    released, display: `${owned.filter((servant) => (servant.className || 'other') === key).length} / ${released}`,
  })).sort((a, b) => b.count - a.count || b.released - a.released)
  const maxClass = Math.max(1, ...classRows.map((row) => row.count))

  const records = stats.collection.servantRecords || []
  const ssr = records.filter((row) => {
    const servant = servantMap.get(Number(row.id))
    return servant?.rarity === 5 && Number(row.id) !== 800100 && Number(row.id) !== 2801200
  })
  const ssrAcquired = ssr.reduce((sum, row) => sum + (row.totalGet || 0), 0)
  const ssrCurrentNp = ssr.reduce((sum, row) => sum + (row.np || 0), 0)
  const pulls = stats.gacha?.totalPulls || 0
  const rate = pulls > 0 && ssrAcquired > 0 && ssrAcquired <= pulls ? ssrAcquired / pulls * 100 : null

  const bondCeSet = new Set(ces.filter((ce) => ce.bondEquipOwner && ce.id != null).map((ce) => Number(ce.id)))
  const heldBondCes = (stats.collection.ceCards || []).filter((entry) => bondCeSet.has(Number(entry.id)))
  const bondByYear = new Map()
  for (const entry of heldBondCes) {
    const year = Number(entry.year) || 0
    bondByYear.set(year, (bondByYear.get(year) || 0) + 1)
  }
  const bondYearRows = [...bondByYear].filter(([year]) => year > 0).sort((a, b) => a[0] - b[0]).map(([year, count]) => ({ year, count }))
  const maxBondYear = Math.max(1, ...bondYearRows.map((row) => row.count))
  const eligibleBondCes = ces.filter((ce) => ce.bondEquipOwner && ownedSet.has(Number(ce.bondEquipOwner))).length

  const favorites = []
  for (const [field, role] of [['favoriteSvtId', '中意'], ['pushSvtId', '推荐']]) {
    const id = Number(stats.master?.[field])
    if (!id) continue
    const servant = servantMap.get(id)
    favorites.push({ role, name: servant?.name || `从者 #${id}` })
  }
  const supportDecks = (stats.supportDecks || []).map((deck) => deck.name || `编组 #${deck.id}`).filter(Boolean)
  const topGachas = (stats.gacha?.topGachas || []).slice(0, 5).map((row) => ({
    ...row, name: gachaNames instanceof Map ? gachaNames.get(Number(row.gachaId)) : undefined,
  }))

  const topQuests = (stats.quests?.top || []).slice(0, 5).map((row) => {
    const lookup = quests.find((quest) => Number(quest.id) === Number(row.questId) && Number(quest.phase) === Number(row.phase))
      || quests.find((quest) => Number(quest.id) === Number(row.questId))
    return { ...row, name: lookup?.name || questNames.get(Number(row.questId)) || `关卡 #${row.questId}` }
  })

  const resources = [
    { key: 'grail', glyph: '杯', label: '圣杯', stock: stats.resources?.grail?.inventory, detail: `已用 ${fmt(stats.resources?.grail?.used)}` },
    { key: 'crystal', glyph: '晶', label: '传承结晶', stock: stats.resources?.crystal?.inventory, detail: `主动 ${fmt(stats.resources?.crystal?.usedActive)} · 追加 ${fmt(stats.resources?.crystal?.usedAppend)}` },
    { key: 'lantern', glyph: '梦', label: '迦勒底梦火', stock: stats.resources?.lantern?.inventory, detail: `已用 ${fmt(stats.resources?.lantern?.used)}` },
    { key: 'greatLantern', glyph: '火', label: '大梦火', stock: stats.resources?.greatLantern?.inventory, detail: `已用 ${fmt(stats.resources?.greatLantern?.used)}` },
    { key: 'unregistered', glyph: '魂', label: '无记名灵基', stock: stats.resources?.unregistered?.inventory, detail: '当前库存' },
  ]

  const createdAt = stats.master?.createdAt
  const day = dayInRegion(createdAt, region)
  const tenure = createdAt ? Math.max(0, Math.floor((now - createdAt * 1000) / 86400000)) : stats.master?.tenureDays
  const quartzs = [stats.master?.quartzFree, stats.master?.quartzPaid].filter((x) => x != null)
  const level = stats.master?.level || account.masterLv || 0
  const model = {
    version: ACCOUNT_REPORT_VERSION, statsVersion: stats.version, region, regionName,
    generatedAt: now, capturedAt: stats.capturedAt || null,
    master: {
      name: stats.master?.name || '未留下名字',
      level, createdDay: day, tenureDays: tenure,
      totalLoginDays: stats.master?.totalLoginDays,
      consecutiveLoginDays: stats.master?.consecutiveLoginDays,
      quartz: quartzs.length ? quartzs.reduce((sum, n) => sum + n, 0) : null,
      qp: stats.master?.qp || '',
    },
    ownedCount: owned.length, ownedUnknown: unknownIds.length, releasedCount: servants.length,
    rarityRows: rarityRows.map((row) => ({ ...row, display: `${row.owned} / ${row.released}` })),
    maxRarity,
    classRows: classRows.slice(0, 9).map((row) => ({ ...row, label: row.label })),
    maxClass,
    skills: {
      active10: stats.collection.active10, active9: stats.collection.active9,
      all10: stats.collection.all10, all9: stats.collection.all9, append10: stats.collection.append10,
      lv100: (stats.collection.lv100Ids || []).length, lv120: (stats.collection.lv120Ids || []).length,
    },
    ssrCurrentNp, ssrAcquired, rate,
    bonds: {
      lv10Plus: stats.bonds?.lv10Plus || 0, lv15Plus: stats.bonds?.lv15Plus || 0,
      heldCes: heldBondCes.length, eligible: eligibleBondCes, catalog: bondCeSet.size,
      yearRows: bondYearRows.map((row) => ({ ...row, width: Math.max(2, row.count / maxBondYear * 100) })),
      maxYear: maxBondYear,
    },
    gacha: { pulls, friendPulls: stats.gacha?.friendPulls || 0, top: topGachas },
    quests: { recorded: stats.quests?.recorded || 0, totalClears: stats.quests?.totalClears || 0, top: topQuests },
    resources,
    favorites, supportDecks,
    warnings: stats.warnings || [],
    hasPartialStats: unknownIds.length > 0 || (stats.warnings || []).length > 0,
  }
  return model
}

export function configureAccountReportCatalog({ quests = [] } = {}) { questsCache = Array.isArray(quests) ? quests : [] }

const sectionHead = (number, title, latin, note = '') => `<div class="ar-section-head"><span class="ar-index">${number}</span><div><h3>${esc(title)}</h3>${note ? `<p>${esc(note)}</p>` : ''}</div><small>${esc(latin)}</small></div>`

export function accountReportHtml(model, { hasAccount = false } = {}) {
  if (!model) return hasAccount
    ? `<div class="ar-empty"><strong>这份账号没有可用的统计明细</strong><p>Chaldea userdata 或旧版本保存的账号不包含抽卡、资源和关卡等原始统计表。请重新导入原始抓包（.raw.php / login.php / toplogin 完整文件）；文件会原样留在本机，之后可以从这里重算。</p></div>`
    : `<div class="ar-empty"><strong>还没有可生成的账号纪念册</strong><p>先在「区服与账号」导入原始抓包（.raw.php / login.php / toplogin）或 Chaldea 用户数据；再回到「更多工具 → 账号纪念册」。只有原始抓包包含完整统计明细。</p></div>`
  const m = model
  const barsHtml = bars(m.rarityRows, m.maxRarity, 'owned')
  const classBars = bars(m.classRows, m.maxClass, 'count')
  const yearBars = m.bonds.yearRows.map((row) => `<div class="ar-year"><div class="ar-year-track"><i style="height:${Math.max(4, row.width * 0.72).toFixed(1)}%"></i></div><b>${fmt(row.count)}</b><span>${row.year}</span></div>`).join('')
  const kpis = [
    ['已契约英灵', fmt(m.ownedCount), '位'],
    ['羁绊 15', fmt(m.bonds.lv15Plus), '位'],
    ['累计抽卡', fmt(m.gacha.pulls), '抽'],
    ['持有羁绊礼装', fmt(m.bonds.heldCes), '张'],
  ].map(([label, value, unit]) => `<div class="ar-kpi"><span>${esc(label)}</span><strong>${esc(value)}</strong><small>${esc(unit)}</small></div>`).join('')
  const resourceCards = m.resources.map((row) => `<div class="ar-resource"><span class="ar-glyph">${esc(row.glyph)}</span><div><span>${esc(row.label)}</span><strong>${row.stock == null ? '未提供' : esc(fmt(row.stock))}</strong><small>${esc(row.detail)}</small></div></div>`).join('')
  const gachaRows = m.gacha.top.map((row, index) => `<li><span class="ar-list-no">${String(index + 1).padStart(2, '0')}</span><span class="ar-list-name">${esc(row.name || `卡池 #${row.gachaId}`)}</span><strong>${fmt(row.pulls)}<small> 抽</small></strong></li>`).join('') || '<li class="ar-muted">暂无卡池累计记录</li>'
  const questRows = m.quests.top.map((row, index) => `<li><span class="ar-list-no">${String(index + 1).padStart(2, '0')}</span><span class="ar-list-name">${esc(row.name)}${row.phase > 1 ? ` <small>第 ${row.phase} 阶段</small>` : ''}</span><strong>${fmt(row.clears)}<small> 次</small></strong></li>`).join('') || '<li class="ar-muted">暂无通关记录</li>'
  const favoriteText = m.favorites.length ? m.favorites.map((row) => `${row.role}：${row.name}`).join(' · ') : '未设置单推 / 中意从者'
  const supportText = m.supportDecks.length ? m.supportDecks.join(' · ') : '暂无已保存的助战编组'
  return `<div class="ar-sheet">
    <header class="ar-hero">
      <div class="ar-hero-copy">
        <p class="ar-kicker">FGO · MASTER KEEPSAKE</p>
        <h2>御主纪念册</h2>
        <p class="ar-hero-line">把每一次相遇，收进这一本。</p>
        <p class="ar-owner"><strong>${esc(m.master.name)}</strong><span>${esc(m.regionName)} · Lv.${esc(fmt(m.master.level))}</span></p>
        <p class="ar-hero-date">启程 ${esc(m.master.createdDay || '—')} · 成为御主 ${fmt(m.master.tenureDays)} 天</p>
      </div>
      <dl class="ar-hero-numbers">
        <div><dt>累计登录</dt><dd>${fmt(m.master.totalLoginDays)}<small>天</small></dd></div>
        <div><dt>连续登录</dt><dd>${fmt(m.master.consecutiveLoginDays)}<small>天</small></dd></div>
        <div><dt>圣晶石</dt><dd>${m.master.quartz == null ? '—' : fmt(m.master.quartz)}<small>个</small></dd></div>
      </dl>
    </header>
    <div class="ar-kpis">${kpis}</div>
    <div class="ar-body">
      <section class="ar-section">
        ${sectionHead('01', '英灵图鉴', 'COLLECTION', `已契约 ${m.ownedCount} 位${m.ownedUnknown ? `（另有 ${m.ownedUnknown} 位当前数据未收录）` : ''} / 当前已实装 ${m.releasedCount} 位`)}
        <div class="ar-two-col">
          <div class="ar-panel"><h4>稀有度分布 <small>持有 / 已实装</small></h4>${barsHtml}</div>
          <div class="ar-panel"><h4>职阶分布 <small>持有 / 已实装</small></h4>${classBars}</div>
        </div>
        <div class="ar-chips">
          <span><b>${fmt(m.skills.lv100)}</b> Lv.100+</span><span><b>${fmt(m.skills.lv120)}</b> Lv.120</span>
          <span><b>${fmt(m.skills.active10)}</b> 主动技能 Lv.10</span><span><b>${fmt(m.skills.all10)}</b> 三技能 Lv.10</span>
          <span><b>${fmt(m.skills.append10)}</b> 追加技能 Lv.10</span><span><b>${fmt(m.ssrCurrentNp)}</b> 五星宝具合计</span>
        </div>
      </section>
      <div class="ar-pair">
        <section class="ar-section ar-bond">
          ${sectionHead('02', '羁绊记录', 'BONDS')}
          <div class="ar-mini-grid"><div><span>羁绊 10+</span><strong>${fmt(m.bonds.lv10Plus)}<small> 位</small></strong></div><div><span>羁绊 15</span><strong>${fmt(m.bonds.lv15Plus)}<small> 位</small></strong></div><div><span>持有羁绊礼装</span><strong>${fmt(m.bonds.heldCes)}<small> 张</small></strong></div><div><span>可持有种类</span><strong>${fmt(m.bonds.eligible)}<small> / ${fmt(m.bonds.catalog)} 种</small></strong></div></div>
          <h4>羁绊礼装 · 获得年份</h4>
          <div class="ar-years">${yearBars || '<span class="ar-muted">暂无带时间的羁绊礼装记录</span>'}</div>
        </section>
        <section class="ar-section ar-summon">
          ${sectionHead('03', '召唤记录', 'SUMMON')}
          <div class="ar-summon-grid"><div><span>累计抽卡<small>不含友情池</small></span><strong>${fmt(m.gacha.pulls)}<small> 抽</small></strong></div><div><span>五星累计获得<small>按图鉴累计记录</small></span><strong>${fmt(m.ssrAcquired)}<small> 次</small></strong></div><div><span>记录参考出率</span><strong>${m.rate == null ? '—' : m.rate.toFixed(2) + '%'}</strong></div><div><span>友情池累计</span><strong>${fmt(m.gacha.friendPulls)}<small> 抽</small></strong></div></div>
          <h4>常抽卡池 <small>最多显示 5 个</small></h4>
          <ol class="ar-list">${gachaRows}</ol>
        </section>
      </div>
      <section class="ar-section">
        ${sectionHead('04', '成长资源', 'RESOURCES')}
        <div class="ar-resource-grid">${resourceCards}</div>
        <p class="ar-footnote">资源使用量按当前可追溯记录计算，并非完整的终身消耗账本。${m.master.qp ? ` 当前 QP：${esc(groupDigits(m.master.qp))}。` : ''}</p>
      </section>
      <div class="ar-pair">
        <section class="ar-section ar-quests">
          ${sectionHead('05', '关卡足迹', 'BATTLES', `快照记录 ${fmt(m.quests.recorded)} 个关卡阶段 · 累计通关 ${fmt(m.quests.totalClears)} 次`)}
          <ol class="ar-list">${questRows}</ol>
        </section>
        <section class="ar-section ar-social">
          ${sectionHead('06', '同行与编成', 'COMPANIONS')}
          <div class="ar-note-card"><span>心之所向</span><p>${esc(favoriteText)}</p></div>
          <div class="ar-note-card"><span>已保存助战编组</span><p>${esc(supportText)}</p></div>
          <div class="ar-note-card"><span>数据提示</span><p>${m.hasPartialStats ? '部分可选字段或从者尚未被当前数据收录，缺失项已按「— / 未提供」处理或单列。' : '已读取主要数据表；新从者、礼装与关卡会跟随游戏数据自动更新。'}</p></div>
        </section>
      </div>
      <footer class="ar-footer"><span>御主纪念册 · 本地生成</span><span>内容整合自 FGO 抓包统计工具与 Chaldea 年度报告口径</span></footer>
    </div>
  </div>`
}

const knownGachaNames = new Map()
export async function loadGachaNames(ids = [], region = 'CN') {
  await Promise.allSettled(ids.filter(Boolean).map(async (id) => {
    const key = `${region}:${Number(id)}`
    if (knownGachaNames.has(key)) return
    const response = await fetch(`https://api.atlasacademy.io/nice/${region === 'JP' ? 'JP' : 'CN'}/gacha/${Number(id)}`, {
      signal: AbortSignal.timeout(7000), credentials: 'omit',
    })
    if (!response.ok) return
    const info = await response.json()
    if (info?.name) knownGachaNames.set(key, String(info.name))
  }))
  return new Map(ids.map((id) => [Number(id), knownGachaNames.get(`${region}:${Number(id)}`)]).filter(([, name]) => name))
}

const knownQuestNames = new Map()
export async function loadQuestNames(ids = [], region = 'CN') {
  await Promise.allSettled(ids.filter(Boolean).map(async (id) => {
    const key = `${region}:${Number(id)}`
    if (knownQuestNames.has(key)) return
    const response = await fetch(`https://api.atlasacademy.io/nice/${region === 'JP' ? 'JP' : 'CN'}/quest/${Number(id)}`, {
      signal: AbortSignal.timeout(7000), credentials: 'omit',
    })
    if (!response.ok) return
    const info = await response.json()
    if (info?.name) knownQuestNames.set(key, String(info.name))
  }))
  return new Map(ids.map((id) => [Number(id), knownQuestNames.get(`${region}:${Number(id)}`)]).filter(([, name]) => name))
}

const rawBarHtml = (record) => record
  ? `<div class="ar-raw-info"><span class="ar-raw-kicker">原始抓包</span><div><strong>${esc(record.name || 'capture.raw.php')}</strong><p>${fmt(record.size)} 字节 · 已原样保留在本机${record.sha256 ? ` · SHA-256 <code title="${esc(record.sha256)}">${esc(record.sha256.slice(0, 16))}…</code>` : ''}</p></div></div>
    <div class="ar-raw-actions"><button type="button" data-ar-download>下载原始抓包</button><button type="button" data-ar-reparse>按当前规则重算</button><button type="button" data-ar-delete-raw>删除保留</button></div>`
  : `<div class="ar-raw-info"><span class="ar-raw-kicker">原始抓包</span><div><strong>未保留这个账号的原始文件</strong><p>用原始抓包（.raw.php）重新导入一次，即可在本机保留原件，供未来重新解析或导出。文件不会上传。</p></div></div>`

export async function openAccountReportDialog({
  account = null, servants = [], ces = [], quests = [], rawRecord = null,
  onReparse = null, onDeleteRaw = null,
} = {}) {
  if (document.querySelector('dialog.account-report-dialog')) return
  const dialog = document.createElement('dialog')
  dialog.className = 'account-report-dialog'
  dialog.setAttribute('aria-label', '账号纪念册')
  dialog.innerHTML = `<header class="ar-dialog-head"><div><span class="ar-dialog-kicker">ACCOUNT KEEPSAKE</span><h2>账号纪念册</h2></div>
    <div class="ar-dialog-actions"><button type="button" data-ar-export="json">统计 JSON</button><button type="button" data-ar-export="png" class="primary">保存 PNG</button><button type="button" data-ar-close>关闭</button></div></header>
    <div class="ar-raw-bar"></div><div class="ar-status" role="status" aria-live="polite"></div>
    <div class="ar-scroll"><div class="ar-report-host"></div></div>`
  document.body.append(dialog)
  const rawBar = dialog.querySelector('.ar-raw-bar')
  const status = dialog.querySelector('.ar-status')
  const scroll = dialog.querySelector('.ar-scroll')
  const host = dialog.querySelector('.ar-report-host')
  let currentAccount = account
  let currentRaw = rawRecord
  let gachaNames = new Map()
  let questNames = new Map()
  let model = null

  const paint = () => {
    model = buildAccountReportModel(currentAccount, { servants, ces, quests, gachaNames, questNames })
    host.innerHTML = accountReportHtml(model, { hasAccount: Boolean(currentAccount) })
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

  const loadGachaLabels = () => {
    const ids = (currentAccount?.statistics?.gacha?.topGachas || []).map((row) => row.gachaId)
    const region = currentAccount?.region || currentAccount?.statistics?.region || 'CN'
    loadGachaNames(ids, region).then((names) => {
      if (!dialog.isConnected || !names?.size) return
      gachaNames = new Map([...gachaNames, ...names])
      const oldScroll = scroll.scrollTop
      paint(); scroll.scrollTop = oldScroll
    })
  }
  const loadQuestLabels = () => {
    const ids = (currentAccount?.statistics?.quests?.top || []).map((row) => row.questId)
    const region = currentAccount?.region || currentAccount?.statistics?.region || 'CN'
    loadQuestNames(ids, region).then((names) => {
      if (!dialog.isConnected || !names?.size) return
      const next = new Map([...questNames, ...names])
      if (next.size === questNames.size) return
      questNames = next
      const oldScroll = scroll.scrollTop
      paint(); scroll.scrollTop = oldScroll
    })
  }
  loadGachaLabels()
  loadQuestLabels()

  dialog.querySelector('[data-ar-close]')?.addEventListener('click', () => dialog.close())
  dialog.addEventListener('click', (event) => { if (event.target === dialog) dialog.close() })
  dialog.addEventListener('close', () => dialog.remove())

  dialog.addEventListener('click', async (event) => {
    const target = event.target.closest('button')
    if (!target) return
    if (target.matches('[data-ar-download]')) {
      if (!currentRaw?.bytes) return
      setStatus('')
      try {
        const result = await saveBlob(new Blob([currentRaw.bytes], { type: 'application/octet-stream' }), currentRaw.name || 'capture.raw.php')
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
        paint(); loadGachaLabels(); loadQuestLabels(); setStatus('已用当前解析规则重新读取原始抓包')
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
