# 曲线 / 预计算结果与最高分证明的差距 — JP 4000806 `activeGrandBoard`

> **重要更正（2026-12-27，晚于下文分析）**：后来确认标准 FGO 编成为最多 5 名己方 + 1 名必选助战；本报告和当时求解使用的是 `compilePartyConstraints` 默认 `requiresSupport=false` 的错误域，`externalPartyLayouts` 多包含了无好友空布局。因此下文的 80,123（6 己方无助战）**不合法**，不能作为 4000806 的答案；其中关于已检入曲线不可用、匿名上界 129,153、formation 域缺无好友分支以及 Grand 子集重复的定位仍成立，但数值/incumbent对比需在修复后的有偿支援域重跑。修复后 4000806 的 `requiresSupport=true`，外部布局只剩 6 个好友位置；30 秒/5 分钟当前 best 是 **67,573**（不含非法无助战分支），详见 benchmark 文档末尾。

2026-12-27 · 基线 `bc10cef`（分支 `fix/memorial-quest-search-and-categories`）· 只读分析

本文没有改 `src/solver/quest-party-enumerator.js`、`src/recommend.js`、`src/solver/score-team-*` 或
benchmark 文档，也没有写任何产品索引/缓存。复现脚本在
[`scripts/curve-vs-score-gap/`](../scripts/curve-vs-score-gap/README.md)，复现命令见第 7 节。
文中的“分析副本”是把 `src/` 复制到被 git 忽略的 `test-output/curve-gap/` 后注入计数器和实验分支，
只在副本里运行；结果已明确标为实验，不是当前产品代码的结论。

## 0. 结论

1. **当前可用的全部已检入“曲线”数据都不能证明 80,123。** 它们要么是 `candidate-only` 的普通场景
   候选曲线，要么只是“因子输入”而不是答案，要么版本/区服/规则域不符；`solution-index` 里
   4000806 只在 `skippedPartyQueries` 出现。
2. 从匿名理论曲线模型能算出一个真正的上界，但在 B=5436、与分数求解器相同的自由图鉴/无 COST 上限条件下
   是 **129,153**，比 80,123 高 **49,030（+61.2%，1.612×）**，没有任何剪枝价值。它来自“所有
   200% 条件礼装都命中所有 6 人”的匿名假设；实际 13 张 200% 礼装各自的命中行数只有 180–945/3003，
   去重身份 34–152 个，不可能同时全命中。
3. **当前 formation（配队条件曲线）域还不是 4000806 的同一规则域**：它只生成“1–5 名己方＋1 名助战/
   客将”的分支；4000806 的现存最优 80,123 是 **6 名己方、无助战**，所以该曲线既不能给出全域上界，
   也看不到这个 incumbent。`formationOptions` 分布的 own 只有 1–5、helpers 只有 1 就是证据。
   根因在 `global-special-quest.js` 的 `specialGuestPlacements`：`allowFriend=true` 时没有把
   “不加好友”的 `null` 分支放进去。
4. **目前枚举真正慢的地方不是“大量完整队伍的礼装结算”，而是反过来的**：因为
   `partyConstraints`，`proveScoreTeamsCeFirst` 直接 `fallback('quest-rules')`，走
   `enumerateQuestPartyTeams`。CPU profile（30 s）里 `guidance.rank` 的 inclusive 时间
   **16.95 s / 31.09 s = 54.5%**。计数器显示 30 s 里 `emitEquipment` 被调用 **154,752** 次，
   但只走到 **3,730** 个成员叶子——每个队伍平均为 **41.5 个 Grand 席位子集**分别重做 `guidance.rank`
   和整套上界准备；`evaluated` 只有 27，`nodes` 只有 3,840。
5. 在分析副本里做一个只影响 `optimizing` 阶段的、安全条件受限的 Grand 席位枚举收缩：
   30 s 的 `nodes` 从 3,840 增到 **126,208**（单代表版，约 33×），或再跳过仅影响排序的
   `guidance.rank` 后到 **448,768**（约 117×，本机 30 s）；best 仍在约 1.3–1.5 s 到达。
   但单代表版跑满 5 分钟仍是 `maximumProven=false`（`nodes=1,297,920`、`evaluated=28`），
   再去掉排序的版本 5 分钟为 `nodes=4,503,552`、`evaluated=30`，同样未证明。
   所以它只是把瓶颈推远，**不是已完成的证明**。最大的结构性收益仍是让 CE-first DP 能直接处理
   `activeGrandBoard` 的 `partyConstraints`。

## 1. 对照口径与当前的证明状态

来源：`scripts/benchmark-quest-party-special-rules.mjs`；`jp = src/data/jp/bundle.json`。

