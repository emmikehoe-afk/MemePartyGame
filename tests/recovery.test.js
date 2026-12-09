import test from 'node:test'
import assert from 'node:assert/strict'
import { recoverMembers } from '../scripts/recover-members.js'
import { layoutRecord } from '../web/js/layout-file.js'
test('fresh-project restore rebinds private ownership, votes and rankings and pauses active deadlines', () => {
  const a = '00000000-0000-4000-8000-000000000001',
    b = '00000000-0000-4000-8000-000000000002',
    s = {
      host: a,
      phase: 'voting',
      players: [{ id: a }],
      banned: [],
      roster: [a],
      assign: { [a]: 'pic' },
      photos: [{ owner: a }],
      cards: [{ author: a, votes: { [a]: 1 }, buddies: [a] }],
      history: [{ rows: [{ author: a }], earned: { [a]: 12 }, bonuses: { [a]: 2 } }],
      updated: 100,
      deadline: 1100,
      paused: false,
    }
  recoverMembers(s, { [a]: b }, 10000)
  assert.equal(s.host, b)
  assert.equal(s.photos[0].owner, b)
  assert.equal(s.cards[0].votes[b], 1)
  assert.equal(s.history[0].earned[b], 12)
  assert.equal(s.paused, 10000)
  assert.equal(s.deadline, 11000)
})
test('restored layouts keep only validated rendering properties', () => {
  const box = {
    x: 0,
    y: 0,
    w: 1,
    h: 0.2,
    font: 'Arial',
    align: 'center',
    color: '#abcdef',
    stroke: '#111111',
    size: 0.05,
    outline: 0,
    rotation: 0,
    text: 'draft',
  }
  assert.equal(layoutRecord({ id: 'abc', boxes: [box] }).boxes[0].text, '')
  assert.throws(() => layoutRecord({ id: 'abc', boxes: [{ ...box, w: 'bad' }] }))
})
