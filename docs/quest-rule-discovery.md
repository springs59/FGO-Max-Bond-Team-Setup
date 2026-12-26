# 关卡规则自动盘点 / 冠位礼装 / 玛修备注

审计脚本：`node scripts/audit-quest-rules.mjs --schema`

## 当前规则覆盖

当前 CN 4480、JP 4915 个关卡快照中实际出现的规则类型（16 种，其中一个为内部占位）：

`activeGrandBoard`, `fixedCostume`, `fixedMySvtIndividualityPositionMain`, `fixedMySvtIndividualitySingle`,
`fixedSupportPosition`, `fixedSvtIndividualityPositionMain`, `individuality`, `myGrandSvt`, `mySvtNum`,
`mySvtOrNpc`, `mySvtOrSupport`, `supportOnly`, `svtNum`, `uniqueIndividuality`, `uniqueSvtOnly`,
`unresolvedQuestPartyMetadata`.

除内部生成的 `unresolvedQuestPartyMetadata`（12 个 CN 阶段，用于“We could not read the party metadata”）外，全部已有显式规则实现。

Atlas OpenAPI `NiceRestrictionType` 还声明了 8 个当前快照未遇到、但未来可能出现的枚举：

`rarity`, `totalCost`, `lv`, `alloutBattleUniqueSvt`, `dataLostBattleUniqueSvt`,
`fixedMyGrandSvt`, `myGrandSvtPositionMain`, `myGrandSvtOrSupportGrandSvt`.

审计脚本在每次数据刷新后列出它们（`enumWithoutHandler`），而不是等玩家遇到后才排查。

## “自动识别”的边界与方案

- 可按结构化 `restriction.type`、`rangeType`、`targetVals`、`targetVals2` 识别并编译的规则，可以做好适配；当前所有实际出现的规则都走这一条路。
- 对未知类型不能“猜一个规则然后用它剪枝”：会把非法队伍当成合法或反向漏掉最优。当前遇到未知类型仍是 fail-closed，`compilePartyConstraints` 将 `unsupported` 提升为可读的原因（使用关卡数据中的规则名/说明），不会静默给错队伍。
- 本轮新增审计脚本，把 OpenAPI 枚举 vs 实际数据 vs 已实现 handler 互相比较；后续若上游新增枚举，可以立即看到并补通用适配器。
- 下一步可以给“数量/范围型”的通用 description 自动生成（例如按 `rangeType` + `targetVals`），但需要明确语义后才进入求解器。仅看 OpenAPI 枚举无法可靠知道 `rarity/lv/totalCost` 的作用对象和真实语义，不能把它们当作同一类约束。

## 冠位礼装规则（已对照数据/公开说明）

- 冠位从者可带 **3 张礼装**：普通礼装 + 该从者的羁绊礼装（占位可选）+ 报酬提升礼装；后两张 **COST = 0**。
- 当前求解器已有：`g` 冠位位会新增 free `reward` 与可选 `bond` 字段；`fields` 的两次 free 槽共享自有库存/满破状态；报酬位不计普通 COST。`quest-party-enumerator.js` 对多冠位可选座位做子集枚举，不把“6 冠位”当“必须 6 冠位”。
- 现有 `trimScoreEquipment` 已把普通礼装池限定为“当前关卡有效且有正面羁绊效果”的礼装，因此本域 60 张 `ownCes` 全部是羁绊收益项，作为报酬提升礼装候选符合已公开规则。后续如果新增“非羁绊收益但可装备于报酬位”的礼装，需要按 CE 的 reward-up 标记另行并集，不能只依赖 `ownCes` 的羁绊筛选。
- 冠位礼装的普通/奖励/羁绊三种槽位不能随意互换；当前实现把 `bond` 位视为可留空（羁绊礼装不带羁绊收益时不使用），只在显式 pin 时选择。

## 玛修的特殊性

- `MASH_SVT_ID = 800100`，普通形态 `cost = 0`；**Paladin（圣骑士）形态 `c800190` 等 cost = 16**。`svtCostOf` 已按形态处理，不能把“玛修”一律当 0 COST。
- 玛修是 Shielder，属于 Extra I 冠位栏，**可以戴冠**；不能因为不是标准七职阶就把她排除出 Grand 候选。
- 默认羁绊上限为 5（其他从者 10），靠 `friendshipExceedCount` 提升，最高 16；当前账号解析已实现。
- 达到 15 绊且已满绊时，本人不拿羁绊，但仍能给队友 15 绊光环并携带礼装；推荐摘要用 `mashHolder` 特别说明这一点。免费 0 COST 的普通形态尤其容易成为光环/礼装架，排序与上界不能只按“羁绊收益 0 就从候选中删掉”处理。
- 本域 (JP 4000806) free 模式没有账号记录，`maxed` 为 false，所有形态都可作为正常羁绊获取候选；Grand 候选不因是玛修而特殊剔除。若做账号模式，应走 `account.js` 的 cost/bondCap/bond15 处理。

上述结论记录到算法基准文档，后续继续优化先保这些规则语义不被快速路径破坏。