- JP bundle：`dataVersion a2d751c5…`，`baseDataVersion 4095fd1d…`，`updatedAt 2026-12-26T12:05:10Z`。
- `4000806 オロチ・フロストレルム 追憶戦α`，phase 1，`bond = 5436`；
  restriction = `activeGrandBoard`，`targetVals [1,2,3,4,5,6]`；
  flags 含 `raid / raidConnection / userEventDeck`，`supportServants=[]`，`npcSupportCount=0`；
  phase script `isUseGrandBoard:1`、`isUseGrandBoardInitPos:[1..6]`、`overwriteLimitCountSvtIds:[800100]`、
  `overwriteLimitCounts:[17]`。
- 求解器口径：`mode=free`、`account=null`、`allowSupport=true`、`costLimit=null`（无 COST 上限）、
  `retainAllSettled=false`、`aiMode=off`、`base=5436`、`questType=normal`、`grandPosition=0`。
- 60 张己方羁绊礼装（free 图鉴、每张一份、默认满破）；与 `grand-reward-ce-eligibility.md`
  审计的 4000806 池一致。

当前证明状态（分数只来自求解器本身；80,123 是已逐项结算的下界，不是上界）：

| 来源 | 实际耗时 | nodes | evaluated | scorePruned | best | maximumProven |
|---|---:|---:|---:|---:|---:|---|
| `docs/quest-party-special-rules-benchmark.md` L87，20 分钟基线 | 20 min | 189,696 | 26 | 6,632,382 | 80,123 | false |
| 同上，30 分钟 guidance-on | 30 min | 263,424 | 28 | 9,293,925 | 80,123 | false |
| 同上，30 分钟 guidance-off | 30 min | 286,976 | 4 | 10,155,842 | 80,123 | false |
| 本次复测 `off 30000 4000806 null false` | 30,676 ms | 3,584 | 27 | 144,798 | 80,123 | false |
| 本次带计数的分析副本基线 | 31,354 ms | 3,840 | 27 | 154,746 | 80,123 | false |

本次 30 s 复测的最佳分变化：35,877 @0.17 s → 73,058 @1.0 s → 76,536 @1.5 s → **80,123 @3.8 s**；
首次到达 80,123 后余下 26 s 没有新的 best，也没有 `maximumProven`。

**80,123 的 incumbent 证据**（`capture-best.mjs` 读取 `q.hydrate(record)`，3.4 s 左右得到）：

- 6 名己方，**没有好友助战**；cost 127；`bond15=false`；grand seats = `{1,3,4,5,6}`（位置 2 的
  100100 与位置 1 的 100200 同为 `saber` class bucket，故只有一个能是 Grand）。
- 位置：1 `100200 アルトリア・ペンドラゴン〔オルタ〕`（saber）、2 `100100 アルトリア・ペンドラゴン`
  （saber）、3 `600100 佐々木小次郎`（assassin）、4 `400100 メドゥーサ`（rider）、
  5 `500100 メディア`（caster）、6 `800100 マシュ・キリエライト`（shielder）。
- 通常槽：9408390 至誠の一針 / 9408590 幸せな花嫁へ / 9408800 異星の神 / 9401970 カルデア・ランチタイム /
  9308100 英霊逢魔：剣の騎士 / 9308110 英霊逢魔：弓の騎士。
- 报酬槽（Grand）：9308120 槍の騎士 / 9308130 騎乗兵 / 9308140 魔術師 / 9308150 暗殺者 /
  9308160 狂戦士。全部为已满破、每人最多一份。
- 也就是说，**最优见证落在“无助战、6 己方”分支**；任何只枚举“5 己方＋1 助战”的曲线域都
  覆盖不到它。

## 2. 已检入的曲线 / 预计算数据能给出什么

`node scripts/curve-vs-score-gap/scan-generated.mjs` 的输出汇总（数值均来自当前工作树）：

