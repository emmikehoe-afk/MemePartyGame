import { imageInfo } from './image.js'
import { create, act, project, stamp } from './game.js'
import { need, uuid } from './rules.js'
const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
const code = () =>
  Array.from(crypto.getRandomValues(new Uint8Array(6)), (n) => alphabet[n % 32]).join('')
export const imageType = (bytes) => imageInfo(bytes).type
const recent = (r) => Date.now() - r.updated < 86400000
function member(r, id) {
  return r.players.some((p) => p.id === id && !p.gone) && !r.banned.includes(id)
}
function signature(r) {
  return [
    stamp(r),
    r.host,
    r.paused,
    r.deadline,
    r.cards.length,
    r.cards[r.cursor] && Object.keys(r.cards[r.cursor].votes).length,
  ].join('|')
}
export async function dispatch(req, id, store) {
  const url = new URL(req.url),
    media = url.searchParams.get('media')
  if (req.method === 'GET' && media) {
    const room = await store.get(url.searchParams.get('room'))
    need(room && recent(room.state) && member(room.state, id), 'Room membership required')
    need(
      room.state.photos.some((x) => x.id === media),
      'Photo was removed',
    )
    return store.read(room.state.code, media)
  }
  need(req.method === 'POST', 'Use POST')
  let a, bytes, type, asset
  if (req.headers.get('content-type')?.includes('multipart/form-data')) {
    const form = await req.formData(),
      file = form.get('file')
    need(file?.size > 0 && file.size <= 10 * 1024 * 1024, 'Shared copies must fit within 10 MiB')
    bytes = new Uint8Array(await file.arrayBuffer())
    const info = imageInfo(bytes)
    type = info.type
    asset = uuid()
    a = { ...JSON.parse(form.get('action')), op: 'photo' }
    a.photo = {
      ...a.photo,
      id: asset,
      width: info.width,
      height: info.height,
      kind: type === 'image/gif' ? 'gif' : 'image',
    }
  } else {
    a = await req.json()
    need(a.op !== 'photo', 'Upload image bytes first')
  }
  if (a.op === 'create') {
    for (let i = 0; i < 5; i++) {
      const t = Date.now(),
        r = create(code(), id, a, t)
      if (await store.insert(r)) return Response.json(project(r, id, t))
    }
    throw new Error('Please try creating a room again')
  }
  need(/^[A-Z2-9]{6}$/.test(a.code), 'Enter a six-character room code')
  let uploaded = false,
    committed = false
  try {
    for (let attempt = 0; attempt < 16; attempt++) {
      const row = await store.get(a.code)
      need(row && recent(row.state), 'Room not found or expired')
      const r = row.state,
        old = signature(r),
        t = Date.now()
      if (a.op === 'view') {
        need(member(r, id), 'Room membership required')
        return Response.json(project(r, id, t))
      }
      act(r, id, a, t)
      if (bytes && !uploaded) {
        await store.put(r.code, asset, bytes, type)
        uploaded = true
      }
      const notify = a.op === 'sync' ? old !== signature(r) : true
      if (await store.commit(r, row.version, notify)) {
        committed = true
        if (a.op === 'removePhoto') await store.drop(r.code, a.target)
        return Response.json(a.op === 'leave' ? { left: true } : project(r, id, t))
      }
      await new Promise((resolve) => setTimeout(resolve, Math.random() * 25))
    }
    throw new Error('Room is busy. Please retry.')
  } finally {
    if (uploaded && !committed) await store.drop(a.code, asset)
  }
}
