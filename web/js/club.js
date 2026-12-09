import { $, $$, esc, prefs, savePrefs, audioPrefs, ping, modal, guard } from './common.js'

import { photoInput, photoHelp } from './photo-input.js'
import { detect } from './library.js'
// Inked mitten stickers and animal faces use the same palette as the club avatars.
export function sticker(kind) {
  const ink = '#252334'
  const hand =
    '<path fill="HAND" d="M20 51 34 47Q44 39 49 19q2-9 10-5 9 5 2 26l17-1q12 0 10 10-1 5-7 6 8 5 1 12 5 6-3 11 1 9-11 10l-29-1-18-6z"/><path fill="CUFF" d="m11 47 17-2 5 39-18 3z"/><path fill="none" d="m66 55 12-1m-13 13 12-1m-13 12 9-1"/><circle fill="#fff8e5" cx="22" cy="76" r="2" stroke="none"/>'
  const face =
    kind === 'buddy'
      ? '<path fill="#ffd568" d="m18 48 2-32 24 15q9-3 18 0l21-13-2 31q12 40-31 41Q8 90 18 48Z"/><path fill="#e99b53" stroke="none" d="m24 25 3 13 11-5zm51 3-10 7 11 3z"/><path fill="none" d="m28 52 8-5 7 5m14 0 8-6 7 5"/><path fill="#492b44" d="M36 61q15 6 28-1-3 27-18 18-8-5-10-17Z"/><path fill="#f797aa" stroke="none" d="M45 74q7-8 14-3-5 12-14 3Z"/><path fill="#80d9f3" d="M23 52q2 16-5 18-10 1-7-7zM78 54q13 5 12 12-2 7-9 3-4-4-3-15Z"/>'
      : '<path fill="#a6a3b3" d="M20 43q-13-18 1-23 11-4 18 12 13-5 25 0 7-15 17-10 12 7 0 22 10 34-16 41-46 13-50-20-2-12 5-22Z"/><g fill="' +
        ink +
        '" stroke="none"><ellipse cx="36" cy="54" rx="4" ry="5"/><ellipse cx="64" cy="54" rx="4" ry="5"/></g><path d="m40 68 19-1"/><path stroke="#d8bac4" d="m23 63 6 1m43-1 6-1"/>'
  const thumb = kind === 'up' || kind === 'down'
  return (
    '<svg class="sticker" aria-hidden="true" viewBox="0 0 100 100"><g stroke="' +
    ink +
    '" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"' +
    (kind === 'down' ? ' transform="rotate(180 50 50)"' : '') +
    '>' +
    (thumb
      ? hand
          .replace('HAND', kind === 'up' ? '#8bd498' : '#ff8b87')
          .replace('CUFF', kind === 'up' ? '#589a86' : '#c76076')
      : face) +
    '</g></svg>'
  )
}
const animalNames = ['Cat', 'Frog', 'Bear', 'Rabbit', 'Pup', 'Fox', 'Mouse', 'Owl']
export function avatar(player) {
  const i = Number(typeof player === 'object' ? player?.avatar : player) || 0
  const custom = player?.portrait
  const src =
    typeof custom === 'string' && /^data:image\/jpeg;base64,[A-Za-z0-9+/]+=*$/.test(custom)
      ? custom
      : './art/avatar-' + i + '.svg'
  return (
    '<img class="avatar" src="' +
    esc(src) +
    '" alt="' +
    (src.startsWith('data:') ? 'Player portrait' : animalNames[i]) +
    '">'
  )
}
export function cropTools(el, initial) {
  let value = initial || '',
    image,
    serial = 0
  el.innerHTML =
    '<label>Upload Profile Picture<input type="file" accept="image/*"></label>' +
    photoHelp +
    '<div class="crop-tools"><canvas width="96" height="96" aria-label="Circular crop preview"></canvas><div class="sliders"></div></div><button type="button" class="remove-portrait">Remove picture</button>'
  const canvas = $('canvas', el),
    ctx = canvas.getContext('2d'),
    file = $('input', el)
  for (const label of ['Zoom', 'Horizontal position', 'Vertical position']) {
    $('.sliders', el).insertAdjacentHTML(
      'beforeend',
      '<label>' +
        label +
        '<input type="range" min="0" max="100" value="' +
        (label === 'Zoom' ? 0 : 50) +
        '"></label>',
    )
  }
  const sliders = $$('[type=range]', el)
  function display() {
    $('.crop-tools', el).hidden = !value && !image
    $('.remove-portrait', el).hidden = !value && !image
    $('.sliders', el).hidden = !image
  }
  function paint() {
    if (!image) return
    const [zoom, x, y] = sliders.map((s) => Number(s.value) / 100)
    const size = Math.min(image.naturalWidth, image.naturalHeight) / (1 + zoom * 3)
    ctx.fillStyle = '#f7dcbd'
    ctx.fillRect(0, 0, 96, 96)
    ctx.drawImage(
      image,
      (image.naturalWidth - size) * x,
      (image.naturalHeight - size) * y,
      size,
      size,
      0,
      0,
      96,
      96,
    )
    value = canvas.toDataURL('image/jpeg', 0.78)
    display()
  }
  function clear() {
    const save = el.closest('form')?.querySelector('button.primary')
    if (save) save.disabled = false
    serial++
    image = null
    value = ''
    file.value = ''
    display()
  }
  $('.remove-portrait', el).onclick = clear
  if (value) {
    const prev = new Image()
    prev.onload = () => {
      if (!image && value === initial) ctx.drawImage(prev, 0, 0, 96, 96)
    }
    prev.src = value
  }
  photoInput(file, el, async ([f]) => {
    if (!f) return
    if (f.size > 20 * 1024 * 1024) throw Error('Choose a photo under 20 MiB')
    const attempt = ++serial,
      save = el.closest('form')?.querySelector('button.primary')
    if (save) save.disabled = true
    let url
    try {
      const type = await detect(f),
        source = new Image()
      url = URL.createObjectURL(new Blob([f], { type }))
      source.src = url
      await source.decode()
      if (serial !== attempt) return
      image = source
      sliders.forEach((s, i) => (s.value = i ? 50 : 0))
      paint()
    } catch {
      throw Error(
        'This device could not open that photo. Export a JPEG from Photos, or choose a PNG, WebP or GIF.',
      )
    } finally {
      if (url) URL.revokeObjectURL(url)
      if (save && serial === attempt) save.disabled = false
    }
  })
  sliders.forEach((s) => (s.oninput = paint))
  display()
  return { clear, value: () => value }
}
export function preferences(openProfile) {
  const check = (k, n) =>
    '<label class="check"><input type="checkbox" data-pref="' +
    k +
    '" ' +
    (prefs[k] ? 'checked' : '') +
    '> ' +
    n +
    '</label>'
  const range = (k, n) =>
    '<label>' +
    n +
    '<input type="range" data-pref="' +
    k +
    '" min="0" max="1" step=".01" value="' +
    prefs[k] +
    '"></label>'
  modal(
    'Settings',
    '<section class="pref-section"><h3>Appearance</h3><div class="settings-grid"><label>Theme<select data-pref="theme">' +
      [
        ['system', 'System default'],
        ['light', 'Light'],
        ['dark', 'Dark'],
      ]
        .map(
          ([v, t]) =>
            '<option value="' +
            v +
            '" ' +
            (v === prefs.theme ? 'selected' : '') +
            '>' +
            t +
            '</option>',
        )
        .join('') +
      '</select></label>' +
      check('motion', 'Animations') +
      '</div></section><section class="pref-section"><h3>Audio</h3><div class="settings-grid">' +
      check('muteAll', 'Mute all audio') +
      '<label class="check"><input type="checkbox" id="muteMusic" ' +
      (!prefs.music ? 'checked' : '') +
      '> Mute music</label>' +
      check('sound', 'Sound effects') +
      check('warnings', 'Countdown warnings') +
      range('musicVolume', 'Music volume') +
      range('volume', 'Sound effect volume') +
      '</div></section><section class="pref-section"><h3>Player profile</h3><button id="editProfile">Edit player profile</button></section>',
    (d) => {
      $('#editProfile', d).onclick = openProfile
      $('#muteMusic', d).onchange = (e) => {
        prefs.music = !e.target.checked
        savePrefs()
        audioPrefs()
      }
      $$('[data-pref]', d).forEach(
        (n) =>
          (n.oninput = () => {
            prefs[n.dataset.pref] =
              n.type === 'checkbox' ? n.checked : n.type === 'range' ? Number(n.value) : n.value
            savePrefs()
            audioPrefs()
            if (n.dataset.pref === 'volume') ping()
          }),
      )
    },
  )
}
