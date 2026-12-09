import { test } from 'node:test'
import assert from 'node:assert/strict'
import { create, act, stamp, project } from '../supabase/functions/_shared/game.js'
import { defaults, fresh, score, boxes, template, draw, settings } from './support.js'
const pool = Array.from({ length: 60 }, (_, i) =>
  template({
    id: String(i + 1),
    name: 'Card ' + i,
    url: 'https://i.imgflip.com/' + (i + 1) + (i % 2 ? '.jpg' : '.mp4'),
    width: 500,
    height: 450,
    box_count: 2,
  }),
)
function game(n = 2, opts = {}) {
  let time = 1000000
  const r = create('ABCD23', 'p0', { name: 'Host' }, time)
  const action = (id, op, args = {}) => act(r, id, { op, stamp: stamp(r), ...args }, time)
  action('p0', 'settings', { settings: { ...defaults, capacity: 30, ...opts } })
  for (let i = 1; i < n; i++) action('p' + i, 'join', { name: 'Player ' + i })
  return {
    r,
    action,
    tick(ms) {
      time += ms
      action('p0', 'sync')
    },
    start() {
      action('p0', 'start', { pool })
      this.tick(3100)
    },
  }
}
for (const n of [2, 4, 8, 30])
  test(n + ' players finish three rounds, rank and replay', () => {
    const g = game(n),
      { r, action } = g
    g.start()
    for (let round = 1; round <= 3; round++) {
      assert.equal(r.phase, 'caption')
      assert.equal(r.round, round)
      for (const id of r.roster)
        action(id, 'submit', { template: r.assign[id], boxes: [fresh('Hi')] })
      while (r.phase === 'voting') {
        const c = r.cards[r.cursor]
        for (const id of r.roster.filter((x) => x !== c.author)) {
          action(id, 'vote', {
            card: c.id,
            value: 1,
          })
          if (!r.cards.some((x) => x.buddies.includes(id))) action(id, 'buddy', { card: c.id })
        }
        g.tick(3000)
        if (r.phase === 'intermission') g.tick(r.settings.buffer * 1000)
      }
      assert.equal(r.phase, 'results')
      assert.equal(r.history.at(-1).rows.length, n)
      assert.ok(r.history.at(-1).rows.every((x) => x.base === 1000))
      g.tick(r.settings.results * 1000)
      if (round < 3) g.tick(3100)
    }
    assert.equal(r.phase, 'final')
    assert.equal(r.history.length, 3)
    action('p0', 'replay')
    assert.equal(r.round, 1)
    assert.equal(r.history.length, 0)
    assert.ok(r.players.every((p) => !p.score))
  })
