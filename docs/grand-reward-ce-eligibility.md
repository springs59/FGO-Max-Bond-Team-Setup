# 冠位报酬提升礼装（報酬アップ礼装）资格核查

2026-12-27 · 适用对象：`activeGrandBoard` / Grand 报酬位候选资格。重点核对本仓库的特殊规则域：日服 `4000806 オロチ・フロストレルム 追憶戦α`、`mode=free`（本域 `trimScoreEquipment` 后 `ownCes` 为 60 张）。

## 结论摘要

| 问题 | 结论 |
|---|---|
| 冠位报酬位的合法 CE 是否就是「报酬提升」类礼装？ | 是。官方规则按效果类别（FP / 御主经验 / 魔术礼装经验 / 绊 / QP / 掉落 / 无效果）筛选，并要求具备报酬提升效果；**不是**按稀有度、来源 flag 或是否羁绊礼装筛选。 |
| 是否等价于「有羁绊获得量提升（bond gain）的礼装」？ | **不等价**。合法池更宽：QP、御主经验、魔术礼装经验、友情点、掉落等礼装没有 bond gain 也可以是报酬提升礼装；反过来，最大解放时追加非报酬效果的绊礼装可能被排除。 |
| 是否存在「有报酬提升效果但无 bond gain」的 CE？ | 存在。用完整 JP Atlas `nice_equip` 按技能函数统计，这类礼装约 788 张（例如 9301120「霊子肖像：ネロ・クラウディウス」仅御主经验、9400760「ジャングルの掟」仅 QP、9304760「英霊紀行：アタランテ」仅友情点）。对「最大化羁绊」这一目标，它们贡献 0 羁绊，且报酬位可留空，所以是否列入不改变最高分；只在「列出所有同分合法着装」时才可能作为零收益等价着装出现。 |
| 数据里有没有可用的 CE `flag`/`growth` 判定？ | **没有 reward-up 标记**。Atlas `NiceEquip.flag`/`flags` 是获取来源枚举（`svtEquipCampaign`、`svtEquipManaExchange`、`svtEquipFriendShip` 等），`growthCurve/atkGrowth/hpGrowth/expGrowth/expFeed` 是等级成长或经验表；当前 2730 张 JP CE 上没有专门的 reward-up 字段。唯一可核验信号是完整 `skills[].functions[]`（`funcType`、`svals`、`condLimitCount` 等）。 |

**本域对齐结果：不改求解器代码。** 本域 60 张 `ownCes` 全部满足「仅报酬类函数」（在 `condLimitCount=0` 与 `=4` 的所有技能里都没有非报酬函数），因此作为报酬位候选没有「把不合格 CE 放进来」的过度包含问题；未纳入的非羁绊报酬礼装不贡献羁绊。现有 bond gain 池足以得出本域的最大羁绊分。详见下方验证。

## 官方规则（原文）

FGO 官方「冠位戴冠戦」公告（2025.12.03 更新，<https://news.fate-go.jp/2025/grand_graph_system/>）：

> 「報酬アップ礼装」に該当するのは、フィルター設定で「FPアップ」「マスターEXPアップ」「魔術礼装EXPアップ」「絆アップ」「QPアップ」「ドロップアップ」「効果なし」に該当する礼装のなかで報酬アップの効果をもつものとなります(最大解放時に報酬アップ以外の効果が追加される概念礼装は対象外となります)。

要点：

- 对象是「报酬提升效果」，不是「所有有用的礼装」。类别枚举包含 **無効果**，但仍要求「報酬アップの効果をもつもの」；不能把「无效果」本身当作合格依据。
- 报酬位（以及羁绊礼装位）**不消耗 COST**、与普通礼装位同时存在。报酬位可以留空（是否上某张零收益礼装不影响羁绊分）。
- **最大解放时追加非报酬效果**的 CE 被明确排除。这一条对「有 bond gain 的礼装」同样适用：这类 CE 不能仅因为当前有 bond gain 就自动成为报酬位候选。
- 官方日文没有给出 Atlas 字段层面的 reward-up flag；实际判定只能从函数数据推导。

第三方实现参考：Chaldea 的 Formation Bond 求解器把 `equip3` 当作免费槽，候选来自其羁绊效果类池（`lib/app/modules/bond/solver/solver.dart` 的 `_grandEligibleIds` 只用于从者，CE 类来自 `_ownedCeClasses`），没有单独实现「報酬アップ礼装」资格过滤器；因此它不能作为资格规则的权威依据。Atlas Academy API schema（`app/schemas/nice.py` 的 `NiceEquip`）也没有 reward-up 字段。

## 数据核验

数据：`https://api.atlasacademy.io/export/JP/nice_equip.json`（2026-12-27 下载，2730 张 CE；只用于核查，未写入仓库快照；`scripts/audit-grand-reward-ces.mjs` 可复跑）。

