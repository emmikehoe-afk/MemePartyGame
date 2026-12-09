// Configure this administrative task for periodic use if the deployment is idle for long stretches.
const base = process.env.SUPABASE_URL,
  key = process.env.SUPABASE_SERVICE_ROLE_KEY
if (!base || !key || new URL(base).protocol !== 'https:')
  throw Error('Provide the private Supabase admin environment')
const headers = {
  apikey: key,
  authorization: 'Bearer ' + key,
  'content-type': 'application/json',
  prefer: 'return=representation',
}
async function api(path, method = 'GET', body) {
  const r = await fetch(new URL(path, base), {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined,
  })
  if (!r.ok) throw Error('Cleanup failed: ' + r.status)
  return r
}
const cutoff = new Date(Date.now() - 86400000).toISOString()
let total = 0
for (;;) {
  const expired = await (
    await api('/rest/v1/mpg_rooms?select=code,version&touched=lt.' + cutoff + '&limit=50')
  ).json()
  if (!expired.length) break
  for (const r of expired) {
    // Expired rooms are inaccessible through the service. Remove through Storage's API first so retries can finish.
    for (;;) {
      const objects = await (
        await api('/storage/v1/object/list/mpg-photos', 'POST', {
          prefix: r.code + '/',
          limit: 100,
          offset: 0,
        })
      ).json()
      if (!objects.length) break
      await api('/storage/v1/object/mpg-photos', 'DELETE', {
        prefixes: objects.map((o) => r.code + '/' + o.name),
      })
    }
    await api(
      '/rest/v1/mpg_rooms?code=eq.' + r.code + '&version=eq.' + r.version + '&touched=lt.' + cutoff,
      'DELETE',
    )
    total++
  }
}
console.log(total + ' expired rooms cleaned')
