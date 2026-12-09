export const defaults = Object.freeze({
  mode: 'normal',
  rounds: 3,
  capacity: 12,
  caption: 90,
  voting: 15,
  buffer: 3,
  shuffle: true,
  shuffleLimit: 0,
  results: 45,
  auto: false,
  late: false,
  early: true,
  ready: false,
  source: 'mixed',
  gif: 30,
  recent: true,
  uploads: true,
  replace: false,
  negative: true,
  buddy: true,
  progress: true,
  family: true,
  unlocked: false,
  topics: '',
  fixed: '',
  packs: [],
  packNames: {},
})
export const topics =
  'The family group chat|A suspiciously quiet kitchen|Last day of school|Trying to look busy|Wrong answers only|The Wi-Fi went down|The reunion|An accidental reply all|The last slice|My pet has a job|Opening the front camera|Airport security|A very small emergency|Sunday night|The school talent show|A dramatic entrance|The surprise guest|Something in the fridge|A terrible disguise|Trying a new hobby|The road trip|I have a plan|A mysterious package|When the recipe says easy|The secret handshake|A very important meeting|First day on the job|Finding an old photo|The family photographer|The missed bus|When the guests arrive early|The midnight snack|Nobody read the instructions|An awkward elevator|A duck with a deadline|One more episode|The group project|The unexpected promotion|Vacation expectations|An unnecessary invention|It looked smaller online|A cat at a wedding|The wrong playlist|Packing for one night|The neighbor knows|Birthday surprise|A truly terrible superpower|Lost in the supermarket|Professional overthinking|The dog ate what'.split(
    '|',
  )
export function need(test, message) {
  if (!test) throw new Error(message)
}
export const uuid = () => crypto.randomUUID()
export function number(v, lo, hi) {
  const n = Number(v)
  need(Number.isFinite(n), 'Enter a valid number')
  return Math.min(hi, Math.max(lo, n))
}
export function clean(s, max = 80, family = false) {
  const text = String(s ?? '')
    .replace(/[\x00-\x08\x0b-\x1f]/g, '')
    .trim()
    .slice(0, max)
  return family ? text.replace(/\b(fuck\w*|shit\w*|bitch\w*|asshole\w*)\b/gi, '•••') : text
}
export function settings(input = {}) {
  const s = { ...defaults }
  for (const [k, v] of Object.entries(defaults))
    if (typeof v === 'boolean' && k in input) s[k] = input[k] === true
  for (const [k, min, max] of [
    ['rounds', 1, 20],
    ['capacity', 2, 30],
    ['caption', 0, 600],
    ['buffer', 1, 15],
    ['shuffleLimit', 0, 100],
    ['voting', 5, 120],
    ['results', 3, 120],
    ['gif', 0, 100],
  ])
    s[k] = Math.round(number(input[k] ?? s[k], min, max))
  for (const [k, allowed] of [
    ['mode', ['normal', 'same', 'topics', 'relaxed']],
    ['source', ['images', 'gifs', 'mixed', 'custom', 'all']],
  ])
    if (allowed.includes(input[k])) s[k] = input[k]
  if (s.mode !== 'relaxed') s.caption = Math.max(10, s.caption)
  s.topics = clean(input.topics, 2000, s.family)
  s.fixed = clean(input.fixed, 100)
  s.packs = Array.isArray(input.packs) ? input.packs.map((x) => clean(x, 80)) : []
  s.packNames = Object.fromEntries(
    s.packs.map((id) => [id, clean(input.packNames?.[id] || 'Shared pack', 80, s.family)]),
  )
  return s
}
export function boxes(list, family = false) {
  need(Array.isArray(list) && list.length <= 100, 'Use at most 100 caption boxes per meme')
  return list.map((b) => {
    const w = number(b.w, 0.025, 1),
      h = number(b.h, 0.018, 1)
    const color = (x) => (/^#[a-f0-9]{6}$/i.test(x) ? x : '#000000')
    return {
      text: clean(b.text, 500, family),
      x: number(b.x, 0, 1 - w),
      y: number(b.y, 0, 1 - h),
      w,
      h,
      rotation: number(b.rotation ?? 0, -180, 180),
      size: number(b.size ?? 0.065, 0.009, 0.35),
      outline: number(b.outline ?? 0.005, 0, 0.025),
      color: color(b.color),
      stroke: color(b.stroke),
      font: ['Impact', 'Arial', 'Georgia', 'Courier New'].includes(b.font) ? b.font : 'Impact',
      align: ['left', 'center', 'right'].includes(b.align) ? b.align : 'center',
      upper: b.upper === true,
    }
  })
}
export function template(t, privatePhoto = false) {
  need(t && typeof t === 'object', 'Missing template')
  const id = clean(t.id, 100)
  if (!privatePhoto)
    need(
      /^\d+$/.test(id) &&
        /^https:\/\/i\.imgflip\.com\/[a-z0-9]+\.(jpg|jpeg|png|gif|mp4|webp)$/i.test(t.url),
      'Invalid Imgflip template',
    )
  return {
    id,
    name: clean(t.name, 100),
    width: number(t.width, 1, 100000),
    height: number(t.height, 1, 100000),
    box_count: Math.round(number(t.box_count ?? 2, 1, 100)),
    url: privatePhoto ? '' : t.url,
    kind: privatePhoto
      ? t.kind === 'gif'
        ? 'gif'
        : 'image'
      : /\.(mp4|gif)$/i.test(t.url)
        ? 'gif'
        : 'image',
    ...(privatePhoto ? { private: true, pack: clean(t.pack), layout: boxes(t.layout || []) } : {}),
  }
}
export function draw(r, pool) {
  let available = pool.filter((t) => !r.settings.recent || !r.used.includes(t.id))
  if (!available.length) {
    r.used = r.used.filter((id) => !pool.some((t) => t.id === id))
    available = pool
  }
  need(available.length, 'No usable templates in the selected sources')
  let group = available.filter((t) => (t.kind === 'gif') === (r.rollGif ?? false))
  if (!group.length) group = available
  const result = group[Math.floor(Math.random() * group.length)]
  if (r.settings.recent) r.used.push(result.id)
  return result
}
const roundSigned = (n) => Math.sign(n) * Math.round(Math.abs(n))
export function score(cards, eligible, relaxed = false) {
  const rows = cards.map((c) => {
    const values = Object.values(c.votes),
      up = values.filter((x) => x === 1).length,
      down = values.filter((x) => x === -1).length
    const base = relaxed ? 0 : roundSigned((1000 * (up - down)) / Math.max(1, eligible - 1)),
      received = relaxed ? 0 : c.buddies.length * 10
    return {
      id: c.id,
      author: c.author,
      template: c.template,
      boxes: c.boxes,
      up,
      down,
      meh: values.length - up - down,
      base,
      received,
      cardScore: base + received,
    }
  })
  const bonuses = {}
  cards.forEach((c, i) => {
    for (const giver of c.buddies) bonuses[giver] = roundSigned(rows[i].cardScore / 2)
  })
  return { rows, bonuses }
}
