import assert from 'node:assert/strict'
import { parseAccount } from './account.js'
import { buildAccountStatistics } from './account-statistics.js'
import { buildAccountReportModel, accountReportHtml } from './ui/account-report.js'

const game = {
  userId: '100144706013', name: 'Master <One>', lv: '150', createdAt: '1600000000',
  freeStone: '12', chargeStone: '3', qp: '123456789', favoriteUserSvtId: '11', pushUserSvtId: '12',
}
const raw = {
  cache: {
    serverTime: 1800000000,
    replaced: {
      userGame: [game],
      userSvtCollection: [
        { svtId: '100100', status: '2', treasureDeviceLv1: '3', totalGetNum: '4', skillLv1: '10', skillLv2: '10', skillLv3: '10', friendshipRank: '15', friendshipExceedCount: '7', createdAt: '1600000100' },
        { svtId: '100200', status: '2', treasureDeviceLv1: '1', totalGetNum: '1', skillLv1: '9', skillLv2: '9', skillLv3: '1', friendshipRank: '10', friendshipExceedCount: '2', createdAt: '1600000200' },
        { svtId: '100300', status: '1', treasureDeviceLv1: '5', totalGetNum: '99', friendshipRank: '15' },
        { svtId: '9300010', status: '2', createdAt: '1600000300' },
        { svtId: '9300020', status: '2', createdAt: '1600000400' },
      ],
      userSvt: [
        { id: '11', svtId: '100100', lv: '120', exceedCount: '7', createdAt: '1609459200' },
        { id: '12', svtId: '100200', lv: '100', exceedCount: '2', createdAt: '1610000000' },
        { id: '21', svtId: '9300010', createdAt: '1609459200' },
      ],
      userSvtStorage: [{ id: '22', svtId: '9300020', createdAt: '1672531200' }],
      userSvtAppendPassiveSkillLv: [{ appendPassiveSkillLvs: ['10', '9'] }],
      userItem: [{ itemId: '7999', num: '2' }, { itemId: '1000', num: '3' }, { itemId: '6999', num: '4' }, { itemId: '17', num: '1' }],
      userGacha: [{ gachaId: '1', num: '1000' }, { gachaId: '5000001', num: '30' }, { gachaId: '5000002', num: '20' }],
      userQuest: [
        { questId: '101', questPhase: '1', clearNum: '12', challengeNum: '13' },
        { questId: '102', questPhase: '2', clearNum: '8', challengeNum: '8' },
      ],
      userSupportDeck: [{ supportDeckId: '1', name: '通常编组' }],
    },
    updated: {
      userLogin: [{ totalLoginCount: '900', seqLoginCount: '5' }],
      userItem: [{ itemId: '7999', num: '5' }],
    },
  },
}

const stats = buildAccountStatistics(raw, { region: 'CN', now: (1600000000 + 100 * 86400) * 1000 })
assert.equal(stats.version, 2)
assert.equal(stats.master.name, 'Master <One>')
assert.equal(stats.master.level, 150)
assert.equal(stats.master.tenureDays, 100)
assert.equal(stats.master.totalLoginDays, 900)
assert.equal(stats.master.favoriteSvtId, 100100)
assert.deepEqual(stats.collection.ownedIds, [100100, 100200])
assert.deepEqual(stats.collection.lv100Ids, [100100, 100200])
assert.deepEqual(stats.collection.lv120Ids, [100100])
assert.equal(stats.collection.active10, 3)
assert.equal(stats.collection.all10, 1)
assert.equal(stats.collection.active9, 2)
assert.equal(stats.collection.append10, 1)
assert.equal(stats.collection.ceRecords.length, 2)
assert.equal(stats.master.friendCode, '')
assert.ok(Array.isArray(stats.collection.commandCodes))
assert.ok(Array.isArray(stats.supports))
assert.ok(Array.isArray(stats.teams))
assert.equal(stats.bonds.lv10Plus, 2)
assert.equal(stats.bonds.lv15Plus, 1)
assert.equal(stats.gacha.totalPulls, 50)
assert.equal(stats.gacha.friendPulls, 1000)
assert.deepEqual(stats.gacha.topGachas.slice(0, 2), [{ gachaId: 5000001, pulls: 30 }, { gachaId: 5000002, pulls: 20 }])
assert.equal(stats.quests.recorded, 2)
assert.equal(stats.quests.totalClears, 20)
assert.equal(stats.quests.top[0].questId, 101)
assert.equal(stats.resources.grail.inventory, 5)
assert.equal(stats.resources.grail.used, 9)
assert.equal(stats.resources.lantern.used, 7)
assert.equal(stats.resources.greatLantern.used, 2)
assert.equal(stats.resources.crystal.usedAppend, 1)
assert.equal(stats.resources.unregistered.inventory, 1)
assert.deepEqual(stats.supportDecks, [{ id: 1, name: '通常编组' }])
assert.equal(stats.collection.ceCards.length, 2)
assert.deepEqual(stats.collection.ceCards.map((row) => row.year).sort(), [2021, 2023])

