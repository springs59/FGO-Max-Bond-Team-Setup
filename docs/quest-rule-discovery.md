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

2026-12-26 进一步扫描了本地全部原始 Atlas quest-phase dump（CN/JP main/free/event/warBoard/special 等），这 8 个枚举的出现次数均为 0；没有可用于核验的真实相位样本，因此暂不凭名字猜语义实现，保持明确 unsupported。

审计脚本在每次数据刷新后列出它们（`enumWithoutHandler`），而不是等玩家遇到后才排查。

## “自动识别”的边界与方案

- 可按结构化 `restriction.type`、`rangeType`、`targetVals`、`targetVals2` 识别并编译的规则，可以做好适配；当前所有实际出现的规则都走这一条路。
- 对未知类型不能“猜一个规则然后用它剪枝”：会把非法队伍当成合法或反向漏掉最优。当前遇到未知类型仍是 fail-closed，`compilePartyConstraints` 将 `unsupported` 提升为可读的原因（使用关卡数据中的规则名/说明），不会静默给错队伍。
- 本轮新增审计脚本，把 OpenAPI 枚举 vs 实际数据 vs 已实现 handler 互相比较；后续若上游新增枚举，可以立即看到并补通用适配器。
- 下一步可以给“数量/范围型”的通用 description 自动生成（例如按 `rangeType` + `targetVals`），但需要明确语义后才进入求解器。仅看 OpenAPI 枚举无法可靠知道 `rarity/lv/totalCost` 的作用对象和真实语义，不能把它们当作同一类约束。

## 冠位礼装规则（已对照数据/公开说明）

- 冠位从者可带 **3 张礼装**：普通礼装 + 该从者的羁绊礼装（占位可选）+ 报酬提升礼装；后两张 **COST = 0**。
- 当前求解器已有：`g` 冠位位会新增 free `reward` 与可选 `bond` 字段；`fields` 的两次 free 槽共享自有库存/满破状态；报酬位不计普通 COST。`quest-party-enumerator.js` 对多冠位可选座位做子集枚举，不把“6 冠位”当“必须 6 冠位”。
- 官方「報酬アップ礼装」的合法集**不是**“有羁绊收益的礼装”集：公告（<https://news.fate-go.jp/2025/grand_graph_system/>）按 FP / 御主经验 / 魔术礼装经验 / 绊 / QP / 掉落 / 无效果 等筛选类别认定，并要求确有报酬提升效果；最大解放时追加非报酬效果的礼装被排除（QP 礼装、无 bond gain 的报酬礼装也存在）。Atlas `NiceEquip` 没有 reward-up flag：`flag`/`flags` 是获取来源，`growthCurve` 等是成长表；资格只能从完整 `skills[].functions`（`funcType`、`svals`、`condLimitCount`）判断，而精简快照只保留了 `servantFriendshipUp` 函数。
- 本域（JP 4000806）已用原始 JP `nice_equip` 核对：`trimScoreEquipment` 的 60 张 `ownCes` 在所有解放阶段（`condLimitCount` 0/4）都只含报酬类函数，全部合格；其余报酬提升礼装若没有 bond gain，贡献为 0，而报酬位可留空，所以现有 bond gain 池足以给出本域最高羁绊分。故未新增 `rewardEligible` 数据字段或求解器分支；回归测试固定这 60 个 CE，池子变化时需重跑审计。详见 [grand-reward-ce-eligibility.md](grand-reward-ce-eligibility.md)。
- 冠位礼装的普通/奖励/羁绊三种槽位不能随意互换；当前实现把 `bond` 位视为可留空（羁绊礼装不带羁绊收益时不使用），只在显式 pin 时选择。

## 15 / 16 绊规则（所有从者通用，不是玛修专属）

- 达到 **15 绊**后，该从者获得通用职业技能“梦火の導き”：给队友 +25% 羁绊获取（本人不吃自己的光环）。15 绊是**光环门槛**，不等于“已满绊”。
- 如果羁绊上限是 15：Lv15 即满，本人不再获得羁绊，但 15 绊光环继续生效。
- 如果通过大梦火把上限提高到 **16**：Lv15/cap16 **未满**，本人仍正常获得羁绊，同时仍给队友 +25% 光环；Lv16/cap16 才满、本人收益归零，光环继续。
- 代码里的 `isBond15 = bondLv >= 15`（光环）和 `isBondMaxed = bondLv >= bondCap`（本人收益）必须分开判断；`recommend.test.js` 已有 Lv15/cap16 的从者仍 `final > 0` 且队友获得 `bond15` 光环的回归，`account.test.js` 覆盖 15/16 各种组合及 `friendshipExceedCount` 上限推导。不能因为 Lv15 就按满绊剔除，也不能把 16 上限只给玛修。

## 玛修的特殊性（其余规则同样走通用逻辑）

- `MASH_SVT_ID = 800100`，普通形态 `cost = 0`；**Paladin（圣骑士）形态 `c800190` 等 cost = 16**。`svtCostOf` 已按形态处理，不能把“玛修”一律当 0 COST。
- 玛修是 Shielder，属于 Extra I 冠位栏，**可以戴冠**；不能因为不是标准七职阶就把她排除出 Grand 候选。
- 她的 *初始/未用梦火时* 默认羁绊上限是 5（其他从者 10），靠 `friendshipExceedCount` 提升，最高 16；这是她与普通从者的数值差异，15/16 光环与获取逻辑本身是通用的。
- 已满绊且达到 15 绊时，本人不拿羁绊，但光环/礼装架效果照常；`mashHolder` 只是对这种全队通用现象的特别提示，不是仅玛修才触发的规则。免费 0 COST 的普通形态尤其容易成为光环/礼装架；排序与上界不能只按“羁绊收益 0 就从候选中删掉”处理。
- 本域 (JP 4000806) free 模式没有账号记录，`maxed` 为 false，所有形态都可作为正常羁绊获取候选；Grand 候选不因是玛修而特殊剔除。若做账号模式，应走 `account.js` 的 cost/bondCap/bond15 处理。