test('signed Buddy bonuses are deterministic and nonrecursive', () => {
  const { rows, bonuses } = score(
    [
      { id: 'a', author: 'a', votes: { b: -1, c: 0, d: 0 }, buddies: ['b'] },
      { id: 'b', author: 'b', votes: { a: 1, c: 1, d: 1 }, buddies: ['a', 'c'] },
    ],
    4,
  )
  assert.deepEqual(
    rows.map((x) => [x.base, x.received, x.cardScore]),
    [
      [-333, 10, -323],
      [1000, 20, 1020],
    ],
  )
  assert.deepEqual(bonuses, { a: 510, b: -162, c: 510 })
})
test('private projections, ownership, phase, permission and duplicate vote checks', () => {
  const g = game(4, { early: false }),
    { r, action } = g
  g.start()
  assert.throws(() => action('p1', 'pause'))
  assert.throws(() => action('p2', 'submit', { template: '999', boxes: [] }))
  for (const id of r.roster)
    action(id, 'submit', { template: r.assign[id], boxes: [fresh('hello')] })
  assert.throws(() => action('p0', 'submit', { template: r.assign.p0, boxes: [] }))
  g.tick(91000)
  const c = r.cards[0],
    id = r.roster.find((id) => id !== c.author)
  assert.equal(project(r, id).card.author, undefined)
  assert.equal(project(r, id).assign, undefined)
  assert.throws(() => project(r, 'outsider'))
  assert.throws(() => action(c.author, 'vote', { card: c.id, value: 1 }))
  assert.throws(() => action(id, 'vote', { card: 'none', value: 1 }))
  assert.throws(() => action(c.author, 'buddy', { card: c.id }))
  action(id, 'buddy', { card: c.id })
  assert.equal(project(r, id).card.voted, false)
  action(id, 'vote', { card: c.id, value: -1 })
  assert.throws(() => action(id, 'buddy', { card: c.id }))
  assert.equal(project(r, id).card.choice, -1)
  assert.throws(() => action(id, 'vote', { card: c.id, value: 1 }))
  g.tick(15100)
  assert.equal(r.phase, 'intermission')
  assert.throws(() => action(id, 'buddy', { card: c.id }))
  assert.throws(() => action(id, 'vote', { card: c.id, value: 1 }))
  assert.throws(() => action(id, 'next'))
  assert.throws(() => action(id, 'settings', { settings: {} }))
})
test('host migration, reconnect and later joins', () => {
  const g = game(3, { late: true }),
    { r, action } = g
  g.start()
  const scoreBefore = r.players[1].score
  action('p0', 'leave')
  assert.equal(r.host, 'p1')
  action('p0', 'join')
  assert.equal(r.host, 'p1')
  action('new', 'join', { name: 'Late' })
  assert.equal(project(r, 'new').participant, false)
  assert.equal(r.players[1].score, scoreBefore)
  action('p1', 'kick', { target: 'p2' })
  assert.throws(() => action('p2', 'join'))
  assert.throws(() => action('p2', 'sync'))
})
test('stale host election preserves a returning identity', () => {
  const g = game(3),
    r = g.r
  act(r, 'p2', { op: 'sync' }, 1057000)
  assert.equal(r.host, 'p2')
  assert.equal(r.players.length, 3)
})
test('pause freezes deadline and deadline expiry rejects stale submissions', () => {
  const g = game(),
    { r, action } = g
  g.start()
  const end = r.deadline
  action('p0', 'pause')
  g.tick(30000)
  assert.equal(r.phase, 'caption')
  assert.throws(() => action('p1', 'submit', { template: r.assign.p1, boxes: [] }))
  action('p0', 'pause')
  assert.equal(r.deadline, end + 30000)
  g.tick(90001)
  assert.equal(r.phase, 'results')
})
test('four modes, fixed template and custom topics', () => {
  for (const mode of ['same', 'topics', 'relaxed', 'normal']) {
    const g = game(2, { mode, fixed: '1', caption: 0, topics: 'Penguin diplomacy' })
    g.start()
    if (mode === 'same') assert.deepEqual(Object.values(g.r.assign), ['1', '1'])
    if (mode === 'topics') assert.equal(g.r.topic, 'Penguin diplomacy')
    if (mode === 'relaxed') {
      assert.equal(g.r.deadline, 0)
      g.action('p0', 'next')
      assert.equal(g.r.phase, 'results')
      g.action('p0', 'next')
      assert.equal(g.r.round, 2)
    }
  }
})
test('filtered sources, GIF ratio and exhaustion', () => {
  const r = { settings: settings({ gif: 100 }), used: [], rollGif: true }
  const picks = pool.map(() => draw(r, pool))
  assert.ok(picks.slice(0, 30).every((t) => t.kind === 'gif'))
  assert.equal(new Set(picks.map((t) => t.id)).size, 60)
  assert.ok(draw(r, pool))
})
test('custom shared template and private replacement permissions', () => {
  const g = game(2, { mode: 'same', source: 'custom', packs: ['friends'], replace: true }),
    { r, action } = g
  const photo = {
    id: 'abc',
    width: 3,
    height: 3,
    box_count: 2,
    kind: 'image',
    name: 'Pic',
    pack: 'friends',
  }
  action('p0', 'photo', { photo })
  g.start()
  assert.deepEqual(Object.values(r.assign), ['abc', 'abc'])
  assert.throws(() => action('p1', 'photo', { photo: { ...photo, id: 'other' } }))
  assert.throws(() => action('p1', 'removePhoto', { target: 'abc' }))
  action('p0', 'removePhoto', { target: 'abc' })
  assert.equal(project(r, 'p1').assignment.id, 'club-spare')
})
test('ready gate, family text, disabled negative votes and no room cross-talk', () => {
  const a = game(2, { ready: true, negative: false }),
    b = game(2)
  assert.throws(() => a.start())
  assert.equal(b.r.phase, 'lobby')
  a.action('p0', 'ready')
  a.action('p1', 'ready')
  a.start()
  for (const id of a.r.roster)
    a.action(id, 'submit', { template: a.r.assign[id], boxes: [fresh('shit happens')] })
  assert.equal(a.r.cards[0].boxes[0].text, 'shit happens')
  const c = a.r.cards[0],
    v = a.r.roster.find((id) => id !== c.author)
  assert.throws(() => a.action(v, 'vote', { card: c.id, value: -1 }))
  assert.equal(b.r.players[0].score, 0)
})
test('layout constraints and unknown metadata', () => {
  for (let n = 1; n <= 8; n++) {
    const t = template({ ...pool[0], box_count: n })
    assert.equal(t.box_count, n)
  }
  const b = boxes([{ ...fresh('x'), x: 2, y: 3, w: 0.4, h: 0.5 }])[0]
  assert.equal(b.x, 0.6)
  assert.equal(b.y, 0.5)
  assert.throws(() => boxes([{ ...b, w: NaN }]))
})

