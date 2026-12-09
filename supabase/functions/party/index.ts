import { createClient } from 'npm:@supabase/supabase-js@2.49.8'
import { dispatch } from '../_shared/service.js'
const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
  auth: { persistSession: false, autoRefreshToken: false },
})
const bucket = db.storage.from('mpg-photos')
function unwrap<T>(result: { data: T; error: { message: string } | null }): T {
  if (result.error) throw Error(result.error.message)
  return result.data
}
type RoomState = { code: string; [key: string]: unknown }
declare const EdgeRuntime: { waitUntil(task: Promise<unknown>): void }
async function cleanExpiredRoom() {
  const cutoff = new Date(Date.now() - 86400000).toISOString()
  const old = unwrap(
    await db
      .from('mpg_rooms')
      .select('code,version')
      .lt('touched', cutoff)
      .order('touched')
      .limit(1),
  )?.[0]
  if (!old) return
  const objects = unwrap(await bucket.list(old.code, { limit: 100 })) || []
  if (objects.length) unwrap(await bucket.remove(objects.map((o) => old.code + '/' + o.name)))
  if (objects.length < 100)
    unwrap(
      await db
        .from('mpg_rooms')
        .delete()
        .eq('code', old.code)
        .eq('version', old.version)
        .lt('touched', cutoff),
    )
}
const store = {
  async get(code: string) {
    return unwrap(await db.from('mpg_rooms').select('state,version').eq('code', code).maybeSingle())
  },
  async insert(s: RoomState) {
    const inserted = unwrap(await db.rpc('mpg_commit', { s, expected: 0, notify_clients: true }))
    if (inserted)
      EdgeRuntime.waitUntil(
        cleanExpiredRoom().catch(() => console.warn('Expired room cleanup will retry')),
      )
    return inserted
  },
  async commit(s: RoomState, expected: number, notify_clients: boolean) {
    return unwrap(await db.rpc('mpg_commit', { s, expected, notify_clients }))
  },
  async put(room: string, id: string, b: Uint8Array, type: string) {
    unwrap(await bucket.upload(room + '/' + id, b, { contentType: type, upsert: false }))
  },
  async read(room: string, id: string) {
    const blob = unwrap(await bucket.download(room + '/' + id))
    if (!blob) throw Error('Photo unavailable')
    return new Response(blob, {
      headers: { 'content-type': blob.type, 'cache-control': 'private, no-store' },
    })
  },
  async drop(room: string, id: string) {
    unwrap(await bucket.remove([room + '/' + id]))
  },
}
const cors = {
  'access-control-allow-origin': '*',
  'access-control-allow-methods': 'GET,POST,OPTIONS',
  'access-control-allow-headers': 'authorization,apikey,content-type',
}
Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: cors })
  try {
    const token = req.headers.get('authorization')?.replace(/^Bearer /, '')
    if (!token) return Response.json({ error: 'Sign in first' }, { status: 401, headers: cors })
    const { data, error } = await db.auth.getUser(token)
    if (error || !data.user)
      return Response.json({ error: 'Session expired' }, { status: 401, headers: cors })
    const response = await dispatch(req, data.user.id, store)
    const headers = new Headers(response.headers)
    for (const [k, v] of Object.entries(cors)) headers.set(k, v)
    headers.set('cache-control', 'no-store')
    headers.set('x-content-type-options', 'nosniff')
    return new Response(response.body, { status: response.status, headers })
  } catch (e) {
    return Response.json(
      { error: e instanceof Error ? e.message : 'Request failed' },
      { status: 400, headers: cors },
    )
  }
})
