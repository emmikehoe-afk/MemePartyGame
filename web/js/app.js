import {
  $,
  $$,
  esc,
  icon,
  modal,
  toast,
  guard,
  prefs,
  savePrefs,
  ping,
  audioPrefs,
  download,
} from './common.js'
import { cloud } from '../config.js'
import { call, watch, mediaURL, forgetPhotos, catalog } from './api.js'
import { studio, disposeStudio, choosePhoto, shareAction } from './studio.js'
import { all, get, put } from './library.js'
import { stage, editor, credit } from './editor.js'
import { exportOne, renderFile } from './exports.js'
const root = $('#app'),
  animals = ['Cat', 'Frog', 'Bear', 'Rabbit', 'Pup', 'Fox', 'Mouse', 'Owl']
let room = null,
  page = 'home',
  queue = Promise.resolve(),
  timer,
  offset = 0,
  version = '',
  ticket = 0,
  watchCode = '',
  busy = false,
  editingLocked = false
const avatar = (i) =>
  '<img class="avatar" src="./art/avatar-' +
  (Number(i) || 0) +
  '.svg" alt="' +
  animals[i || 0] +
  '">'
const button = (id, label, cls = '') =>
  '<button id="' + id + '" class="' + cls + '">' + label + '</button>'
const modeNames = { normal: 'Normal', same: 'Same Meme', topics: 'Topics', relaxed: 'Relaxed' }
const sourceNames = {
  images: 'Imgflip images only',
  gifs: 'Imgflip GIFs only',
  mixed: 'Imgflip images + GIFs',
  custom: 'Custom photos only',
  all: 'Imgflip + custom photos',
}
const who = (id) => room?.players.find((p) => p.id === id)?.name || 'Former player'
const mine = () => room?.me === room?.host
const invitation = async () => {
  const u = new URL(location.href)
  u.search = ''
  u.hash = ''
  u.searchParams.set('room', room.code)
  if (!cloud.url && ['localhost', '127.0.0.1'].includes(u.hostname)) {
    try {
      const { addresses } = await (await fetch('./lan-info')).json()
      if (addresses.length) u.hostname = addresses[0]
    } catch {}
  }
  return u.href
}
const draftKey = () => ['mpg-draft', room.code, room.match, room.round, room.me].join(':')
function setProfile() {
  savePrefs()
  $('#profile').innerHTML =
    avatar(prefs.avatar) + '<span>' + esc(prefs.name || 'Your player') + '</span>'
}
function profile(after) {
  modal(
    'Your player',
    '<form id="identity"><label>Nickname<input id="nick" placeholder="Enter a nickname" maxlength="24" required autocomplete="nickname" value="' +
      esc(prefs.name) +
      '"></label><h3 style="margin-top:18px">Choose an avatar</h3><div class="avatar-options">' +
      animals
        .map(
          (x, i) =>
            '<button type="button" title="' +
            x +
            '" aria-label="' +
            x +
            '" data-avatar="' +
            i +
            '" class="' +
            (i === prefs.avatar ? 'chosen' : '') +
            '">' +
            avatar(i) +
            '</button>',
        )
        .join('') +
      '</div><button class="primary wide">Save player</button></form>',
    (d) => {
      if (room) {
        const id = document.createElement('small')
        id.textContent = 'Recovery player ID · ' + room.me
        d.append(id)
      }
      let choice = prefs.avatar
      $$('[data-avatar]', d).forEach(
        (b) =>
          (b.onclick = () => {
            choice = Number(b.dataset.avatar)
            $$('[data-avatar]', d).forEach((x) => x.classList.toggle('chosen', x === b))
          }),
      )
      $('#identity', d).onsubmit = guard(async (e) => {
        e.preventDefault()
        const name = $('#nick', d).value.trim()
        if (!name) throw Error('Choose a nickname')
        Object.assign(prefs, { name, avatar: choice })
        setProfile()
        d.close()
        await after?.()
      })
    },
  )
}
function identify(fn) {
  return prefs.name ? fn() : profile(fn)
}
function settingsUI() {
  modal(
    'Settings',
    '<div class="settings-grid">' +
      [
        ['sound', 'Sound effects'],
        ['music', 'Background music'],
        ['motion', 'Animations'],
      ]
        .map(
          ([k, n]) =>
            '<label class="check"><input data-pref="' +
            k +
            '" type="checkbox" ' +
            (prefs[k] ? 'checked' : '') +
            '> ' +
            n +
            '</label>',
        )
        .join('') +
      '<label>Volume<input id="volume" type="range" min="0" max="1" step=".05" value="' +
      prefs.volume +
      '"></label></div>',
    (d) => {
      $$('[data-pref]', d).forEach(
        (n) =>
          (n.onchange = () => {
            prefs[n.dataset.pref] = n.checked
            savePrefs()
            audioPrefs()
            ping()
          }),
      )
      $('#volume', d).oninput = (e) => {
        prefs.volume = Number(e.target.value)
        savePrefs()
      }
    },
  )
}
function help() {
  modal(
    'How to play',
    '<ol class="steps"><li><strong>Get everyone in a room.</strong>Create a game and share the invitation or six-character code.</li><li><strong>Write your caption.</strong>Type into the suggested boxes. Drag a box or open its style controls to adjust it.</li><li><strong>Vote on the reveal.</strong>Upvote, pick Meh, or downvote. Select Meme Buddy before casting your vote to back one meme per round.</li><li><strong>See who scored.</strong>Unanimous upvotes earn 1,000 base points. Each Buddy adds 10 to a meme. Its giver collects half the meme’s score, even when negative.</li></ol><p>Same Meme shares one template. Topics adds a prompt. Relaxed skips points. Import family photos in Meme Studio, then enable their packs in the lobby.</p>',
  )
}
function home() {
  editingLocked = false
  page = 'home'
  root.ondrop = null
  root.ondragover = null
  disposeStudio()
  root.innerHTML =
    '<section class="hero"><div class="hero-copy"><h1>Big laughs.<br><em>Tiny captions.</em></h1><p>Turn random memes and your own photos into a private party game for 2–30 players.</p><div class="hero-actions">' +
    button('create', icon('play') + ' Create Game', 'primary') +
    button('join', icon('join') + ' Join Game', 'secondary') +
    '</div></div><img class="hero-art" src="./art/cover.svg" alt="An orange cat in sunglasses blows a pink bubble beside a cheering frog"></section><div class="menuheading"><h2>Your clubhouse</h2></div><div class="menu-grid">' +
    [
      ['studio', 'Meme Studio', 'Import photos and edit captions.', 'studio-color'],
      ['packs', 'My Meme Packs', 'Organize your game-night collection.', 'pack-color'],
      ['help', 'How to Play', 'Learn the rounds, votes and bonuses.', 'help-color'],
      ['settings', 'Settings', 'Adjust sound, music and motion.', 'settings-color'],
    ]
      .map(
        ([id, n, desc, c]) =>
          '<button class="menu-card" data-nav="' +
          id +
          '"><span class="tileicon ' +
          c +
          '">' +
          icon(id) +
          '</span><span><strong>' +
          n +
          '</strong><small>' +
          desc +
          '</small></span>' +
          icon('arrow') +
          '</button>',
      )
      .join('') +
    '</div>'
  $('#create').onclick = guard(() => identify(() => connect('create')))
  $('#join').onclick = () => joinDialog()
  navStyle()
}
function joinDialog(code = '') {
  modal(
    'Join a game',
    '<form id="joinForm"><label>Room code<input id="joinCode" value="' +
      esc(code) +
      '" placeholder="ABC234" maxlength="6" autocapitalize="characters" autocomplete="off" pattern="[A-Za-z2-9]{6}" required></label><button class="primary wide">Join room</button></form>',
    (d) => {
      $('#joinForm', d).onsubmit = guard(async (e) => {
        e.preventDefault()
        const c = $('#joinCode', d).value.trim().toUpperCase()
        d.close()
        await identify(() => connect('join', c))
      })
    },
  )
}
async function connect(op, code) {
  if (busy) return
  busy = true
  try {
    const r = await call({ op, code, name: prefs.name, avatar: prefs.avatar })
    await accept(r, true)
    ping()
  } finally {
    busy = false
  }
}
function navStyle() {
  $$('header [data-nav]').forEach((b) =>
    b.classList.toggle(
      'active',
      b.dataset.nav === page || (page === 'room' && b.dataset.nav === 'home'),
    ),
  )
}
async function navigate(dest) {
  if (dest === 'settings') return settingsUI()
  if (dest === 'help') return help()
  if (room) {
    if (dest === 'home') {
      await drawRoom(true)
      return
    }
    if (!confirm('Leave the room to open your library?')) return
    await leave()
  }
  if (dest === 'home') return home()
  page = dest
  navStyle()
  await studio(root, dest)
}
document.addEventListener(
  'click',
  guard(async (e) => {
    const n = e.target.closest('[data-nav]')
    if (n) await navigate(n.dataset.nav)
    if (e.target.closest('button')) ping()
  }),
)
$('#brand').onclick = guard(() => navigate('home'))
$('#profile').onclick = () => profile()
function enqueue(fn) {
  const result = queue.then(fn)
  queue = result.catch(() => {})
  return result
}
async function command(op, extra = {}, file) {
  const code = room.code,
    stamp = room.stamp
  return enqueue(async () => {
    if (op === 'settings') extra = { settings: { ...room.settings, ...extra.settings } }
    const r = await call({ op, code, stamp, ...extra }, file)
    if (op !== 'leave' && room?.code === code) await accept(r)
    return r
  })
}
async function refresh(op = 'sync') {
  if (!room || busy) return
  const code = room.code
  await enqueue(async () => {
    if (room?.code !== code) return
    try {
      const r = await call({ op, code })
      if (room?.code === code) await accept(r, false, op === 'view')
      $('#network')?.remove()
    } catch (e) {
      if (/membership required|removed from this room|not found or expired/i.test(e.message)) {
        detach()
        home()
        toast(e.message)
      } else if (!$('#network')) {
        const n = document.createElement('p')
        n.id = 'network'
        n.textContent = 'Reconnecting to the room…'
        root.prepend(n)
      }
    }
  })
}
function detach() {
  clearTimeout(timer)
  room = null
  watch(null)
  watchCode = ''
  version = ''
  ticket++
  sessionStorage.removeItem('mpg-room')
  history.replaceState({}, '', location.pathname)
  forgetPhotos()
}
async function leave() {
  await command('leave')
  detach()
  home()
}
async function accept(r, force = false, notification = false) {
  const old = room
  room = r
  page = 'room'
  offset = r.now - Date.now()
  sessionStorage.setItem('mpg-room', r.code)
  if (watchCode !== r.code) {
    watchCode = r.code
    watch(r.code, () => {
      clearTimeout(accept.signal)
      accept.signal = setTimeout(() => refresh('view'), 150)
    })
    history.replaceState({}, '', '?room=' + r.code)
  }
  if (old?.stamp !== r.stamp) {
    editingLocked = false
    if (old?.phase === 'caption')
      sessionStorage.removeItem(['mpg-draft', old.code, old.match, old.round, old.me].join(':'))
    if (r.phase === 'results' || r.phase === 'final') ping(true)
  }
  await drawRoom(force)
  if (notification) return
  clearTimeout(timer)
  const remaining = r.deadline && !r.paused ? r.deadline - r.now : Infinity
  timer = setTimeout(
    () => refresh(),
    Math.max(150, Math.min(remaining + 75, 4000 + Math.random() * 1200)),
  )
}
function countdown() {
  if (!room) return
  const n = $('#time')
  if (n)
    n.textContent = room.paused
      ? 'Paused'
      : room.deadline
        ? Math.max(0, Math.ceil((room.deadline - (Date.now() + offset)) / 1000)) + 's'
        : 'Untimed'
}
setInterval(countdown, 250)
const keyFor = (r) =>
  JSON.stringify([
    r.stamp,
    r.assignment?.id,
    r.card?.template?.id,
    r.history.map((h) => h.rows.map((c) => c.template?.id)),
    r.host,
    r.paused,
    r.submitted,
    editingLocked,
    r.phase === 'lobby' && [r.settings, r.photos, r.players],
    r.phase === 'caption' && r.submitted && r.count,
    r.phase === 'voting' && [r.card?.id, r.card?.voted, r.card?.progress, r.buddyUsed],
    r.phase === 'results' && r.history.length,
  ])