| 数据源（检入路径） | 覆盖与版本自述 | 4000806 的值 / 上界 | 与 80,123 的差 | 能作证明？ |
|---|---|---|---:|---|
| `generated/curve-index.json` | 115 条曲线、1 个场景；`coverage:"candidate-only"`；`ruleVersion:3`；`baseDataVersion 2a5563…`（**≠** JP `4095fd…`）；场景 `questType:"normal"`、`effectKey:[]` | 无记录（全文没有 4000806 / 80123） | — | **否**：候选、非上界；区服/版本/域不符，且无 Grand/奖励槽 |
| `generated/solution-index.json` | version 11，77 条 complete 默认查询，全部为 CN base `2a5563…` | `queries` 无 4000806；`skippedPartyQueries` 有 `{questId:4000806,questPhase:1,reason:"non-default-or-unverified-party-rules"}`（跳过列表共 2148 条） | — | **否**：只有跳过原因，没有计算结果 |
| `generated/jp/joined-effects.json` | `coverage:"lossless-joint-factors"`、`resultCoverage:"requires-constrained-exact-search"`；628 scenarios、2101 byQuest、3017 members；`baseDataVersion` 与 bundle 相同 | `4000806:1 → scenario 615`（与 4000801:1 同一 scenario）；groups 按 `[effect, totalSecondLayer, party, applySupport]` 分 155 组；没有 score/optimum | — | **否**：只是身份×礼装向量×活动效果的因子分组，覆盖标签明确要求再做受约束精确搜索；不是上界/下界。scenario/questRules 中保留 `activeGrandBoard` 字符串不等于建模了 Grand 报酬槽 |
| `generated/jp/combination-factors.json` | `coverage:"lossless-factor-domain"`、`resultCoverage:"requires-exact-expansion"`；3017 members / 60 CEs / 155 vectors（CN 版为 2826/56/80，base 2a5563…） | 没有结果；`grammar.grandAndNonBondEquipment:"live-catalog-fallback"` | — | **否**：是因子全集，必须先精确展开；语法明确把 Grand/非羁绊装备留给实时目录，不覆盖 activeGrandBoard 报酬槽 |
| `generated/factor-activities.json` | 当前树里 `scenarios:0`、`byQuest:0`；base `2a5563…` | 无 4000806 | — | **否**：空/过时，不是答案 |
| `docs/global-curves.md`（产物不在仓库） | 2026-10-10 的 CN 普通/CN 活动/JP 普通全局曲线；676,256 条；**不含冠位及其奖励槽**，JP 没有额外有效活动向量；COST 0–168 | 没有可查询文件；且 JP 普通不含本域 | — | **否**：域不含 Grand，投影日期早于现在；`docs` 只给生成方法 `scripts/global-curves/run.mjs <输出目录>` |
| `docs/quest-global-curves.md`（产物不在仓库） | 2026-10-11 的 130 理论场景/128 实际 bank（2 个 deferred）；数据快照 `2026-10-10 04:37 UTC`；普通编队/活动，不是本域已检入产物 | 没有可查询文件 | — | **否**：同一原因；并且文档自己说“不会把匿名上限标为实际可实现值” |

结论：**在 `HEAD bc10cef` 的仓库里，不存在带有 4000806 的已检入精确最高分或全域 envelope。**
`joined-effects` 确实包含 73 个 `activeGrandBoard` 任务中的 61 个（包括 4000806:1），但那是把 quest
rule 放进 scenario key 后对“活动分档”做的分组，并没有 Grand 席位/免费报酬槽的域信息。

### 2.1 实时的 formation 域（不是已保存数据）

`buildFormationDomain(jp,{now:Date.now()})` 的实测（`formation-gap.mjs`，耗时约 30.9 s）：

- 486 个 profiles，其中 472 个 `special`；`activeGrandBoard` 相关的 profile 18 个。
- **4000806 没有独立的 profile id**：它与 4000801 的 quest signature
  `[partyScript, restrictions, supportServants, flags, isNpcOnly]` 完全一致，被 `add()` 的去重
  合并到 **`JP-formation-468`**（`specialQuest.id=4000801`，label 里是 `当前活动效果 80593`）。
  所以“找不到 4000806 的 profile”不是缺失，而是去重首见任务在 4000801。
- 该 scene 的 meta：source rows 3003 → `projectGlobalDomain` 后 **441** rows、**19** 个礼装组
  （合计 **60** 张 CE）、**1296** 个 support 条目；匿名层把它们归并成 **86** 个 support 类别。
- `rules`：`ownMin 1 / ownMax 6 / totalMin 1 / totalMax 6 / frontMin 1`、`grandPositions [1..6]`、
  `grandSlots 6`、`supportPositions [6]`、`forms {800100:[17]}`、`grand:true`。
- activity 只有一个档位：`{self:0,campaign:0,party:200,available:1,helperAllowed:false}`，即
  瑪修「星見の旅路」的全队 +20%。
- **但 `formationOptions(meta,{})` 只给出 6480 个选项：own ∈ {1,2,3,4,5}，每个都恰好
  helpers=1；`meta.supports` 的 external/layout 直方图是 `1/2 × 648` 与 `1/1 × 648`，
  没有 external=0 / layout=0 的条目。** 即当前 formation 曲线域完全没有“无助战、6 己方”分支，
  而 incumbent 正在该分支。

原因可定位到 `src/solver/global-special-quest.js` 的 `specialGuestPlacements`：
第 56 行 `choices` 在 `allowFriend=true` 时先放好友；第 57 行
`if(!mustNormal&&!allowFriend) choices.unshift(null)`，所以“不选好友”的 null 只在**不允许**
好友时加入。对照 `src/solver/quest-party-domain.js` 的 `externalPartyLayouts`（第 24–27 行）：
它在没有强制客将、没有 `requiresSupport` 时另外 `choices.unshift([])`，因此**分数求解器是
同时有 `[]` 与 `[friend]` 的**。4000806 满足 `allowFriend=true`、无 forced guest、无
requiresSupport，于是两边域不一致。

## 3. 匿名理论曲线在 B=5436 能给什么上界

