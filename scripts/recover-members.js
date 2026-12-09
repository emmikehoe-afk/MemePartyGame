// Operates only on backup records in memory before an explicitly requested fresh-project restore.
export function recoverMembers(state, map, now = Date.now()) {
  const uuid = /^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i
  if (
    !map ||
    Array.isArray(map) ||
    typeof map !== 'object' ||
    Object.entries(map).some(([a, b]) => !uuid.test(a) || !uuid.test(b)) ||
    new Set(Object.values(map)).size !== Object.values(map).length
  )
    throw Error('Use a one-to-one map of old to new anonymous user UUIDs')
  const id = (k) => map[k] ?? k,
    keys = (obj) => Object.fromEntries(Object.entries(obj).map(([k, v]) => [id(k), v]))
  const members = state.players.map((p) => id(p.id))
  if (new Set(members).size !== members.length)
    throw Error('Two players would share a restored identity')
  state.host = id(state.host)
  state.players.forEach((p) => {
    p.id = id(p.id)
    p.seen = 0
  })
  state.banned = state.banned.map(id)
  state.roster = state.roster.map(id)
  state.assign = keys(state.assign)
  if (state.previous) state.previous = keys(state.previous)
  if (state.shuffles) state.shuffles = keys(state.shuffles)
  for (const f of state.photos) f.owner = id(f.owner)
  for (const c of state.cards) {
    c.author = id(c.author)
    c.votes = keys(c.votes)
    c.buddies = c.buddies.map(id)
  }
  for (const h of state.history) {
    h.bonuses = keys(h.bonuses)
    h.earned = keys(h.earned)
    h.rows.forEach((c) => (c.author = id(c.author)))
  }
  const remaining = state.deadline
    ? Math.max(1000, state.deadline - (state.paused || state.updated))
    : 0
  state.updated = now
  state.paused = ['caption', 'voting', 'intermission', 'results', 'countdown'].includes(state.phase)
    ? now
    : false
  state.deadline = remaining ? now + remaining : 0
  return state
}
