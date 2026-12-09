if (window.visualViewport) {
  let resting = visualViewport.height
  const update = () => {
    const v = window.visualViewport
    const editing = document.activeElement?.matches('textarea,input:not([type=checkbox])')
    if (!editing) resting = v.height
    document.documentElement.classList.toggle(
      'keyboard-open',
      !!editing && resting - v.height > 100,
    )
    document.documentElement.style.setProperty('--visible-height', v.height + 'px')
    document.documentElement.style.setProperty(
      '--keyboard-inset',
      Math.max(0, innerHeight - v.height - v.offsetTop) + 'px',
    )
  }
  visualViewport.addEventListener('resize', update)
  visualViewport.addEventListener('scroll', update)
  update()
}
export const $ = (s, root = document) => root.querySelector(s)
export const $$ = (s, root = document) => [...root.querySelectorAll(s)]
export const esc = (s) =>
  String(s ?? '').replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c],
  )
export const uid = () =>
  [...crypto.getRandomValues(new Uint8Array(16))]
    .map((x) => x.toString(16).padStart(2, '0'))
    .join('')
export const prefs = Object.assign(
  {
    name: '',
    avatar: 0,
    sound: true,
    music: false,
    volume: 0.35,
    motion: !matchMedia('(prefers-reduced-motion: reduce)').matches,
  },
  JSON.parse(localStorage.getItem('mpg-profile') || '{}'),
)
export function savePrefs() {
  localStorage.setItem('mpg-profile', JSON.stringify(prefs))
  document.documentElement.classList.toggle('still', !prefs.motion)
}
export function toast(message) {
  const n = $('#toast')
  n.textContent = message
  const parent = $('#dialog').open ? $('#dialog') : document.body
  if (n.parentNode !== parent) parent.append(n)
  n.hidden = false
  clearTimeout(toast.timer)
  toast.timer = setTimeout(() => (n.hidden = true), 4500)
}
export const guard =
  (fn) =>
  async (...args) => {
    try {
      return await fn(...args)
    } catch (e) {
      toast(e.message || String(e))
    }
  }
export function download(blob, name) {
  const u = URL.createObjectURL(blob),
    a = document.createElement('a')
  a.href = u
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(u), 30000)
}
let ac, music
function note(freq, duration, delay = 0, gain = 0.07) {
  ac ??= new AudioContext()
  if (ac.state === 'suspended') ac.resume().catch(() => {})
  const o = ac.createOscillator(),
    g = ac.createGain(),
    t = ac.currentTime + delay
  o.type = 'sine'
  o.frequency.value = freq
  g.gain.setValueAtTime(0.00001, t)
  g.gain.exponentialRampToValueAtTime(Math.max(0.00002, gain * prefs.volume), t + 0.012)
  g.gain.exponentialRampToValueAtTime(0.00001, t + duration)
  o.connect(g).connect(ac.destination)
  o.start(t)
  o.stop(t + duration)
}
export function ping(win = false) {
  if (prefs.sound && window.AudioContext) {
    note(win ? 523 : 420, 0.12)
    if (win) note(784, 0.2, 0.09)
  }
}
export function audioPrefs() {
  clearInterval(music)
  if (prefs.music && window.AudioContext) {
    let i = 0
    music = setInterval(() => {
      if (!document.hidden) note([262, 330, 392, 330, 294, 349, 440, 349][i++ % 8], 0.3, 0, 0.035)
    }, 560)
  }
}
const icons = {
  play: 'M8 4l12 8-12 8z',
  join: 'M13 5h6v14h-6 M3 12h12m-5-5 5 5-5 5',
  studio: 'm3 18 1-5L15 2l5 5L9 18l-6 1z M13 5l5 5',
  packs: 'M3 7h7l2-3h5l3 3v12H3z',
  help: 'M9 8a3 3 0 1 1 5 2c-2 1-2 2-2 3m0 3v1',
  settings: 'M4 6h16M4 12h16M4 18h16 M9 3v6m6 0v6m-6 0v6',
  arrow: 'M4 12h15m-6-6 6 6-6 6',
  people: 'M3 20v-2a5 5 0 0 1 10 0v2m2-8c4 0 6 2 6 6 M8 4a3 3 0 1 0 .1 0m8 1a3 3 0 0 1 0 6',
  home: 'm3 11 9-8 9 8M6 10v11h12V10',
  volume: 'M3 9h4l5-5v16l-5-5H3z M15 8q5 4 0 8m3-11q8 7 0 14',
  upload: 'M12 16V3m-5 5 5-5 5 5 M4 15v5h16v-5',
  star: 'm12 2 3 6 7 1-5 5 1 7-6-3-6 3 1-7-5-5 7-1z',
  back: 'm14 5-7 7 7 7',
  copy: 'M8 8h12v13H8z M5 16H3V3h12v2',
  clock: 'M12 3a9 9 0 1 0 .1 0M12 6v6l4 2',
  smile: 'M3 12a9 9 0 1 0 18 0 9 9 0 1 0-18 0 M7 14q5 6 10 0 M8 9h1m6 0h1',
  bolt: 'm14 2-11 12h8l-1 8 11-13h-8z',
}
export function icon(id) {
  return (
    '<svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linejoin="round" stroke-linecap="round"><path d="' +
    (icons[id] || icons.smile) +
    '"/></svg>'
  )
}
export function modal(title, html, after) {
  const d = $('#dialog')
  if (d.contains($('#toast'))) document.body.append($('#toast'))
  if (d.open) d.close()
  d.innerHTML =
    '<div class="dialog-head"><h2>' +
    esc(title) +
    '</h2><button class="iconbtn" aria-label="Close" id="closeDialog">×</button></div>' +
    html
  $('#closeDialog').onclick = () => d.close()
  d.showModal()
  after?.(d)
  return d
}