脚本：`scripts/curve-vs-score-gap/formation-gap.mjs` / `lib.mjs:anonymousUpperBound`。

口径：同 B、同 60 张 CE（free 一份满破）、同活动 +20%、无 COST 上限；把匿名理论模型按**分数
求解器的完整域**放宽补全（包括它自己缺少的无助战分支）。为了让上界成立，还放宽了：每个条件
礼装都可以命中全部 live 己方；最多 6 个 Grand 席位（忽略 class bucket 上限）；最多 2n 张己方
CE；不设肖像上限；身份/特性/自身活动全部匿名；最多 5 个满绊光环成员。

| 分支 | 最优匿名配置（B=5436） | 上界 | 高于 80,123 |
|---|---|---:|---:|
| 无助战，own ≤ 6 | n=6，k=0，nf=3，无好友；12 张己方 CE 全为 `c200`，rate 合计 2400；flat 0；+200 party | **129,153** | **+49,030（61.2%，1.612×）** |
| 有好友，own ≤ 5（当前 formation 域唯一分支） | n=5，k=0，nf=3，好友 2 张 `c200`（rate 400）、己方 10 张 `c200`（rate 2000）；+200 party | **109,584** | +29,461；但此值**不能**作为 4000806 全域的上界（它漏掉 incumbent） |

无助战上界的算式（`scoreUpperValue` 的两层 floor）：

- 第一层前排 = `floor(5436 × 1200 / 1000) = 6523`，后排 = 5436。
- 第二层 = `1000 + 2400（12×200%）+ 200（星見の旅路）= 3600`。
- `3 × floor(6523×3600/1000) + 3 × floor(5436×3600/1000) = 3×23482 + 3×19569 = 129,153`。

为什么它离真实这么远：匿名模型把 `c200` 视为对所有人全命中。实际 4000806 的 13 张 200% CE
（`ＮＦＦから愛をこめて` … `容赦なく完全に`）在 3003 个形态行中各自只命中 **180–945** 行、
去重身份 **34–152** 个（`test-output/curve-gap/coverage-scan.mjs` 的扫描；见 7 节命令）。
全 6 人都同时命中这 12 张的条件集不存在。也就是说，**“匿名曲线 → actual data”这一步的松弛
本身就把上界抬到 1.61× 最优值**；即使把它当成一个可下发的 bound，也不可能剪掉任何有意义的队伍。

（若只想要匿名理论域最纯粹的数值，可把 party 的 200 去掉：无好友上界为 121,980，仍远高于
80,123。这里保留 200 是为了和 quest 当前活动分档一致。）

## 4. 是否同规则、同目标、同库存？

**相同**：总羁绊目标；base=5436；自由图鉴/全部形态；60 张羁绊礼装各一份且满破；同一关卡
`partyScript`/活动；都允许好友（any position）；都考虑 Grand 的免费报酬槽与 5 个满绊光环。
所以问题不是“账号 vs 匿名库存”或“总绊 vs 加成量”。

**不同（按影响排序）**：

1. **分支缺失（可证伪域）**：当前 formation 特殊域只生成好友分支（own 1–5 + helper 1），
   分数求解器同时生成无好友分支；80,123 是无好友 6 人。见第 2.1 节。用该曲线域的任何结果
   （匿名或 actual）都不能声称 4000806 全域最优。
2. **匿名层 vs 实际数据层**：`formation-solver-ui.md` 明确“匿名曲线…不会把匿名上限标为实际
   可实现值；实际资料…仍需完整求解”。匿名层忽略 trait、条件命中交叠、Grand class 限制；
   它只能作理论上界（见第 3 节），不能当精确值。
3. **Grand class bucket 不一致**：`global-curve-expand.js`（第 137 行）把 `ruleRole>>8` 的
   Extra 类统一记为 bucket 8 并允许至多 **2** 席；`quest-party-enumerator.js` 的 `grands()`
   用 `classBucketOf`（`common.js:10–15`）分 `extra1`/`extra2`，每个 bucket 至多 **1** 席。
   于是曲线展开允许“两个同组 Extra（如两个 shielder）都有 Grand 报酬槽”，分数枚举不允许；
   即使修好第 1 条，这两个实现仍不是同一个域。另一个方向：实际求解器的 `classBucketOf`
   是否就是游戏真正规则也需要资料确认，但至少两者不一致。
4. **肖像上限**：formation UI 最大 `portraitCap=10`；分数求解器没有额外的肖像张数上限
   （6 己方有 6 正常槽 + 最多 6 报酬槽 = 12 张槽）。80,123 没有肖像，所以不影响当前值；
   但对“全 6 己方、多肖像”的队伍两个域不同。
5. **COST**：benchmark 是 `costLimit=null`，formation UI 默认 113、最大 168。本域的最大必要
   COST 上界可由数据算出：前 6 个从者 cost 合计 96（最大单从者 16）＋前 6 张 CE cost 合计 72
   （最大单张 12）＝ **168**，所以脚本用 168 时覆盖全分数域。**但默认 113 会漏掉 cost=127 的
   80,123 incumbent**（故不能用 UI 默认值做全域比较）。
