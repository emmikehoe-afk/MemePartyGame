import { layoutRecord } from './layout-file.js'
import { uid, download } from './common.js'
const db = new Promise((resolve, reject) => {
  const r = indexedDB.open('mpg-studio', 1)
  r.onupgradeneeded = () => {
    for (const name of ['photos', 'packs', 'layouts'])
      r.result.createObjectStore(name, { keyPath: 'id' })
  }
  r.onsuccess = () => resolve(r.result)
  r.onerror = () => reject(r.error)
})
async function tx(store, op, ...args) {
  const t = (await db).transaction(
      store,
      ['get', 'getAll'].includes(op) ? 'readonly' : 'readwrite',
    ),
    r = t.objectStore(store)[op](...args)
  return new Promise((ok, no) => {
    t.oncomplete = () => ok(r.result)
    t.onerror = (e) => no(e.target.error || t.error || Error('Browser storage write failed'))
    t.onabort = () => no(t.error || Error('Storage interrupted'))
  })
}
async function encodePhoto(row) {
  const out = { ...row }
  for (const key of ['original', 'game', 'thumb']) {
    const b = row[key]
    out[key] = { bytes: await b.arrayBuffer(), type: b.type, name: b.name }
  }
  return out
}
function decodePhoto(row) {
  if (!row) return row
  const out = { ...row }
  for (const key of ['original', 'game', 'thumb']) {
    const v = row[key]
    if (v instanceof Blob) continue
    out[key] = v.name
      ? new File([v.bytes], v.name, { type: v.type })
      : new Blob([v.bytes], { type: v.type })
  }
  return out
}
export async function all(s) {
  const rows = await tx(s, 'getAll')
  return s === 'photos' ? rows.map(decodePhoto) : rows
}
export async function get(s, id) {
  const row = await tx(s, 'get', id)
  return s === 'photos' ? decodePhoto(row) : row
}
export async function put(s, v) {
  return tx(s, 'put', s === 'photos' ? await encodePhoto(v) : v)
}
export const del = (s, id) => tx(s, 'delete', id)
export async function detect(file) {
  const b = new Uint8Array(await file.slice(0, 64).arrayBuffer()),
    s = String.fromCharCode(...b)
  if (s.startsWith('GIF87a') || s.startsWith('GIF89a')) return 'image/gif'
  if (s.startsWith('\x89PNG\r\n\x1a\n')) return 'image/png'
  if (b[0] === 255 && b[1] === 216 && b[2] === 255) return 'image/jpeg'
  if (s.startsWith('RIFF') && s.slice(8, 12) === 'WEBP') return 'image/webp'
  if (s.slice(4, 8) === 'ftyp' && /heic|heix|hevc|hevx|mif1|msf1/.test(s.slice(8)))
    return 'image/heif'
  throw Error('Unsupported file: ' + (file.name || 'image'))
}
export async function decoded(blob) {
  const im = new Image(),
    url = URL.createObjectURL(blob)
  im.src = url
  try {
    await im.decode()
    return im
  } catch (e) {
    URL.revokeObjectURL(url)
    throw Error('The image could not be decoded')
  }
}
const canvasBlob = (c, type = 'image/webp', q = 0.87) =>
  new Promise((ok, no) =>
    c.toBlob((b) => (b ? ok(b) : no(Error('Image encoding failed'))), type, q),
  )
