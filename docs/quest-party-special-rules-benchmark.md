# 羁绊配队 · 特殊规则算法基准（activeGrandBoard）

> **重要更正（2026-12-27）**：FGO 标准编成是“最多 5 名己方 + 1 名必选助战”。此前 `compilePartyConstraints` 对 extended quest 默认 `requiresSupport=false`，`allowSupport:true` 还包含 `external=[]` 的无好友分支，所以下文的 **80,123（6 己方无助战）不是合法队伍**，此前所有 80,123 证明进度对 4000806 作废，仅保留为排查历史。修复后 `requiresSupport=true`、只枚举 6 个好友位置；当前仅跑到 best **67,573**，30 秒 nodes 1,822,464、5 分钟 nodes 16,536,320、`maximumProven=false`（待续）。Z1/rank 缓存和全部回归测试仍通过。

2026-12-26 · 本机 Node 24.22.3，Windows。目标关卡：日服 `4000806 オロチ・フロストレルム 追憶戦α`，`mode=free`、无 COST 上限、`retainAllSettled=false`、`aiMode=off`，只让搜索跑固定时间。

复现：

```powershell
node scripts/benchmark-quest-party-special-rules.mjs off 15000 4000806 null false
```

## 基准结果

| 时间节点 | nodes | evaluated | best | maximumProven |
|---|---:|---:|---:|---|
| 改动前（提交 `33c1905`）15s | 794,112 | 28 | 73,058 | 否 |
| 一轮微优化后 15s | 2,022,656 | 28 | 73,058 | 否 |
| 加入奖励位规范序后 15s | 1,325,056 | 28 | 73,058 | 否 |
| 加入奖励位规范序后 300s | 29,599,232 | 26 | 73,058 | 否 |
| 顶部礼装线性最优探针 15s（`retain=false`） | 2,304 | 27 | **76,536** | 否 |
| 顶部礼装线性最优探针 300s（`retain=false`） | 34,665 | 26 | **76,536** | 否 |
| 顶部礼装线性最优探针 15s（`retainAllSettled=true`） | 2,048 | 27 | **76,536** | 否 |

探针引入前：首轮可行最高分约 159ms 出现（35,877），约 0.9–1.1s 达到 73,058；之后超过 5 分钟仍未证明最高分。`scorePruned` 约 2,670 万，`evaluated` 仅 26，说明时间和节点主要耗在少量配队的礼装分支枚举上，而不是大量完整配队的结算。探针引入后，约 1.4–1.6s 找到 **76,536**（此前 5 分钟搜索都没有到达这一 incumbent），说明旧搜索连最高分候选都没找到；但 300 秒仍没有产生 `maximumProven` 证书。随后修复了我方永久/剧情 Buff 的识别（玛修「星見の旅路」在追忆战中生效，4 条里程碑记录去重后只计全队 +20%），15 秒最佳分进一步变为 **80,123**（约 3.4 秒出现；节点 1,184,512；仍未证明）。

## 已实施的等价加速

- `availableEffectUpper` 从每次候选都 `splice` 的数组改成固定长度的 top-n 插入，避免分配和搬移。
- 新增 `availableEffectRateUpper` / `availableEffectFlatUpper`，让热路径按行下标读取效果，并用数值预算代替每个节点的 `accept` 闭包。
- 在 quest-party 的装备递归中，把字段后缀计数、已选行下标、可用礼装集合提到每次 `emitEquipment` 的递归外；没有显式礼装 pin 时不再每个节点构造 `needed` / `normal` Map 和 `fields.slice(j)`。
- 在扩展规则枚举器中，把 `usefulScoreEquipment` 的结果按配队缓存成集合，不再对每个礼装候选、每个节点重复调用（它原本会为每个候选分配闭包）。
- 在 `proofSymmetry` 成立时（所有礼装效果都是双方全体、无穿戴者差异的 ordinary 效果），对奖励位的未锁定礼装也按类型序号规范排列；普通礼装位原本已有该对称剪枝，奖励位没有。300s 仍不能证明，但该剪枝保持原语义：只减少顺序不同而总分相同的重复分支。

`score-team-enumerator.js` 中的普通规则装备上界也换用了新的 rate/flat 快速函数。相关枚举、multi-grand、grand bounds 测试全部通过。

