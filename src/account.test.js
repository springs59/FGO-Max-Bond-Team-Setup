import assert from 'node:assert/strict'
import { gzipSync, deflateRawSync } from 'node:zlib'
import { defaultBondCap, isBond15, isBondMaxed, parseAccount, parseAccountFile } from './account.js'
import { costLimitFromMasterLv } from './master-cost.js'

{
  const out = parseAccount('{')
  assert.equal(out.ok, false)
  assert.match(out.error, /无法解析/)
}

{
  const out = parseAccount({ foo: 1 })
  assert.equal(out.ok, false)
  assert.match(out.error, /无法识别/)
}

{
  const out = parseAccount({
    users: [
      {
        region: 'cn',
        svtStatus: {
          100100: { svtId: 100100, bondLv: 15, curLv: 90 },
          200100: { svtId: 200100, bondLv: 5 },
        },
        craftEssenceStatus: {
          9401970: { limitCount: 4, lv: 100 },
          9403520: { limitCount: 0 },
        },
      },
    ],
  })
  assert.equal(out.ok, true)
  assert.equal(out.source, 'chaldea')
  assert.equal(out.servants.length, 2)
  assert.equal(out.servants.find((s) => s.id === 100100).bondLv, 15)
  assert.equal(out.ces.find((c) => c.id === 9401970).mlb, true)
  assert.equal(out.ces.find((c) => c.id === 9403520).mlb, false)
  assert.equal(out.masterLv, 0)
  assert.equal(out.region, 'CN')
}

{
  const out = parseAccount({
    cache: {
      replaced: {
        userSvtCollection: [
          { svtId: 100100, status: 2, friendshipRank: 15 },
          { svtId: 200100, status: 1, friendshipRank: 10 },
          { svtId: 300100, status: 2, friendshipRank: 8 },
        ],
        userSvt: [
          { svtId: 100100, limitCount: 4, lv: 90 },
          { svtId: 9401970, limitCount: 4, lv: 100 },
          { svtId: 9403520, limitCount: 2, lv: 60 },
        ],
      },
    },
  })
  assert.equal(out.ok, true)
  assert.equal(out.source, 'dump')
  assert.deepEqual(
    out.servants.map((s) => s.id),
    [100100, 300100],
  )
  assert.equal(out.servants[0].bondLv, 15)
  assert.equal(out.ces.find((c) => c.id === 9401970).mlb, true)
  assert.equal(out.ces.find((c) => c.id === 9403520).limitCount, 2)
}

{
  const out = parseAccount({
    servants: [{ svtId: 100100, bondLv: 12 }],
    craftEssences: [{ id: 9401970, limitCount: 4 }],
  })
  assert.equal(out.ok, true)
  assert.equal(out.servants[0].bondLv, 12)
  assert.equal(out.ces[0].mlb, true)
}

{
  const php = `<?php
return array(
  'cache' => array(
    'replaced' => array(
      'userSvtCollection' => array(
        0 => array('svtId' => 100100, 'status' => 2, 'friendshipRank' => 15),
        1 => array('svtId' => 200100, 'status' => 1, 'friendshipRank' => 10),
        2 => array('svtId' => 300100, 'status' => 2, 'friendshipRank' => 8),
      ),
      'userSvt' => array(
        0 => array('svtId' => 100100, 'limitCount' => 4, 'lv' => 90),
        1 => array('svtId' => 9401970, 'limitCount' => 4, 'lv' => 100),
        2 => array('svtId' => 9403520, 'limitCount' => 2, 'lv' => 60),
      ),
    ),
  ),
);
`
  const out = parseAccount(php)
  assert.equal(out.ok, true)
  assert.equal(out.source, 'dump')
  assert.deepEqual(
    out.servants.map((s) => s.id),
    [100100, 300100],
  )
  assert.equal(out.servants[0].bondLv, 15)
  assert.equal(out.ces.find((c) => c.id === 9401970).mlb, true)
}

