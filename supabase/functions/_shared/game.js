import {
  need,
  uuid,
  settings,
  defaults,
  topics,
  clean,
  template,
  boxes,
  draw,
  score,
} from './rules.js'
import { imageInfo } from './image.js'
function portrait(value) {
  if (!value) return ''
  need(
    typeof value === 'string' &&
      value.length <= 18000 &&
      /^data:image\/jpeg;base64,[A-Za-z0-9+/]+=*$/.test(value),
    'Choose a small profile photo',
  )
  const bytes = Uint8Array.from(atob(value.slice(23)), (c) => c.charCodeAt(0))
  const info = imageInfo(bytes)
  need(
    info.type === 'image/jpeg' && info.width === 96 && info.height === 96,
    'Choose a cropped profile photo',
  )
  return value
}
const STALE = 55000
const present = (p, t) => !p.gone && t - p.seen < STALE
const active = (r, t) => r.players.filter((p) => present(p, t))
const get = (r, id) => r.players.find((p) => p.id === id)
const pick = (a) => a[Math.floor(Math.random() * a.length)]
const host = (r, id) => need(r.host === id, 'Only the host can do that')
const phase = (r, p) => need(r.phase === p, 'This phase has ended')
export const stamp = (r) => [r.match, r.round, r.phase, r.cursor].join('/')
function player(id, a, t, family) {
  return {
    id,
    name: clean(a.name, 24, family) || 'Guest',
    avatar: Math.max(0, Math.min(7, Number(a.avatar) || 0)) | 0,
    portrait: portrait(a.portrait),
    seen: t,
    ready: false,
    score: 0,
    gone: false,
  }
}
export function create(code, id, a, t) {
  return {
    code,
    match: uuid(),
    host: id,
    players: [player(id, a, t, true)],
    banned: [],
    phase: 'lobby',
    deadline: 0,
    paused: false,
    settings: settings(),
    round: 0,
    cursor: 0,
    pool: [],
    photos: [],
    used: [],
    history: [],
    roster: [],
    assign: {},
    cards: [],
    topic: '',
    updated: t,
  }
}
const spare = {
  id: 'club-spare',
  name: 'Club cat',
  width: 600,
  height: 445,
  box_count: 2,
  url: './art/cover.svg',
  kind: 'image',
}
function fallback(r, bad, ids) {
  if (!r.pool.some((t) => t.id === spare.id)) r.pool.push(spare)
  for (const id of ids) if (r.assign[id] === bad) r.assign[id] = spare.id
}
function sourcePool(r) {
  const s = r.settings
  const remote = r.pool.filter(
    (t) =>
      t.id !== spare.id &&
      s.source !== 'custom' &&
      (s.source !== 'images' || t.kind === 'image') &&
      (s.source !== 'gifs' || t.kind === 'gif'),
  )
  const local = ['all', 'custom'].includes(s.source)
    ? r.photos.filter((t) => s.packs.includes(t.pack) && (t.packShared ?? t.owner === r.host))
    : []
  return [...remote, ...local]
}
function startRound(r, t) {
  const pool = sourcePool(r)
  need(pool.length, 'Select a pack with shared photos or another source')
  r.roster = active(r, t).map((p) => p.id)
  need(r.roster.length >= 2, 'At least two connected players are needed')
  r.round++
  r.shuffles = {}
  r.previous = {}
  r.cards = []
  r.assign = {}
  r.cursor = 0
  r.phase = 'countdown'
  r.deadline = t + 3000
  const custom = r.settings.topics.split(/[\n|]/).filter(Boolean)
  r.topic = r.settings.mode === 'topics' ? pick(custom.length ? custom : topics) : ''
  function next() {
    r.rollGif = Math.random() * 100 < r.settings.gif
    return draw(r, pool).id
  }
  const same =
    r.settings.mode === 'same' && (pool.find((x) => x.id === r.settings.fixed)?.id || next())
  for (const id of r.roster) r.assign[id] = same || next()
}
function finishRound(r, t) {
  const { rows, bonuses } = score(r.cards, r.roster.length, r.settings.mode === 'relaxed')
  const earned = {}
  for (const id of r.roster) {
    const p = get(r, id)
    earned[id] = (rows.find((c) => c.author === id)?.cardScore || 0) + (bonuses[id] || 0)
    if (p) p.score += earned[id]
  }
  for (const row of rows) {
    const card = r.cards.find((c) => c.id === row.id)
    row.creatorName = get(r, row.author)?.name || 'Former player'
    row.buddyNames = card.buddies.map((id) => get(r, id)?.name || 'Former player')
  }
  rows.sort((a, b) => b.cardScore - a.cardScore || a.id.localeCompare(b.id))
  r.history.push({ round: r.round, rows, bonuses, earned, topic: r.topic })
  r.phase = 'results'
  r.deadline = t + r.settings.results * 1000
}
function following(r, t) {
  if (
    (r.settings.mode !== 'relaxed' && r.round >= r.settings.rounds) ||
    active(r, t).length < 2 ||
    !sourcePool(r).length
  ) {
    r.phase = 'final'
    r.deadline = 0
  } else startRound(r, t)
}
function advance(r, t) {
  if (r.phase === 'countdown') {
    r.phase = 'caption'
    r.deadline = r.settings.caption ? t + r.settings.caption * 1000 : 0
  } else if (r.phase === 'caption') {
    if (!r.cards.length) return finishRound(r, t)
    for (let i = r.cards.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1))
      ;[r.cards[i], r.cards[j]] = [r.cards[j], r.cards[i]]
    }
    r.phase = 'voting'
    r.deadline = t + r.settings.voting * 1000
  } else if (r.phase === 'voting') {
    if (++r.cursor >= r.cards.length) finishRound(r, t)
    else if (r.settings.buffer) {
      r.phase = 'intermission'
      r.deadline = t + r.settings.buffer * 1000
    } else r.deadline = t + r.settings.voting * 1000
  } else if (r.phase === 'intermission') {
    r.phase = 'voting'
    r.deadline = t + r.settings.voting * 1000
  } else if (r.phase === 'results') following(r, t)
}
function elect(r, t) {
  if (!get(r, r.host) || !present(get(r, r.host), t)) {
    const next = active(r, t)[0]
    if (next) r.host = next.id
  }
}
function early(r, t) {
  if (r.paused) return
  const ids = active(r, t)
    .map((p) => p.id)
    .filter((id) => r.roster.includes(id))
  if (
    r.phase === 'caption' &&
    r.settings.early &&
    ids.length &&
    ids.every((id) => r.cards.some((c) => c.author === id))
  ) {
    advance(r, t)
  } else if (r.phase === 'voting' && r.settings.mode !== 'relaxed') {
    const card = r.cards[r.cursor]
    const voters = ids.filter((id) => id !== card.author)
    if (voters.length && voters.every((id) => Object.hasOwn(card.votes, id)))
      r.deadline = Math.min(r.deadline, t + 3000)
  }
}
export function act(r, id, a, t = Date.now()) {
  const op = a.op
  let p = get(r, id)
  if (op === 'join') {
    need(!r.banned.includes(id), 'You have been removed from this room')
    if (!p || p.gone) {
      need(r.phase === 'lobby' || r.settings.late, 'This match has already started')
      need(r.players.filter((p) => !p.gone).length < r.settings.capacity, 'Room is full')
      if (!p) {
        p = player(id, a, t, r.settings.family)
        r.players.push(p)
      } else p.gone = false
    }
  }
  need(p && !p.gone && !r.banned.includes(id), 'Room membership required')
  elect(r, t)
  p.seen = t
  elect(r, t)
  if (r.phase === 'results' && !r.deadline) r.deadline = (r.paused || t) + r.settings.results * 1000
  if (!r.paused && r.deadline && t >= r.deadline) advance(r, t)
  if (!['join', 'sync', 'leave', 'profile'].includes(op) && a.stamp !== stamp(r))
    throw new Error('Room changed. Try again.')
  if (r.paused)
    need(
      ['pause', 'sync', 'join', 'leave', 'end', 'removePhoto', 'kick', 'profile'].includes(op),
      'Game is paused',
    )
  if (op === 'join' || op === 'sync') early(r, t)
  else if (op === 'leave') {
    p.gone = true
    elect(r, t)
    early(r, t)
  } else if (op === 'profile') {
    const identity = player(id, a, t, r.settings.family)
    Object.assign(p, { name: identity.name, avatar: identity.avatar, portrait: identity.portrait })
  } else if (op === 'ready') {
    phase(r, 'lobby')
    p.ready = !p.ready
  } else if (op === 'settings') {
    host(r, id)
    phase(r, 'lobby')
    const s = settings(a.settings)
    need(s.capacity >= r.players.filter((x) => !x.gone).length, 'Capacity is below room size')
    r.settings = s
  } else if (op === 'kick') {
    host(r, id)
    need(a.target !== id && get(r, a.target), 'Choose another player')
    get(r, a.target).gone = true
    r.banned.push(a.target)
    elect(r, t)
    early(r, t)
  } else if (op === 'photo') {
    need(
      (r.phase === 'lobby' && (r.host === id || r.settings.uploads)) ||
        (r.phase === 'caption' &&
          r.settings.uploads &&
          r.settings.replace &&
          r.settings.mode !== 'same' &&
          r.roster.includes(id)),
      'Photo sharing is disabled',
    )
    need(!r.photos.some((x) => x.id === a.photo.id), 'Duplicate photo')
    r.photos.push({
      ...template(a.photo, true),
      owner: id,
      packShared: r.phase === 'lobby' && r.host === id,
    })
  } else if (op === 'removePhoto') {
    const f = r.photos.find((x) => x.id === a.target)
    need(f && (f.owner === id || id === r.host), 'Photo owner or host required')
    r.photos = r.photos.filter((x) => x !== f)
    if (r.phase === 'caption' || r.phase === 'countdown') fallback(r, a.target, r.roster)
  } else if (op === 'fallback') {
    phase(r, 'caption')
    need(
      r.roster.includes(id) && !r.cards.some((c) => c.author === id),
      'Your submission is locked',
    )
    if (r.settings.mode === 'same') {
      host(r, id)
      need(!r.cards.length, 'A shared meme has already been submitted')
    }
    fallback(r, r.assign[id], r.settings.mode === 'same' ? r.roster : [id])
  } else if (op === 'start') {
    host(r, id)
    phase(r, 'lobby')
    need(
      !r.settings.ready || active(r, t).every((x) => x.ready),
      'Waiting for players to get ready',
    )
    need(Array.isArray(a.pool) && a.pool.length <= 1000, 'Invalid template pool')
    r.pool = [
      ...new Map(
        a.pool.map((t) => {
          const x = template(t)
          return [x.id, x]
        }),
      ).values(),
    ]
    r.settings = settings(r.settings)
    startRound(r, t)
  } else if (op === 'shuffle' || op === 'previous') {
    phase(r, 'caption')
    need(
      r.settings.shuffle &&
        r.settings.mode !== 'same' &&
        r.roster.includes(id) &&
        !r.cards.some((c) => c.author === id),
      'Shuffle unavailable',
    )
    need(a.from === r.assign[id], 'This template has already changed')
    const pool = sourcePool(r)
    const previous = ((r.previous ??= {})[id] ??= [])
    if (op === 'previous') {
      const index = previous.findLastIndex((ref) => pool.some((t) => t.id === ref))
      need(index >= 0, 'No previous meme available')
      r.assign[id] = previous[index]
      previous.length = index
    } else {
      const count = r.shuffles?.[id] || 0
      need(!r.settings.shuffleLimit || count < r.settings.shuffleLimit, 'Shuffle limit reached')
      const choices = pool.filter((t) => t.id !== r.assign[id])
      need(choices.length, 'This pool has only one eligible template')
      r.rollGif = Math.random() * 100 < r.settings.gif
      previous.push(r.assign[id])
      r.assign[id] = draw(r, choices).id
      ;(r.shuffles ??= {})[id] = count + 1
    }
  } else if (op === 'submit') {
    phase(r, 'caption')
    need(r.roster.includes(id), 'You join next round')
    const existing = r.cards.find((c) => c.author === id)
    need(!existing || r.settings.unlocked, 'Submission is locked')
    const own = r.photos.find((x) => x.id === a.template && x.owner === id)
    need(
      a.template === r.assign[id] || (r.settings.mode !== 'same' && r.settings.replace && own),
      'Invalid assignment',
    )
    need(
      [...r.pool, ...r.photos].some((x) => x.id === a.template),
      'Template was removed',
    )
    const caption = boxes(a.boxes).filter((b) => b.text)
    const card = {
      id: existing?.id || uuid(),
      author: id,
      template: a.template,
      boxes: caption,
      votes: {},
      buddies: [],
    }
    if (existing) r.cards[r.cards.indexOf(existing)] = card
    else r.cards.push(card)
    early(r, t)
  } else if (op === 'vote') {
    phase(r, 'voting')
    const c = r.cards[r.cursor]
    need(
      r.settings.mode !== 'relaxed' && r.roster.includes(id) && c.author !== id && c.id === a.card,
      'Ineligible vote',
    )
    need(!(id in c.votes), 'Vote already received')
    need([0, 1, ...(r.settings.negative ? [-1] : [])].includes(a.value), 'Invalid vote')
    c.votes[id] = a.value
    early(r, t)
  } else if (op === 'buddy') {
    phase(r, 'voting')
    const c = r.cards[r.cursor]
    need(
      r.settings.mode !== 'relaxed' && r.roster.includes(id) && c.id === a.card && c.author !== id,
      'Ineligible Meme Buddy',
    )
    need(
      r.settings.buddy && !r.cards.some((card) => card.buddies.includes(id)),
      'Buddy already used or disabled',
    )
    c.buddies.push(id)
  } else if (op === 'next') {
    host(r, id)
    need(
      r.phase === 'results' ||
        (r.settings.mode === 'relaxed' && ['caption', 'voting'].includes(r.phase)),
      'Wait for this phase to finish',
    )
    advance(r, t)
  } else if (op === 'pause') {
    host(r, id)
    need(!['lobby', 'final'].includes(r.phase), 'Match is not running')
    if (r.paused) {
      if (r.deadline) r.deadline += t - r.paused
      r.paused = false
      early(r, t)
    } else r.paused = t
  } else if (op === 'end') {
    host(r, id)
    need(r.phase !== 'lobby' && r.phase !== 'final', 'Match is not running')
    if (['caption', 'voting', 'intermission'].includes(r.phase) && r.cards.length) finishRound(r, t)
    r.phase = 'final'
    r.paused = false
    r.deadline = 0
  } else if (op === 'lobby' || op === 'replay') {
    host(r, id)
    phase(r, 'final')
    r.players = r.players.filter((p) => !p.gone)
    r.players.forEach((p) => {
      p.score = 0
      p.ready = false
    })
    Object.assign(r, {
      match: uuid(),
      phase: 'lobby',
      round: 0,
      cursor: 0,
      cards: [],
      roster: [],
      assign: {},
      history: [],
      used: [],
      deadline: 0,
      topic: '',
    })
    r.settings = settings(r.settings)
    if (op === 'replay') startRound(r, t)
  } else throw new Error('Unknown action')
  r.updated = t
  return r
}
export function project(r, id, t = Date.now()) {
  const self = get(r, id)
  need(self && !self.gone, 'Room membership required')
  const media = (ref) => {
    const item = r.pool.find((x) => x.id === ref) || r.photos.find((x) => x.id === ref)
    if (!item) return null
    const { owner, ...safe } = item
    return safe
  }
  const c = r.phase === 'voting' ? r.cards[r.cursor] : null
  return {
    code: r.code,
    me: id,
    host: r.host,
    settings: r.settings,
    round: r.round,
    phase: r.phase,
    stamp: stamp(r),
    topic: r.topic,
    match: r.match,
    deadline: r.deadline,
    now: t,
    paused: r.paused,
    players: r.players
      .filter(
        (p) =>
          !p.gone ||
          p.score ||
          r.roster.includes(p.id) ||
          r.history.some((h) => h.rows.some((c) => c.author === p.id)),
      )
      .map(({ seen, gone, ...p }) => ({ ...p, online: !gone && t - seen < STALE })),
    prefetch: r.phase === 'intermission' ? media(r.cards[r.cursor]?.template) : null,
    shuffles: r.shuffles?.[id] || 0,
    hasPrevious:
      r.phase === 'caption' &&
      !!r.previous?.[id]?.some((ref) => sourcePool(r).some((t) => t.id === ref)),
    waiting:
      r.phase === 'caption'
        ? r.roster.map((id) => ({ id, done: r.cards.some((c) => c.author === id) }))
        : null,
    assignment: media(r.assign[id]),
    participant: r.roster.includes(id),
    submitted: r.cards.some((c) => c.author === id),
    count: r.cards.length,
    eligible: r.roster.length,
    cursor: r.cursor,
    buddyUsed: r.cards.some((c) => c.buddies.includes(id)),
    card: c
      ? {
          id: c.id,
          template: media(c.template),
          boxes: c.boxes,
          mine: c.author === id,
          voted: id in c.votes,
          choice: c.votes[id] ?? null,
          myBuddy: c.buddies.includes(id),
          progress: r.settings.progress ? Object.keys(c.votes).length : null,
        }
      : null,
    history: r.history.map((h) => ({
      ...h,
      rows: h.rows.map((c) => ({ ...c, template: media(c.template) })),
    })),
    photos: r.photos
      .filter((x) => x.owner === id || r.host === id)
      .map((x) => ({ ...media(x.id), mine: x.owner === id })),
  }
}
