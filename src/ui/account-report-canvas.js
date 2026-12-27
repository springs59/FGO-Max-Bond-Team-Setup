// Dependency-free canvas poster. The DOM report remains the primary view;
// this produces a shareable PNG without sending account data to any service.

const W = 1200
const H = 2020
const nfmt = (value) => value == null ? '—' : new Intl.NumberFormat('en-US').format(Number(value) || 0)
const font = (weight, size, family = '"Microsoft YaHei", "Noto Sans SC", sans-serif') => `${weight} ${size}px ${family}`
const round = (ctx, x, y, w, h, r = 16) => {
  ctx.beginPath(); ctx.roundRect(x, y, w, h, r); ctx.closePath()
}
function clipped(ctx, text, maxWidth) {
  let value = String(text ?? '')
  if (ctx.measureText(value).width <= maxWidth) return value
  while (value.length > 1 && ctx.measureText(value + '…').width > maxWidth) value = value.slice(0, -1)
  return value + '…'
}
function panel(ctx, x, y, w, h, r = 18) {
  round(ctx, x, y, w, h, r); ctx.fillStyle = '#ffffff'; ctx.fill(); ctx.strokeStyle = '#d7e2ee'; ctx.lineWidth = 1.5; ctx.stroke()
}
function heading(ctx, x, y, number, title, latin) {
  ctx.fillStyle = '#2e63bd'; round(ctx, x, y - 25, 38, 34, 9); ctx.fill()
  ctx.fillStyle = '#ffffff'; ctx.font = font(700, 16, 'Arial, sans-serif'); ctx.textAlign = 'center'; ctx.fillText(number, x + 19, y)
  ctx.textAlign = 'left'; ctx.fillStyle = '#1a3048'; ctx.font = font(700, 28); ctx.fillText(title, x + 52, y + 2)
  ctx.fillStyle = '#7a8fa8'; ctx.font = font(600, 13, 'Arial, sans-serif'); ctx.textAlign = 'right'; ctx.fillText(latin, x + 1104 - (x - 48), y - 1); ctx.textAlign = 'left'
}
function drawBar(ctx, x, y, w, label, value, max, display) {
  ctx.font = font(500, 17); ctx.fillStyle = '#536a82'; ctx.fillText(label, x, y)
  const start = x + 58, width = w - 148
  ctx.fillStyle = '#e7eff8'; round(ctx, start, y - 14, width, 14, 7); ctx.fill()
  const filled = Math.max(0, Math.min(1, max > 0 ? value / max : 0)) * width
  if (filled > 0) { const grad = ctx.createLinearGradient(start, 0, start + width, 0); grad.addColorStop(0, '#4e8edb'); grad.addColorStop(1, '#62bfd1'); ctx.fillStyle = grad; round(ctx, start, y - 14, Math.max(8, filled), 14, 7); ctx.fill() }
  ctx.fillStyle = '#334960'; ctx.font = font(600, 16, 'Arial, sans-serif'); ctx.textAlign = 'right'; ctx.fillText(display ?? nfmt(value), x + w, y); ctx.textAlign = 'left'
}