test('shuffle is assignment-bound, filtered, limited and cannot unlock a submission', () => {
  const g = game(3, { shuffleLimit: 2, source: 'gifs' }),
    { r, action } = g
  g.start()
  const first = r.assign.p1,
    deadline = r.deadline
  action('p1', 'shuffle', { from: first })
  assert.notEqual(r.assign.p1, first)
  assert.throws(() => action('p1', 'shuffle', { from: first }))
  action('p1', 'shuffle', { from: r.assign.p1 })
  assert.equal(r.pool.find((t) => t.id === r.assign.p1).kind, 'gif')
  assert.equal(deadline, r.deadline)
  assert.throws(() => action('p1', 'shuffle', { from: r.assign.p1 }))
  action('p2', 'submit', { template: r.assign.p2, boxes: [] })
  assert.throws(() => action('p2', 'shuffle', { from: r.assign.p2 }))
  assert.equal(r.cards.length, 1)
  for (const opts of [{ mode: 'same' }, { shuffle: false }]) {
    const other = game(2, opts)
    other.start()
    assert.throws(() => other.action('p0', 'shuffle', { from: other.r.assign.p0 }))
  }
})
test('buffer freezes on pause, hides ballots and grants a fresh voting window', () => {
  const g = game(),
    { r, action } = g
  g.start()
  for (const id of r.roster) action(id, 'submit', { template: r.assign[id], boxes: [] })
  const c = r.cards[0],
    id = r.roster.find((x) => x !== c.author)
  action(id, 'vote', { value: 0, card: c.id })
  assert.equal(r.phase, 'voting')
  g.tick(2999)
  action(id, 'buddy', { card: c.id })
  g.tick(1)
  assert.equal(project(r, id).card, null)
  assert.ok(project(r, id).prefetch)
  action('p0', 'pause')
  g.tick(2000)
  action('p0', 'pause')
  g.tick(2999)
  assert.equal(r.phase, 'intermission')
  g.tick(1)
  assert.equal(r.phase, 'voting')
  const before = r.deadline
  g.tick(14999)
  assert.equal(r.deadline, before)
  assert.throws(() => action(id, 'buddy', { card: c.id }))
})
test('player profile validation, membership and fallback', () => {
  const { r, action } = game()
  assert.throws(() => action('p1', 'profile', { portrait: 'invalid' }))
  action('p1', 'profile', { target: 'p0', name: 'Kit', avatar: 4, portrait: '' })
  assert.equal(r.players[0].name, 'Host')
  assert.equal(r.players[1].name, 'Kit')
  assert.equal(r.players[1].portrait, '')
  assert.throws(() => action('stranger', 'profile', { name: 'Guest' }))
})

test('ranked reveal records freeze Buddy names and never publish secret ballots', () => {
  const g = game(3),
    { r, action } = g
  g.start()
  for (const id of r.roster)
    action(id, 'submit', { template: r.assign[id], boxes: [fresh('shit happens <b>')] })
  for (let i = 0; i < 3; i++) {
    const c = r.cards[r.cursor],
      voters = r.roster.filter((id) => id !== c.author)
    assert.equal(project(r, voters[0]).card.creatorName, undefined)
    for (const id of voters) {
      action(id, 'vote', { card: c.id, value: 1 - i })
      if (i === 0) action(id, 'buddy', { card: c.id })
    }
    g.tick(3000)
    if (r.phase === 'intermission') g.tick(r.settings.buffer * 1000)
  }
  const rows = project(r, 'p0').history[0].rows
  assert.deepEqual(
    rows.map((c) => c.cardScore),
    [1020, 0, -1000],
  )
  assert.equal(r.deadline, r.updated + 20000)
  assert.deepEqual(
    rows[0].buddyNames,
    r.roster
      .filter((id) => id !== rows[0].author)
      .map((id) => r.players.find((p) => p.id === id).name),
  )
  assert.deepEqual(rows[2].buddyNames, [])
  for (const row of rows) {
    assert.equal(row.votes, undefined)
    assert.equal(row.boxes[0].text, 'shit happens <b>')
  }
})

test('all connected eligible votes clamp the authoritative clock and Buddy stays independent', () => {
  for (const seconds of [15, 8, 4, 3, 2, 1]) {
    const g = game(3, { late: true }),
      { r, action } = g
    g.start()
    for (const id of r.roster) action(id, 'submit', { template: r.assign[id], boxes: [] })
    const c = r.cards[0],
      [first, last] = r.roster.filter((id) => id !== c.author)
    action('spectator', 'join', { name: 'Late guest' })
    assert.throws(() => action('spectator', 'buddy', { card: c.id }))
    g.tick((15 - seconds) * 1000)
    const before = r.deadline
    action(first, 'buddy', { card: c.id })
    assert.equal(r.deadline, before)
    assert.equal(project(r, first).card.voted, false)
    action(first, 'vote', { card: c.id, value: 1 })
    action(last, 'vote', { card: c.id, value: 0 })
    assert.equal(r.deadline, Math.min(before, r.updated + 3000))
    action(last, 'buddy', { card: c.id })
    assert.equal(r.phase, 'voting')
    assert.equal(r.deadline, Math.min(before, r.updated + 3000))
  }
  const g = game(3, { late: true }),
    { r, action } = g
  g.start()
  for (const id of r.roster) action(id, 'submit', { template: r.assign[id], boxes: [] })
  const c = r.cards[0],
    [first, last] = r.roster.filter((id) => id !== c.author)
  action(first, 'vote', { card: c.id, value: 1 })
  action(last, 'leave')
  assert.equal(r.deadline, r.updated + 3000)
  const close = r.deadline
  action(last, 'join')
  action(last, 'buddy', { card: c.id })
  assert.equal(project(r, last).card.voted, false)
  assert.equal(r.deadline, close)
})
