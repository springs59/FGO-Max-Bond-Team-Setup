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

## 仍未支持的 8 个 NiceRestrictionType（2026-12-27 再复核：加入 Chaldea 之外的证据）

完整逐型表（真实样例、游戏 dialog、master 五服计数、现有字段是否足够、后续 patch 路线与引用）见 [quest-restriction-types-evidence.md](quest-restriction-types-evidence.md)。本轮只补证据，不新增运行支持；`QUEST_RESTRICTION_TYPES` 仍是 15 个已核验类型，8 型全部继续 fail-closed。

- 五服 `mstRestriction`：`rarity`/`totalCost`/`lv` 与 `fixedMyGrandSvt`/`myGrandSvtPositionMain` 在 JP 941、CN 822、NA 689、KR 731、TW 747 行中都是 **0** 行；`alloutBattleUniqueSvt` 各服 2 行、`dataLostBattleUniqueSvt` 各服 1 行；`myGrandSvtOrSupportGrandSvt` 仅 JP 1 行、CN 1 行。`94151210`（冠位認定戦〔キャスター〕）在在线 JP/CN 都存在，但不在当前本地 CN/JP 快照中，因此快照 0 条不等于游戏 0 条。
- `rarity` / `totalCost` / `lv`：仍没有真实定义，不能确认作用对象（单体/全队、是否含礼装/助战）与比较口径。Chaldea 仍只是显示标签（如“等级 + 比较符”），不能作为执行语义。注意 2016 年万圣节真实的「編成制限クエスト」（`女性限定`、`西洋限定` 等）在 master 中全是 type 1 `individuality`，不是这三种数值型。另：本地归一化账号不保存从者战斗 `lv`，若未来出现 `lv` 规则还缺输入字段。
- `alloutBattleUniqueSvt`：官方 2022「バトル・イン・ニューヨーク 2022」公告说明：Tesla Cup 一个杯的 7 个关卡里，**通关**一个关卡后用过的从者不能再出战同杯其它关卡；失败/撤退不算；同一从者可在 Mega/Giga 两杯分别使用；同名同 id 副本全部一起被标记；重设通关状态后可再用。它依赖跨任务通关历史。`targetVals[0]=80363` 与 event 80363 对应，`targetVals[1]=1/2` 与 war 里 `alloutBattleQuest` 的 groupId 对应（war 8369 メガコイル級、8370 ギガコイル級）。当前账号/输入没有该历史，继续 unsupported。
- `dataLostBattleUniqueSvt`：`3001198` 连到 129 个 ORT 关卡（`3001401–3002908`，88 个侵略型移动生命体 + 41 个侵略型飞行生命体）。社区/AppMedia 的规则是 LB7 第 21–22 节 ORT 总力战里参战从者进入 DATA LOST，之后本轮总力战不能再出击；同名同 id 副本一并不可用，Mash 有特别复活，好友助战不可用，重开/清进度后恢复。它是跨战斗保存的账号进度状态；本地没有该状态。`targetVals=[1]` 的含义仍无人解出（Chaldea 也是 TODO），不要据此实现例外。继续 unsupported。
- `myGrandSvtOrSupportGrandSvt`：真实样本仅 `94151202 → 94151210/1`（JP `冠位認定戦〔キャスター〕`、CN `冠位认定战〔魔术师〕`）。JP `mstQuestRestriction.script` 明说「自身のグランドキャスター以外のグランドサーヴァントを、所持サーヴァントとサポート(フレンド)のどちらから編成するか選択」；同任务还要求 `myGrandSvt [104]`（1 骑己方冠位 Caster）与 `svtNum [2]`（全队恰好 2 骑），dialog 要求冠位设为首发（2 骑时即首发）。所以这条样本是“自己的冠位 Caster + 另一骑所持或好友冠位”。但本地好友助战行是匿名的（`svtId=0`，没有冠位标记），快照未收录该任务且丢弃 `restriction.script`；此外当前 `noSupportList` 启发式会把该任务推为 noSupport/npcOnly，与脚本允许好友冠位矛盾。虽语义更清楚，仍保持 fail-closed，待 domain 能表达好友冠位并修正该冲突后再做此已核验形状。
- `fixedMyGrandSvt` / `myGrandSvtPositionMain`：五服无定义，Chaldea 仍是未解析分支（只打印原始 type）。没有社区/第三方语义可核实；名字不能代替定义。继续 unsupported。

本轮运行：`node src/solver/quest-party-constraints.test.js` → `{"passed":true,"cases":126,"physicalTeams":1828,"registeredRuleTypes":15}`；`node scripts/audit-quest-rules.mjs --schema` → CN 4480 / JP 4915，`enumWithoutHandler` 正好是这 8 型，`unsupportedUsed` 只有内部 `unresolvedQuestPartyMetadata`（12 个 CN 阶段）。没有改运行时代码。

本轮新增参考（旧 Chaldea 来源之外）：<https://news.fate-go.jp/2022/binny2022/>、<https://news.fate-go.jp/2025/grand_graph_system/>、<https://appmedia.jp/fategrandorder/76437520>、<https://api.atlasacademy.io/nice/JP/quest/94151210/1>、<https://api.atlasacademy.io/nice/CN/quest/94151210/1>。Chaldea 现默认分支为 `main`：<https://github.com/chaldea-center/chaldea/blob/main/lib/app/modules/quest/breakdown/restriction.dart>。
