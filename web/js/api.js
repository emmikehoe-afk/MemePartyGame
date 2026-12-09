import { cloud } from '../config.js'
import { uid } from './common.js'
const hosted = !!cloud.url
let sdk, session, channel
async function headers() {
  if (hosted) {
    sdk ??= window.supabase.createClient(cloud.url, cloud.publishableKey)
    let { data, error } = await sdk.auth.getSession()
    if (error) throw error
    if (!data.session) {
      session ??= sdk.auth.signInAnonymously().finally(() => (session = null))
      ;({ data, error } = await session)
      if (error) throw error
    }
    return { authorization: 'Bearer ' + data.session.access_token, apikey: cloud.publishableKey }
  }
  let token = localStorage.getItem('mpg-device')
  if (!token) {
    token = uid() + uid()
    localStorage.setItem('mpg-device', token)
  }
  return { authorization: 'Bearer ' + token }
}
const endpoint = () =>
  hosted
    ? cloud.url.replace(/\/$/, '') + '/functions/v1/party'
    : new URL('api', document.baseURI).href
async function response(r) {
  if (!r.ok) {
    let e
    try {
      e = await r.json()
    } catch {}
    throw Error(
      e?.error ||
        e?.message ||
        (r.status === 404
          ? 'Game service is unavailable. Start the local server or configure Supabase.'
          : 'The game service could not complete this request.'),
    )
  }
  return r
}
export async function call(action, file) {
  const h = await headers()
  let body
  if (file) {
    body = new FormData()
    body.set('action', JSON.stringify(action))
    body.set('file', file, 'share')
  } else {
    h['content-type'] = 'application/json'
    body = JSON.stringify(action)
  }
  return (await response(await fetch(endpoint(), { method: 'POST', headers: h, body }))).json()
}
let photos = new Map()
export function forgetPhotos() {
  for (const p of photos.values()) p.then(URL.revokeObjectURL).catch(() => {})
  photos.clear()
}
export async function mediaURL(t, code) {
  if (!t) throw Error('Photo removed')
  if (!t.private) return t.url
  const key = code + '/' + t.id
  if (!photos.has(key))
    photos.set(
      key,
      (async () => {
        const u = new URL(endpoint())
        u.searchParams.set('room', code)
        u.searchParams.set('media', t.id)
        return URL.createObjectURL(
          await (await response(await fetch(u, { headers: await headers() }))).blob(),
        )
      })().catch((e) => {
        photos.delete(key)
        throw e
      }),
    )
  return photos.get(key)
}
export function watch(code, refresh) {
  if (channel) {
    sdk.removeChannel(channel)
    channel = null
  }
  if (code && sdk)
    channel = sdk
      .channel('room-' + code)
      .on(
        'postgres_changes',
        { event: 'UPDATE', schema: 'public', table: 'mpg_signals', filter: 'code=eq.' + code },
        refresh,
      )
      .subscribe()
}
let catalogPromise
export function catalog() {
  return (catalogPromise ??= (async () => {
    let cached
    try {
      cached = JSON.parse(localStorage.getItem('mpg-catalog'))
    } catch {}
    if (cached && Date.now() - cached.time < 86400000) return cached.list
    const seed = await (await fetch('./data/catalog.json')).json()
    const feeds = await Promise.allSettled(
      ['gif,image', 'gif'].map(async (type) => {
        const r = await fetch('https://api.imgflip.com/get_memes?type=' + type, {
          signal: AbortSignal.timeout(4500),
        })
        const d = await r.json()
        if (!d.success || !d.data?.memes?.length) throw Error()
        return d.data.memes
      }),
    )
    const valid = feeds.flatMap((f) => (f.status === 'fulfilled' ? f.value : []))
    const list = [
      ...new Map(
        [
          ...(valid.length && feeds.every((f) => f.status === 'fulfilled')
            ? []
            : cached?.list || seed),
          ...valid,
        ].map((t) => [t.id, t]),
      ).values(),
    ]
    if (valid.length)
      try {
        localStorage.setItem('mpg-catalog', JSON.stringify({ time: Date.now(), list }))
      } catch {}
    return list
  })().catch((e) => {
    catalogPromise = null
    throw e
  }))
}