{
  const phpJson = `HTTP/1.1 200 OK\nContent-Type: text/html\n\n{"cache":{"replaced":{"userSvtCollection":[{"svtId":100100,"status":2,"friendshipRank":12}]}}}`
  const out = parseAccount(phpJson.replace(/\\n/g, '\n'))
  assert.equal(out.ok, true)
  assert.equal(out.servants[0].bondLv, 12)
}

const fateJson = {
  response: [{ nid: 'login', resCode: '00' }],
  cache: {
    replaced: {
      userSvtCollection: [
        { svtId: 100100, status: 2, friendshipRank: 15 },
        { svtId: 200100, status: 1, friendshipRank: 10 },
      ],
      userSvt: [{ svtId: 9401970, limitCount: 4, lv: 100 }],
      userSvtStorage: [{ svtId: 9403520, limitCount: 2, lv: 60 }],
    },
  },
  sign: 'x',
}

{
  const b64 = Buffer.from(JSON.stringify(fateJson), 'utf8').toString('base64')
  assert.ok(b64.startsWith('ey'))
  const out = parseAccount(b64)
  assert.equal(out.ok, true)
  assert.equal(out.source, 'dump')
  assert.equal(out.servants.length, 1)
  assert.equal(out.servants[0].bondLv, 15)
  assert.equal(out.ces.find((c) => c.id === 9401970).mlb, true)
  assert.equal(out.ces.find((c) => c.id === 9403520).limitCount, 2)
}

{
  const b64 = Buffer.from(JSON.stringify(fateJson), 'utf8').toString('base64')
  const wrapped = `HTTP/1.1 200 OK\nContent-Type: text/plain\n\n${encodeURIComponent(b64)}`
  const out = parseAccount(wrapped)
  assert.equal(out.ok, true)
  assert.equal(out.servants[0].id, 100100)
}

{
  const gz = gzipSync(Buffer.from(JSON.stringify(fateJson)))
  const out = await parseAccountFile(gz)
  assert.equal(out.ok, true)
  assert.equal(out.servants[0].bondLv, 15)
  assert.equal(out.ces.find((c) => c.id === 9401970).mlb, true)
}

{
  const raw = deflateRawSync(Buffer.from(JSON.stringify(fateJson)))
  const out = await parseAccountFile(raw)
  assert.equal(out.ok, true)
  assert.equal(out.servants[0].id, 100100)
}

{
  const out = parseAccount({
    cache: {
      replaced: {
        userGame: [{ lv: 150, exp: 1, qp: 0 }],
        userSvtCollection: [{ svtId: 100100, status: 2, friendshipRank: 5 }],
      },
    },
  })
  assert.equal(out.ok, true)
  assert.equal(out.masterLv, 150)
}

{
  const out = parseAccount({
    cache: {
      replaced: {
        userGame: { userLv: 90, qp: 12 },
        userSvtCollection: [{ svtId: 100100, status: 2, friendshipRank: 5 }],
      },
    },
  })
  assert.equal(out.ok, true)
  assert.equal(out.masterLv, 90)
}

{
  const out = parseAccount({
    cache: {
      replaced: {
        userSvt: [{ svtId: 100100, lv: 90, qp: 999, limitCount: 4 }],
        userSvtCollection: [{ svtId: 100100, status: 2, friendshipRank: 5 }],
      },
    },
  })
  assert.equal(out.ok, true)
  assert.equal(out.masterLv, 0)
}

{
  assert.equal(costLimitFromMasterLv(1), 56)
  assert.equal(costLimitFromMasterLv(150), 113)
  assert.equal(costLimitFromMasterLv(190), 117)
}

