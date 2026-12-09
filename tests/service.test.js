import test from 'node:test'
import assert from 'node:assert/strict'
import { dispatch, imageType } from '../supabase/functions/_shared/service.js'
function database() {
  const rooms = new Map(),
    media = new Map()
  return {
    rooms,
    media,
    get: (c) => structuredClone(rooms.get(c)),
    insert(r) {
      rooms.set(r.code, { state: r, version: 1 })
      return true
    },
    commit(r, v) {
      if (rooms.get(r.code).version !== v) return false
      rooms.set(r.code, { state: r, version: v + 1 })
      return true
    },
    put: (r, id, b, t) => media.set(r + id, { b, t }),
    read: (r, id) => new Response(media.get(r + id).b),
    drop: (r, id) => media.delete(r + id),
  }
}
const req = (id, db, action) =>
  dispatch(
    new Request('http://localhost/api', { method: 'POST', body: JSON.stringify(action) }),
    id,
    db,
  ).then((r) => r.json())
test('simultaneous independent join commands persist through CAS retries', async () => {
  const db = database(),
    r = await req('host', db, { op: 'create' })
  await req('host', db, {
    op: 'settings',
    code: r.code,
    stamp: r.stamp,
    settings: { capacity: 30 },
  })
  await Promise.all(
    Array.from({ length: 24 }, (_, i) => req(String(i), db, { op: 'join', code: r.code })),
  )
  assert.equal(db.get(r.code).state.players.length, 25)
})
test('private photo byte access requires a current room membership', async () => {
  const db = database(),
    r = await req('host', db, { op: 'create' }),
    form = new FormData()
  form.set(
    'action',
    JSON.stringify({
      op: 'photo',
      code: r.code,
      stamp: r.stamp,
      photo: { name: 'Private', width: 1, height: 1, pack: 'friends' },
    }),
  )
  const bytes = Uint8Array.from(
    Buffer.from('R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7', 'base64'),
  )
  form.set('file', new Blob([bytes], { type: 'image/gif' }), 'pixel.gif')
  const uploaded = await (
      await dispatch(
        new Request('http://localhost/api', { method: 'POST', body: form }),
        'host',
        db,
      )
    ).json(),
    id = uploaded.photos[0].id,
    url = 'http://localhost/api?room=' + r.code + '&media=' + id
  await assert.rejects(() => dispatch(new Request(url), 'stranger', db))
  await req('friend', db, { op: 'join', code: r.code })
  assert.deepEqual(
    new Uint8Array(await (await dispatch(new Request(url), 'friend', db)).arrayBuffer()),
    bytes,
  )
  await req('friend', db, { op: 'leave', code: r.code })
  await assert.rejects(() => dispatch(new Request(url), 'friend', db))
  await req('host', db, { op: 'removePhoto', code: r.code, stamp: r.stamp, target: id })
  await assert.rejects(() => dispatch(new Request(url), 'host', db))
  assert.equal(db.media.size, 0)
  assert.throws(() => imageType(new TextEncoder().encode('<svg/>')))
})