1. **本域候选 = 当前有效的羁绊收益礼装。** 用 JP bundle 的 CE 池按 `trimScoreEquipment` 同款谓词（`pickCeSkill(ce, true)` 的 funcs 中 `eventId=0` 且 `rate>0` 或 `add>0`）得到 60 张；与 `4000806` 实际 `ownCes` 逐 ID 完全一致。`src/solver/grand-reward-ce-eligibility.test.js` 固定了这 60 个 ID；池子一变测试即失败，需重跑审计后再更新。
2. **60 张全部没有被「最大解放追加非报酬效果」排除。** 对每张 CE 的全部技能（含 `condLimitCount=0` 基础效果和 `condLimitCount=4` 最大解放效果）检查 `functions[].funcType`，只出现：
   `servantFriendshipUp`、`expUp`（御主经验）、`userEquipExpUp`（魔术礼装经验）、`qpDropUp`、`friendPointUpDuplicate`。
   没有 `addState`/`addStateShort`/`gainNp` 等非报酬函数；`condQuestId`/`condLv` 全 0，`script` 为空。`cond` 只出现 0 与 4。故 60 张均可作为报酬位候选。
3. **来源 flag 不能用来判定。** 60 张中 `svtEquipCampaign` 38 张、`svtEquipManaExchange` 22 张；这两个 flag 也大量出现在无 bond gain 的 CE 上；`svtEquipFriendShip` 等同样不是报酬资格。`growthCurve` 等只是能力成长曲线。Atlas 另有 `matDropRateUpCe` / `svtEquipRarityLevelNumMission` 枚举，但当前 2730 张 JP CE 中一次也未出现，不能依赖。
4. **存在无 bond gain 的报酬礼装。** 例：9301120（仅 `expUp`）、9301460「First Order」（仅 `userEquipExpUp`）、9400360「旅の始まり」（`friendPointUp`）、9400760「ジャングルの掟」（`qpUp`，基础 2015 / 满破 2016）、9400780「モナ・リザ」（`qpDropUp`）。这类 CE 合法，但对本仓库的羁绊目标得分为 0。另一方面，9402150「カッコーの巣の上で」（QP + 满破 `addStateShort`）这类会因满破追加非报酬效果而被排除。显式给自有报酬位 pin 这类零羁绊礼装时，`trimScoreEquipment` 的 `ownPins` 分支会把它保留进 `ownCes`（实测带 `svtId` 的 pin 使本域 `ownCes` 从 60 变 61），所以用户手动作装不会被自动 bond 筛选挡住；自动搜索不会主动选择它。
5. **9 张活动绊礼装在本域不生效，也不在池中。** 完整 JP 数据共有 69 张带 `servantFriendshipUp` 的 CE；多出的 9 张（9404310、9405110、9405710、9405720、9405730、9407110、9408810、9408820、9408830）的羁绊函数都带活动 `EventId`（80273/80318/80349/80432/80559），并且自身还带 `addStateShort`/`addState`/`gainNp` 战斗效果。`trimScoreEquipment` 的自动池只收 `eventId=0` 的效果，且本域 `quest.eventId=80593`，所以它们不会以羁绊收益进入本域 `ownCes`；本域最大羁绊分不依赖它们。

## 为什么不新增 rewardEligible 到求解器

- 官方判定依赖「报酬提升效果」和「最大解放追加效果」的语义；Atlas 没有直接的 reward-up flag，只能从完整技能函数猜分类，边界（活动点/活动掉落/无效果类别等）并非可靠公开规格。
- 现有精简快照 `slimCes`（`src/game-data.js`）**只保留 `servantFriendshipUp` 函数**，其余函数在快照阶段就丢弃了。因此仓库当前数据无法独立判断「有 bond gain 的 CE 是否在满破追加了非报酬效果」；要做自动 `rewardEligible` 必须改数据 schema 并重抓 `nice_equip`，但本域重抓不改变最高羁绊分，收益为零。
- 本域 60 张已经用完整原始函数表验证全部合格；无 bond gain 的报酬礼装只会产生 0 分等价着装，不进入自动池不会漏掉最高分（`trimScoreEquipment` 的既定语义：自动着装只为羁绊收益，不为填满 COST；空报酬位合法）。

## 复现命令

在仓库根目录（Node 24）：

```powershell
node scripts/audit-grand-reward-ces.mjs E:\path\to\nice_equip_JP.json
node src/solver/grand-reward-ce-eligibility.test.js
```

审计脚本输出：`activeBondCeCount=60`、`violations=[]`、`functionTypes=[servantFriendshipUp, expUp, userEquipExpUp, qpDropUp, friendPointUpDuplicate]`、`nonBondRewardOnlyCeCount=788`；有违规时退出码 1。

## 残余风险

- 现有 60 张以外若出现「当前 quest 有效且有 bond gain、但不属于报酬提升资格（例如最大解放追加非报酬效果）」的 CE 进入 `ownCes`，当前同一池会被错误当作报酬候选。本域没有这样的 CE；未来数据更新后必须重跑 `scripts/audit-grand-reward-ces.mjs`（`grand-reward-ce-eligibility.test.js` 的 60-ID 清单也会促使复核）。活动绊礼装（9 张）正是这种形态，只是本域 `eventId` 不生效。
- 未实现非羁绊报酬礼装的零收益填位；如果以后要枚举「所有同分合法着装」或把目标扩展到 QP/经验/掉落，需要单独的 reward-up 池和资格判定（并可能需要补抓原始函数数据）。
- 官方规则是游戏内筛选语义，可能随版本调整；本次以 2025.12.03 官方公告和 2026-12-27 的 JP 原始数据为准。
