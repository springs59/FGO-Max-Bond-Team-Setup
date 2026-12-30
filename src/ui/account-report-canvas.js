// Dependency-free canvas poster. The DOM report remains the primary view;
// this produces a shareable PNG without sending account data to any service.
// It mirrors all summary categories; the very large full rosters stay in the
// app view / JSON export so a poster remains readable.

const W = 1200
const nfmt = (value) => value == null ? '—' : new Intl.NumberFormat('en-US').format(Number(value) || 0)
const font = (weight, size, family = '"Microsoft YaHei", "Noto Sans SC", sans-serif') => `${weight} ${size}px ${family}`
const round = (ctx, x, y, w, h, r = 16) => { ctx.beginPath(); ctx.roundRect(x, y, w, h, r); ctx.closePath() }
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
  ctx.fillStyle = '#7a8fa8'; ctx.font = font(600, 13, 'Arial, sans-serif'); ctx.textAlign = 'right'; ctx.fillText(latin, 1152, y - 1); ctx.textAlign = 'left'
}
function drawBar(ctx, x, y, w, label, ratio, display) {
  const labelText = String(label ?? ''), displayText = String(display ?? '')
  ctx.font = font(600, 16, 'Arial, sans-serif')
  const valueWidth = ctx.measureText(displayText).width
  const gap = 12
  // Measure the label with the same font it is drawn in. Long labels such as
  // "Lv.100–119" widen the label column instead of sliding under the track.
  let size = 17
  ctx.font = font(500, size)
  const maxLabel = Math.max(40, w - valueWidth - gap * 2 - 48)
  let labelWidth = ctx.measureText(labelText).width
  while (labelWidth > maxLabel && size > 12) { size -= 1; ctx.font = font(500, size); labelWidth = ctx.measureText(labelText).width }
  const shownLabel = labelWidth > maxLabel ? clipped(ctx, labelText, maxLabel) : labelText
  ctx.fillStyle = '#536a82'; ctx.fillText(shownLabel, x, y)
  const labelColumn = Math.max(62, Math.ceil(Math.min(labelWidth, maxLabel)) + gap)
  const start = x + labelColumn, width = Math.max(24, w - labelColumn - valueWidth - gap)
  ctx.fillStyle = '#e7eff8'; round(ctx, start, y - 14, width, 14, 7); ctx.fill()
  const filled = Math.max(0, Math.min(1, Number(ratio) || 0)) * width
  if (filled > 0) { const grad = ctx.createLinearGradient(start, 0, start + width, 0); grad.addColorStop(0, '#4e8edb'); grad.addColorStop(1, '#62bfd1'); ctx.fillStyle = grad; round(ctx, start, y - 14, Math.max(8, filled), 14, 7); ctx.fill() }
  ctx.fillStyle = '#334960'; ctx.font = font(600, 16, 'Arial, sans-serif'); ctx.textAlign = 'right'; ctx.fillText(displayText, x + w, y); ctx.textAlign = 'left'
}
function lines(ctx, x, y, label, value, maxWidth, gap = 25) {
  ctx.fillStyle = '#788da5'; ctx.font = font(500, 15); ctx.fillText(label, x, y)
  ctx.fillStyle = '#294a6c'; ctx.font = font(500, 17); ctx.fillText(clipped(ctx, value, maxWidth), x, y + gap)
}
function drawFacts(ctx, x, y, facts, columns, width, gap = 24) {
  const colW = width / columns
  facts.forEach(([label, value], index) => {
    const cx = x + (index % columns) * colW, cy = y + Math.floor(index / columns) * 46
    ctx.fillStyle = '#7a8fa7'; ctx.font = font(500, 13); ctx.fillText(label, cx, cy)
    ctx.fillStyle = '#223e5c'; ctx.font = font(600, 17); ctx.fillText(clipped(ctx, String(value ?? '—'), colW - gap), cx, cy + 22)
  })
}