async function drawRoom(force = false) {
  const r = room,
    key = keyFor(r)
  if (!force && version === key) return
  version = key
  const seq = ++ticket
  navStyle()
  root.ondrop = null
  root.ondragover = null
  const heading = {
    lobby: 'Private lobby',
    countdown: 'Get ready!',
    caption: 'Caption time',
    voting: r.settings.mode === 'relaxed' ? 'Meme reveal' : 'Cast your vote',
    results: 'Round results',
    final: 'Final gallery',
  }[r.phase]
  root.innerHTML =
    '<div class="page-title"><div><div class="chips"><span class="pill">' +
    esc(modeNames[r.settings.mode]) +
    '</span>' +
    (r.round
      ? '<span class="pill">Round ' +
        r.round +
        (r.settings.mode === 'relaxed' ? '' : ' / ' + r.settings.rounds) +
        '</span>'
      : '') +
    '</div><h1>' +
    heading +
    '</h1></div>' +
    (r.phase !== 'lobby' && r.phase !== 'final' ? '<span class="timer" id="time"></span>' : '') +
    '</div><div id="game"></div><div class="room-actions" style="margin-top:18px"></div>'
  countdown()
  const game = $('#game'),
    actions = $('.room-actions')
  if (mine() && !['lobby', 'final'].includes(r.phase)) {
    actions.innerHTML =
      button('pause', r.paused ? 'Resume' : 'Pause game') + button('end', 'End game')
    $('#pause').onclick = guard(() => command('pause'))
    $('#end').onclick = guard(
      () => confirm('End this match and show the final scores?') && command('end'),
    )
  }
  const exit = document.createElement('button')
  exit.textContent = 'Leave room'
  exit.onclick = guard(() => confirm('Leave this room?') && leave())
  actions.append(exit)
  if (r.photos.length && r.phase !== 'lobby') {
    const shared = document.createElement('button')
    shared.textContent = 'Manage shared photos'
    shared.onclick = () =>
      modal(
        'Shared photos',
        r.photos
          .map(
            (p) =>
              '<div class="person">' +
              esc(p.name) +
              '<button class="push" data-drop="' +
              esc(p.id) +
              '">Remove</button></div>',
          )
          .join(''),
        (d) => {
          $$('[data-drop]', d).forEach(
            (b) =>
              (b.onclick = guard(async () => {
                if (confirm('Remove this photo from the room gallery?')) {
                  await command('removePhoto', { target: b.dataset.drop })
                  forgetPhotos()
                  d.close()
                  await drawRoom(true)
                }
              })),
          )
        },
      )
    actions.append(shared)
  }
  if (r.paused) {
    game.innerHTML =
      '<section class="panel wait"><h2>Game paused</h2><p>The host can resume the round.</p></section>'
    return
  }
  if (r.phase === 'lobby') return lobby(game, r, seq)
  if (r.phase === 'countdown') {
    game.innerHTML =
      '<section class="panel wait">' +
      avatar(r.players.find((x) => x.id === r.me).avatar) +
      '<h2>Round ' +
      r.round +
      '</h2><p>' +
      esc(r.topic || 'Your template is on its way.') +
      '</p></section>'
    return
  }
  if (r.phase === 'caption') {
    if (!r.participant || (r.submitted && !editingLocked)) {
      game.innerHTML =
        '<section class="panel wait">' +
        icon('smile') +
        '<h2>' +
        (!r.participant ? 'You’re in for the next round' : 'Meme received!') +
        '</h2><p>' +
        r.count +
        ' of ' +
        r.eligible +
        ' memes submitted.</p>' +
        (r.participant && r.settings.unlocked ? button('editAgain', 'Edit submission') : '') +
        '</section>'
      if ($('#editAgain'))
        $('#editAgain').onclick = () => {
          editingLocked = true
          drawRoom(true)
        }
    } else await caption(game, r, seq)
    if (mine() && r.settings.mode === 'relaxed') {
      const b = document.createElement('button')
      b.textContent = 'Finish caption phase'
      b.onclick = guard(() => command('next'))
      actions.append(b)
    }
    return
  }
  if (r.phase === 'voting') return voting(game, r, seq)
  return results(game, r, seq)
}
async function lobby(el, r, seq) {
  const own = mine(),
    s = r.settings
  el.innerHTML =
    '<div class="lobby-grid"><section class="panel"><h3>Room code</h3><div class="roomcode">' +
    esc(r.code) +
    '</div>' +
    button('invite', icon('copy') + ' Copy invite link') +
    '<h3>Players · ' +
    r.players.length +
    '/' +
    s.capacity +
    '</h3>' +
    r.players
      .map(
        (p) =>
          '<div class="person">' +
          avatar(p.avatar) +
          '<div><strong>' +
          esc(p.name) +
          '</strong><br><small>' +
          (p.id === r.host ? 'Host · ' : '') +
          (p.online ? 'Online' : 'Away') +
          (p.ready ? ' · Ready' : '') +
          '</small></div>' +
          (own && p.id !== r.me
            ? '<button class="push" data-kick="' + esc(p.id) + '">Kick</button>'
            : '') +
          '</div>',
      )
      .join('') +
    (s.ready
      ? button(
          'ready',
          r.players.find((p) => p.id === r.me).ready ? 'Mark unready' : 'I’m ready',
          'wide',
        )
      : '') +
    '</section><section class="panel"><h2>Game settings</h2><div id="roomSettings"></div></section></div>'
  $('#invite').onclick = guard(async () => {
    const link = await invitation()
    try {
      await navigator.clipboard.writeText(link)
      toast('Invite link copied')
    } catch {
      modal(
        'Invite friends',
        '<label>Invite link<input readonly value="' + esc(link) + '"></label>',
      )
    }
  })
  $$('[data-kick]', el).forEach(
    (b) =>
      (b.onclick = guard(
        () =>
          confirm('Remove ' + who(b.dataset.kick) + ' from this room?') &&
          command('kick', { target: b.dataset.kick }),
      )),
  )
  if ($('#ready')) $('#ready').onclick = guard(() => command('ready'))
  const localPacks = await all('packs'),
    list = [
      ...(own ? localPacks : []),
      ...s.packs
        .filter((id) => !own || !localPacks.some((p) => p.id === id))
        .map((id) => ({ id, name: s.packNames?.[id] || 'Shared pack' })),
    ],
    catalogue = own && s.mode === 'same' && s.source !== 'custom' ? await catalog() : []
  if (seq !== ticket) return
  const select = (k, n, opts) =>
    '<label>' +
    n +
    '<select data-setting="' +
    k +
    '">' +
    Object.entries(opts)
      .map(
        ([v, label]) =>
          '<option value="' +
          esc(v) +
          '" ' +
          (s[k] === v ? 'selected' : '') +
          '>' +
          esc(label) +
          '</option>',
      )
      .join('') +
    '</select></label>'
  const num = (k, n, min, max) =>
    '<label>' +
    n +
    '<input data-setting="' +
    k +
    '" type="number" min="' +
    min +
    '" max="' +
    max +
    '" value="' +
    s[k] +
    '"></label>'
  const check = (k, n) =>
    '<label class="check"><input type="checkbox" data-setting="' +
    k +
    '" ' +
    (s[k] ? 'checked' : '') +
    '> ' +
    n +
    '</label>'
  const rules = $('#roomSettings', el)
  rules.innerHTML =
    '<fieldset ' +
    (!own ? 'disabled' : '') +
    ' style="border:0;margin:15px 0 0;padding:0"><div class="settings-grid">' +
    select('mode', 'Mode', modeNames) +
    select('source', 'Meme sources', sourceNames) +
    num('rounds', 'Rounds', 1, 20) +
    num(
      'caption',
      'Caption seconds' + (s.mode === 'relaxed' ? ' (0 = untimed)' : ''),
      s.mode === 'relaxed' ? 0 : 10,
      600,
    ) +
    '</div><details id="moreRules" ' +
    (sessionStorage.getItem('mpg-rules-open') === '1' ? 'open' : '') +
    '><summary>More game settings</summary><div class="settings-grid">' +
    num('capacity', 'Player limit', 2, 30) +
    num('voting', 'Seconds per reveal', 5, 120) +
    num('results', 'Results seconds', 3, 120) +
    num('gif', 'GIF percentage', 0, 100) +
    [
      ['auto', 'Automatic next round'],
      ['early', 'Finish phases early'],
      ['late', 'Allow late joins'],
      ['ready', 'Require ready status'],
      ['recent', 'Avoid recent templates'],
      ['uploads', 'Allow new photo uploads'],
      ['replace', 'Allow players to use their own photos'],
      ['negative', 'Allow downvotes'],
      ['buddy', 'Enable Meme Buddy'],
      ['progress', 'Show vote progress'],
      ['family', 'English family filter'],
      ['unlocked', 'Allow submission edits'],
    ]
      .map((x) => check(...x))
      .join('') +
    '</div></details>' +
    (s.mode === 'topics'
      ? '<label>Custom topics (one per line)<textarea data-setting="topics">' +
        esc(s.topics) +
        '</textarea></label>'
      : '') +
    (['all', 'custom'].includes(s.source)
      ? '<h3>Enabled meme packs</h3>' +
        list
          .map(
            (p) =>
              '<label class="check"><input data-pack="' +
              esc(p.id) +
              '" type="checkbox" ' +
              (s.packs.includes(p.id) ? 'checked' : '') +
              '> ' +
              esc(p.name) +
              '</label>',
          )
          .join('') +
        (!list.length
          ? '<p>Import photos in Meme Studio before starting a custom-only game.</p>'
          : '')
      : '') +
    (s.mode === 'same'
      ? select(
          'fixed',
          'Shared template',
          Object.fromEntries([
            ['', 'Random each round'],
            ...catalogue
              .filter(
                (x) =>
                  s.source !== 'custom' &&
                  (s.source !== 'gifs' || /\.(mp4|gif)$/.test(x.url)) &&
                  (s.source !== 'images' || !/\.(mp4|gif)$/.test(x.url)),
              )
              .map((t) => [t.id, t.name]),
            ...r.photos.filter((p) => s.packs.includes(p.pack)).map((t) => [t.id, t.name]),
          ]),
        )
      : '') +
    '</fieldset>' +
    (own
      ? '<div class="room-actions">' +
        (['all', 'custom'].includes(s.source) ? button('sharePacks', 'Share enabled packs') : '') +
        button('start', icon('play') + ' Start game', 'primary wide') +
        '</div>'
      : '<p>Waiting for the host to start.</p>') +
    '<div id="shared"></div>'
  $('#moreRules').ontoggle = (e) =>
    sessionStorage.setItem('mpg-rules-open', e.target.open ? '1' : '0')
  $$('[data-setting]', rules).forEach(
    (n) =>
      (n.onchange = guard(async () => {
        if (!n.checkValidity()) {
          n.reportValidity()
          return
        }
        const field = n.closest('fieldset')
        field.disabled = true
        try {
          await command('settings', {
            settings: {
              [n.dataset.setting]:
                n.type === 'checkbox' ? n.checked : n.type === 'number' ? Number(n.value) : n.value,
            },
          })
        } finally {
          field.disabled = false
        }
      })),
  )
  $$('[data-pack]', rules).forEach(
    (n) =>
      (n.onchange = guard(async () => {
        const field = n.closest('fieldset')
        field.disabled = true
        try {
          await command('settings', {
            settings: {
              packs: $$('[data-pack]:checked', rules).map((x) => x.dataset.pack),
              packNames: Object.fromEntries(list.map((p) => [p.id, p.name])),
            },
          })
        } finally {
          field.disabled = false
        }
      })),
  )
  async function sharePacks() {
    const ps = (await all('photos')).filter((p) => room.settings.packs.includes(p.pack))
    for (const p of ps) {
      const k = 'mpg-share:' + room.code + ':' + p.id,
        existing = sessionStorage.getItem(k)
      if (room.photos.some((x) => x.id === existing)) continue
      const a = await shareAction(p, room.code, room.stamp),
        out = await command('photo', { photo: a.photo }, p.game)
      sessionStorage.setItem(k, out.photos.at(-1).id)
    }
  }
  if ($('#sharePacks'))
    $('#sharePacks').onclick = guard(async () => {
      await sharePacks()
      toast('Enabled packs shared with this room')
    })
  if ($('#start'))
    $('#start').onclick = guard(async (e) => {
      const b = e.currentTarget
      b.disabled = true
      try {
        if (['custom', 'all'].includes(room.settings.source)) await sharePacks()
        await command('start', { pool: room.settings.source === 'custom' ? [] : await catalog() })
      } finally {
        b.disabled = false
      }
    })
  if (s.uploads) {
    const add = document.createElement('button')
    add.textContent = 'Share one of my photos'
    add.onclick = guard(() =>
      choosePhoto(async (p) => {
        const a = await shareAction(p, room.code, room.stamp)
        await command('photo', { photo: a.photo }, p.game)
        toast('Photo shared with this room')
      }),
    )
    rules.append(add)
  }
  if (r.photos.length) {
    $('#shared').innerHTML =
      '<details><summary>Shared photos (' +
      r.photos.length +
      ')</summary>' +
      r.photos
        .map(
          (p) =>
            '<div class="person">' +
            esc(p.name) +
            '<button class="push" data-remove="' +
            esc(p.id) +
            '">Remove</button></div>',
        )
        .join('') +
      '</details>'
    $$('[data-remove]', rules).forEach(
      (b) =>
        (b.onclick = guard(
          () =>
            confirm('Remove this photo from the room, including its gallery?') &&
            command('removePhoto', { target: b.dataset.remove }),
        )),
    )
  }
}
async function caption(el, r, seq) {
  let draft
  try {
    draft = JSON.parse(sessionStorage.getItem(draftKey()))
  } catch {}
  let t = (draft?.template && r.photos.find((p) => p.id === draft.template)) || r.assignment
  if (!t) {
    el.innerHTML = '<section class="panel">The assigned photo was removed.</section>'
    return
  }
  el.innerHTML =
    '<section class="panel"><div class="sectionline"><h2>' +
    esc(r.topic || t.name) +
    '</h2></div><div id="editArea" style="margin-top:14px"></div></section>'
  const launch = async (t, initial) => {
    const src = await mediaURL(t, r.code)
    if (seq !== ticket) return
    const extra =
      r.settings.replace && r.settings.mode !== 'same' ? button('usePhoto', 'Use my photo') : ''
    const save = (boxes) =>
      sessionStorage.setItem(draftKey(), JSON.stringify({ template: t.id, boxes }))
    await editor($('#editArea', el), t, src, {
      initial,
      extra,
      onBroken:
        r.settings.mode !== 'same' || mine()
          ? async () => {
              sessionStorage.removeItem(draftKey())
              await command('fallback')
            }
          : undefined,
      onChange: save,
      onSubmit: async (boxes) => {
        save(boxes)
        editingLocked = false
        await command('submit', { template: t.id, boxes })
      },
    })
    if ($('#usePhoto', el))
      $('#usePhoto', el).onclick = guard(async () => {
        const existing = room.photos.filter((p) => p.mine && p.id !== t.id)
        const pick = () =>
          choosePhoto(
            async (p) => {
              const a = await shareAction(p, room.code, room.stamp),
                out = await command('photo', { photo: a.photo }, p.game)
              const chosen = out.photos.at(-1)
              if (seq === ticket) {
                await launch(chosen)
                sessionStorage.setItem(draftKey(), JSON.stringify({ template: chosen.id }))
              }
            },
            { allowUpload: r.settings.uploads },
          )
        modal(
          'Use my photo',
          '<div class="room-actions">' +
            existing.map((p) => button('pick-' + p.id, esc(p.name))).join('') +
            (r.settings.uploads ? button('pickNew', 'Choose from my library or device') : '') +
            button('assigned', 'Use assigned template') +
            '</div>',
          (d) => {
            existing.forEach(
              (p) =>
                ($('#pick-' + p.id, d).onclick = guard(async () => {
                  d.close()
                  sessionStorage.setItem(draftKey(), JSON.stringify({ template: p.id }))
                  await launch(p)
                })),
            )
            if ($('#pickNew', d)) $('#pickNew', d).onclick = guard(pick)
            $('#assigned', d).onclick = guard(async () => {
              d.close()
              sessionStorage.removeItem(draftKey())
              await launch(r.assignment)
            })
          },
        )
      })
  }
  await launch(t, draft?.boxes)
}
async function voting(el, r, seq) {
  const c = r.card
  el.innerHTML =
    '<section class="panel voting"><h2>Reveal ' +
    (r.cursor + 1) +
    ' of ' +
    r.count +
    '</h2><div class="picture" id="reveal"></div>' +
    credit(c.template) +
    '<div id="ballot"></div></section>'
  if (c.template) {
    try {
      const src = await mediaURL(c.template, r.code)
      if (seq !== ticket) return
      $('#reveal', el).append(stage(c.template, src, c.boxes))
    } catch {
      if (seq === ticket) $('#reveal', el).textContent = 'Photo unavailable'
    }
  } else $('#reveal', el).textContent = 'Photo removed'
  if (seq !== ticket) return
  const box = $('#ballot', el)
  if (r.settings.mode === 'relaxed') {
    box.innerHTML = mine() ? button('next', 'Next reveal', 'primary') : ''
    if ($('#next')) $('#next').onclick = guard(() => command('next'))
    return
  }
  if (c.mine || c.voted || !r.participant) {
    box.innerHTML =
      '<p>' +
      (c.mine ? 'Your meme is up!' : c.voted ? 'Vote received.' : 'Watching this round.') +
      '</p>'
  } else {
    box.innerHTML =
      (r.settings.buddy && !r.buddyUsed
        ? '<label class="check" style="justify-content:center"><input id="giveBuddy" type="checkbox"> Award my Meme Buddy</label>'
        : '') +
      '<div class="vote-buttons">' +
      (r.settings.negative ? button('down', '↓ Downvote') : '') +
      button('meh', '– Meh') +
      button('up', '↑ Upvote') +
      '</div>'
    for (const [k, v] of [
      ['up', 1],
      ['meh', 0],
      ['down', -1],
    ])
      if ($('#' + k))
        $('#' + k).onclick = guard(() =>
          command('vote', { card: c.id, value: v, buddy: !!$('#giveBuddy')?.checked }),
        )
  }
  if (c.progress !== null)
    box.insertAdjacentHTML('beforeend', '<small>' + c.progress + ' votes received</small>')
}
async function results(el, r, seq) {
  const final = r.phase === 'final',
    rounds = final ? r.history : r.history.slice(-1),
    rows = rounds.flatMap((h) =>
      h.rows.map((c) => ({ ...c, round: h.round, bonus: h.bonuses[c.author] || 0 })),
    )
  const relaxed = r.settings.mode === 'relaxed',
    sorted = [...r.players].sort((a, b) => b.score - a.score),
    last = rounds.at(-1),
    rank = final
      ? sorted
      : sorted
          .filter((p) => p.id in (last?.earned || {}))
          .sort((a, b) => last.earned[b.id] - last.earned[a.id])
  const top = rank
    .filter((p) =>
      final ? p.score === rank[0]?.score : last.earned[p.id] === last.earned[rank[0]?.id],
    )
    .map((p) => p.name)
    .join(' & ')
  el.innerHTML =
    '<section class="panel celebrate"><h2>' +
    esc(
      relaxed
        ? 'The gallery is open'
        : rank.length
          ? top +
            (rank.filter(
              (p) =>
                (final ? p.score : last.earned[p.id]) ===
                (final ? rank[0].score : last.earned[rank[0].id]),
            ).length > 1
              ? ' tie!'
              : ' wins!')
          : 'No entries this round',
    ) +
    '</h2>' +
    (!relaxed
      ? '<div>' +
        rank
          .map(
            (p, i) =>
              '<div class="rank"><b>' +
              String(i + 1) +
              '</b>' +
              avatar(p.avatar) +
              '<span>' +
              esc(p.name) +
              '</span><strong>' +
              (final ? p.score : last.earned[p.id]) +
              ' pts</strong></div>',
          )
          .join('') +
        '</div>'
      : '') +
    (!final && !relaxed
      ? '<p>Overall · ' + sorted.map((p) => esc(p.name) + ' ' + p.score).join(' · ') + '</p>'
      : '') +
    '</section><section class="panel"><div class="sectionline"><h2>' +
    (final ? 'Match gallery' : 'Round gallery') +
    '</h2>' +
    (rows.length ? button('zip', 'Download gallery ZIP') : '') +
    '</div><div class="gallery" style="margin-top:14px"></div></section><div class="room-actions" style="margin-top:15px">' +
    (mine()
      ? final
        ? button('replay', 'Play again', 'primary') + button('toLobby', 'Return to lobby')
        : button('advance', 'Continue', 'primary')
      : '') +
    '</div>'
  if (final && !relaxed)
    for (let i = 0; i < 28; i++) {
      const n = document.createElement('i')
      n.className = 'confetti'
      Object.assign(n.style, {
        left: Math.random() * 100 + '%',
        background: ['#795ada', '#e58a9c', '#81bb71'][i % 3],
        animationDelay: Math.random() * 0.7 + 's',
      })
      $('.celebrate', el).append(n)
    }
  if (prefs.motion) {
    for (const n of $$('.rank strong', el)) {
      const total = parseInt(n.textContent, 10),
        start = performance.now()
      const frame = (now) => {
        if (!n.isConnected) return
        const f = Math.min(1, (now - start) / 600)
        n.textContent = Math.round(total * (1 - (1 - f) ** 3)) + ' pts'
        if (f < 1) requestAnimationFrame(frame)
      }
      requestAnimationFrame(frame)
    }
  }
  for (const [id, op] of [
    ['replay', 'replay'],
    ['toLobby', 'lobby'],
    ['advance', 'next'],
  ])
    if ($('#' + id, el)) $('#' + id, el).onclick = guard(() => command(op))
  const high = Math.max(...rows.map((c) => c.cardScore))
  for (const c of rows) {
    const a = document.createElement('article')
    $('.gallery', el).append(a)
    a.innerHTML =
      '<div class="gallery-picture"></div><strong>' +
      esc(who(c.author)) +
      '</strong><small>Round ' +
      c.round +
      (relaxed
        ? ''
        : ' · ' +
          c.cardScore +
          ' meme pts' +
          (final && c.cardScore === high ? ' · Highest scoring' : '')) +
      '</small>' +
      (!relaxed
        ? '<small>↑ ' +
          c.up +
          ' · Meh ' +
          c.meh +
          ' · ↓ ' +
          c.down +
          '<br>Base ' +
          c.base +
          ' · Buddies received +' +
          c.received +
          ' · Buddy pick ' +
          c.bonus +
          '</small>'
        : '') +
      (c.template ? '<button>Download meme</button>' : '<small>Shared photo removed</small>')
    if (c.template) {
      const b = $('button', a)
      b.onclick = guard(async () => {
        b.disabled = true
        try {
          toast(await exportOne(c.template, await mediaURL(c.template, r.code), c.boxes))
        } finally {
          b.disabled = false
        }
      })
      mediaURL(c.template, r.code)
        .then((src) => {
          if (seq === ticket) $('.gallery-picture', a).append(stage(c.template, src, c.boxes))
        })
        .catch(() => ($('.gallery-picture', a).textContent = 'Photo unavailable'))
      a.insertAdjacentHTML('beforeend', credit(c.template))
    }
  }
  if ($('#zip', el))
    $('#zip', el).onclick = guard(async (e) => {
      const b = e.currentTarget
      b.disabled = true
      try {
        const z = new JSZip(),
          notes = []
        for (const [i, c] of rows.entries()) {
          if (!c.template) {
            notes.push('Entry ' + (i + 1) + ': removed photo')
            continue
          }
          try {
            const f = await renderFile(
              c.template,
              await mediaURL(c.template, r.code),
              c.boxes,
              false,
            )
            z.file(
              'round-' + c.round + '-meme-' + (i + 1) + '.' + f.ext,
              await f.blob.arrayBuffer(),
            )
            if (f.note) notes.push('Entry ' + (i + 1) + ': ' + f.note)
          } catch (error) {
            notes.push('Entry ' + (i + 1) + ': ' + error.message)
          }
        }
        z.file('formats.txt', notes.join('\n') || 'All entries are PNG images.')
        download(await z.generateAsync({ type: 'blob' }), 'caption-club-gallery.zip')
      } finally {
        b.disabled = false
      }
    })
}
setProfile()
home()
document.addEventListener('pointerdown', audioPrefs, { once: true })
const code =
  new URL(location.href).searchParams.get('room')?.toUpperCase() ||
  sessionStorage.getItem('mpg-room')
if (code) {
  if (sessionStorage.getItem('mpg-room') === code && prefs.name)
    connect('join', code).catch((e) => {
      detach()
      home()
      toast(e.message)
    })
  else joinDialog(code)
}
