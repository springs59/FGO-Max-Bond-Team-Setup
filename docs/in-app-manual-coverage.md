# 应用内使用说明覆盖核对

2026-12-27 · 对应 `src/ui/manual-dialog.js` / `src/ui/manual-guide.js`

这份清单用来避免“说明书只写了最常用功能，界面上的输出却没有解释”。说明书的 5 个章节与当前界面入口逐一对应。

| 界面功能 / 输出 | 代码入口 | 说明书章节 |
|---|---|---|
| 国服 / 日服、账号数据独立、切服重置 | `app.js` region profile | 条件设置 · 01 |
| 自由配队 / 账号库存、账号 导入 / 更新 / 粘贴 / 切换、本机保存 | `app.js` 账号区、`account.js` | 条件设置 · 01 |
| 茶壶倍率、按账号锁定 COST | `app.js` 账号区、`calc.js` | 条件设置 · 01 |
| 关卡分类、搜索、开放时间、逐级选择、最近选择、基础羁绊、AP、关卡加成 | `app.js` `questSelectHtml()`、`quest-browser.js` | 条件设置 · 02 |
| COST 上限输入、COST 锁定 | `app.js` `recSetup()` | 条件设置 · 02 |
| 必须助战 / 无助战 / 系统助战 / 好友助战规则 | `quest-party-rules.js`、`quest-party-constraints.js` | 五步上手、条件设置 · 03、常见问题 |
| 梦火光环、比较顺序（总羁绊 / 主练羁绊） | `app.js` `recSetup()`、`recommend.js` | 条件设置 · 03 |
| 优先培养、锁定上场、筛选从者（显示 / 屏蔽）、屏蔽从者 / 礼装 | `app.js` `advancedPanel()`、`filterPanel()` | 条件设置 · 03 |
| 进阶预设：1–6 号位、礼装钉、形象钉选、优先级、形象模式 | `app.js` `advancedPanel()` | 条件设置 · 03 |
| 灵基 / 灵衣自动比较、等效加成分组、账号当前战斗形象展示 | `app.js` `formGroupsHtml()`、`recommend.js` `accountDisplayForm()` | 条件设置 · 03 |
| 开始推荐 / 停止计算 / 忙碌提示 / 移动端固定按钮 | `app.js` `recSetup()`、`runRecommend()` | 五步上手、条件设置 |
| 最高分、最高分方案组 / 全部已计算 / 途中其他队伍 | `ui/score-team-results.js` | 结果阅读 |
| 三个进度：找到合法队伍 / 证明最高分 / 收齐同分方案 | `score-team-results.js` `scoreTeamTabLabel()` / `scoreTeamProgressText()` | 结果阅读 |
| 已停止部分结果、全部完成、无合法队伍、候选未证明 | `score-team-results.js` | 结果阅读 · 状态表 |
| 已搜索节点、已计算完整组合、剪枝、耗时 | `score-team-results.js` `scoreTeamProgressText()` | 结果阅读 · 节点数说明 |
| 同分档位、点击跳转、最高 12 档 | `score-team-results.js` `scoreBucketOverviewHtml()` | 结果阅读 |
| 同分折叠、「N 个方案组（展开查看）」 | `ui/team-comparison.js` `renderPlanGroups()` | 结果阅读 |
| 换不同从者组合、从者不变只换礼装、其他同分方案、停止查找、从头浏览 | `app.js` `scoreVariant` 控制区 | 结果阅读 |
| 助战普通礼装筛选与匹配计数 | `app.js` `recAssistList()`、`score-team-worker.js` | 结果阅读 |
| 本组可替换选项与站位、从者 / 礼装联动约束 | `ui/score-team-results.js` `scoreTeamFamilyHtml()` | 结果阅读、常见问题 |
| 搜索结果状态、错误诊断面板、规则 / 人数 / COST / 锁定事实与复制诊断 | `ui/error-diagnostics.js`、`app.js` `recommendErrorHtml()` | 常见问题 |
| 编辑队伍：6 个位置、换从者 / 灵基 / 礼装、冠位、报酬礼装、专属羁绊礼装、钉住 | `app.js` `renderSlot()`、`party-state.js` | 编辑 · 对比 · 保存 |
| 加成与形态说明、灵基 / 灵衣加成相同分组、礼装命中说明 | `app.js` `formGroupsHtml()`、`renderSlot()` | 编辑 · 对比 · 保存 |
| HTML / PNG / PDF / DOCX / JSON 导出 | `app.js` `teamExportControls()`、`team-report.js` | 编辑 · 对比 · 保存 |
| 导出全部已得到队伍（JSONL） | `score-team-results.js` | 编辑 · 对比 · 保存 |
| 打开队伍档案、方案库存 / 导出 / 导入合并 / 预计算 | `app.js` 顶栏、`ui/query-library.js` | 编辑 · 对比 · 保存 |
| 加入对比、打开对比、逐项比较、贡献、编辑 / 复制 / 移除 / 清空 | `ui/team-comparison.js`、`comparison-workspace.js` | 编辑 · 对比 · 保存 |
| 界面设置：主题 / 布局 / 配色 / 背景 | `app.js` `appearanceSettings()` | 工具、数据与排错 |
| 样例、重置、名词、完整图文版、PDF | `app.js` 顶栏、`manual-dialog.js` | 五步上手、工具、数据与排错 |
| 配队求解器与曲线独立工具 | `formation.html`、`formation-worker.js` | 编辑 · 对比 · 保存 / 工具 |
| AI 辅助模式：关闭 / 经典高起点 / 扩展策略 / 大数据神经；AI 只选起点 | `ai-settings.js`、`recommend.js` | 工具 · AI 辅助 |
| 数据来源、两服隔离、更新方式、本机存储 | 项目数据快照、`data-layer.js` | 工具 · 数据 |
| 羁绊公式、助战前排 24% / 4%、茶壶 ×2 | `calc.js`、`party-state.js` | 工具 · 常见问题 |

## 已核对但不在应用内说明书展开的内容

- 求解器内部节点数、统计字段、规则审计和原始 JSON 字段：属于开发者诊断，不是普通操作步骤。
- 8 类尚无可靠游戏样本 / 语义的约束：运行时明确 fail-closed（显示尚未支持），说明书写明遇到未支持规则会提示，而不是给出错误队伍。
- 模型训练与数据快照生成命令：开发者入口；应用内只说明用户侧的 AI 模式和更新。

## 防遗漏测试

`src/ui/manual-guide.test.js` 会检查 5 个章节和以下关键词仍存在：
必须助战、无助战、梦火光环、比较顺序、最高分方案组、全部已计算、途中其他队伍、同分档位、同分折叠、同分切换按钮、节点数、加成与形态说明、冠位、报酬礼装、羁绊礼装、HTML / PNG / PDF / DOCX / JSONL、方案库、配队求解器与曲线、AI 辅助、界面设置、样例、错误面板、复制诊断、自由配队、账号库存、茶壶、按账号锁定、搜索、开放时间。
