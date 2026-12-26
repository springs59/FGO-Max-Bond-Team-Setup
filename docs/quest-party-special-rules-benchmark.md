# 羁绊配队 · 特殊规则算法基准（activeGrandBoard）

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

首轮可行最高分约 159ms 出现（35,877），约 0.9–1.1s 达到 73,058；之后超过 5 分钟仍未证明最高分。`scorePruned` 约 2,670 万，`evaluated` 仅 26，说明时间和节点主要耗在少量配队的礼装分支枚举上，而不是大量完整配队的结算。

## 已实施的等价加速

- `availableEffectUpper` 从每次候选都 `splice` 的数组改成固定长度的 top-n 插入，避免分配和搬移。
- 新增 `availableEffectRateUpper` / `availableEffectFlatUpper`，让热路径按行下标读取效果，并用数值预算代替每个节点的 `accept` 闭包。
- 在 quest-party 的装备递归中，把字段后缀计数、已选行下标、可用礼装集合提到每次 `emitEquipment` 的递归外；没有显式礼装 pin 时不再每个节点构造 `needed` / `normal` Map 和 `fields.slice(j)`。
- 在扩展规则枚举器中，把 `usefulScoreEquipment` 的结果按配队缓存成集合，不再对每个礼装候选、每个节点重复调用（它原本会为每个候选分配闭包）。
- 在 `proofSymmetry` 成立时（所有礼装效果都是双方全体、无穿戴者差异的 ordinary 效果），对奖励位的未锁定礼装也按类型序号规范排列；普通礼装位原本已有该对称剪枝，奖励位没有。300s 仍不能证明，但该剪枝保持原语义：只减少顺序不同而总分相同的重复分支。

`score-team-enumerator.js` 中的普通规则装备上界也换用了新的 rate/flat 快速函数。相关枚举、multi-grand、grand bounds 测试全部通过。

## AI 引导测试（同一 15s 窗口，改动前基准）

| aiMode | nodes | evaluated | 最高分 |
|---|---:|---:|---:|
| off | 794,112 | 28 | 73,058 |
| on（SEARCH_MODEL） | 1,297,920 | 32 | 69,903 |

AI 打开后节点吞吐更高，但 15 秒内没有超过 off 找到的最高分，当前分数更低；没有观察到“更快找到更强 incumbent / 更快完成证明”的收益。因此本轮没有升级 AI 引导策略。后续只有在该域上能稳定复现（多 seed、交替顺序、相同预算）收益时才值得改模型或数据。

## 仍未解决（下一步）

activeGrandBoard 的困难在于多冠位带来的多个免费奖励礼装位以及额外的被动上界；`proveScoreTeamsCeFirst` 目前对 `partyConstraints` 直接回退到 `quest-party-enumerator`。以上微优化只提高了同域内的节点处理速度，完整最高分证明仍未收敛。下一步应针对固定队伍/冠位组合的礼装子问题做精确 DP 或按上界降序的惰性 k-best，而不是继续在递归枚举里逐分支尝试。任何新的快速路径都必须保留 `scoreUpper` 的严格上界性质，并保留 collecting 阶段的全部同分（含全部礼装）枚举。
