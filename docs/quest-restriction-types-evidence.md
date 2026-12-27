# 8 个未支持 NiceRestrictionType：Atlas master / 官方公告 / 社区证据

2026-12-27。本文是对 [quest-rule-discovery.md](quest-rule-discovery.md) 中「仍未支持的 8 个 NiceRestrictionType」的补充与更正，**不改变求解器支持范围**：8 型仍然全部 fail-closed。之前的复核主要依据 Chaldea UI 和当时未出现定义；本轮另外核对了五服 master 的真实引用、JP 任务的游戏内 dialog / script、官方公告、社区攻略以及其他公开代码。

研究用原始文件下载在仓库外的 `E:\工作\DSH工作区\_restriction-research\`，没有把 master dump 入库。本轮调研没有修改 `src/solver/quest-party-enumerator.js`、`src/recommend.js`、`docs/quest-party-special-rules-benchmark.md`，也未触碰现有抓包文件。

## 五服 mstRestriction 实际计数（Atlas API，2026-12-27 拉取）

| 枚举 | type | JP (941 行) | CN (822 行) | NA (689 行) | KR (731 行) | TW (747 行) |
|---|---:|---:|---:|---:|---:|---:|
| `rarity` | 2 | 0 | 0 | 0 | 0 | 0 |
| `totalCost` | 3 | 0 | 0 | 0 | 0 | 0 |
| `lv` | 4 | 0 | 0 | 0 | 0 | 0 |
| `alloutBattleUniqueSvt` | 13 | 2 | 2 | 2 | 2 | 2 |
| `dataLostBattleUniqueSvt` | 17 | 1 | 1 | 1 | 1 | 1 |
| `fixedMyGrandSvt` | 22 | 0 | 0 | 0 | 0 | 0 |
| `myGrandSvtPositionMain` | 23 | 0 | 0 | 0 | 0 | 0 |
| `myGrandSvtOrSupportGrandSvt` | 24 | 1 | 1 | 0 | 0 | 0 |

说明：

- 计数是 `/repo/{REGION}/master/mstRestriction.json` 里的**定义行数**，只证明枚举定义存在，不证明对应关卡已开放；真正被哪些任务引用，要再查 `mstQuestRestriction.questId → restrictionId`。
- type 13 是 `94067600`、`94067601`；type 17 是 `3001198`；type 24 是 `94151202`。2/3/4/22/23 在五服都是零行，因此没有可核验的规则文字、作用对象或参数含义。
- 作为对照，已经支持的 `myGrandSvt`（21）在五服有定义（JP 16、CN 11、KR 1、TW 3，NA 0），`activeGrandBoard`（25）JP/CN 也有定义；这说明「master 里没有」并非 API 或下载问题。

## 本地快照的数据边界

- `node scripts/audit-quest-rules.mjs --schema` 的 bundle 为 **CN 4480、JP 4915** 个关卡阶段；这两个快照里上述 8 种 type 出现次数都是 0。JP 快照确实包含部分新的冠位任务（例如 `94163701` 冠位拡張戦〔エクストラ〕、18 条 `myGrandSvt`），但 **不含** type 24 的真实样本 `94151210`（在线 JP/CN Nice 都能取到它）。所以「快照没有」不能当成「游戏没有」。
- 本地 `src/data/servants.json` 有 `rarity`、`cost`、`className` 与 `forms`；`src/data/ces.json` 有 `cost`；`party-state.settleParty` 会按形态计算己方从者 COST 和己方礼装 COST（助战从者、助战礼装不计入 `costUsed`）。
- 归一化后的账号从者只有 `bondLv`、`bondCap`、`isGrand`、`grandGraphId`、`maxAscension`、`unlockedCostumes` 等。**没有从者的战斗等级 `lv`**，也没有「这一仗/这个活动里已经 DATA LOST / 已经通关用过」类状态。
- `src/solver/quest-party-domain.js` 的好友助战是匿名行：`{ isSupport: true, supportKind: 'friend', friend: true, svtId: 0, traitIds: [] }`。因此即使知道「好友的冠位也能编成」，当前 domain 也无法判断某个好友是否冠位、是哪个职阶、有什么特性。
- 本地快照的 `quest.partyScript` 能保留 `isUseGrandBoard`（例如 `94163701` 与 `4000806` 都有 `isUseGrandBoard: 1`，来自原始 phase script），所以「快照完全没有这个字段」的旧说法需要修正；缺的是 type 24 那条任务本身及其 `restriction.script`。
- 本地 `restrictions[]` 只保留 `restriction` 与 `dialogMessage` 等展示字段，**不保留 `mstQuestRestriction.script`**。例如 JP `94151202` 的 `organizationSelectionDialogMessage`、`restrictionSlotMessage` 在快照里会丢失；这两个字段恰好说明了「第二个冠位可从所持或好友助战选择」。
- 当前 `compilePartyConstraints` 在 `npcSupportCount` 为 0、没有 `supportServants`、带 `noSupportList` 时会把阶段推成 `noSupport = true`；`externalPartyLayouts` 也把 `noSupportList` 视为 `npcOnly`。`94151210` 的 flags 正好是 `noSupportList`，Nice `supportServants` 为空，其 JP `restriction.script` 却明确允许从好友支援选择第二个冠位。**接入前必须先处理这个冲突**，不能直接沿用现有 no-support 推导。

## 逐型结论

### 1. `rarity`（type 2）

| 项目 | 结论 |
|---|---|
| 真实样例/任务名 | 无。五服 `mstRestriction` 都是 0 行，因此没有任何 `mstQuestRestriction` 引用或任务名。 |
| 规则文字 | 无游戏内 `name` / dialog / notice。Chaldea 只把枚举名显示成当前语言的「稀有度」标签，再拼 `rangeType` + `targetVals`；这不是游戏规则文案。 |
| 已知语义 | 未确认。无法知道比较的是每名从者还是全队合计、下限/上限、是否包含助战或礼装。Chaldea 的编队求解器不执行 restriction，没有第二份可执行语义可对照。 |
| 现有数据是否足够 | 静态图鉴有 `rarity` 与 `forms`；但若助战被计入，匿名好友行没有 `svtId` / rarity。未出现定义前连作用对象都未知，数据字段齐全与否无法判定。 |
| 建议 | 继续 fail-closed。不要用 OpenAPI 枚举名或 Chaldea 的显示标签猜一个「全队稀有度」条件。 |
| 引用 | <https://api.atlasacademy.io/repo/JP/master/mstRestriction.json>；<https://github.com/atlasacademy/fgo-game-data-api/blob/master/app/schemas/gameenums.py>；<https://github.com/chaldea-center/chaldea/blob/main/lib/app/modules/quest/breakdown/restriction.dart> |

社区旁证：2016 年万圣节的真实「編成制限クエスト」（男の墓場／誘惑の街／亜細亜の森／畏怖の洞窟 等）看起来是「女性限定」「西洋限定」「王以外限定」这类文字，但查 JP master 后全部是 type 1 `individuality` 特性条件，**不是** type 2 `rarity`。日本/中文社区关于「レアリティ制限」「稀有度限制」「コスト制限」「レベル制限」的页面只找到玩家自设挑战、活动预告和推测帖，没有可核实的游戏内 type 2/3/4 样本。

### 2. `totalCost`（type 3）

| 项目 | 结论 |
|---|---|
| 真实样例/任务名 | 无。五服均 0 行。 |
| 规则文字 | 无游戏内文案。Chaldea 只显示「COST + 比较符」。 |
| 已知语义 | 未确认。`totalCost` 这个名字没有告诉我们：仅从者 COST 还是从者+礼装 COST？是否含助战（通常助战免费）？是否 `infiniteCost` 时跳过？`rangeType` 的边界与 `targetVals` 的关系也只能看到枚举。无样本可对照。 |
| 现有数据是否足够 | 已有静态 `servants.json.cost` / `ces.json.cost`，`settleParty` 能算己方 `costUsed`；但定义缺失，无法知道该用哪一套口径。 |
| 建议 | 继续 fail-closed。 |
| 引用 | 同上：Atlas `mstRestriction`、`gameenums.py`、Chaldea `restriction.dart`。 |

### 3. `lv`（type 4）

| 项目 | 结论 |
|---|---|
| 真实样例/任务名 | 无。五服均 0 行。 |
| 规则文字 | 无游戏内文案。Chaldea 只显示「等级 + 比较符」。 |
| 已知语义 | 未确认是单个从者等级、全队等级合计、还是其他限制；助战/圣杯等级/等级上限也不可知。 |
| 现有数据是否足够 | **不够**。当前归一化账号不保存从者实际战斗 `lv`，只有 `bondLv`、`maxAscension` 等；就算原始 `userSvt` 里有等级，`account.js` 也没有把它放进求解输入。 |
| 建议 | 继续 fail-closed。 |
| 引用 | 同上；本地字段见 `src/account.js` 的 `upsertServant` / `finishServant` 与 `src/party-state.js`。 |

### 4. `alloutBattleUniqueSvt`（type 13）

| 项目 | 结论 |
|---|---|
| 真实样例/任务名 | 五服各 2 条定义：`94067600`（`targetVals=[80363,1]`，7 个任务 `94067660–94067666`）和 `94067601`（`[80363,2]`，7 个任务 `94067667–94067673`）。例如 `[1]【高難易度】スーパー・マイホーム・ダディ`、`[7]【高難易度】ドキッ！水着だらけの大決戦`；第二组如 `[1]【高難易度】ウエスタン忍法帳`、`[7]【高難易度】Five Star Idol`。两组分别是 `バトル・イン・ニューヨーク 2022` 的「テスラ・カップ メガコイル級／ギガコイル級」。 |
| 规则文字 | 游戏 name：`出撃済み不可`；dialog：`出撃済みサーヴァント不可`；title：`出撃済み`；`rangeType=none`。任务 flags 含 `alloutBattle`。 |
| 已知语义 | 官方公告：同一个 Tesla Cup 内，**通关**一个任务后用过的那名从者不能再出战同杯的其它任务；失败/撤退不算；同一从者可在 Mega 与 Giga 两个杯分别使用；持有同名同 id 的多骑时，全部副本一起变「已出击」；重设通关状态后已在杯内用过的从者又可使用。因此这是跨任务、跨编队的账号进度状态，不是当前一个 party 的静态谓词，而且对「是否通关过」敏感。`targetVals[0]=80363` 与事件 `80363` 一致；`[1]`/`[2]` 与 war 里 `groups:[{type:'alloutBattleQuest',groupId:1/2}]` 一致。 |
| 现有数据是否足够 | **不够**。本地没有 per-event / per-cup「已用从者」列表，也没有 `userEventDeck` 等抓包状态进入求解器；账号只有羁绊、冠位、灵基等。 |
| 建议 | 继续 fail-closed。即使做 UI，只能作为用户显式输入的跨任务已完成/已用集合，不能从任务名或 party 推断。 |
| 引用 | 官方公告 <https://news.fate-go.jp/2022/binny2022/>；<https://api.atlasacademy.io/nice/JP/quest/94067660/1>；<https://api.atlasacademy.io/nice/JP/war/8369>；<https://api.atlasacademy.io/nice/JP/war/8370>；<https://api.atlasacademy.io/repo/JP/master/mstQuestRestriction.json>；Chaldea `restriction.dart`（只显示「event 的第 N 组内每名从者只能出击一次」，没有上述 clear-only / 两杯分开 / 同名副本 / 重置等规则）。 |

补充：这 14 个样本阶段 `flags` 含 `eventDeckNoSupport`，`supportServants` 为空，样本本身没有好友助战可选。该事实只说明这些样本的助战范围，不等于 type 13 的一般定义。

### 5. `dataLostBattleUniqueSvt`（type 17）

| 项目 | 结论 |
|---|---|
| 真实样例/任务名 | 五服各 1 条：`3001198`（`targetVals=[1]`、`rangeType=none`）。JP `mstQuestRestriction` 把它挂到 **129 个** quest phase：`3001401–3002908`（phase 1），88 个 `空想樹海決戦／侵略型移動生命体ＯＲＴ` + 41 个 `空想樹海決戦／侵略型飛行生命体ＯＲＴ`。代表：`3001407`。 |
| 规则文字 | JP name：`DATA LOSTした\nサーヴァント出撃不能`；CN：`DATA LOST的从者\n无法出击`；NA：`Cannot use DATA LOST Servants`；`dialogMessage` 为空。 |
| 已知语义 | 来自社区攻略与资料站：Lostbelt No.7 第 21–22 节的 ORT 总力战中，参战的从者会进入 DATA LOST；之后同一轮总力战里不能再出击。同名同 id 的副本一并不可用；Mash 有特殊复活机制；好友助战不可用；重开 21 节 / 22 节进度或打完最终血条后状态会清除/恢复。因此它是**跨战斗、按账号进度保存的动态状态**，不能从当前队伍单独判定。`targetVals=[1]` 的数值含义没有公开文档，Chaldea 也标记 `TODO_local`，不能据它推断例外。 |
| 现有数据是否足够 | **不够**。账号/输入没有 `DATA LOST` 从者集合，也没有 ORT 总力战进度；`noSupport` 虽可由任务 flags 推出，但这并不解决 DATA LOST 历史。仅凭静态卡池会把已 DATA LOST 的从者当成可用。 |
| 建议 | 继续 fail-closed。若要做，只能由用户在中途战里显式提供「已 DATA LOST 的从者」并排除；这不是通用的静态过关条件。 |
| 引用 | <https://api.atlasacademy.io/nice/JP/quest/3001407/1>；<https://api.atlasacademy.io/repo/JP/master/mstQuestRestriction.json>；<https://appmedia.jp/fategrandorder/76437520>（ORT 総力戦の基本ルール）；<https://www.famitsu.com/news/202302/01291129.html>（「戦闘不能になったサーヴァントは DATA LOST」）；<https://m.fgo.wiki/index.php?title=Lostbelt_No.7_%E9%BB%84%E9%87%91%E6%A0%91%E6%B5%B7%E7%BA%AA%E8%A1%8C_%E7%BA%B3%E7%BB%B4%C2%B7%E7%B1%B3%E5%85%8B%E7%89%B9%E5%85%B0(%E5%90%8E%E7%AF%87)/%E5%85%B3%E5%8D%A1%E9%85%8D%E7%BD%AE>（中文资料）；Chaldea `restriction.dart`。 |

攻略对「何时发生 DATA LOST」的表述有简有繁（有的说「一度使用」、有的说「HP 归零/戦闘不能」）；共同且足以决定实现的结论是：它由战斗中/跨战斗的结局产生，可在重开/清进度后解除，且有 Mash / 同名副本等例外。因此它不可能作为普通的单 party 过滤条件。

### 6. `fixedMyGrandSvt`（type 22）

| 项目 | 结论 |
|---|---|
| 真实样例/任务名 | 无。五服 `mstRestriction` 都是 0 行，没有 `mstQuestRestriction` 引用。 |
| 规则文字 | 无任何游戏内 `name` / dialog。 |
| 已知语义 | **未知**。Atlas 只有枚举名；Chaldea 把该 case 放在「未解析」分支（若任务是 fallback 文案才显示文案，否则打印原始 type/range）。日文「固定冠位」、中文「固定冠位从者」没有找到社区说明或第三方实现。不能从名字推出是哪个冠位、算己方还是助战、算数量/位置/特性。 |
| 现有数据是否足够 | 不足。账号有己方 `isGrand` / `userSvtGrand`，但语义本身未知；好友冠位能力也没有进入 domain。 |
| 建议 | 继续 fail-closed。 |
| 引用 | <https://api.atlasacademy.io/repo/JP/master/mstRestriction.json>；<https://github.com/atlasacademy/fgo-game-data-api/blob/master/app/schemas/gameenums.py>；<https://github.com/chaldea-center/chaldea/blob/main/lib/app/modules/quest/breakdown/restriction.dart>；<https://news.fate-go.jp/2025/grand_graph_system/>（官方冠位机制背景，但没有提到这个 type）。 |

### 7. `myGrandSvtPositionMain`（type 23）

| 项目 | 结论 |
|---|---|
| 真实样例/任务名 | 无。五服均 0 行。 |
| 规则文字 | 无。 |
| 已知语义 | **未知**。没有 live 定义，也没有社区/第三方语义。名字暗示与己方冠位从者的位置有关，但没有任何参数或文案支持「1–3 号位」「首发」「固定槽」等具体解释；不能把它当作可以实现的 seat 规则。 |
| 现有数据是否足够 | 不足（语义未知；即使猜位置，也没有定义可验证）。 |
| 建议 | 继续 fail-closed。 |
| 引用 | 同 type 22；另可参考官方「冠位サーヴァントのみを編成できる枠」机制说明，但该说明讲的是 `activeGrandBoard` / 冠位编成，不等同于 type 23 的语义。 |

### 8. `myGrandSvtOrSupportGrandSvt`（type 24）

| 项目 | 结论 |
|---|---|
| 真实样例/任务名 | JP 与 CN 各 1 条定义：`94151202`，两服 `mstQuestRestriction` 都只把它连到 **`94151210` / phase 1**。JP 是 `冠位認定戦〔キャスター〕`，CN 是 `冠位认定战〔魔术师〕`；NA/KR/TW master 无定义、Nice 返回 404。 |
| 规则文字 | JP name：`グランドサーヴァント\n2騎編成必須`，dialog：`グランドサーヴァントを\nスターティングメンバーに設定してください。`；`rangeType=equal`、`targetVals=[0]`、`targetVals2=[2]`、`frequencyType=once`。同一任务还有 `myGrandSvt`（`94151200`，targetVals `[104]`，要求 1 骑己方冠位 Caster）和 `svtNum`（`94151203`，targetVals `[2]`，整队恰好 2 骑），dialog 分别说「1 骑冠位 Caster」「2 骑冠位从者」。 |
| 已知语义 | JP `mstQuestRestriction.script`：`organizationSelectionDialogMessage` 说「请选择从所持从者或好友支援编入**自身冠位 Caster 以外**的冠位从者」；`restrictionSlotMessage` 说可以「所持从者或好友支援」编入。官方冠位机制页也说明冠位研鑽/認定戦可以借其他 Master 的冠位从者作支持，且冠位从者必须满足任务指定的起始成员条件。综合起来：**Caster 认定战整队恰好 2 骑，且 2 骑都必须是冠位；其中 1 骑必须是自己的冠位 Caster（职阶 104），另一骑可从所持或好友支援中选择，且脚本要求它「自身のグランドキャスター以外」（不是自己那名冠位 Caster）；冠位需在首发**。`targetVals=[0]` 在这条样本中表示不做特性筛选（0 是「无限制」通配，不是某个职阶或特质 id）；`targetVals2=[2]` 是要求的骑数。其它范围/特性参数没有出现，不可外推。CN 同任务存在、dialog 相同，但 CN Nice 的 `restriction.script` 为空，因此上述「可从好友选」的原文只在 JP script 可见。 |
| 现有数据是否足够 | **部分，但还不安全**。快照已有 `partyScript.isUseGrandBoard`（`94151210` 的 `extraDetail` 在 JP/CN 都是 `{ useEventDeckNo: 94151203, isUseGrandBoard: 1, ignoreSyncEquipGrand: 1 }`）与己方 `isGrand`；但 (a) 本地快照根本没收录 `94151210`；(b) 好友助战行是匿名 `svtId=0`，无法判断其是否冠位/职阶/特性；(c) 本地不保存 `restriction.script` 的 organization/slot 文案；(d) 当前 `noSupportList` 启发式会把这条任务推成 `noSupport=true`/`npcOnly`，与 script 允许好友冠位冲突。只按己方冠位计数会把“用好友冠位做第二骑”的合法队伍剪掉。 |
| 建议 | 继续 fail-closed。语义现在比 Chaldea 的 UI 清楚，但必须等 domain 能表达“好友冠位”并修正 noSupportList 的冲突后，才可只针对这个已核验形状（`equal`, `[0]`, `[2]`, 与 `myGrandSvt [104]`、`svtNum [2]` 同用）实现；其它形状仍 fail-closed。 |
| 引用 | <https://api.atlasacademy.io/nice/JP/quest/94151210/1>；<https://api.atlasacademy.io/nice/CN/quest/94151210/1>；<https://api.atlasacademy.io/repo/JP/master/mstQuestRestriction.json>；<https://news.fate-go.jp/2025/grand_graph_system/>；Chaldea `restriction.dart`（只把 `targetVals2[0]` 当骑数、`targetVals` 当特性过滤，未体现首发/自冠位 Caster/好友冠位的组合）。 |

## 仍保持 fail-closed 的工程理由 / 后续 patch 方向

1. **不要从枚举名生成规则。** 2/3/4/22/23 五服零定义；13/17 的数值对象是「活动已通关历史 / DATA LOST 状态」，不是当前队伍；24 只有在拥有「好友冠位」能力后才可执行。
2. **type 24 的最小可行 patch（未实现，仅方案）**：
   - 更新 phase 快照，让 `94151210` 进入 CN/JP bundle，并保留 `mstQuestRestriction.script`（至少 `organizationSelectionDialogMessage` 与 `restrictionSlotMessage`）。
   - 在助战 domain 中增加可核验的冠位标记：要么由用户显式 pin 一个已知冠位的好友，要么从好友数据读取 `userSvtGrand`（当前本地抓包格式并未提供/解析 friend 数据）。不能把匿名好友一律算作冠位。
   - 对 `94151210` 先单独用「自冠位 Caster + 另一个所持/好友冠位（脚本：自身のグランドキャスター以外）」的测试固定；处理 `noSupportList` 与这条任务的特殊好友冠位选择，不要把 `noSupportList` 当作「不允许任何好友助战」。
   - 只在能枚举并验证首发位置（此样本恰好 2 骑，必然都在首发）时支持该样本；其它 `rangeType` / 非 `[0]` traits / 其它 `targetVals2` 仍回落到 unsupported。
3. **type 13/17 若要支持，应做成显式用户状态**，例如「已用从者 / DATA LOST 从者」输入后过滤候选；不要把它写成由关卡静态触发的自动条件。本地 `account` 没有这两个状态字段，也没有对应测试/输入路径。
4. **type 4 还缺少输入**：`upsertServant` 不保存战斗 `lv`；未来若证明存在 `lv` 规则，需要先把账号从者的等级纳入归一化输入。

## 本轮运行结果（2026-12-27）

- `node src/solver/quest-party-constraints.test.js` → `{"passed":true,"cases":126,"physicalTeams":1828,"registeredRuleTypes":15}`，exit 0。
- `node scripts/audit-quest-rules.mjs --schema` → `phaseCount: {CN:4480, JP:4915}`；`usedTypes` 为 15 个已支持类型 + 内部 `unresolvedQuestPartyMetadata`；`unsupportedUsed` 只有 `unresolvedQuestPartyMetadata`（12 个 CN 阶段）。OpenAPI `enumWithoutHandler` 正好是本文的 8 型：`rarity,totalCost,lv,alloutBattleUniqueSvt,dataLostBattleUniqueSvt,fixedMyGrandSvt,myGrandSvtPositionMain,myGrandSvtOrSupportGrandSvt`；`handlerWithoutEnum: []`。exit 0。
- **没有改运行时代码，也没有新增对这 8 型的支持。** 本轮只新增本文并更新 [quest-rule-discovery.md](quest-rule-discovery.md) 的摘要；现有 fail-closed 回归继续通过。

## 公开引用

- Atlas 枚举 → 游戏类型映射：<https://github.com/atlasacademy/fgo-game-data-api/blob/master/app/schemas/gameenums.py>（`RESTRICTION_TYPE_NAME`: 2 rarity, 3 totalCost, 4 lv, 13 alloutBattleUniqueSvt, 17 dataLostBattleUniqueSvt, 21 myGrandSvt, 22 fixedMyGrandSvt, 23 myGrandSvtPositionMain, 24 myGrandSvtOrSupportGrandSvt, 25 activeGrandBoard）
- Atlas 原始表：<https://api.atlasacademy.io/repo/JP/master/mstRestriction.json>、<https://api.atlasacademy.io/repo/JP/master/mstQuestRestriction.json>、<https://api.atlasacademy.io/repo/JP/master/mstQuest.json>；五服同路径。
- Atlas Nice 样本：<https://api.atlasacademy.io/nice/JP/quest/94067660/1>、<https://api.atlasacademy.io/nice/JP/quest/3001407/1>、<https://api.atlasacademy.io/nice/JP/quest/94151210/1>、<https://api.atlasacademy.io/nice/CN/quest/94151210/1>
- Chaldea 当前源码：<https://github.com/chaldea-center/chaldea/blob/main/lib/app/modules/quest/breakdown/restriction.dart>（2026-12-25 最后推送；`main` 默认分支）
- 官方「バトル・イン・ニューヨーク 2022」：<https://news.fate-go.jp/2022/binny2022/>
- 官方「冠位戴冠戦」：<https://news.fate-go.jp/2025/grand_graph_system/>
- AppMedia ORT 总力战：<https://appmedia.jp/fategrandorder/76437520>
- 中文 FGO wiki ORT 关卡配置：<https://m.fgo.wiki/index.php?title=Lostbelt_No.7_%E9%BB%84%E9%87%91%E6%A0%91%E6%B5%B7%E7%BA%AA%E8%A1%8C_%E7%BA%B3%E7%BB%B4%C2%B7%E7%B1%B3%E5%85%8B%E7%89%B9%E5%85%B0(%E5%90%8E%E7%AF%87)/%E5%85%B3%E5%8D%A1%E9%85%8D%E7%BD%AE>