6. 活动：匿名层只有一个 `available:1` 的 +20% party 档位（可以给任何一人，实际只属于 800100）；
   这是比实际更松的上界（不是收紧）。实际数据层用 `formationScene` 给的行内 score，和求解器
   同一活动。`retainAllSettled` 两者都是“只求最高值”口径（benchmark=false）。

## 5. 瓶颈：不是“大量完整结算”，是每个 Grand 子集重做一遍

### 5.1 结构性原因

- `score-team-ce-first.js` 第 357 行：`if(source.partyConstraints||source.systemSupport)return fallback('quest-rules')`。
  4000806 的 `quest-party-domain.js`（第 91–94 行）把规则作为 `partyConstraints` 传入、把
  `arithmeticBounds` 设为 false；`quest-party-domain.js` 的 `d` 里 `grandPositions` 非空 →
  `d.grand=true`。所以 CE-first 证明引擎每次都回退，`state.stats.ceFirstFallback` 实测为
  `"quest-rules"`。
- 由此，`reuse-domain`（第 6 行）、等价压缩 `compact`（`recommend.js:3685` 的
  `!d.partyConstraints`）、`score-team-diversity` / `score-team-equipment-variants` 等也都在
  `partyConstraints` 上被跳过；`upperEnabled` 只来自 `passiveUpperFor` 的被动上界。
  也就是说，其他普通关卡用的系数向量 DP / 等价族压缩在这里全部没跑。
- 剩下的通用枚举器 `quest-party-enumerator.js` 对每个 `members` 叶子调用 `grands()`：
  `select` 对 `eligible` 的每个位置做“入选/跳过”（同一 class bucket 只能入选一个），
  到叶子后每个 `grandSeats` 子集调用一次 `emitEquipment`。`emitEquipment` 每次重新
  `guidance.rank(types,picked)`（第 122 行）、重建 `fields`、`usefulTypes`、尾部数组等。
  也就是说，**Grand 席位的 40 多种子集枚举，把同一个队伍的上界准备/礼装排序重复了 40 多次**。
- `emitEquipment` 的“全普通、无 COST、无 pin”快速路径（第 168–265 行）会用线性上界把绝大多数
  这样的 emit 一次剪掉（第 201–202 行 `maximum <= state.bestScore → scorePruned`）。所以
  结果是“剪枝次数很多，但节点/evaluated 很少”，而不是深入礼装递归。

### 5.2 CPU profile（30 s，未改代码）

命令见第 7 节；`summarize-cpuprofile.mjs` 输出：

- inclusive：`guidance.rank`（`score-team-guidance.js:42`）**16,954 ms / 31,091 ms = 54.5%**；
  `guidance.effect` 12,457 ms（40.1%）；`score-team-effects` 的 effect 闭包 10,546 ms（33.9%）；
  `emitEquipment` 27,880 ms（89.7%，单次在栈上）。
- self：`score-team-effects.js:56` 的闭包 10,022 ms（32.2%），`emitEquipment` 9,982 ms（32.1%），
  `rank` 回调 3,412 ms（11.0%），`guidance.effect` 1,913 ms（6.2%），`rank` 1,168 ms（3.8%），
  GC 567 ms（1.8%）。
- 说明：`guidance.rank` 只影响访问顺序（`score-team-guidance.js` 顶部注释和 `guidance` 本身
  不参与上界/结算），但它在每个 Grand 子集上都被重新算了一遍。

### 5.3 计数器（分析副本，30 s 基线）

在 `test-output/curve-gap/src-instrumented/` 的分析副本里只在 `quest-party-enumerator.js`
加计数器，结果与未插桩的行为一致（best 80,123、`evaluated=27`）：

| 30 s 基线计数 | 值 |
|---|---:|
| `enumerateQuestPartyTeams` 调用 | 3 |
| `memberLeaves`（`members` 走满 6 个位置） | 3,730 |
| `emitEquipment` 调用 | 154,752 |
| 其中 `guidance.rank(types,picked)` 调用 | 154,752 |
| Grand 子集总席位计数 / 平均 | 389,746 / 2.5（每个 emit） |
| 平均每成员叶子的 emit 数 | **41.5**（该队伍的 class bucket 为 saber×2 + 4 个单占 bucket，子集数 `(1+2)·2^4 = 48`） |
| `supportEquipment` 的 supportNormal / supportExtra 次数 | 43 / 43 |
| `stats.nodes` / `evaluated` / `scorePruned` | 3,840 / 27 / 154,746 |
| `stats.ceFirstFallback` | `"quest-rules"` |