{
  const out = parseAccount({
    servants: [
      { svtId: 100100, bondLv: 10 },
      { svtId: 200100, bondLv: 10, friendshipExceedCount: 5 },
      { svtId: 300100, bondLv: 12 },
      { svtId: 400100, bondLv: 15 },
    ],
  })
  const a = out.servants.find((s) => s.id === 100100)
  const b = out.servants.find((s) => s.id === 200100)
  const c = out.servants.find((s) => s.id === 300100)
  const d = out.servants.find((s) => s.id === 400100)
  assert.equal(a.bondCap, 10)
  assert.equal(isBondMaxed(a), true)
  assert.equal(b.bondCap, 15)
  assert.equal(isBondMaxed(b), false)
  assert.equal(c.bondCap, 10)
  assert.equal(isBondMaxed(c), true)
  assert.equal(d.bondCap, 10)
  assert.equal(isBondMaxed(d), true)
}

{
  const out = parseAccount({
    servants: [
      { svtId: 500100, bondLv: 16, bondCap: 16 },
      { svtId: 600100, bondLv: 10, friendshipExceedCount: 6 },
    ],
  })
  const e = out.servants.find((s) => s.id === 500100)
  const f = out.servants.find((s) => s.id === 600100)
  assert.equal(e.bondCap, 16)
  assert.equal(isBondMaxed(e), true)
  assert.equal(isBond15(e), true)
  assert.equal(f.bondCap, 16)
  assert.equal(isBondMaxed(f), false)
}

{
  const matrix = [
    [{ bondLv: 12, bondCap: 12 }, true, false],
    [{ bondLv: 14, bondCap: 15 }, false, false],
    [{ bondLv: 15, bondCap: 15 }, true, true],
    [{ bondLv: 15, bondCap: 16 }, false, true],
    [{ bondLv: 16, bondCap: 16 }, true, true],
  ]
  for (const [rec, maxed, aura] of matrix) {
    assert.equal(isBondMaxed(rec), maxed, JSON.stringify(rec))
    assert.equal(isBond15(rec), aura, JSON.stringify(rec))
  }
}

{
  const out = parseAccount({
    cache: {
      replaced: {
        userSvtCollection: [{ svtId: 501900, status: 2, friendshipRank: 10 }],
        userSvt: [{ svtId: 501900, limitCount: 4, lv: 90, exceedCount: 5 }],
      },
    },
  })
  const dvc = out.servants.find((s) => s.id === 501900)
  assert.equal(dvc.bondLv, 10)
  assert.equal(dvc.bondCap, 10)
  assert.equal(isBondMaxed(dvc), true)
  assert.equal(dvc.maxAscension, 4)
}

{
  const out = parseAccount({
    users: [
      {
        region: 'cn',
        svtStatus: {
          501900: {
            svtId: 501900,
            bondLv: 10,
            cur: { svtId: 501900, limitCount: 4, lv: 90, exceedCount: 5 },
          },
        },
      },
    ],
  })
  const dvc = out.servants.find((s) => s.id === 501900)
  assert.equal(dvc.bondLv, 10)
  assert.equal(dvc.bondCap, 10)
  assert.equal(isBondMaxed(dvc), true)
}

{
  const out = parseAccount({
    servants: [{ svtId: 501900, bondLv: 10, maxFriendshipRank: 15, exceedCount: 5 }],
  })
  const dvc = out.servants.find((s) => s.id === 501900)
  assert.equal(dvc.bondLv, 10)
  assert.equal(dvc.bondCap, 15)
  assert.equal(isBondMaxed(dvc), false)
}

{
  const out = parseAccount({
    users: [
      {
        region: 'cn',
        servants: {
          501900: {
            svtId: 501900,
            bond: 10,
            cur: { bondLimit: 15, ascension: 4 },
          },
        },
      },
    ],
  })
  const dvc = out.servants.find((s) => s.id === 501900)
  assert.equal(dvc.bondLv, 10)
  assert.equal(dvc.bondCap, 15)
  assert.equal(isBondMaxed(dvc), false)
}