// The real login parser should attach the summary, and existing inventory
// parsing must keep working unchanged.
const parsed = parseAccount(raw)
assert.equal(parsed.ok, true)
assert.equal(parsed.source, 'dump')
assert.equal(parsed.statistics.master.level, 150)
assert.equal(parsed.servants.length, 2)

// A response from a newer game version may omit optional tables. Partial data
// still yields a report; only the missing values become unavailable.
const partial = buildAccountStatistics({ cache: { replaced: { userGame: [{ name: 'Partial', lv: '1' }] } } }, { region: 'CN' })
assert.equal(partial.master.name, 'Partial')
assert.ok(partial.warnings.includes('CAPTURE_FIELD_MISSING:userSvtCollection'))
assert.equal(partial.master.totalLoginDays, null)
assert.equal(buildAccountStatistics({ foo: {} }), null)

const servants = [
  { id: 100100, name: '蓝之剑士', rarity: 5, className: 'saber' },
  { id: 100200, name: '赤之弓兵', rarity: 4, className: 'archer' },
  { id: 100300, name: '未持有', rarity: 3, className: 'caster' },
]
const ces = [
  { id: 9300010, bondEquipOwner: 100100 },
  { id: 9300020, bondEquipOwner: 100200 },
  { id: 9300030, bondEquipOwner: 999999 },
]
const model = buildAccountReportModel(parsed, {
  servants, ces, gachaNames: new Map([[5000001, '测试卡池']]),
  quests: [{ id: 101, phase: 1, name: '测试自由本' }], now: 1700000000000,
})
assert.equal(model.ownedCount, 2)
assert.equal(model.ownedUnknown, 0)
assert.equal(model.rate, 8)
assert.equal(model.ssrAcquired, 4)
assert.equal(model.ssrCurrentNp, 3)
assert.equal(model.bonds.heldCes, 2)
assert.equal(model.bonds.eligible, 2)
assert.equal(model.bonds.catalog, 3)
assert.equal(model.gacha.top[0].name, '测试卡池')
assert.equal(model.quests.top[0].name, '测试自由本')
assert.equal(model.favorites[0].name, '蓝之剑士')
const html = accountReportHtml(model)
assert.match(html, /Master &lt;One&gt;/)
assert.doesNotMatch(html, /Master <One>/)
assert.match(html, /测试卡池/)
assert.match(html, /羁绊礼装/)
assert.match(html, /全部从者名册/)
assert.match(html, /概念礼装/)
assert.match(html, /成长资源/)
assert.match(html, /魔术礼装与指令纹章/)
assert.match(html, /助战与星图/)
assert.match(html, /数据口径/)
assert.equal(buildAccountReportModel({ region: 'CN', servants: [] }), null)
assert.match(accountReportHtml(null), /还没有可生成/)

// Lucky bags are categorized by Atlas gacha type chargeStone (numeric type 7
// in the game's raw enums). The guaranteed pull and its SSR are removed from
// their matching bag before estimating the ordinary-pool rate; welfare SSR
// obtain types are excluded through Chaldea's wiki obtain mapping.
const gachaModel = buildAccountReportModel(parsed, {
  servants: servants.map((servant) => servant.id === 100100 ? { ...servant, collectionNo: 2 } : servant),
  ces,
  quests: [{ id: 101, phase: 1, name: '测试自由本' }],
  gachaNames: new Map([[5000001, '福袋'], [5000002, '普通卡池']]),
  gachaCatalog: new Map([[5000001, { type: 'chargeStone' }], [5000002, { type: 'stone' }]]),
  obtainsCatalog: new Map([[2, ['eventReward']]]),
})
assert.equal(gachaModel.gacha.pulls, 50)
assert.equal(gachaModel.gacha.ordinaryPulls, 20)
assert.equal(gachaModel.gacha.luckyBagPulls, 30)
assert.equal(gachaModel.gacha.luckyBagRecords, 1)
assert.equal(gachaModel.gacha.excludedWelfare, 1)
assert.equal(gachaModel.ssrAcquired, 0)
assert.equal(gachaModel.gacha.top[0].name, '普通卡池')
assert.equal(gachaModel.gacha.luckyBags[0].name, '福袋')
assert.match(accountReportHtml(gachaModel), /普通卡池估算出率|普通池估算出率/)

console.log('account-statistics tests passed')
