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

// Rarity/class bars are measured against each row's own released catalog
// size (1/2 → 50%, 1/1 → full), while the remaining distributions keep using
// the shared maximum.
const barServants = [...servants, { id: 100400, name: '未持有五星', rarity: 5, className: 'saber' }]
const barModel = buildAccountReportModel(parsed, { servants: barServants, ces })
const fiveStar = barModel.rarityRows.find((row) => row.label === '5★')
assert.deepEqual({ owned: fiveStar.owned, released: fiveStar.released, ratio: fiveStar.ratio }, { owned: 1, released: 2, ratio: 0.5 })
assert.equal(barModel.rarityRows.find((row) => row.label === '4★').ratio, 1)
assert.equal(barModel.classRows.find((row) => row.label === '剑士').ratio, 0.5)
const barHtml = accountReportHtml(barModel)
assert.match(barHtml, /5★<\/span><div class="ar-bar-track" aria-hidden="true"><i style="width:50\.00%">/)
assert.match(barHtml, /4★<\/span><div class="ar-bar-track" aria-hidden="true"><i style="width:100\.00%">/)
assert.match(barHtml, /剑士<\/span><div class="ar-bar-track" aria-hidden="true"><i style="width:50\.00%">/)
assert.match(barHtml, /弓兵<\/span><div class="ar-bar-track" aria-hidden="true"><i style="width:100\.00%">/)

// Class boards are named after their class instead of exposing raw ids.
const boardStats = {
  ...parsed.statistics,
  classBoards: [
    { id: 1, unlocked: 1, locked: 0 }, { id: 5, unlocked: 2, locked: 1 },
    { id: 8, unlocked: 3, locked: 0 }, { id: 10001, unlocked: 4, locked: 0 },
    { id: 10009, unlocked: 5, locked: 1 },
  ],
}
const boardModel = buildAccountReportModel({ ...parsed, statistics: boardStats }, { servants, ces })
assert.deepEqual(boardModel.classBoards.map((row) => row.label), ['剑士星图', '术阶星图', 'EXTRA I 星图', '剑士冠位星图', 'EXTRA II 冠位星图'])
const boardHtml = accountReportHtml(boardModel)
assert.match(boardHtml, /剑士星图/)
assert.match(boardHtml, /EXTRA II 冠位星图/)
assert.doesNotMatch(boardHtml, /职阶星图 #1\b|冠位星图 1\b/)

// Favorite cards render the full Atlas illustration. The selected display
// stage comes from the parsed account record; final ascension (4) maps to
// Atlas graph b@2, while faces keep their own suffix 3 mapping. Costume
// selectors use their form key, and faces remain last-resort fallbacks.
assert.equal(model.favorites[0].face, 'https://static.atlasacademy.io/CN/Faces/f_1001000.png')
assert.equal(model.favorites[0].art, 'https://static.atlasacademy.io/CN/CharaGraph/100100/100100a%401.png')
const stagedAccount = {
  ...parsed,
  servants: parsed.servants.map((servant) => servant.id === 100100 ? { ...servant, imageLimitCount: 4, dispLimitCount: 3 } : servant),
}
const stagedModel = buildAccountReportModel(stagedAccount, { servants, ces })
assert.equal(stagedModel.favorites[0].face, 'https://static.atlasacademy.io/CN/Faces/f_1001003.png')
assert.equal(stagedModel.favorites[0].art, 'https://static.atlasacademy.io/CN/CharaGraph/100100/100100b%402.png')
assert.ok(stagedModel.favorites[0].faceFallbacks.includes('https://static.atlasacademy.io/CN/Faces/f_1001000.png'))
assert.ok(stagedModel.favorites[0].faceFallbacks.includes('https://static.atlasacademy.io/JP/Faces/f_1001003.png'))
const favoriteHtml = accountReportHtml(stagedModel)
assert.match(favoriteHtml, /class="ar-favorite"><span class="ar-art[^"]*" data-initial="蓝"><img src="https:\/\/static\.atlasacademy\.io\/CN\/CharaGraph\/100100\/100100b%402\.png"[^>]*data-fallbacks="[^"]*f_1001000\.png/)
const costumeAccount = {
  ...parsed,
  servants: parsed.servants.map((servant) => servant.id === 100100 ? { ...servant, imageLimitCount: 11, dispLimitCount: 11 } : servant),
}
const costumeModel = buildAccountReportModel(costumeAccount, {
  servants: servants.map((servant) => servant.id === 100100 ? { ...servant, forms: [{ key: 'c100130', costumeId: 11 }] } : servant), ces,
})
assert.equal(costumeModel.favorites[0].face, 'https://static.atlasacademy.io/CN/Faces/f_1001300.png')
assert.equal(costumeModel.favorites[0].art, 'https://static.atlasacademy.io/CN/CharaGraph/100130/100130a.png')

// Same-name variants share the illustration of the highest-level variant.
const sharedNameServants = servants.map((servant) => servant.id === 100200 ? { ...servant, name: '蓝之剑士' } : servant)
const sharedNameModel = buildAccountReportModel(parsed, { servants: sharedNameServants, ces })
const sharedRows = sharedNameModel.roster.filter((row) => row.name === '蓝之剑士')
assert.equal(sharedRows.length, 2)
assert.ok(sharedRows.every((row) => /\/100100\/100100a%401\.png$/.test(row.art)))

// Equal-level same-name variants pick one of the tied illustrations.
const tiedStats = { ...parsed.statistics, collection: { ...parsed.statistics.collection,
  servantRecords: parsed.statistics.collection.servantRecords.map((row) => row.id === 100200 ? { ...row, level: 120 } : row) } }
const tiedModel = buildAccountReportModel({ ...parsed, statistics: tiedStats }, { servants: sharedNameServants, ces })
assert.match(tiedModel.favorites[0].art, /\/CharaGraph\/(?:100100\/100100|100200\/100200)a%401\.png$/)

// The image-mode option swaps every servant display to faces or removes the
// image markup entirely (without leaving an initial-letter placeholder).
const faceModeHtml = accountReportHtml(stagedModel, { imageMode: 'face' })
assert.match(faceModeHtml, /class="ar-avatar[^"]*"[^>]*>.*?Faces\/f_1001003\.png/s)
assert.doesNotMatch(faceModeHtml, /CharaGraph/)
const noImageHtml = accountReportHtml(stagedModel, { imageMode: 'none' })
assert.doesNotMatch(noImageHtml, /class="ar-(?:art|avatar)/)
assert.doesNotMatch(noImageHtml, /data-initial=/)

// The roster in the dialog starts as a placeholder; all rows are generated
// only after the user opens it, while the standalone report keeps full rows.
const deferredHtml = accountReportHtml(stagedModel, { deferRoster: true })
assert.match(deferredHtml, /data-ar-roster-body/)
assert.match(deferredHtml, /展开后加载全部从者名册/)
assert.doesNotMatch(deferredHtml, /ar-roster-art/)

console.log('account-statistics tests passed')