对比官方文档 20 分钟 189,696 nodes / 6.63M scorePruned、30 分钟 286,976 nodes：同一量级
（约 120–160 nodes/s），说明 20–30 分钟长跑也基本停在同一个“成员叶子×Grand 子集”的海洋里。

### 5.4 分析副本实验：只枚举最大的 Grand 席位集合（未进产品）

前提：本域 `rules.grandRules` 为空、`grandRequired=false`、Grand 席位只带来**可选的** free
报酬槽；CE 的效果向量是按**接收者**的 trait/位置结算的，与谁坐在 Grand 席位无关。因此在
`optimizing` 阶段，任何一个非极大 Grand 席位集合都可以扩充为同 class bucket 的极大集合
（只多出可选槽，不会降低上界/可达分数）。我测了两种收缩：

- **Z1 极大集合**：每个 class bucket 选一个位置，枚举“每个 bucket 的哪个位置”的笛卡尔积。
  对本域（saber 两个位置，其余各一个）从 48 个子集降到 2 个。
- **Z2 单代表**：只取每个 bucket 的第一个位置（极大集合中选一个代表）。本域每队只剩 1 次
  `emitEquipment`。它依赖“Grand 席位的差异只在于免费槽数量/位置；CE 是全局向量、没有 holder
  专属项”。只适用于无 `grandRules`、`collectSettled=false`、`phase==='optimizing'`；
  收集阶段仍必须回退到原枚举。

分析副本 30 s（同一 4000806）结果：

| 版本 | ms | nodes | evaluated | scorePruned | best / 首达 ms | maxProven |
|---|---:|---:|---:|---:|---:|---|
| 原实现（带计数） | 31,354 | 3,840 | 27 | 154,746 | 80,123 @3.9 s | false |
| Z1 极大集合 | 30,061 | 37,632 | 31 | 141,485 | 80,123 @1.65 s | false |
| Z2 单代表 | 30,004 | 126,208 | 27 | 126,047 | 80,123 @1.50 s | false |
| Z2 + 跳过 optimizing 的 guidance.rank | 30,009 | 448,768 | 31 | 448,478 | 80,123 @1.33 s | false |
| Z2 跑 5 分钟（300,054 ms） | — | 1,297,920 | 28 | 1,297,349 | 80,123 @1.45 s | **false** |
| Z2 + 跳过 optimizing 的 guidance.rank 跑 5 分钟（300,003 ms） | — | 4,503,552 | 30 | 4,501,899 | 80,123 @1.47 s | **false** |

Z1/Z2 都仍是 `maximumProven=false`。Z2 的 5 分钟数字只说明“同等时间内推进约 30×”，并不说明
离终点还有多远；它不能作为证明交付。但同一类实验说明第 5.1 节的定位是对的：把每个队伍
41.5 次重复的 Grand 子集/排序去掉，立刻能多走两到三个数量级。

（“跳过 guidance.rank”同样只是访问顺序变化；`guidance.rank` 本就不影响上界和合法性。
它是 A/B 实验，不是要求立刻删掉排序启发式——排序可能影响找到 best 的速度，虽本次 best 反而
更快到达。）

## 6. 可执行建议（按收益/风险排序）

### A. 最小、可验证：优化阶段只枚举极大的 Grand 席位集合（Z1 → 再考虑 Z2）

改动点在 `src/solver/quest-party-enumerator.js` 的 `grands()`（本次未改；下面为建议 diff）。
先做 Z1 更保守：枚举“每个 class bucket 选哪个位置”的所有组合；验证通过后再考虑 Z2 的单代表。

```diff
 function* grands(){
   const eligible=picked.filter(x=>d.grand&&activeSeats.includes(x.p)&&grandEligible(x.r.svt.id))
   if(d.grandRequired){for(const x of eligible)yield* emitEquipment([x.p]);return}
+  if(state.phase==='optimizing'&&!state.collectSettled&&!rules.grandRules.length){
+    const byClass=new Map()
+    for(const x of eligible){
+      const cls=classBucketOf(x.r.svt.className)
+      if(!byClass.has(cls))byClass.set(cls,[])
+      byClass.get(cls).push(x)
+    }
+    // Z1: all choices of one position per class bucket (cartesian product).
+    function* maximal(at,seats){
+      if(at===byClass.size){yield* emitEquipment(seats);return}
+      const pos=[...byClass.values()][at]
+      for(const x of pos)yield* maximal(at+1,[...seats,x.p])
+    }
+    yield* maximal(0,[])
+    return
+  }
   function* select(at,seats,classes){ ... 原样 ... }
   yield* select(0,[],new Set())
 }
```

- 约束条件必须保留：仅 `state.phase==='optimizing'`、`!state.collectSettled`、
  `!rules.grandRules.length`；`d.grandRequired` 的早退保持原逻辑。收集全部同分或带
  min/max grandRules 的域继续走原枚举。