{
  const out = parseAccount({
    users: [
      {
        region: 'cn',
        svtStatus: {
          800100: {
            svtId: 800100,
            bondLv: 15,
            cur: { svtId: 800100, limitCount: 4, lv: 80 },
            costumeIds: { 800140: 1, 800190: 1 },
          },
        },
      },
    ],
  })
  const mash = out.servants.find((s) => s.id === 800100)
  assert.equal(mash.maxAscension, 4)
  assert.equal(mash.unlockedCostumes.includes(800140), true)
  assert.equal(mash.unlockedCostumes.includes(800190), true)
}

{
  const out = parseAccount({
    cache: {
      replaced: {
        userSvtCollection: [
          { svtId: 100100, status: 2, friendshipRank: 8, costumeIds: [100130] },
        ],
        userSvt: [{ svtId: 100100, limitCount: 2, lv: 50 }],
      },
    },
  })
  const saber = out.servants.find((s) => s.id === 100100)
  assert.equal(saber.maxAscension, 2)
  assert.equal(saber.unlockedCostumes.includes(100130), true)
}

{
  const b64 = Buffer.from(JSON.stringify(fateJson), 'utf8').toString('base64')
  const phpWrapped = `<?php\n// Charles Save Response login.php\n${b64}\n`
  const out = parseAccount(phpWrapped)
  assert.equal(out.ok, true)
  assert.equal(out.source, 'dump')
  assert.equal(out.servants[0].bondLv, 15)
  assert.equal(out.ces.find((c) => c.id === 9401970).mlb, true)
}

{
  const b64 = Buffer.from(JSON.stringify(fateJson), 'utf8').toString('base64')
  const out = parseAccount(encodeURIComponent(b64))
  assert.equal(out.ok, true)
  assert.equal(out.servants[0].id, 100100)
}

{
  const b64 = Buffer.from(JSON.stringify(fateJson), 'utf8').toString('base64')
  const out = parseAccount(`<?php\n$raw = '${b64}';\n`)
  assert.equal(out.ok, true)
  assert.equal(out.servants[0].bondLv, 15)
}

{
  const out = parseAccount({
    cache: {
      replaced: {
        userSvtCollection: {
          100100: { svtId: 100100, status: 2, friendshipRank: 9 },
        },
        userSvt: {
          1: { svtId: 9401970, limitCount: 4, lv: 100 },
        },
      },
    },
  })
  assert.equal(out.ok, true)
  assert.equal(out.servants[0].bondLv, 9)
  assert.equal(out.ces[0].mlb, true)
}

{
  const out = parseAccount({
    cache: {
      replaced: {
        userSvtCollection: [
          { svtId: 100100, status: 2, friendshipRank: 12, friendshipExceedCount: 2 },
          { svtId: 200100, status: 2, friendshipRank: 10, friendshipExceedCount: 2 },
          { svtId: 800100, status: 2, friendshipRank: 10, friendshipExceedCount: 5 },
        ],
        userSvt: [
          { id: 11, svtId: 100100, limitCount: 4, lv: 90, exceedCount: 5 },
          { id: 12, svtId: 200100, limitCount: 4, lv: 80 },
          { id: 13, svtId: 800100, limitCount: 4, lv: 80 },
        ],
        userSvtGrand: [
          { grandGraphId: 1, userSvtId: 11, svtId: 100100, lv: 90, limitCount: 4 },
        ],
      },
    },
  })
  const saber = out.servants.find((s) => s.id === 100100)
  const extra = out.servants.find((s) => s.id === 200100)
  const mash = out.servants.find((s) => s.id === 800100)
  assert.equal(saber.bondLv, 12)
  assert.equal(saber.bondCap, 12)
  assert.equal(isBondMaxed(saber), true)
  assert.equal(saber.isGrand, true)
  assert.equal(saber.grandGraphId, 1)
  assert.equal(extra.bondLv, 10)
  assert.equal(extra.bondCap, 12)
  assert.equal(isBondMaxed(extra), false)
  assert.equal(extra.isGrand, false)
  assert.equal(mash.bondLv, 10)
  assert.equal(mash.bondCap, 10)
  assert.equal(isBondMaxed(mash), true)
  assert.equal(mash.isGrand, false)
}

