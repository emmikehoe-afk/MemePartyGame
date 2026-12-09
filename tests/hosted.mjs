import assert from 'node:assert/strict'
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright')
const url = process.env.TEST_URL
if (!url || new URL(url).protocol !== 'https:') throw Error('Set TEST_URL to the deployed game.')
const browser = await chromium.launch()
try {
  const page = await browser.newPage()
  await page.goto(url)
  await page.locator('#create').waitFor()
  const result = await page.evaluate(async () => {
    const { cloud } = await import('./config.js')
    if (!cloud.url) throw Error('Expected a cloud deployment')
    const api = cloud.url + '/functions/v1/party'
    async function player() {
      const sdk = window.supabase.createClient(cloud.url, cloud.publishableKey, {
        auth: { persistSession: false, autoRefreshToken: false, storageKey: crypto.randomUUID() },
      })
      const { data, error } = await sdk.auth.signInAnonymously()
      if (error) throw error
      const headers = {
        apikey: cloud.publishableKey,
        authorization: 'Bearer ' + data.session.access_token,
      }
      async function action(a, file) {
        const h = { ...headers }
        let body
        if (file) {
          body = new FormData()
          body.set('file', file, 'fixture.gif')
          body.set('action', JSON.stringify(a))
        } else {
          h['content-type'] = 'application/json'
          body = JSON.stringify(a)
        }
        const r = await fetch(api, { method: 'POST', headers: h, body })
        const value = await r.json()
        if (!r.ok) throw Error(value.error || 'Action failed')
        return value
      }
      return { sdk, headers, action }
    }
    const host = await player(),
      guest = await player()
    let room = await host.action({ op: 'create', name: 'Verification host' })
    const code = room.code
    let channel, shared
    try {
      let changed
      const signal = new Promise((resolve) => {
        changed = resolve
      })
      channel = host.sdk.channel('verify-' + code).on(
        'postgres_changes',
        {
          event: 'UPDATE',
          schema: 'public',
          table: 'mpg_signals',
          filter: 'code=eq.' + code,
        },
        () => changed(true),
      )
      await new Promise((resolve, reject) => {
        const timer = setTimeout(() => reject(Error('Realtime subscribe timed out')), 15000)
        channel.subscribe((status) => {
          if (status === 'SUBSCRIBED') {
            clearTimeout(timer)
            resolve()
          }
          if (status === 'CHANNEL_ERROR') {
            clearTimeout(timer)
            reject(Error(status))
          }
        })
      })
      const bytes = Uint8Array.from(
        atob('R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7'),
        (c) => c.charCodeAt(0),
      )
      room = await host.action(
        { op: 'photo', code, stamp: room.stamp, photo: { name: 'Test pixel', pack: 'verify' } },
        new Blob([bytes], { type: 'image/gif' }),
      )
      shared = room.photos.at(-1).id
      const media = api + '?room=' + code + '&media=' + shared
      async function read(user) {
        return fetch(media, { headers: user.headers })
      }
      const outsiderDenied = !(await read(guest)).ok
      const direct = await guest.sdk.storage.from('mpg-photos').download(code + '/' + shared)
      const joined = await guest.action({ op: 'join', code, name: 'Verification guest' })
      const authorized = await read(guest)
      const exact = authorized.ok && (await authorized.arrayBuffer()).byteLength === bytes.length
      await guest.action({ op: 'leave', code, stamp: joined.stamp })
      const revoked = !(await read(guest)).ok
      const notified = await Promise.race([
        signal,
        new Promise((resolve) => setTimeout(() => resolve(false), 8000)),
      ])
      room = await host.action({ op: 'removePhoto', code, stamp: room.stamp, target: shared })
      const removed = !(await read(host)).ok
      shared = undefined
      return { outsiderDenied, directDenied: !!direct.error, exact, revoked, notified, removed }
    } finally {
      if (shared)
        await host
          .action({ op: 'removePhoto', code, stamp: room.stamp, target: shared })
          .catch(() => {})
      if (channel) await host.sdk.removeChannel(channel)
      await host.action({ op: 'leave', code, stamp: room.stamp }).catch(() => {})
    }
  })
  for (const [name, passed] of Object.entries(result)) assert.equal(passed, true, name)
  console.log(
    'Hosted Realtime notification, authorized private image read, nonmember denial, direct bucket denial, leave revocation and removal passed.',
  )
} finally {
  await browser.close()
}