- Z2（每个 bucket 取第一个代表，我实测的 5 分钟数字来自这一版）不是必须：先用 Z1 拿到
  约 10× 的实测推进（30 s nodes 3,840→37,632），再决定是否证明“同 bucket 换位置等价”
  并使用单代表。Z2 需要额外的等价性测试（`grandSeats` 位置不影响 score，
  `ceLines`/`reward` 只增加槽位）。
- 回归重点：`src/solver/score-team-grand.test.js`、`score-team-grand-bounds.test.js`、
  `score-team-ce-first.test.js`、`grand-unrestricted-position.test.js`、保留全部同分的测试，
  以及 `retainAllSettled=true` 路径。建议用 4000806 做 A/B：`best` 不变、`evaluated` 不降、
  `maximumProven` 才可新变为 true。若任何同分收集用例少结果，说明只能把 Z1/Z2 放在
  `!collectSettled` 的纯证明路径。

### B. 立刻可做、只影响顺序：给 `guidance.rank` 做按 picked 的缓存（或在证明阶段不重排）

CPU profile 中它占 54.5% inclusive。`guidance.rank(types,picked)` 只依赖 picked 的行与
效果向量，不依赖 `types[i].left`、grandSeats 或成本；同一个 `member` 叶子里的 40 多个
grand 子集本来应该复用它。可以在 `enumerateQuestPartyTeams` 里加：

```js
const rankCache = new Map()   // per enumerateQuestPartyTeams call
// key: picked.map(x => rowIndex.get(x.r)).join(',')
```

并在 `emitEquipment` 取 `rankedTypes`/`rankedSupport` 时按这个 key 复用（或把这两个数组在
`members` 的 `at===positions.length` 时算好，作为参数传给 `grands`/`emitEquipment`）。
注意：对 Z2 单代表版，这个缓存不再减少调用（每 leaf 只算一次），所以 A 与 B 是**替代路线**，
不是叠加收益。B 不影响上界/合法性，只改访问顺序。

### C. 把与 Grand 子集无关的每队准备移出 `emitEquipment`

`emitEquipment` self 时间 32.1%（9,982 ms）。它每次为同一 picked 重建 `fields`（含
grandSeats 依赖的部分只占小头）、`pickedRows`、`usefulTypes`、`remainingNonBond` /
`remainingHasFree`、`hasDeferredPins`、`aura`、`rankedSupport` 等。建议以 `members` 叶子为
单位把这些缓存下来交给 grand 子集循环；`fields` 只在 grandSeats 变化时重建。A（Z1/Z2）会把
这一项一起吞掉大半；如果暂时不做 A，C 是低风险后备。

### D. 修 formation 特殊域的“无好友分支”覆盖（数据正确性，不是证明捷径）

`global-special-quest.js:57` 的建议：把
`if(!mustNormal&&!allowFriend)choices.unshift(null)` 改为 `if(!mustNormal)choices.unshift(null)`
（至少对 `allowFriend=true` 也保留“不加好友”的合法性），让
`formationSpecialSource` 生成 external=0 / layout=0 的 support，使
`formationOptions(meta)` 能出现 `own=6, helpers=0`。再加一个回归测试：
JP-formation-468 的 scene 的 own 取值应为 1–6（当前只有 1–5），且 60 张 CE/1296 supports
下能枚举到 80,123 的无好友队伍（或至少它能作为一个合法结果被 hydrate）。

注意：只修这条仍然**不能**让 formation 曲线直接证明 80,123——匿名层仍太松（第 3 节），
actual-data curve 仍很慢且 Extra bucket 规则不同（第 4 节）。它只是让“曲线 vs 求解器”的
比较成为可能，避免拿一个漏掉 incumbent 的域去当上界。

### E. 结构性方案：让 CE-first 系数 DP 覆盖 `activeGrandBoard`，删掉 `fallback('quest-rules')`

这是唯一可能从根本上避免“队伍级枚举 × 40 个 Grand 子集”的方案。可以借鉴
`global-curve-expand.js` 已经有的 `rules.grandSlots` / `grandPositions` / class bucket /
`rewardCounts` 表示（以及它的 `insertProfile` 系数向量支配），把它接到
`proveScoreTeamsCeFirst` 的布局/席位 DP 中：对每个 class bucket 只保留“是否使用 Grand 槽”
的位与免费槽计数，而不是逐个物理 Grand 子集。同时必须先对齐第 4 节第 3 条的 Extra bucket
差异，否则 DP 的上界不是分数求解器同一域的上界。工作量比 A–C 大，但按本报告的数据是
唯一能回到“普通域 CE-first 证明”那种速度的路。

### 不建议的方向

- **不要把匿名曲线当上界直接下发**：哪怕补上无好友分支，129,153 离 80,123 太远；
  去掉 party+200 也有 121,980。
- **不要改成 `solveProjectedGlobal` 的 actual-data 曲线全枚举**：见 2.1 与 5.4 的探针，
  它连第一个装备多重集都跑不完：`--expansion-ms=3000` 时 `yielded 57,000` 条系数记录，
  `stats.equipment=1`（仍在第一个礼装多重集里）。它的全集远大于分数求解器。