export async function transform(blob, { turn = 0, crop = 1, cx = 0.5, cy = 0.5 } = {}) {
  const type = await detect(blob),
    im = await decoded(new Blob([blob], { type })).catch((error) => {
      if (type === 'image/heif')
        throw Error(
          'This browser cannot decode this HEIC/HEIF photo. Export it as JPEG from Apple Photos.',
        )
      throw error
    })
  try {
    const sw = Math.max(1, Math.round(im.width * crop)),
      sh = Math.max(1, Math.round(im.height * crop))
    const sx = Math.round((im.width - sw) * cx),
      sy = Math.round((im.height - sh) * cy),
      scale = Math.min(1, 1600 / Math.max(sw, sh))
    const odd = turn % 2 !== 0,
      c = document.createElement('canvas')
    c.width = Math.max(1, Math.round((odd ? sh : sw) * scale))
    c.height = Math.max(1, Math.round((odd ? sw : sh) * scale))
    const ctx = c.getContext('2d')
    ctx.translate(c.width / 2, c.height / 2)
    ctx.rotate((turn * Math.PI) / 2)
    ctx.drawImage(im, sx, sy, sw, sh, (-sw * scale) / 2, (-sh * scale) / 2, sw * scale, sh * scale)
    const thumb = document.createElement('canvas')
    thumb.width = 200
    thumb.height = Math.max(1, Math.round((200 * c.height) / c.width))
    if (thumb.height > 400) {
      thumb.width = Math.max(1, Math.round((400 * c.width) / c.height))
      thumb.height = 400
    }
    thumb.getContext('2d').drawImage(c, 0, 0, thumb.width, thumb.height)
    const animatedEdit = type === 'image/gif' && (turn || crop !== 1)
    const animation = animatedEdit
      ? await (await import('./gif.js')).encodeGif(blob, { turn, crop, cx, cy })
      : blob
    const gifWidth = animatedEdit
      ? Math.max(1, Math.round((odd ? sh : sw) * Math.min(1, 960 / Math.max(sw, sh))))
      : im.width
    const gifHeight = animatedEdit
      ? Math.max(1, Math.round((odd ? sw : sh) * Math.min(1, 960 / Math.max(sw, sh))))
      : im.height
    return {
      game: type === 'image/gif' ? animation : await canvasBlob(c),
      thumb: await canvasBlob(thumb),
      width: type === 'image/gif' ? gifWidth : c.width,
      height: type === 'image/gif' ? gifHeight : c.height,
      kind: type === 'image/gif' ? 'gif' : 'image',
    }
  } finally {
    URL.revokeObjectURL(im.src)
  }
}
export async function preparePhoto(file) {
  if (!file.size || file.size > 64 * 1024 * 1024) throw Error('Choose an image under 64 MiB')
  return {
    id: uid(),
    name: file.name?.replace(/\.[^.]+$/, '') || 'Photo',
    favorite: false,
    original: file,
    created: Date.now(),
    ...(await transform(file)),
  }
}
export async function exportLibrary(pack) {
  const z = new JSZip(),
    manifest = {
      version: 1,
      photos: [],
      layouts: await all('layouts'),
      packs: (await all('packs')).filter((p) => !pack || p.id === pack),
    }
  for (const p of (await all('photos')).filter((p) => !pack || p.pack === pack)) {
    const { original, game, thumb, ...meta } = p
    manifest.photos.push(meta)
    for (const [k, b] of Object.entries({ original, game, thumb }))
      z.file('photos/' + p.id + '/' + k, await b.arrayBuffer())
  }
  z.file('library.json', JSON.stringify(manifest, null, 2))
  download(await z.generateAsync({ type: 'blob' }), (pack || 'caption-club-library') + '.zip')
}
export async function restoreLibrary(file) {
  const z = await JSZip.loadAsync(file, { checkCRC32: true }),
    m = JSON.parse(await z.file('library.json').async('string'))
  if (m.version !== 1 || !Array.isArray(m.photos)) throw Error('Unsupported library backup')
  m.layouts = m.layouts.map(layoutRecord)
  if (
    !Array.isArray(m.packs) ||
    m.packs.some((p) => typeof p.id !== 'string' || typeof p.name !== 'string')
  )
    throw Error('Invalid pack metadata')
  const prepared = []
  for (const p of m.photos) {
    if (typeof p.name !== 'string' || typeof p.pack !== 'string' || !/^[a-f0-9]{32}$/.test(p.id))
      throw Error('Invalid photo ID')
    const row = { ...p }
    for (const k of ['original', 'game', 'thumb']) {
      const f = z.file('photos/' + p.id + '/' + k)
      if (!f) throw Error('Incomplete photo backup')
      const raw = await f.async('blob')
      row[k] = new Blob([raw], { type: await detect(raw) })
    }
    const im = await decoded(row.game)
    row.width = im.width
    row.height = im.height
    URL.revokeObjectURL(im.src)
    prepared.push(await encodePhoto(row))
  }
  const database = await db,
    t = database.transaction(['photos', 'packs', 'layouts'], 'readwrite')
  for (const [store, rows] of Object.entries({
    photos: prepared,
    packs: m.packs,
    layouts: m.layouts,
  }))
    for (const row of rows) {
      const s = t.objectStore(store),
        r = s.get(row.id)
      r.onsuccess = () => {
        if (!r.result) s.put(row)
      }
    }
  await new Promise((ok, no) => {
    t.oncomplete = ok
    t.onabort = () => no(t.error)
  })
}