## 顶部礼装线性最优探针（本轮算法突破）

对满足以下条件的队伍：`upperEnabled && state.useBounds!==false && state.phase==='optimizing'`、无 friend/external、无 COST 上限、无礼装 pin、所有可用礼装都是 ordinary（双方全体效果，无穿戴者差异），固定队伍的 `recipientUpper` 是累计 rate / flat 的**线性函数**。于是该队伍的礼装最优解可以直接按每份礼装的边际收益排序，取前 `普通礼装位数 + 冠位奖励位数` 份，O(60 log 60) 得出。

实现：`emitEquipment` 先计算每份礼装的边际价值，选出 top 份并装配，作为合法的 `team` witness yield 出去；调用方用真实精确结算得到 `state.bestScore` 后，若已达到这个线性上界就对该队伍直接 `return`，完全跳过原递归枚举。若上界本身已经 ≤ 当前最高分，直接剪枝。为避免破坏“保留所有 settled 候选”的语义，代码只在 `!state.collectSettled || d.safeOrdinaryUpper!==true` 时启用；当前 activeGrandBoard 域 `safeOrdinaryUpper=false`，因此 UI 的 `retainAllSettled=true` 也会吃到加速（上表最后一行）。

这个 fast path 只处理 optimizing proof；collecting 阶段仍会走原枚举，所以全部同分礼装/队伍仍由 collecting 阶段完整补全。随机 oracle 测试（含 `score-team-all-settled`）仍全部通过。

另尝试过“optimizing 只枚举最大冠位子集”的 dominance 剪枝：实测 15 秒内节点从约 2,300 涨到约 58,000，既没有更快找到 incumbent 也没有证明，因此撤回，未保留在代码中。

## AI 引导测试（同一 15s 窗口，改动前基准）

| aiMode | nodes | evaluated | 最高分 |
|---|---:|---:|---:|
| off | 794,112 | 28 | 73,058 |
| on（SEARCH_MODEL） | 1,297,920 | 32 | 69,903 |

AI 打开后节点吞吐更高，但 15 秒内没有超过 off 找到的最高分，当前分数更低；没有观察到“更快找到更强 incumbent / 更快完成证明”的收益。因此本轮没有升级 AI 引导策略。后续只有在该域上能稳定复现（多 seed、交替顺序、相同预算）收益时才值得改模型或数据。

2026-12-26 加入永久 Buff 修复后，做过 3 轮交替顺序、每轮 8 秒的复测（`off`/`on` 各 3 次）：两边每次都到达当前 best **80,123**，`maximumProven` 均为 false；off 的节点数为 473,344 / 496,128 / 471,040，on 为 587,776 / 620,800 / 616,448，on 都用了更多节点且未更快给出证明。仍无证据支持升级 AI 引导。

## 仍未解决（下一步）

activeGrandBoard 的困难在于多冠位带来的多个免费奖励礼装位以及额外的被动上界；`proveScoreTeamsCeFirst` 目前对 `partyConstraints` 直接回退到 `quest-party-enumerator`。顶部礼装探针已经把固定队伍礼装子问题基本变成 O(T log T)，但还要扫描大量队伍；300 秒扫过约 129 万次队伍/冠位组合仍没有完成证明。下一步是队伍级上界或对队伍枚举做 DP/并行化；collecting 阶段的全量 tie 收集也仍需处理。任何新的快速路径都必须保留 `scoreUpper` 的严格上界性质，并保留 collecting 阶段的全部同分（含全部礼装）枚举。

2026-12-26 修复玛修永久 Buff 后再次诊断（8 秒）：fast probe 进入 `10,681` 次，其中 `10,679` 次被 maximum 剪枝，`1` 次由 probe 见证直接完成，但有 **1 个 team/grand 组合** 在 probe 后 `state.bestScore` 仍低于线性 maximum，于是回退旧递归并耗尽大部分时间（`nodes=453,888`）。这说明当前性能瓶颈不是 fast path 失效，而是这一个上界不紧/未见证家的组合；下一步应找出该组合并收紧 ordinary upper 或补充可证明的线性条件。

2026-12-26 继续定位到该 fallback 组合：