- **不要按 20/30 分钟节点线性外推“再跑久一点就会证明”**：节点的“成本”不均匀；
  profile/计数器显示 154,752 次 emit 只换来 27 次 evaluated。先做 A–C 再决定是否长跑。

## 7. 复现

在仓库根目录，Node 用 `C:\Users\Administrator\.dsh\dsh-runtimes\dsh-next-primary-runtime\dependencies\node\bin\node.exe`
（本机 v24.22.3；普通 `node` 同版本即可）：

```powershell
# 1) 已有索引覆盖扫描（约 0.5 s，无写入）
node scripts/curve-vs-score-gap/scan-generated.mjs

# 2) formation 域 / 匿名上界 / actual curve 探针（建域约 31 s，之后约 4 s）
node scripts/curve-vs-score-gap/formation-gap.mjs --expansion-ms=3000

# 3) 当前 80,123 的 30 s 基线（本轮：nodes 3,584 / evaluated 27 / scorePruned 144,798 / proven false）
node scripts/benchmark-quest-party-special-rules.mjs off 30000 4000806 null false

# 4) CPU profile + 汇总（本轮：rank inclusive 54.5%，self 32.2% effect 闭包）
node --cpu-prof --cpu-prof-dir=test-output/curve-gap/prof --cpu-prof-name=bench-30s.cpuprofile scripts/benchmark-quest-party-special-rules.mjs off 30000 4000806 null false
node scripts/curve-vs-score-gap/summarize-cpuprofile.mjs test-output/curve-gap/prof/bench-30s.cpuprofile
```

`formation-gap.mjs` 的预期关键行（本次运行）：

```text
quest profile {"tag":"JP-formation-468","label":"特殊编队 · 己方1–6人 · 全队1–6人 · 1类客将人数 · 当前活动效果 80593","specialQuestId":4000801,"family":"special"}
formationOptions 6480 own values [[1,1296],[2,1296],[3,1296],[4,1296],[5,1296]] helper values [[1,6480]]
anonymous all-hit upper bound at B=5436
 NO friend (own<=6): ... "value":129153 ... gap 49030
 WITH friend (own<=5): ... "value":109584 ... gap 29461
 expansion created ms 416 meta rows 441 groups 19 supports 1296
 elapsed ms 3003 yielded coefficient records 57000 stats {"equipment":1,"rosters":1,"curves":57000,"cacheHits":0}
```

其他分析数据（不随仓库提交，均在 `test-output/curve-gap/`）：

- `prof/bench-30s.cpuprofile` — CPU profile；
- `coverage-scan.mjs` — 逐组打印 19 个礼装组的 rates 命中行数与去重身份数
  （200% CE 的 180–945 行 / 34–152 身份来源）；从当前 scene 即可重复；
- `src-instrumented/` 与 `benchmark-instrumented.mjs` — 带计数器的分析副本（30 s 基线
  154,752 emit / 3,730 leaves 的来源）；
- `experiment-single-max-5min.log` — Z2 5 分钟日志（1,297,920 nodes，best 80,123 @1.45 s，
  `maximumProven=false`）；
- `experiment-single-max-norank-5min.log` — Z2 + 去掉排序的 5 分钟日志（4,503,552 nodes，
  evaluated 30，best 80,123 @1.47 s，`maximumProven=false`）；
- `best-80123-plan.json` / `capture-best.mjs` — 通过 `q.hydrate(record)` 捕获的 incumbent
  槽位（成本 127、grand seats [1,3,4,5,6]、6 己方无助战）。

`capture-best.mjs` 需要先用相同参数运行 15 s 取 best；不参与证明，只读。

## 8. 限制 / 未决

- 这些数字是本机 Node 24.22.3 的实测，不是各设备保证；`nodes` 测量的是代码里的计数器，
  不是等价的工作量单位（第 5 节已说明）。
- Z1/Z2 与“跳过 guidance.rank”只是分析副本实验。**未改任何主代码、未提交、未 push**；
  在正式实现前必须走全量测试、同分收集测试与 `score-team-grand*` oracle。
- 未在仓库里找到 `docs/global-curves.md`、`docs/quest-global-curves.md` 对应的产物目录；
  它们很可能在外部输出路径/旧构建。本文只按文档自述判断覆盖；如果 lead 手上有那批旧 HTML/JSON，
  还应确认其 `baseDataVersion` 与是否含 4000806——按文档“不含冠位/奖励槽”，预计不可用。
- `4000806:1 → joined scenario 615` 和“61/73 个 activeGrandBoard 任务在 byQuest”只说明
  joined 索引包含该关卡的 activity 分组；`combination-factors.grammar` 的
  `grandAndNonBondEquipment:"live-catalog-fallback"` 才是它不能单独证明 4000806 的直接依据。