{
  const out = parseAccount({
    cache: {
      replaced: {
        userSvtCollection: [{ svtId: 100200, status: 2, friendshipRank: 8 }],
        userSvt: [{ id: 77, svtId: 100200, limitCount: 4, lv: 80 }],
        userSvtGrand: [{ grandGraphId: 2, userSvtId: 77, lv: 80, limitCount: 4 }],
      },
    },
  })
  const alter = out.servants.find((s) => s.id === 100200)
  assert.equal(alter.isGrand, true)
  assert.equal(alter.grandGraphId, 2)
  assert.equal(alter.bondCap, 10)
}

{
  const out = parseAccount({
    users: [
      {
        region: 'cn',
        svtStatus: {
          100100: { svtId: 100100, bondLv: 10, grandSvt: true, cur: { bondLimit: 15 } },
          200100: { svtId: 200100, bondLv: 12, grandSvt: false, cur: { bondLimit: 12 } },
        },
      },
    ],
  })
  const saber = out.servants.find((s) => s.id === 100100)
  const extra = out.servants.find((s) => s.id === 200100)
  assert.equal(saber.isGrand, true)
  assert.equal(saber.bondCap, 15)
  assert.equal(isBondMaxed(saber), false)
  assert.equal(extra.isGrand, false)
  assert.equal(extra.bondCap, 12)
  assert.equal(isBondMaxed(extra), true)
}

{
  const out = parseAccount({
    servants: [
      { svtId: 800100, bondLv: 5 },
      { svtId: 800100, friendshipExceedCount: 10, bondLv: 10 },
    ],
  })
  const mash = out.servants.find((s) => s.id === 800100)
  assert.equal(mash.bondLv, 10)
  assert.equal(mash.bondCap, 15)
  assert.equal(isBondMaxed(mash), false)
}

{
  assert.equal(defaultBondCap(800100), 5)
  assert.equal(defaultBondCap(100100), 10)
  const out = parseAccount({
    cache: {
      replaced: {
        userSvtCollection: [
          { svtId: 100100, status: 2, friendshipRank: 10, friendshipExceedCount: 0 },
          { svtId: 800100, status: 2, friendshipRank: 5 },
        ],
        userSvt: [
          { id: 1, svtId: 100100, limitCount: 4, lv: 90, exceedCount: 5 },
          { id: 2, svtId: 800100, limitCount: 4, lv: 80, exceedCount: 2 },
        ],
      },
    },
  })
  const saber = out.servants.find((s) => s.id === 100100)
  const mash = out.servants.find((s) => s.id === 800100)
  assert.equal(saber.bondLv, 10)
  assert.equal(saber.bondCap, 10)
  assert.equal(mash.bondLv, 5)
  assert.equal(mash.bondCap, 5)
}

{
  const out = parseAccount({
    cache: {
      replaced: {
        userSvtCollection: [{ svtId: 100100, status: 2, friendshipRank: 5 }],
        userSvt: [
          { id: 11, svtId: 9401970, limitCount: 4, lv: 100 },
          { id: 12, svtId: 9401970, limitCount: 4, lv: 80 },
          { id: 13, svtId: 9401970, limitCount: 0, lv: 1 },
        ],
      },
    },
  })
  const rec = out.ces.find((item) => item.id === 9401970)
  assert.equal(rec.count, 3)
  assert.equal(rec.mlbCount, 2)
  assert.equal(rec.mlb, true)
}

