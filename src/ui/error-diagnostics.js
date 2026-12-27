// Turn the worker's one-line recommendation error into an actionable panel.
// This only describes the already-known request context; it never retries or
// changes the solver result.
export function recommendErrorView(error, ctx = {}) {
  const text = String(error || '求解失败')
  const patterns = [
    ['unsupported', /尚未支持|尚未实现|未核验|资料不完整|缺少.*(?:详情|资料|图鉴)/],
    ['cost', /COST/i],
    ['support', /助战/],
    ['pins', /锁定|钉选|钉住|固定位置/],
    ['no-team', /没有合法|没有可行|没有可拿|无法编队|没有可用|没有可行方案/],
  ]
  const category = (patterns.find(([, pattern]) => pattern.test(text)) || ['unknown'])[0]
  const titles = {
    unsupported: '关卡规则尚未支持',
    cost: 'COST 条件无法满足',
    support: '助战条件无法满足',
    pins: '锁定条件无法满足',
    'no-team': '当前条件下没有合法队伍',
    unknown: '配队失败',
  }
  const hints = {
    unsupported: ['这是规则或数据缺口，不代表条件无解。请先更新关卡数据；若规则仍得不到支持，请保留这份诊断反馈。'],
    cost: ['提高 COST 上限或取消“按账号锁定”，也可以取消部分礼装、锁定或高 COST 从者后重试。'],
    support: ['核对关卡要求（必须助战 / 无助战 / 系统助战），并检查“允许助战”和助战礼装锁定是否一致。'],
    pins: ['检查锁定从者、空位锁定、灵基钉选和礼装钉选是否相互冲突或超过人数上限。'],
    'no-team': ['检查账号库存、筛选、必须冠位/助战、从者锁定与 COST 限制；可先取消锁定后重试。'],
    unknown: ['请保留错误原文与诊断详情；如果问题可复现，请连同这些信息一起反馈。'],
  }[category].slice()
  const rules = ctx.partyRules || {}
  if (rules.unsupported?.length) hints.unshift(`尚未支持的关卡限制：${rules.unsupported.join('、')}`)
  if (rules.requiresSupport && ctx.allowSupport === false) hints.unshift('当前关卡要求助战，但“允许助战”被关闭了。')
  if (rules.noSupport && ctx.allowSupport !== false) hints.unshift('当前关卡禁止助战，但“允许助战”仍处于开启状态。')
  const facts = []
  const quest = ctx.quest || {}
  facts.push(['关卡', quest.id ? `${quest.name || '未命名关卡'}（${quest.id}:${quest.phase || 1}）` : '未选择关卡'])
  facts.push(['模式', ctx.mode === 'account' ? '账号库存' : '自由图鉴'])
  if (ctx.account) facts.push(['账号库存', `${ctx.account.servants?.length || 0} 名从者 / ${ctx.account.ces?.length || 0} 张礼装`])
  facts.push(['助战规则', rules.noSupport ? '无助战（关卡规则）' : rules.requiresSupport ? '必须助战（关卡规则）' : '可选助战'])
  if (Number.isFinite(Number(ctx.costLimit))) facts.push(['COST 上限', `${ctx.costLimit}${ctx.costLocked ? '（按账号锁定）' : ''}`])
  if (rules.ownMin != null || rules.ownMax != null) facts.push(['人数规则', `己方 ${rules.ownMin ?? '?'}–${rules.ownMax ?? '?'} / 全队 ${rules.totalMin ?? '?'}–${rules.totalMax ?? '?'}`])
  if (rules.supportPositions?.length) facts.push(['助战位置', rules.supportPositions.join('、')])
  if (ctx.lockedCount || ctx.preferredCount || ctx.pinnedSlotCount || ctx.pinnedCeCount) {
    facts.push(['锁定与钉选', `锁定从者 ${ctx.lockedCount || 0} / 优先从者 ${ctx.preferredCount || 0} / 站位钉 ${ctx.pinnedSlotCount || 0} / 礼装钉 ${ctx.pinnedCeCount || 0}`])
  }
  return {
    category, title: titles[category], summary: text, hints, facts,
    stack: String(ctx.stack || ''),
  }
}