export async function renderAccountReportCanvas(model, { scale = 2 } = {}) {
  if (!model) throw new Error('没有可导出的账号纪念册')
  const canvas = document.createElement('canvas')
  canvas.width = W * scale; canvas.height = H * scale
  const ctx = canvas.getContext('2d')
  ctx.scale(scale, scale)
  ctx.textBaseline = 'alphabetic'
  ctx.fillStyle = '#edf3f9'; ctx.fillRect(0, 0, W, H)

  // Cover
  const cover = ctx.createLinearGradient(0, 0, W, 300)
  cover.addColorStop(0, '#173b69'); cover.addColorStop(0.62, '#285eaf'); cover.addColorStop(1, '#3a80c9')
  ctx.fillStyle = cover; ctx.fillRect(0, 0, W, 300)
  ctx.fillStyle = 'rgba(255,255,255,.09)'; ctx.beginPath(); ctx.arc(1010, 36, 200, 0, Math.PI * 2); ctx.fill()
  ctx.fillStyle = 'rgba(255,255,255,.07)'; ctx.beginPath(); ctx.arc(1090, 250, 140, 0, Math.PI * 2); ctx.fill()
  ctx.fillStyle = '#b9dcff'; ctx.font = font(700, 15, 'Arial, sans-serif'); ctx.fillText('FGO · MASTER KEEPSAKE', 56, 54)
  ctx.fillStyle = '#fff'; ctx.font = font(800, 62); ctx.fillText('御主纪念册', 56, 134)
  ctx.fillStyle = '#d6e8ff'; ctx.font = font(500, 21); ctx.fillText('把每一次相遇，收进这一本。', 56, 177)
  ctx.fillStyle = '#fff'; ctx.font = font(700, 30); ctx.fillText(clipped(ctx, model.master.name, 500), 56, 231)
  ctx.font = font(500, 20); ctx.fillStyle = '#d6e8ff'
  ctx.fillText(`${model.regionName} · Lv.${nfmt(model.master.level)}    启程 ${model.master.createdDay || '—'} · 成为御主 ${nfmt(model.master.tenureDays)} 天`, 56, 267)
  const hero = [
    ['累计登录', nfmt(model.master.totalLoginDays), '天'],
    ['连续登录', nfmt(model.master.consecutiveLoginDays), '天'],
    ['圣晶石', model.master.quartz == null ? '—' : nfmt(model.master.quartz), '个'],
  ]
  hero.forEach(([label, value, unit], index) => {
    const x = 760 + index * 138
    ctx.fillStyle = '#b9d6f7'; ctx.font = font(500, 15); ctx.fillText(label, x, 162)
    ctx.fillStyle = '#fff'; ctx.font = font(700, 31, 'Arial, sans-serif'); ctx.fillText(value, x, 197)
    const valueWidth = ctx.measureText(value).width
    ctx.fillStyle = '#cfe5ff'; ctx.font = font(500, 15); ctx.fillText(unit, x + valueWidth + 7, 197)
  })

  // KPI band
  const kpis = [
    ['已契约英灵', model.ownedCount, '位'],
    ['羁绊 15', model.bonds.lv15Plus, '位'],
    ['累计抽卡', model.gacha.pulls, '抽'],
    ['持有羁绊礼装', model.bonds.heldCes, '张'],
  ]
  kpis.forEach(([label, value, unit], index) => {
    const x = 48 + index * 280
    panel(ctx, x, 326, 264, 112, 16)
    ctx.fillStyle = '#667a92'; ctx.font = font(500, 16); ctx.fillText(label, x + 20, 360)
    ctx.fillStyle = '#1c3b63'; ctx.font = font(800, 39, 'Arial, sans-serif'); ctx.fillText(nfmt(value), x + 20, 411)
    const valueWidth = ctx.measureText(nfmt(value)).width
    ctx.fillStyle = '#7589a0'; ctx.font = font(500, 16); ctx.fillText(unit, x + 29 + valueWidth, 411)
  })

  // 01 Collection
  let y = 500
  heading(ctx, 48, y, '01', '英灵图鉴', 'COLLECTION')
  const top = y + 35, boxH = 330
  panel(ctx, 48, top, 538, boxH); panel(ctx, 606, top, 546, boxH)
  ctx.fillStyle = '#2b4663'; ctx.font = font(700, 19); ctx.fillText('稀有度分布', 70, top + 36)
  ctx.font = font(500, 14); ctx.fillStyle = '#7d91a7'; ctx.fillText('持有 / 已实装', 70, top + 59)
  model.rarityRows.forEach((row, index) => drawBar(ctx, 70, top + 98 + index * 37, 494, row.label, row.owned, model.maxRarity, `${row.owned} / ${row.released}`))
  ctx.fillStyle = '#2b4663'; ctx.font = font(700, 19); ctx.fillText('职阶分布', 628, top + 36)
  ctx.font = font(500, 14); ctx.fillStyle = '#7d91a7'; ctx.fillText('持有 / 已实装', 628, top + 59)
  model.classRows.slice(0, 8).forEach((row, index) => drawBar(ctx, 628, top + 98 + index * 31, 500, row.label, row.count, model.maxClass, `${row.count} / ${row.released}`))
  ctx.fillStyle = '#5b7089'; ctx.font = font(500, 18)
  ctx.fillText(`Lv.100+ ${model.skills.lv100}    Lv.120 ${model.skills.lv120}    主动技能 Lv.10 ${model.skills.active10}    三技能 Lv.10 ${model.skills.all10}    追加 Lv.10 ${model.skills.append10}`, 48, top + boxH + 45)
  ctx.textAlign = 'right'; ctx.fillText(`五星宝具合计 ${model.ssrCurrentNp}`, 1152, top + boxH + 45); ctx.textAlign = 'left'

  // 02 bonds + 03 summon
  y = 944
  heading(ctx, 48, y, '02', '羁绊记录', 'BONDS'); heading(ctx, 606, y, '03', '召唤记录', 'SUMMON')
  panel(ctx, 48, y + 35, 538, 350); panel(ctx, 606, y + 35, 546, 350)
  const by = y + 35
  const bondFacts = [['羁绊 10+', model.bonds.lv10Plus], ['羁绊 15', model.bonds.lv15Plus], ['持有羁绊礼装', model.bonds.heldCes], ['可持有种类', model.bonds.eligible]]
  bondFacts.forEach(([label, value], index) => {
    const x = 70 + (index % 2) * 252, yy = by + 68 + Math.floor(index / 2) * 61
    ctx.fillStyle = '#7c8fa5'; ctx.font = font(500, 15); ctx.fillText(label, x, yy)
    ctx.fillStyle = '#1d416c'; ctx.font = font(800, 30, 'Arial, sans-serif'); ctx.fillText(nfmt(value), x, yy + 31)
  })
  ctx.fillStyle = '#2b4663'; ctx.font = font(700, 17); ctx.fillText('羁绊礼装 · 获得年份', 70, by + 206)
  const years = model.bonds.yearRows.slice(-7)
  years.forEach((row, index) => {
    const x = 74 + index * 67, base = by + 322, h = Math.max(5, row.width * 0.72)
    ctx.fillStyle = '#e3edf8'; round(ctx, x, base - 82, 35, 82, 8); ctx.fill()
    const grad = ctx.createLinearGradient(0, base - h, 0, base); grad.addColorStop(0, '#70c4d8'); grad.addColorStop(1, '#2f6dc0'); ctx.fillStyle = grad
    round(ctx, x, base - h, 35, h, 7); ctx.fill()
    ctx.fillStyle = '#344b65'; ctx.font = font(700, 18, 'Arial, sans-serif'); ctx.textAlign = 'center'; ctx.fillText(String(row.count), x + 17.5, base - h - 9)
    ctx.fillStyle = '#73869c'; ctx.font = font(500, 14, 'Arial, sans-serif'); ctx.fillText(String(row.year), x + 17.5, base + 21); ctx.textAlign = 'left'
  })
  const sx = 628
  const summonFacts = [['累计抽卡（不含友情池）', nfmt(model.gacha.pulls)], ['五星累计获得（按记录）', nfmt(model.ssrAcquired)], ['记录参考出率', model.rate == null ? '—' : `${model.rate.toFixed(2)}%`], ['友情池累计', `${nfmt(model.gacha.friendPulls)} 抽`]]
  summonFacts.forEach(([label, value], index) => {
    const x = sx, yy = by + 45 + index * 37
    ctx.fillStyle = '#627991'; ctx.font = font(500, 17); ctx.fillText(label, x, yy)
    ctx.fillStyle = '#1c406d'; ctx.font = font(700, 22, 'Arial, sans-serif'); ctx.textAlign = 'right'; ctx.fillText(value, 1130, yy); ctx.textAlign = 'left'
  })
  ctx.strokeStyle = '#dce6f1'; ctx.beginPath(); ctx.moveTo(sx, by + 187); ctx.lineTo(1130, by + 187); ctx.stroke()
  ctx.fillStyle = '#2b4663'; ctx.font = font(700, 17); ctx.fillText('常抽卡池', sx, by + 218)
  model.gacha.top.slice(0, 3).forEach((row, index) => {
    const yy = by + 256 + index * 31
    ctx.fillStyle = '#70859c'; ctx.font = font(600, 15, 'Arial, sans-serif'); ctx.fillText(`0${index + 1}`, sx, yy)
    ctx.fillStyle = '#334c68'; ctx.font = font(500, 16); ctx.fillText(clipped(ctx, row.name || `卡池 #${row.gachaId}`, 340), sx + 34, yy)
    ctx.font = font(700, 17, 'Arial, sans-serif'); ctx.textAlign = 'right'; ctx.fillText(`${nfmt(row.pulls)} 抽`, 1130, yy); ctx.textAlign = 'left'
  })

  // 04 Resources
  y = 1378
  heading(ctx, 48, y, '04', '成长资源', 'RESOURCES')
  model.resources.forEach((row, index) => {
    const x = 48 + index * 222
    panel(ctx, x, y + 35, 212, 118, 15)
    ctx.fillStyle = '#e9f2ff'; ctx.beginPath(); ctx.arc(x + 37, y + 77, 20, 0, Math.PI * 2); ctx.fill()
    ctx.fillStyle = '#2c62ba'; ctx.font = font(700, 19); ctx.textAlign = 'center'; ctx.fillText(row.glyph, x + 37, y + 84); ctx.textAlign = 'left'
    ctx.fillStyle = '#667d96'; ctx.font = font(500, 14); ctx.fillText(row.label, x + 66, y + 65)
    ctx.fillStyle = '#1b3d64'; ctx.font = font(700, 24, 'Arial, sans-serif'); ctx.fillText(row.stock == null ? '未提供' : nfmt(row.stock), x + 66, y + 96)
    ctx.fillStyle = '#8092a7'; ctx.font = font(500, 12); ctx.fillText(clipped(ctx, row.detail, 176), x + 18, y + 131)
  })

  // 05 Quests + 06 Companions
  y = 1610
  heading(ctx, 48, y, '05', '关卡足迹', 'BATTLES'); heading(ctx, 606, y, '06', '同行与编成', 'COMPANIONS')
  panel(ctx, 48, y + 35, 538, 300); panel(ctx, 606, y + 35, 546, 300)
  const qy = y + 35
  ctx.fillStyle = '#7d91a7'; ctx.font = font(500, 15); ctx.fillText(`快照记录 ${nfmt(model.quests.recorded)} 个关卡阶段 · 累计通关 ${nfmt(model.quests.totalClears)} 次`, 70, qy + 34)
  model.quests.top.slice(0, 5).forEach((row, index) => {
    const yy = qy + 73 + index * 36
    ctx.fillStyle = '#7d91a7'; ctx.font = font(600, 15, 'Arial, sans-serif'); ctx.fillText(`0${index + 1}`, 70, yy)
    ctx.fillStyle = '#334c68'; ctx.font = font(500, 17); ctx.fillText(clipped(ctx, row.name, 360), 104, yy)
    ctx.font = font(700, 17, 'Arial, sans-serif'); ctx.textAlign = 'right'; ctx.fillText(`${nfmt(row.clears)} 次`, 560, yy); ctx.textAlign = 'left'
  })
  const favoriteText = model.favorites.length ? model.favorites.map((row) => `${row.role}：${row.name}`).join(' · ') : '未设置单推 / 中意从者'
  const supportText = model.supportDecks.length ? model.supportDecks.join(' · ') : '暂无已保存的助战编组'
  const notes = [['心之所向', favoriteText], ['已保存助战编组', supportText], ['数据提示', model.hasPartialStats ? '部分字段缺失；未收录从者单列。' : '新从者、礼装与关卡跟随游戏数据自动更新。']]
  notes.forEach(([label, text], index) => {
    const yy = qy + 54 + index * 77
    round(ctx, 628, yy - 29, 502, 67, 11); ctx.fillStyle = '#f2f7fc'; ctx.fill()
    ctx.fillStyle = '#6a819a'; ctx.font = font(500, 13); ctx.fillText(label, 644, yy - 8)
    ctx.fillStyle = '#304c68'; ctx.font = font(500, 17); ctx.fillText(clipped(ctx, text, 466), 644, yy + 20)
  })
  ctx.fillStyle = '#788da5'; ctx.font = font(500, 14); ctx.textAlign = 'center'
  ctx.fillText('御主纪念册 · 本地生成 · 整合 FGO 抓包统计工具与 Chaldea 年度报告口径', W / 2, 1987)
  ctx.textAlign = 'left'
  return canvas
}

export async function accountReportPng(model) {
  const canvas = await renderAccountReportCanvas(model)
  const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'))
  if (!blob) throw new Error('无法生成账号纪念册图片')
  return blob
}