{
  // The same physical copy can appear in userSvt (with an instance id) and in
  // userSvtStorage (without one). It must count once, not twice.
  const out = parseAccount({
    cache: {
      replaced: {
        userSvtCollection: [{ svtId: 100100, status: 2, friendshipRank: 5 }],
        userSvt: [{ id: 11, svtId: 9401970, limitCount: 4, lv: 100 }],
        userSvtStorage: [{ svtId: 9401970, limitCount: 4, lv: 100 }],
      },
    },
  })
  const rec = out.ces.find((item) => item.id === 9401970)
  assert.equal(rec.count, 1)
}

{
  // Distinct instance ids are distinct copies and must stack.
  const out = parseAccount({
    cache: {
      replaced: {
        userSvtCollection: [{ svtId: 100100, status: 2, friendshipRank: 5 }],
        userSvt: [
          { id: 11, svtId: 9401970, limitCount: 4, lv: 100 },
          { id: 12, svtId: 9401970, limitCount: 4, lv: 80 },
        ],
      },
    },
  })
  const rec = out.ces.find((item) => item.id === 9401970)
  assert.equal(rec.count, 2)
}

{
  const out = parseAccount({
    users: [
      {
        region: 'cn',
        svtStatus: { 100100: { svtId: 100100, bondLv: 5 } },
        craftEssenceStatus: {
          9401970: { limitCount: 4, count: 3 },
          9403520: { limitCount: 0, count: 2 },
        },
      },
    ],
  })
  const mlb = out.ces.find((item) => item.id === 9401970)
  const raw = out.ces.find((item) => item.id === 9403520)
  assert.equal(mlb.count, 3)
  assert.equal(mlb.mlbCount, 3)
  assert.equal(raw.count, 2)
  assert.equal(raw.mlbCount, 0)
  assert.equal(raw.mlb, false)
}

{
  const out = parseAccount({
    region: 'jp',
    users: [
      {
        svtStatus: {
          100100: { svtId: 100100, bondLv: 10 },
        },
      },
    ],
  })
  assert.equal(out.ok, true)
  assert.equal(out.region, 'JP')
}

{
  const out = parseAccount({ cache: { replaced: { userSvt: [
    { svtId: 100100, limitCount: 4, lv: 90, imageLimitCount: 4, dispLimitCount: 2 },
  ] } } })
  assert.equal(out.ok, true)
  const rec = out.servants.find((item) => item.id === 100100)
  assert.equal(rec.imageLimitCount, 4)
  assert.equal(rec.dispLimitCount, 2)
}

{
  const out = parseAccount({
    cache: {
      replaced: {
        userGame: [{ userId: '100144706013', name: '御主一号', lv: 150 }],
        userSvtCollection: [{ svtId: 100100, status: 2, friendshipRank: 5 }],
      },
    },
  })
  assert.equal(out.ok, true)
  assert.equal(out.uid, '100144706013')
  assert.equal(out.masterName, '御主一号')
  assert.equal(typeof out.uid, 'string')
  assert.equal(typeof out.masterName, 'string')
  assert.equal(out.uid, out.statistics.master.userId)
  assert.equal(out.masterName, out.statistics.master.name)
}

{
  const collection = [{ svtId: 100100, status: 2, friendshipRank: 5 }]
  const noMaster = parseAccount({ cache: { replaced: { userSvtCollection: collection } } })
  assert.equal(noMaster.uid, '')
  assert.equal(noMaster.masterName, '')

  const numeric = parseAccount({
    cache: { replaced: { userGame: { 100144706013: { userId: 100144706013, name: 123 } }, userSvtCollection: collection } },
  })
  assert.equal(numeric.uid, '100144706013')
  assert.equal(numeric.masterName, '')

  const chaldea = parseAccount({ users: [{ region: 'cn', svtStatus: { 100100: { svtId: 100100, bondLv: 5 } } }] })
  assert.equal(chaldea.uid, '')
  assert.equal(chaldea.masterName, '')

  const failed = parseAccount({ foo: 1 })
  assert.equal(failed.uid, '')
  assert.equal(failed.masterName, '')
}

console.log('account tests passed')
