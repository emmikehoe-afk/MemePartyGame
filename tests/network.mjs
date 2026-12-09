import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import fs from 'node:fs/promises'
const endpoint = new URL('api', process.env.TEST_URL || 'http://127.0.0.1:4173/'),
  catalog = JSON.parse(await fs.readFile(new URL('../web/data/catalog.json', import.meta.url)))
const pause = (ms) => new Promise((ok) => setTimeout(ok, ms))
async function send(token, action, file) {
  await pause(Math.random() * 70)
  const headers = { authorization: 'Bearer ' + token }
  let body
  if (file) {
    body = new FormData()
    body.append('action', JSON.stringify(action))
    body.append('file', file, 'test.gif')
  } else {
    headers['content-type'] = 'application/json'
    body = JSON.stringify(action)
  }
  const result = await fetch(endpoint, { method: 'POST', headers, body }),
    data = await result.json()
  if (!result.ok) throw Error(data.error)
  return data
}
async function match(n, mode) {
  const ids = Array.from({ length: n }, () => randomBytes(32).toString('hex')),
    host = ids[0]
  let r = await send(host, { op: 'create', name: 'Test host' })
  const code = r.code,
    cmd = (token, op, args = {}) => send(token, { op, code, stamp: r.stamp, ...args })
  r = await cmd(host, 'settings', {
    settings: {
      ...r.settings,
      rounds: 2,
      voting: 5,
      buffer: 1,
      capacity: 30,
      mode,
      source: 'mixed',
      replace: true,
      auto: false,
      late: true,
    },
  })
  await Promise.all(ids.slice(1).map((id, i) => cmd(id, 'join', { name: 'Guest ' + i })))
  r = await cmd(host, 'start', { pool: catalog })
  for (let round = 1; round <= 2; round++) {
    await pause(Math.max(0, r.deadline - Date.now()) + 75)
    r = await cmd(host, 'sync')
    assert.equal(r.phase, 'caption')
    const views = await Promise.all(ids.map((id) => cmd(id, 'view')))
    if (round === 1 && mode !== 'same') {
      const blob = new Blob(
        [Buffer.from('R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7', 'base64')],
        { type: 'image/gif' },
      )
      const shared = await send(
        ids[1],
        {
          op: 'photo',
          code,
          stamp: r.stamp,
          photo: { name: 'Mid-round GIF', width: 1, height: 1, box_count: 2, pack: 'mine' },
        },
        blob,
      )
      views[1].assignment = shared.photos.at(-1)
      const u = new URL(endpoint)
      u.searchParams.set('media', views[1].assignment.id)
      u.searchParams.set('room', code)
      assert.equal((await fetch(u, { headers: { authorization: 'Bearer ' + host } })).status, 200)
    }
    await Promise.all(
      ids.map((id, i) => cmd(id, 'submit', { template: views[i].assignment.id, boxes: [] })),
    )
    r = await cmd(host, 'view')
    assert.equal(r.phase, 'voting')
    while (r.phase === 'voting') {
      const ballots = await Promise.all(ids.map((id) => cmd(id, 'view')))
      await Promise.all(
        ids.map((id, i) =>
          ballots[i].card.mine
            ? null
            : cmd(id, 'vote', { card: r.card.id, value: 1 }).then(() =>
                ballots[i].buddyUsed ? null : cmd(id, 'buddy', { card: r.card.id }),
              ),
        ),
      )
      await pause(Math.max(0, r.deadline - Date.now()) + 75)
      r = await cmd(host, 'sync')
      if (r.phase === 'intermission') {
        assert.equal(r.card, null)
        await pause(Math.max(0, r.deadline - Date.now()) + 75)
        r = await cmd(host, 'sync')
      }
    }
    assert.equal(r.phase, 'results')
    r = await cmd(host, 'next')
  }
  assert.equal(r.phase, 'final')
  assert.ok(r.players.every((p) => p.score >= 2000))
  console.log(n + ' jittered HTTP clients finished ' + mode + ' match in independent room ' + code)
  return code
}
const result = await Promise.all(
  [
    [2, 'same'],
    [4, 'topics'],
    [8, 'normal'],
    [30, 'normal'],
  ].map(([n, mode]) => match(n, mode)),
)
assert.equal(new Set(result).size, 4)