上述结论记录到算法基准文档，后续继续优化先保这些规则语义不被快速路径破坏。

## 有效期内永久 Buff 的自动识别（2026-12-26 修复）

- `extraPassiveApplies` 以前要求 `rec.eventId === quest.eventId`，导致 `eventId=0` 的永久/剧情被动永远不生效。现在：仍然只接受自身 `startedAt ≤ now ≤ endedAt` 的记录；`eventId=0` 视为不限活动，`eventId>0` 仍要求匹配关卡活动。
- 玛修「星見の旅路」在数据中有 4 条相同 `name/target/rate` 的记录（分别对应不同剧情解放节点），实际是同一个 **全队 +20%** 被动而不是 4 个叠加到 +80%。`getEffectiveBondBonus` 现在对 `eventId=0` 的同名同类被动去重后只计一次；`applySupportSvt=0` 继续禁止助战玛修生效。
- 已用 JP `4000806` 验证：修复后 `getEffectiveBondBonus(800100)` 得到 `party=0.2`，`sources` 只有一条「星見の旅路」；此前为 `0`。基准搜索的最佳分也从 76,536 提升到 **80,123**（15 秒，仍未取得最高分证明）。
- 回归：`src/bond/bonus.test.js` 固定事件被动、过期窗口、`eventId=0` 生效与重复记录去重；`recommend.test.js` / `bond-oracle.test.js` / `event-solver.test.js` 通过。

## 仍未支持的 8 个 NiceRestrictionType（2026-12-27 复核）

本轮只补证据与 fail-closed 回归，不新增规则支持。依据 Chaldea `master`（2026-12-25，commit 583f1a3）的 `lib/app/modules/quest/breakdown/restriction.dart`，以及 Atlas 实际 master 表（`/repo/{REGION}/master/mstRestriction.json`，JP 941、CN 822、KR 731、NA 689、TW 747 行）：

- 数值型 `rarity` / `totalCost` / `lv`：Chaldea 只把它们显示为“稀有度 / COST / 等级 + `rangeType` 比较”；它的编队求解器明确不执行其他 restriction 类型（`solver/design.md`），这里没有可执行的语义可对照。五个区服的 master 都没有 type 2/3/4 的任一定义，本地 CN/JP 阶段快照也仍为 0 条，无法核验比较的是单体还是全队、是否含礼装/助战。保留 unsupported，不靠枚举名或显示标签实现。
- `alloutBattleUniqueSvt`：Chaldea 语义为“在活动 `[event]` 的第 `N` 组内，每名从者只能出击一次”。JP/CN 定义 `94067600`/`94067601`：`targetVals=[80363,1]` / `[80363,2]`，链接到 `94067660–94067673`，游戏提示“出撃済みサーヴァント不可 / 不可选择已出击从者”。这是跨战斗、跨编队的已出击历史，不是单个 party 能判定的约束，保留 unsupported。
- `dataLostBattleUniqueSvt`：Chaldea 语义为“DATA LOST 的从者不可编入”；JP/CN 定义 `3001198`（`targetVals=[1]`，`rangeType=none`，链接 129 个 ORT 关卡）。DATA LOST 是战斗进程中账号/从者的动态状态，本地账号和 party 元数据都没有该字段；Chaldea 的 faker 遇到它也直接抛出 `DATA LOST battle not supported`。保留 unsupported。
- `myGrandSvtOrSupportGrandSvt`：语义比前面清楚——Chaldea 把 `targetVals2` 的单个值当“必须编入 N 骑自有或支援冠位从者”，`targetVals` 为特性过滤（`[0]` 表示不按特性过滤）。JP/CN 定义 `94151202`：`rangeType=equal`、`targetVals=[0]`、`targetVals2=[2]`、名称“必须编入2骑冠位从者”；只被 `94151210/1` 引用，与 `myGrandSvt [104]`、`svtNum [2]` 同用，dialog 还要求把冠位从者放在首发。但当前 domain 的助战是匿名行（`svtId=0`、无特性、无 grand 标记），无法判断好友助战是否为冠位，该关卡还依赖尚未入库的 `extraDetail.isUseGrandBoard`。只按自有冠位计数会把合法的助战冠位队伍剪掉，因此保持 unsupported，等助战冠位能力进入 domain 再实现。
- `fixedMyGrandSvt` / `myGrandSvtPositionMain`：Chaldea 两个 case 仍标 TODO/未解析（只打印原始 type）；五个区服的 master 都没有定义。保持 unsupported。

本轮改动仅为回归：`src/solver/quest-party-constraints.test.js` 新增 8 组 fail-closed 断言（`questPartyRules(...).supported === false` 且 `createScoreTeamSearch` 不启动），并在 `QUEST_RESTRICTION_TYPES` 上方注明未列入的值继续 unsupported。`QUEST_RESTRICTION_TYPES` 仍为 15 个已核验类型，没有新增支持。

参考：<https://github.com/chaldea-center/chaldea/blob/master/lib/app/modules/quest/breakdown/restriction.dart>、<https://api.atlasacademy.io/repo/JP/master/mstRestriction.json>、<https://api.atlasacademy.io/nice/CN/quest/94151210/1>、<https://api.atlasacademy.io/nice/JP/quest/3001407/1>、<https://api.atlasacademy.io/nice/JP/quest/94067660/1>。
