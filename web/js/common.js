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
    music: true,
    gameplayMusic: false,
    musicVolume: 0.22,
    muteAll: false,
    warnings: true,
    theme: 'system',
    portrait: '',
    volume: 0.35,
    motion: !matchMedia('(prefers-reduced-motion: reduce)').matches,
  },
  JSON.parse(localStorage.getItem('mpg-profile') || '{}'),
)
const scheme = matchMedia('(prefers-color-scheme: dark)')
function appearance() {
  const dark = prefs.theme === 'system' ? scheme.matches : prefs.theme === 'dark'
  document.documentElement.dataset.theme = dark ? 'dark' : 'light'
  document.querySelector('meta[name="theme-color"]').content = dark ? '#252333' : '#faf8f0'
}
scheme.addEventListener('change', appearance)
export function savePrefs() {
  localStorage.setItem('mpg-profile', JSON.stringify(prefs))
  appearance()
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
let ac,
  musicBus,
  duckBus,
  scheduler,
  nextBeat = 0,
  beat = 0
// Eight bars of original swung eighth notes. A plucked lead answers the bass on the offbeat.
const hook = [
  [76, 0, 79, 81, 0, 79, 76, 72],
  [74, 0, 77, 0, 81, 79, 0, 74],
  [76, 79, 0, 84, 83, 0, 79, 76],
  [74, 0, 71, 74, 0, 67, 0, 71],
  [76, 0, 79, 81, 0, 84, 83, 79],
  [77, 74, 0, 77, 81, 0, 79, 77],
  [76, 0, 72, 76, 79, 0, 74, 71],
  [74, 0, 71, 67, 0, 71, 74, 0],
]
const roots = [48, 50, 45, 43, 48, 50, 48, 43]
const hz = (midi) => 440 * 2 ** ((midi - 69) / 12)
function note(freq, duration, delay, gain, dest, wave = 'sine') {
  if (!ac || ac.state !== 'running' || !gain) return
  const o = ac.createOscillator(),
    g = ac.createGain(),
    t = ac.currentTime + delay
  o.type = wave
  o.frequency.value = freq
  g.gain.setValueAtTime(0.00001, t)
  g.gain.exponentialRampToValueAtTime(Math.max(0.00002, gain), t + 0.014)
  g.gain.exponentialRampToValueAtTime(0.00001, t + duration)
  o.connect(g).connect(dest)
  o.start(t)
  o.stop(t + duration)
  o.onended = () => {
    o.disconnect()
    g.disconnect()
  }
}
export function ping(win = false) {
  if (!ac || prefs.muteAll || !prefs.sound || document.hidden) return
  note(win ? 523 : 420, 0.13, 0, 0.1 * prefs.volume, ac.destination)
  if (win) note(784, 0.2, 0.09, 0.11 * prefs.volume, ac.destination)
}
export function clockCue(phase, seconds) {
  if (
    !ac ||
    ac.state !== 'running' ||
    prefs.muteAll ||
    !prefs.sound ||
    (phase !== 'results' && !prefs.warnings) ||
    document.hidden
  )
    return
  const volume = prefs.volume
  if (!volume) return
  const now = ac.currentTime
  duckBus.gain.cancelScheduledValues(now)
  duckBus.gain.setTargetAtTime(0.3, now, 0.018)
  duckBus.gain.setTargetAtTime(1, now + 0.22, 0.1)
  if (phase === 'results') {
    ;[72, 76, 79, 84].forEach((m, i) =>
      note(hz(m), 0.24, i * 0.085, 0.22 * volume, ac.destination, 'triangle'),
    )
  } else if (seconds === 0) {
    note(phase === 'voting' ? 880 : 740, 0.17, 0, 0.3 * volume, ac.destination)
    note(phase === 'voting' ? 554 : 988, 0.24, 0.12, 0.25 * volume, ac.destination)
  } else {
    const strong = seconds <= 3,
      freq = strong
        ? (phase === 'voting' ? 820 : 740) + (3 - seconds) * 85
        : seconds <= 5
          ? 698
          : 620
    note(freq, strong ? 0.19 : 0.16, 0, (strong ? 0.34 : 0.26) * volume, ac.destination, 'triangle')
    if (strong) note(freq * 1.5, 0.1, 0.09, 0.18 * volume, ac.destination)
  }
}
function schedule() {
  if (ac.state !== 'running') return
  const now = ac.currentTime,
    step = 60 / 126 / 2
  if (nextBeat < now) nextBeat = now + 0.015
  while (nextBeat < now + 0.16) {
    const bar = Math.floor(beat / 8) % 8,
      i = beat % 8,
      root = roots[bar],
      delay = nextBeat - now + (i % 2 ? 0.026 : 0)
    const melody = hook[bar][i]
    if (melody) note(hz(melody), i === 0 ? 0.34 : 0.22, delay, 0.18, musicBus, 'triangle')
    if (i === 0 || i === 3 || i === 6)
      note(hz(root + (i === 3 ? 7 : 0)), 0.29, delay, 0.21, musicBus)
    if (i === 2 || i === 6) {
      note(hz(root + 12), 0.12, delay, 0.055, musicBus, 'triangle')
      note(hz(root + 19), 0.14, delay, 0.052, musicBus, 'triangle')
    }
    if (i === 0 || i === 4) note(77, 0.075, delay, 0.11, musicBus)
    if (i % 2) note(i === 7 ? 1780 : 1320, 0.042, delay, 0.035, musicBus, 'triangle')
    beat++
    nextBeat += step
  }
}
export function audioPrefs() {
  const enable = $('#enableAudio')
  if (enable)
    enable.hidden = !!(ac?.state === 'running' || prefs.muteAll || (!prefs.music && !prefs.sound))
  if (!ac) return
  const active = !document.hidden && ac.state === 'running' && prefs.music && !prefs.muteAll
  musicBus.gain.setTargetAtTime(active ? prefs.musicVolume : 0, ac.currentTime, 0.035)
  if (active && !scheduler) {
    nextBeat = ac.currentTime + 0.015
    schedule()
    scheduler = setInterval(schedule, 70)
  }
  if (!active && scheduler) {
    clearInterval(scheduler)
    scheduler = null
  }
}
function unlock() {
  const Audio = window.AudioContext || window.webkitAudioContext
  if (!Audio || prefs.muteAll || (!prefs.music && !prefs.sound)) return
  if (!ac) {
    ac = new Audio()
    musicBus = ac.createGain()
    duckBus = ac.createGain()
    musicBus.gain.value = 0
    musicBus.connect(duckBus).connect(ac.destination)
    ac.onstatechange = audioPrefs
  }
  if (ac.state !== 'running') ac.resume().then(audioPrefs).catch(audioPrefs)
  else audioPrefs()
}
for (const event of ['pointerup', 'keydown', 'touchend'])
  document.addEventListener(event, unlock, { passive: true })
document.addEventListener('visibilitychange', () => {
  if (!document.hidden && ac) unlock()
  audioPrefs()
})
window.addEventListener('pageshow', () => {
  if (ac) unlock()
  audioPrefs()
})
$('#enableAudio')?.addEventListener('click', unlock)
audioPrefs()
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