- 队伍：100200(Alter Saber, p1)、100100(Artoria, p2)、600100(佐々木小次郎, p3)、400100(メドゥーサ, p4)、500100(メディア, p5)、800100(玛修, 形态 `c800190`, p6)；
- 冠位位：`[1,3,4,5,6]`；
- `maximum=80,750`，probe 后 `state.bestScore=80,123`（差 627）；`aura=200`，`rateCoef=[7,7,7,5,5,5]`，`flatCoef=1`，`constant=43,050`；
- chosen 11 张礼装包含 4 张高收益活动/羁绊礼装和 `9308100..9308160` 的 7 张「英霊逢魔」条件系列礼装。

下一步应把该候选的 packed team 真正 `hydrate` 得到的精确分与逐项 ceiling 对照，定位 627 的差异来自条件礼装效果、Buff 光环归属还是 floor/upper 的松弛；修正后该 fallback 才能安全剪枝。

2026-12-26 已完成该对照：fallback probe hydrate 的精确总分正好是 **80,123**，而用同一批已选礼装逐座计算 `recipientUpper` 的 `seatUpper` 之和也是 80,123（各座 16959/15655/14350/11959/11959/9241）。所以 `recipientUpper` 本身与实际结算一致，问题出在 `maximum` 的线性外推：之前用 `recipientUpper(rate+1)-recipientUpper(rate)` 当作每 1 点 rate 的斜率，但分数包含 `floor(floor(base*first/1000)*second/1000)` 这种阶梯 floor，+1 点的有限差分给出的是取整后的斜率（如 7，而真实线性斜率是 6.523），乘以 1600 点 rate 后高估到 80,750，差正好 627。

正确修法：用 +1000 点 rate 的差分得到整数 `k_i = floor(base*first_i/1000)`，以 `k_i/1000` 为斜率建立有理数上界，取 `floor(sum continuous)` 作为该队的上界；不能再用 +1 差分直接相乘。该修复尚未落地，下一轮实现并重跑基准。

同日第一次尝试该有理数上界（8 秒基准）后，已能找到的 best 从 80,123 回退到 76,536，说明当前写法不是正确的收紧上界（可能漏了 flat/teapot 或 `recipientUpper` 的某项常量），会漏掉 80,123 的候选；已立即撤回，未提交为代码改动。回归测试仍全过但这不足以证明该上界正确，下一步需对照该 fallback 逐座验证 `continuous` 与 `recipientUpper` 的数值后再合入。

2026-12-26 逐座数值复核更正：上述 rational continuous 并没有漏项，确实是有效上界——fallback 队逐座 continuous 为 16959.8/15655.2/14350.6/11959.2/11959.2/9241.2，总和 **80,125.2**，取 floor 为 **80,125 ≥ 80,123**；与实际 80,123 的 2.2 差额正是逐座 floor 的余数（0.2/0.6/0.8/0.2/0.2/0.2）。之前“上界偏小/漏项”的判断撤回。该连续上界把 gap 从 627 缩小到 2，但仍不能直接剪掉这个 team；8 秒 best 回退的初步原因是连续值相同/tie 下选取的 loadout 可能不同（有待逐项确认），不是因为上界无效——所以本轮暂不合入。下一步需在 gap=2 时列举连续上界超过当前 best 的少量候选或实现 residue-aware 的精确上界。

2026-12-26 完成 gap=2 收尾并重新合入：该 fallback 队的连续排序前 11 张礼装值之和为 80,125.2，**第 12 张（第一张未选）把连续上界降到 79,690.3**，最后一选 3044.1 与下一选 2609.2 严格分离。于是加入 **strict-cutoff alternative proof**：如果 `chosen` 最后一项严格大于第一项未选，那么任何其它礼装多重集的连续上界 ≤ `continuous - lastChosen + firstExcluded`；该值 floor 后 ≤ 当前 best 时，可以安全地证明 incumbent 对该队最优。fallback 队因此 `floor(79,690.3)=79,690 ≤ 80,123`，立即被剪掉。

