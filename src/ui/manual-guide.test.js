import assert from 'node:assert/strict'
import { MANUAL_GUIDE_HTML, MANUAL_SECTION_IDS } from './manual-guide.js'

assert.deepEqual(MANUAL_SECTION_IDS, ['guide-start', 'guide-conditions', 'guide-results', 'guide-save', 'guide-tools'])
for (const id of MANUAL_SECTION_IDS) assert.match(MANUAL_GUIDE_HTML, new RegExp(`id="${id}"`), id)
for (const term of [
  '最多 5 名己方 + 1 名助战', '必须助战', '无助战', '梦火光环', '比较顺序',
  '最高分方案组', '全部已计算', '途中其他队伍', '同分档位', '同分折叠',
  '换不同从者组合', '从者不变，只换礼装', '查看其他同分方案', '停止查找同分方案',
  '节点数', '加成与形态说明', '冠位', '报酬礼装', '羁绊礼装',
  '单文件档案 HTML', 'PNG', 'PDF', 'DOCX', 'JSONL', '方案库',
  '配队求解器与曲线', 'AI 辅助', '界面设置', '样例', '错误面板', '复制诊断', '尚未支持',
  '自由配队', '账号库存', '茶壶', '按账号锁定', '搜索', '开放时间',
]) assert.ok(MANUAL_GUIDE_HTML.includes(term), `manual must cover: ${term}`)
assert.doesNotMatch(MANUAL_GUIDE_HTML, /需要六名己方从者时关闭/, 'stale optional-support instruction')
console.log('manual-guide coverage tests passed')