export async function renderAccountReportCanvas(model, { scale = 2 } = {}) {
  if (!model) throw new Error('没有可导出的账号纪念册')
  const scratch = document.createElement('canvas')
  const MAX_CSS_H = 3600
  scratch.width = W * scale; scratch.height = MAX_CSS_H * scale
  const ctx = scratch.getContext('2d')
  ctx.scale(scale, scale)
  ctx.textBaseline = 'alphabetic'
  ctx.fillStyle = '#edf3f9'; ctx.fillRect(0, 0, W, MAX_CSS_H)

  // Cover
  const cover = ctx.createLinearGradient(0, 0, W, 300); cover.addColorStop(0, '#173b69'); cover.addColorStop(0.62, '#285eaf'); cover.addColorStop(1, '#3a80c9')
  ctx.fillStyle = cover; ctx.fillRect(0, 0, W, 300)
  ctx.fillStyle = 'rgba(255,255,255,.09)'; ctx.beginPath(); ctx.arc(1010, 36, 200, 0, Math.PI * 2); ctx.fill()
  ctx.fillStyle = 'rgba(255,255,255,.07)'; ctx.beginPath(); ctx.arc(1090, 250, 140, 0, Math.PI * 2); ctx.fill()
  ctx.fillStyle = '#b9dcff'; ctx.font = font(700, 15, 'Arial, sans-serif'); ctx.fillText('FGO · MASTER KEEPSAKE', 56, 54)
  ctx.fillStyle = '#fff'; ctx.font = font(800, 62); ctx.fillText('御主纪念册', 56, 134)
  ctx.fillStyle = '#d6e8ff'; ctx.font = font(500, 21); ctx.fillText('把每一次相遇，收进这一本。', 56, 177)
  ctx.fillStyle = '#fff'; ctx.font = font(700, 30); ctx.fillText(clipped(ctx, model.master.name, 500), 56, 231)
  ctx.font = font(500, 20); ctx.fillStyle = '#d6e8ff'; ctx.fillText(`${model.regionName} · Lv.${nfmt(model.master.level)}    启程 ${model.master.createdDay || '—'} · 成为御主 ${nfmt(model.master.tenureDays)} 天`, 56, 267)
  ;[['累计登录', nfmt(model.master.totalLoginDays), '天'], ['连续登录', nfmt(model.master.consecutiveLoginDays), '天'], ['圣晶石', model.master.quartz == null ? '—' : nfmt(model.master.quartz), '个']].forEach(([label, value, unit], index) => {
    const x = 760 + index * 138
    ctx.fillStyle = '#b9d6f7'; ctx.font = font(500, 15); ctx.fillText(label, x, 162)
    ctx.fillStyle = '#fff'; ctx.font = font(700, 31, 'Arial, sans-serif'); ctx.fillText(value, x, 197)
    const vw = ctx.measureText(value).width
    ctx.fillStyle = '#cfe5ff'; ctx.font = font(500, 15); ctx.fillText(unit, x + vw + 7, 197)
  })

  // KPI band
  const kpis = [['已契约英灵', model.ownedCount, '位'], ['羁绊 15', model.bonds.lv15Plus, '位'], ['累计抽卡', model.gacha.pulls, '抽'], ['持有礼装', model.ce.types, '种']]
  kpis.forEach(([label, value, unit], index) => {
    const x = 48 + index * 280
    panel(ctx, x, 326, 264, 104, 16)
    ctx.fillStyle = '#667a92'; ctx.font = font(500, 16); ctx.fillText(label, x + 20, 358)
    ctx.fillStyle = '#1c3b63'; ctx.font = font(800, 36, 'Arial, sans-serif'); ctx.fillText(nfmt(value), x + 20, 404)
    const vw = ctx.measureText(nfmt(value)).width
    ctx.fillStyle = '#7589a0'; ctx.font = font(500, 16); ctx.fillText(unit, x + 29 + vw, 404)
  })

  let y = 482
  // 01 profile
  heading(ctx, 48, y, '01', '御主档案', 'MASTER PROFILE')
  let top = y + 28, boxH = 290
  panel(ctx, 48, top, 1104, boxH)
  const profileFacts = [
    ['御主昵称', model.master.name], ['好友 ID', model.master.friendCode || '—'], ['区服 / 等级', `${model.regionName} · Lv.${nfmt(model.master.level)}`],
    ['好友 ID / 生日', `${model.master.friendCode || '—'} · ${model.master.birthday}`], ['启程日期', model.master.createdDay || '—'], ['最近登录', model.master.lastLoginDay || '—'],
    ['累计 / 连续登录', `${nfmt(model.master.totalLoginDays)} 天 / ${nfmt(model.master.consecutiveLoginDays)} 天`], ['QP', model.master.qp || '—'], ['圣晶石（免费+付费）', `${model.master.quartzFree == null ? '—' : nfmt(model.master.quartzFree)} + ${model.master.quartzPaid == null ? '—' : nfmt(model.master.quartzPaid)}`],
    ['魔力棱镜 / 稀有棱镜', `${nfmt(model.master.mana)} / ${nfmt(model.master.rarePri)}`], ['友情点', nfmt(model.master.friendPoint)], ['当前魔术礼装', model.master.equippedMysticCode || '—'],
    ['当前助战编组', model.master.mainSupportDeck || '—'], ['行动力上限', `${model.master.actMax ?? '—'} AP`], ['中意 / 推荐', model.favorites.map((row) => `${row.role}:${row.name}`).join(' · ') || '—'],
  ]
  drawFacts(ctx, 70, top + 32, profileFacts, 3, 1056)
  y = top + boxH + 28

  // 02 servants
  heading(ctx, 48, y, '02', '英灵图鉴', 'COLLECTION'); top = y + 28
  panel(ctx, 48, top, 536, 270); panel(ctx, 606, top, 546, 270)
  ctx.fillStyle = '#2b4663'; ctx.font = font(700, 19); ctx.fillText('稀有度分布', 68, top + 31)
  model.rarityRows.forEach((row, i) => drawBar(ctx, 68, top + 70 + i * 31, 490, row.label, row.ratio ?? (row.released > 0 ? row.owned / row.released : 0), `${row.owned} / ${row.released}`))
  ctx.fillStyle = '#2b4663'; ctx.font = font(700, 19); ctx.fillText('职阶分布', 626, top + 31)
  model.classRows.slice(0, 8).forEach((row, i) => drawBar(ctx, 626, top + 70 + i * 27, 500, row.label, row.ratio ?? (row.released > 0 ? row.count / row.released : 0), `${row.count} / ${row.released}`))
  let sy = top + 300
  ctx.fillStyle = '#304d6b'; ctx.font = font(500, 16)
  ctx.fillText(`已契约 ${model.ownedCount} 位 · Lv.100+ ${model.skills.lv100} · Lv.120 ${model.skills.lv120} · 主动技能 Lv.10 ${model.skills.active10} · 三技能 Lv.10 ${model.skills.all10} · 追加 Lv.10 ${model.skills.append10}`, 48, sy)
  sy += 24
  ctx.fillStyle = '#7a8fa7'; ctx.font = font(500, 15)
  ctx.fillText(`宝具等级  ${model.npRows.map((row) => `${row.np}:${row.count}`).join('  ')}     等级  ${model.levelRows.map((row) => `${row.label} ${row.count}`).join('  ')}`, 48, sy)
  sy += 20
  ctx.fillStyle = '#8b9db1'; ctx.font = font(500, 13)
  ctx.fillText(`全部 ${model.roster.length} 位从者名册请在应用内账号纪念册展开查看，或导出统计 JSON。`, 48, sy)
  y = sy + 28

  // 03 CEs and 04 bonds / 05 gacha
  heading(ctx, 48, y, '03', '概念礼装', 'CRAFT ESSENCES'); top = y + 28
  panel(ctx, 48, top, 1104, 98)
  ctx.fillStyle = '#2d4c6c'; ctx.font = font(600, 18)
  ctx.fillText(`持有 ${nfmt(model.ce.types)} 种 · ${nfmt(model.ce.copies)} 张实例 · 满破 ${nfmt(model.ce.maxLb)} 种 · Lv.100 ${nfmt(model.ce.lv100)} · 羁绊礼装 ${nfmt(model.ce.bondTypes)} 张`, 70, top + 38)
  ctx.fillStyle = '#7c91a9'; ctx.font = font(500, 15)
  ctx.fillText(`稀有度分布：${model.ce.rarityRows.map((row) => `${row.label} ${row.count}`).join(' · ') || '—'}`, 70, top + 67)
  ctx.fillText('完整概念礼装名册（最高等级 / 最高突破 / 持有张数）在应用内展开查看。', 70, top + 89)
  y = top + 98 + 26

  heading(ctx, 48, y, '04', '羁绊记录', 'BONDS'); heading(ctx, 606, y, '05', '召唤记录', 'SUMMON'); top = y + 28
  panel(ctx, 48, top, 536, 340); panel(ctx, 606, top, 546, 340)
  const bondFacts = [['羁绊 10+', nfmt(model.bonds.lv10Plus)], ['羁绊 15', nfmt(model.bonds.lv15Plus)], ['持有羁绊礼装', nfmt(model.bonds.heldCes)], ['可持有种类', `${nfmt(model.bonds.eligible)} / ${nfmt(model.bonds.catalog)}`]]
  bondFacts.forEach(([label, value], i) => { const x = 68 + (i % 2) * 250, yy = top + 38 + Math.floor(i / 2) * 55; ctx.fillStyle = '#7b90a8'; ctx.font = font(500, 14); ctx.fillText(label, x, yy); ctx.fillStyle = '#1c406d'; ctx.font = font(700, 27, 'Arial, sans-serif'); ctx.fillText(value, x, yy + 27) })
  ctx.fillStyle = '#2b4663'; ctx.font = font(700, 16); ctx.fillText('羁绊礼装 · 获得年份', 68, top + 172)
  model.bonds.yearRows.slice(-8).forEach((row, i) => {
    const x = 68 + i * 58, base = top + 312, h = Math.max(5, row.width * 0.72)
    ctx.fillStyle = '#e3edf8'; round(ctx, x, base - 82, 32, 82, 8); ctx.fill()
    const grad = ctx.createLinearGradient(0, base - h, 0, base); grad.addColorStop(0, '#70c4d8'); grad.addColorStop(1, '#2f6dc0'); ctx.fillStyle = grad; round(ctx, x, base - h, 32, h, 7); ctx.fill()
    ctx.fillStyle = '#344b65'; ctx.font = font(700, 14, 'Arial, sans-serif'); ctx.textAlign = 'center'; ctx.fillText(String(row.count), x + 16, base - h - 6)
    ctx.fillStyle = '#73869c'; ctx.font = font(500, 12, 'Arial, sans-serif'); ctx.fillText(String(row.year), x + 16, base + 18); ctx.textAlign = 'left'
  })
  const summonFacts = [
    ['累计抽卡（含福袋/不含友情池）', `${nfmt(model.gacha.pulls)} 抽`], ['普通卡池抽数', `${nfmt(model.gacha.ordinaryPulls)} 抽`],
    ['福袋 / 有偿石限定', `${nfmt(model.gacha.luckyBagRecords)} 次 · ${nfmt(model.gacha.luckyBagPulls)} 抽`], ['五星累计（剔除赠送）', `${nfmt(model.ssrAcquired)} 位`],
    ['福袋保底五星', `${nfmt(model.gacha.luckyBagRecords)} 位`], ['普通池估算出率', model.gacha.rate == null ? '—' : `${model.gacha.rate.toFixed(2)}%`],
    ['已剔除赠送五星', model.gacha.obtainsReady ? `${nfmt(model.gacha.excludedWelfare)} 位` : '加载中'], ['友情池累计', `${nfmt(model.gacha.friendPulls)} 抽`],
  ]
  summonFacts.forEach(([label, value], i) => { const x = 626 + (i % 2) * 260, yy = top + 34 + Math.floor(i / 2) * 38; ctx.fillStyle = '#667e97'; ctx.font = font(500, 12); ctx.fillText(label, x, yy); ctx.fillStyle = '#1c406d'; ctx.font = font(700, 18, 'Arial, sans-serif'); ctx.fillText(value, x, yy + 21) })
  const totalForBar = Math.max(1, model.gacha.pulls), luckyWidth = Math.max(2, Math.round((model.gacha.luckyBagPulls || 0) / totalForBar * 462))
  round(ctx, 626, top + 184, 500, 18, 9); ctx.fillStyle = '#e7eff8'; ctx.fill()
  round(ctx, 626, top + 184, Math.max(4, 500 - luckyWidth), 18, 9); ctx.fillStyle = '#4e8edb'; ctx.fill()
  if (luckyWidth > 0) { round(ctx, 626 + 500 - luckyWidth, top + 184, luckyWidth, 18, 9); ctx.fillStyle = '#e6944d'; ctx.fill() }
  ctx.fillStyle = '#537391'; ctx.font = font(500, 12)
  ctx.fillText(`■ 普通卡池 ${nfmt(model.gacha.ordinaryPulls)} 抽`, 626, top + 220)
  ctx.fillStyle = '#b37430'; ctx.fillText(`■ 福袋 ${nfmt(model.gacha.luckyBagPulls)} 抽（${nfmt(model.gacha.luckyBagRecords)} 次）`, 866, top + 220)
  ctx.fillStyle = '#7c91a9'; ctx.font = font(500, 11)
  ctx.fillText('可比抽数 = 总抽数 − 福袋保底 1 抽/次；估算出率同时扣除对应保底五星。', 626, top + 240)
  ctx.fillStyle = '#2b4663'; ctx.font = font(700, 15); ctx.fillText('普通卡池 · 常抽排行', 626, top + 263)
  model.gacha.top.slice(0, 2).forEach((row, i) => { const yy = top + 287 + i * 23; ctx.fillStyle = '#334c68'; ctx.font = font(500, 13); ctx.fillText(clipped(ctx, row.name, 360), 642, yy); ctx.font = font(700, 13, 'Arial, sans-serif'); ctx.textAlign = 'right'; ctx.fillText(`${nfmt(row.pulls)} 抽`, 1130, yy); ctx.textAlign = 'left' })
  y = top + 340 + 28

  // 06 resources + 07 equip/CC
  heading(ctx, 48, y, '06', '成长资源', 'RESOURCES'); top = y + 28
  panel(ctx, 48, top, 1104, 137)
  model.resources.forEach((row, i) => {
    const x = 68 + i * 214
    ctx.fillStyle = '#e9f2ff'; ctx.beginPath(); ctx.arc(x + 15, top + 33, 16, 0, Math.PI * 2); ctx.fill()
    ctx.fillStyle = '#2c62ba'; ctx.font = font(700, 16); ctx.textAlign = 'center'; ctx.fillText(row.glyph, x + 15, top + 39); ctx.textAlign = 'left'
    ctx.fillStyle = '#667d96'; ctx.font = font(500, 12); ctx.fillText(row.label, x + 38, top + 28)
    ctx.fillStyle = '#1b3d64'; ctx.font = font(700, 22, 'Arial, sans-serif'); ctx.fillText(row.stock == null ? '未提供' : nfmt(row.stock), x + 38, top + 55)
    ctx.fillStyle = '#8092a7'; ctx.font = font(500, 11); ctx.fillText(clipped(ctx, row.detail, 196), x, top + 82)
  })
  const grailText = model.grailRecipients.length ? model.grailRecipients.map((row) => `${row.name}×${row.grails}`).join(' · ') : '暂无圣杯使用记录'
  const lanternText = model.lanternRecipients.length ? model.lanternRecipients.map((row) => `${row.name}×${row.lanterns}`).join(' · ') : '暂无梦火使用记录'
  ctx.fillStyle = '#6d849c'; ctx.font = font(500, 13)
  ctx.fillText(clipped(ctx, `圣杯去向：${grailText}`, 1040), 68, top + 108)
  ctx.fillText(clipped(ctx, `梦火去向：${lanternText}`, 1040), 68, top + 128)
  y = top + 137 + 26
  heading(ctx, 48, y, '07', '魔术礼装与纹章', 'MYSTIC CODES & COMMAND CODES'); top = y + 28
  panel(ctx, 48, top, 1104, 76)
  ctx.fillStyle = '#334f6b'; ctx.font = font(600, 17)
  ctx.fillText(`魔术礼装 ${nfmt(model.mysticCodes.length)} 件 · 当前：${model.master.equippedMysticCode || '—'}        指令纹章 ${nfmt(model.commandCodes.length)} 种 / ${nfmt(model.commandCodes.reduce((total, row) => total + row.count, 0))} 枚        持有素材 ${nfmt(model.inventoryItems.length)} 种        从者硬币 ${nfmt(model.coins.length)} 位`, 68, top + 36)
  ctx.fillStyle = '#7c91a9'; ctx.font = font(500, 14); ctx.fillText('素材库存、纹章、硬币与魔术礼装完整名册在应用内展开查看。', 68, top + 62)
  y = top + 76 + 28

  // 08 supports / grand / boards / teams
  heading(ctx, 48, y, '08', '助战与星图', 'SUPPORT, GRAND & CLASS BOARD'); top = y + 28
  panel(ctx, 48, top, 1104, 218)
  let sx = 68
  ctx.fillStyle = '#2b4663'; ctx.font = font(700, 17); ctx.fillText('助战编成', sx, top + 31)
  model.supports.slice(0, 3).forEach((deck, i) => {
    const yy = top + 58 + i * 43
    ctx.fillStyle = '#2c65b7'; ctx.font = font(700, 15); ctx.fillText(clipped(ctx, deck.name || `助战编组 #${deck.id}`, 150), sx, yy)
    ctx.fillStyle = '#506d89'; ctx.font = font(500, 14)
    const text = deck.slots.map((slot) => `${slot.classLabel}:${slot.servantName}${slot.grand ? '(冠位)' : ''}`).join(' · ') || '未配置'
    ctx.fillText(clipped(ctx, text, 500), sx + 154, yy)
  })
  ctx.fillStyle = '#2b4663'; ctx.font = font(700, 17); ctx.fillText(`冠位从者（${model.grandServants.length}）`, 716, top + 31)
  model.grandServants.slice(0, 9).forEach((row, i) => { const yy = top + 58 + Math.floor(i / 2) * 24; ctx.fillStyle = '#4f6b86'; ctx.font = font(500, 14); ctx.fillText(clipped(ctx, row.name, 210), 716 + (i % 2) * 220, yy) })
  ctx.fillStyle = '#7c91a9'; ctx.font = font(500, 13)
  const boards = model.classBoards.map((row) => `${row.label || row.id} ${row.unlocked}+${row.locked}`).join(' · ')
  ctx.fillText(clipped(ctx, `职阶星图（已点亮+代币锁）：${boards}`, 1040), 68, top + 192)
  ctx.fillStyle = '#8ca0b4'; ctx.font = font(500, 12); ctx.fillText(`普通队伍编成 ${model.teams.length} 支、助战与冠位礼装详情见应用内。`, 68, top + 210)
  y = top + 218 + 28

  // 09 quests
  heading(ctx, 48, y, '09', '关卡足迹', 'BATTLE FOOTPRINTS'); top = y + 28
  panel(ctx, 48, top, 1104, 286)
  ctx.fillStyle = '#6c839d'; ctx.font = font(500, 15); ctx.fillText(`快照记录 ${nfmt(model.quests.recorded)} 个关卡阶段 · 累计通关 ${nfmt(model.quests.totalClears)} 次`, 68, top + 29)
  ctx.fillStyle = '#2b4663'; ctx.font = font(700, 16); ctx.fillText('通关最多的关卡', 68, top + 57)
  model.quests.top.slice(0, 5).forEach((row, i) => { const yy = top + 84 + i * 26; ctx.fillStyle = '#7d91a7'; ctx.font = font(600, 13, 'Arial, sans-serif'); ctx.fillText(`0${i + 1}`, 68, yy); ctx.fillStyle = '#334c68'; ctx.font = font(500, 15); ctx.fillText(clipped(ctx, row.name, 390), 100, yy); ctx.font = font(700, 15, 'Arial, sans-serif'); ctx.textAlign = 'right'; ctx.fillText(`${nfmt(row.clears)} 次`, 598, yy); ctx.textAlign = 'left' })
  ctx.fillStyle = '#2b4663'; ctx.font = font(700, 16); ctx.fillText('按类型', 640, top + 57)
  const qFacts = [['常驻周回', `${nfmt(model.quests.counts.permanent_free)} 个 · ${nfmt(model.quests.clears.permanent_free)} 次`], ['活动自由本', `${nfmt(model.quests.counts.event_free)} 个 · ${nfmt(model.quests.clears.event_free)} 次`], ['反复周回战', `${nfmt(model.quests.counts.repeat_raid)} 个 · ${nfmt(model.quests.clears.repeat_raid)} 次`], ['有失败记录关卡', `${nfmt(model.quests.counts.failed_attempts)} 个 · ${nfmt(model.quests.clears.failed_attempts)} 次`]]
  qFacts.forEach(([label, value], i) => { const yy = top + 84 + i * 27; ctx.fillStyle = '#6d839b'; ctx.font = font(500, 14); ctx.fillText(label, 640, yy); ctx.fillStyle = '#2d547f'; ctx.font = font(600, 15); ctx.textAlign = 'right'; ctx.fillText(value, 1130, yy); ctx.textAlign = 'left' })
  ctx.fillStyle = '#8a9db2'; ctx.font = font(500, 12); ctx.fillText('各分类前 10 名、失败挑战排行和类型口径见应用内「关卡足迹」。', 68, top + 252)
  ctx.fillText('关卡分类依赖当前本地关卡目录；未收录关卡只参与总数。', 68, top + 272)

  const finalCssH = Math.min(MAX_CSS_H, Math.ceil((top + 286 + 38) / 8) * 8)
  ctx.fillStyle = '#788da5'; ctx.font = font(500, 14); ctx.textAlign = 'center'; ctx.fillText('御主纪念册 · 本地生成 · 整合 FGO 抓包统计工具与 Chaldea 年度报告口径', W / 2, finalCssH - 20); ctx.textAlign = 'left'
  const out = document.createElement('canvas'); out.width = W * scale; out.height = finalCssH * scale
  out.getContext('2d').drawImage(scratch, 0, 0, out.width, out.height, 0, 0, out.width, out.height)
  return out
}

export async function accountReportPng(model) {
  const canvas = await renderAccountReportCanvas(model)
  const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'))
  if (!blob) throw new Error('无法生成账号纪念册图片')
  return blob
}