合入后 15 秒基准回到 fast-path 速度：`nodes=2,048`、`scorePruned=77,690`、best 80,123（约 3.4s）；60 秒 `nodes=8,448`、`scorePruned=348,118`，仍 `maximumProven=false`（说明后面还有其他未完成的队伍枚举，但 627 分 fallback 已解决）。相关 oracle / all-settled / multi-grand 测试通过。

同日 300 秒复测：前约 250 秒维持 fast path（35,584 nodes / 1.32M scorePruned），随后 `nodes` 在几秒内暴涨到 3.7M，最终 `nodes=3,769,344`、`scorePruned=4,685,651`、best 仍 80,123、`maximumProven=false`。说明 627 分 fallback 已解决，但后面还有 **至少一个新的 fallback team** 未定位；下一步继续抓它的 probe 后 upper/actual 差值。`同分折叠` 的推荐队伍 tab 已按 total 分组，但“全部已计算”结果仍按等效方案组计数，全局同分折叠尚未实现。

2026-12-26 已抓出第二个 fallback：队伍为 100200/100100/600100/400100/200100(Emiya)/800100(Маш, c800190)，grandSeats `[1,3,4,5,6]`；末尾 2609.2 连续分在 `9408800 異星の神` 与 `9409320 流転の剣聖` 之间形成边界 tie。逐项评估两种 tie 组合均为 80,123；把边界项换成下一档（2391.8）后的连续上界为 79,907.8 → floor 79,907 ≤ 80,123。已实现 **boundary-tie 枚举**（最多 64 组合）：在 yield 前把边界 tie 的所有小组合逐一精确评估，选真实最高者；随后若其他非 tie 组合上界不高于该结果，即可剪枝。复测 300 秒：`nodes=42,496`（此前 3.7M），`evaluated=27`，`scorePruned=1,610,960`，没有新的 fallback，best 80,123，`maximumProven=false`（继续正常扫描，不再爆炸）。下一步是继续跑更久或进一步收紧普通队伍上界。

2026-12-27 继续做长跑：20 分钟基线 `nodes=189,696`、`evaluated=26`、`scorePruned=6,632,382`、`maximumProven=false`，无新 fallback。随后并行跑 30 分钟 guidance-on / guidance-off：on `nodes=263,424`、`evaluated=28`、`scorePruned=9,293,925`；off `nodes=286,976`、`evaluated=4`、`scorePruned=10,155,842`；两者 best 80,123，均未证明。说明剩余工作是大量“有合法上界但未达 best”的队伍枚举，不是新的 fallback 爆炸。还尝试了前排/后排座位排列对称剪枝（用 ID 顺序会漏掉当前 80,123 在早期 DFS 的位置，300 秒只到 76,861，已回退；用 choices 优先级顺序能恢复 80,123，但短跑/20 分钟节点数没有可测收益：300 秒 43,776，20 分钟 194,048，已回退，未提交）。

2026-12-27 曲线/预计算对照结论（详见 `docs/curve-vs-score-proof-gap.md`）：当前已检入曲线/索不能证明该域（或候选、或只是因子、或版本规则不符）；匿名理论全命中上界 129,153，离 80,123 太远；formation 特殊域还因 `specialGuestPlacements` 的 `allowFriend` 分支缺 `null` 而漏掉无助战 6 己方最优分支。真正瓶颈是每个成员叶子平均 41.5 个 Grand 席位子集都重做 `guidance.rank`：30 秒 154,752 次 `emitEquipment` 只为 3,730 个成员叶子。据此加入两个只改证明阶段的优化：1）`grands()` 只枚举每个 class bucket 取一个位置的**极大 Grand 席位子集**（Z1；`grandRules` 为空、optimizing、非 collectSettled/非 guidanceOnly/非 checkpointOnly、useBounds 开）；2）同 picked 的 `guidance.rank` 结果按 row-index 键缓存（只在同枚举器内、2048 条上限）。实测 30 秒 nodes 从 3,840（基线）/32,256（仅 Z1）提高到 74,752；5 分钟 741,376；20 分钟 3,147,008、evaluated=28、scorePruned=11,600,090，best 80,123、仍 `maximumProven=false`。整套 all-score-teams 回归通过。证明仍未完成，下一步需要 Z2（每 bucket 单代表）或结构性 CE-first DP；Z1 只减少重复，不能宣称已证。
