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
  clockCue,
  download,
} from './common.js'
import { sticker, avatar, cropTools, preferences } from './club.js'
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
const draftKey = (r = room) => ['mpg-draft', r.code, r.match, r.round, r.me].join(':')
function setProfile() {
  savePrefs()
  $('#profile').innerHTML = avatar(prefs) + '<span>' + esc(prefs.name || 'Your player') + '</span>'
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
      '</div><div id="cropTools"></div><button class="primary wide">Save player</button></form>',
    (d) => {
      if (room) {
        const id = document.createElement('small')
        id.textContent = 'Recovery player ID · ' + room.me
        d.append(id)
      }
      const crop = cropTools($('#cropTools', d), prefs.portrait)
      let choice = prefs.avatar
      $$('[data-avatar]', d).forEach(
        (b) =>
          (b.onclick = () => {
            crop.clear()
            choice = Number(b.dataset.avatar)
            $$('[data-avatar]', d).forEach((x) => x.classList.toggle('chosen', x === b))
          }),
      )
      $('#identity', d).onsubmit = guard(async (e) => {
        e.preventDefault()
        const name = $('#nick', d).value.trim()
        if (!name) throw Error('Choose a nickname')
        const identity = { name, avatar: choice, portrait: crop.value() }
        if (room) await command('profile', identity)
        Object.assign(prefs, identity)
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
  preferences(() => profile())
}
function help() {
  modal(
    'How to play',
    '<ol class="steps"><li><strong>Get everyone in a room.</strong>Create a game and share the invitation or six-character code.</li><li><strong>Write your caption.</strong>Type into the suggested boxes. Drag a box or open its style controls to adjust it.</li><li><strong>Vote on the reveal.</strong>Upvote, pick Meh, or downvote. Award your ' +
      sticker('buddy') +
      ' Meme Buddy to one meme per round before its timer ends.</li><li><strong>See who scored.</strong>Unanimous upvotes earn 1,000 base points. Each Buddy adds 10 to a meme. Its giver collects half the meme’s score, even when negative.</li></ol><p>Same Meme shares one template. Topics adds a prompt. Relaxed skips points. Import family photos in Meme Studio, then enable their packs in the lobby.</p>',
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
    const r = await call({
      op,
      code,
      name: prefs.name,
      avatar: prefs.avatar,
      portrait: prefs.portrait,
    })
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
    if (old?.phase === 'caption') sessionStorage.removeItem(draftKey(old))
    if (
      old?.deadline &&
      !old.paused &&
      r.now >= old.deadline &&
      r.now - old.deadline < 1200 &&
      ['caption', 'voting'].includes(old.phase)
    )
      warn(old, 0)
    if (old && r.phase === 'results') clockCue('results', 0)
    else if (r.phase === 'final') ping(true)
  }
  await drawRoom(force)
  if (old && old.stamp !== r.stamp && old.phase !== r.phase) window.scrollTo(0, 0)
  if (notification && old?.deadline === r.deadline && old?.stamp === r.stamp) return
  clearTimeout(timer)
  const remaining = r.deadline && !r.paused ? r.deadline - r.now : Infinity
  timer = setTimeout(
    () => refresh(),
    Math.max(
      150,
      Math.min(
        remaining + 75,
        !cloud.url && ['caption', 'lobby', 'voting'].includes(r.phase)
          ? 850 + Math.random() * 200
          : 4000 + Math.random() * 1200,
      ),
    ),
  )
}
function warn(r, seconds) {
  const key = 'mpg-warnings:' + r.code + ':' + r.stamp
  const lowest = Number(sessionStorage.getItem(key) ?? Infinity)
  if (seconds < lowest) {
    sessionStorage.setItem(key, String(seconds))
    clockCue(r.phase, seconds)
  }
}
function countdown() {
  if (!room) return
  const n = $('#time')
  const seconds = Math.max(0, Math.ceil((room.deadline - (Date.now() + offset)) / 1000))
  const limit = room.phase === 'caption' ? 10 : room.phase === 'voting' ? 3 : 0
  if (
    limit &&
    room.deadline &&
    !room.paused &&
    seconds <= limit &&
    Date.now() + offset - room.deadline < 1200
  )
    warn(room, seconds)
  if (n) {
    const next =
      room.settings.mode !== 'relaxed' && room.round >= room.settings.rounds
        ? 'Final results'
        : 'Next round'
    n.textContent = room.paused
      ? 'Paused'
      : room.phase === 'results'
        ? next + ' in ' + seconds + 's'
        : room.deadline
          ? seconds + 's'
          : 'Untimed'
  }
  const ballotTime = $('#voteTime')
  if (ballotTime && n) ballotTime.textContent = n.textContent
}
setInterval(countdown, 250)
const keyFor = (r) =>
  JSON.stringify([
    r.stamp,
    r.assignment?.id,
    r.hasPrevious,
    r.shuffles,
    r.card?.template?.id,
    r.history.map((h) => h.rows.map((c) => c.template?.id)),
    r.host,
    r.phase === 'results' ? false : r.paused,
    r.submitted,
    editingLocked,
    r.phase === 'lobby' && [r.settings, r.photos, r.players],
    r.phase === 'caption' && r.submitted && [r.waiting, r.players],
    ['results', 'final', 'countdown'].includes(r.phase) && r.players,
    r.phase === 'results' && r.history.length,
  ])
async function drawRoom(force = false) {
  const r = room,
    key = keyFor(r)
  if (!force && version === key) {
    if (r.phase === 'results' && $('#pause'))
      $('#pause').textContent = r.paused ? 'Resume' : 'Pause game'
    if (r.phase === 'voting' && !r.paused && $('#ballot') && r.settings.mode !== 'relaxed')
      ballot($('#ballot'), r)
    return
  }
  version = key
  if (!force && r.phase === 'lobby' && $('#roomSettings')) {
    $('.chips .pill', root).textContent = modeNames[r.settings.mode]
    return lobby($('#game'), r, ++ticket, true)
  }
  ballotObserver?.disconnect()
  measureBallot = null
  const seq = ++ticket
  navStyle()
  root.ondrop = null
  root.ondragover = null
  const heading = {
    lobby: 'Private lobby',
    countdown: 'Get ready!',
    caption: 'Caption time',
    voting: r.settings.mode === 'relaxed' ? 'Meme reveal' : 'Cast your vote',
    intermission: 'Next meme…',
    results: 'Round results',
    final: 'Final gallery',
  }[r.phase]
  root.innerHTML =
    '<div class="page-title"><div><div class="chips">' +
    (r.phase === 'lobby'
      ? '<span class="pill">' + esc(modeNames[r.settings.mode]) + '</span>'
      : '') +
    (r.round
      ? '<span class="pill">Round ' +
        r.round +
        (r.settings.mode === 'relaxed' ? '' : ' / ' + r.settings.rounds) +
        '</span>'
      : '') +
    '</div><h1>' +
    heading +
    '</h1></div>' +
    (r.phase !== 'lobby' && r.phase !== 'final' && (r.phase !== 'results' || r.deadline)
      ? '<span class="timer" id="time"></span>'
      : '') +
    '</div><div id="game"></div><div class="room-actions" style="margin-top:18px"></div>'
  if (r.history.length && r.phase !== 'final') {
    const historyButton = document.createElement('button')
    historyButton.textContent = 'Round history'
    historyButton.onclick = () => roundHistory()
    $('.page-title').append(historyButton)
  }
  countdown()
  const game = $('#game'),
    actions = $('.room-actions')
  if (mine() && !['lobby', 'final'].includes(r.phase)) {
    actions.innerHTML =
      button('pause', r.paused ? 'Resume' : 'Pause game') + button('end', 'End game')
    $('#pause').onclick = guard(() => command('pause'))
    if (r.phase === 'results') $('.page-title').append($('#pause'))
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
  if (r.paused && r.phase !== 'results') {
    game.innerHTML =
      '<section class="panel wait"><h2>Game paused</h2><p>The host can resume the round.</p></section>'
    return
  }
  if (r.phase === 'lobby') return lobby(game, r, seq)
  if (r.phase === 'intermission') {
    game.innerHTML =
      '<section class="panel wait interval"><div class="interval-stickers">' +
      sticker('meh') +
      sticker('buddy') +
      '</div><h2>Next meme…</h2><p>Reveal ' +
      (r.cursor + 1) +
      ' of ' +
      r.count +
      '</p></section>'
    if (r.prefetch)
      mediaURL(r.prefetch, r.code)
        .then((url) => {
          if (seq !== ticket) return
          const m = document.createElement(/\.mp4$/i.test(url) ? 'video' : 'img')
          m.hidden = true
          if (m.tagName === 'VIDEO') m.preload = 'auto'
          m.src = url
          game.append(m)
        })
        .catch(() => {})
    return
  }
  if (r.phase === 'countdown') {
    game.innerHTML =
      '<section class="panel wait">' +
      avatar(r.players.find((x) => x.id === r.me)) +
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
        '<div class="wait-grid">' +
        (r.waiting || [])
          .map((entry) => {
            const p = r.players.find((p) => p.id === entry.id)
            return p
              ? '<div class="wait-player ' +
                  (entry.done ? 'complete' : 'working') +
                  '" data-player="' +
                  esc(p.id) +
                  '">' +
                  avatar(p) +
                  '<strong>' +
                  esc(p.name) +
                  '</strong><small>' +
                  (entry.done ? 'Submitted' : 'Creating') +
                  (p.online ? '' : ' · Away') +
                  '</small></div>'
              : ''
          })
          .join('') +
        '</div>' +
        '<h2>' +
        (!r.participant ? 'You’re in for the next round' : 'Meme received!') +
        '</h2><p>' +
        r.count +
        ' of ' +
        r.eligible +
        ' memes submitted. Waiting for everyone to finish…</p>' +
        (r.participant && r.settings.unlocked ? button('editAgain', 'Edit submission') : '') +
        '</section>'
      const statusKey = r.code + '/' + r.match + '/' + r.round
      if (drawRoom.waitKey !== statusKey) {
        drawRoom.waitKey = statusKey
        drawRoom.done = new Set()
      }
      for (const n of $$('.wait-player.complete', game)) {
        if (!drawRoom.done.has(n.dataset.player)) n.classList.add('just-done')
        drawRoom.done.add(n.dataset.player)
      }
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
async function lobby(el, r, seq, update = false) {
  const own = mine(),
    s = { buffer: 3, shuffle: true, shuffleLimit: 0, ...r.settings }
  const fresh = document.createElement('div')
  fresh.innerHTML =
    '<div class="lobby-grid"><section class="panel lobby-players"><h3>Room code</h3><div class="roomcode">' +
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
          avatar(p) +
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
  if (!update) el.replaceChildren(...fresh.children)
  else {
    const players = $('.lobby-players', el),
      next = $('.lobby-players', fresh)
    if (players.innerHTML !== next.innerHTML) players.replaceChildren(...next.children)
  }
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
  const rules = $('#roomSettings', el),
    nextRules = document.createElement('div')
  nextRules.innerHTML =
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
    num('buffer', 'Seconds between reveals', 1, 15) +
    check('shuffle', 'Allow Shuffle Meme') +
    num('shuffleLimit', 'Shuffles per player (0 = unlimited)', 0, 100) +
    num('results', 'Results seconds', 3, 120) +
    num('gif', 'GIF percentage', 0, 100) +
    [
      ['early', 'Finish captioning when everyone submits'],
      ['late', 'Allow late joins'],
      ['ready', 'Require ready status'],
      ['recent', 'Avoid recent templates'],
      ['uploads', 'Allow new photo uploads'],
      ['replace', 'Allow players to use their own photos'],
      ['negative', 'Allow downvotes'],
      ['buddy', 'Enable Meme Buddy'],
      ['progress', 'Show vote progress'],
      ['family', 'Filter nicknames and lobby text'],
      ['unlocked', 'Allow submission edits'],
    ]
      .map((x) => check(...x))
      .join('') +
    '</div></details><div data-rule-section="topics">' +
    (s.mode === 'topics'
      ? '<label>Custom topics (one per line)<textarea data-setting="topics">' +
        esc(s.topics) +
        '</textarea></label>'
      : '') +
    '</div><div data-rule-section="packs">' +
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
    '</div><div data-rule-section="fixed">' +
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
    '</div></fieldset><div data-rule-section="start">' +
    (own
      ? '<div class="room-actions">' +
        (['all', 'custom'].includes(s.source) ? button('sharePacks', 'Share enabled packs') : '') +
        button('start', icon('play') + ' Start game', 'primary wide') +
        '</div>'
      : '<p>Waiting for the host to start.</p>') +
    '</div><div id="shared"></div><div class="lobby-share-slot"></div>'
  if (!update) rules.replaceChildren(...nextRules.children)
  else {
    $('fieldset', rules).disabled = !own
    for (const from of $$('[data-rule-section]', nextRules)) {
      const to = $('[data-rule-section="' + from.dataset.ruleSection + '"]', rules)
      if (from.dataset.ruleSection === 'fixed' && $('select', to) && $('select', from)) {
        const options = $('select', from)
        if (
          $$('option', $('select', to))
            .map((n) => n.value + ':' + n.text)
            .join() !==
          $$('option', options)
            .map((n) => n.value + ':' + n.text)
            .join()
        ) {
          $('select', to).replaceChildren(...options.children)
        }
      } else if (
        from.dataset.ruleSection === 'topics' &&
        $('textarea', to) &&
        $('textarea', from)
      ) {
        // Reconcile below without replacing the textarea.
      } else if (
        from.dataset.ruleSection === 'packs' &&
        $$('[data-pack]', to)
          .map((n) => n.dataset.pack)
          .join() ===
          $$('[data-pack]', from)
            .map((n) => n.dataset.pack)
            .join() &&
        !!to.innerHTML === !!from.innerHTML
      ) {
        if (rules.getAttribute('aria-busy') !== 'true')
          for (const n of $$('[data-pack]', to)) n.checked = s.packs.includes(n.dataset.pack)
      } else if (to.innerHTML !== from.innerHTML) to.replaceChildren(...from.children)
    }
    for (const n of $$('[data-setting]', rules)) {
      if (n.dataset.saving) continue
      const k = n.dataset.setting
      if (n.type === 'checkbox') n.checked = !!s[k]
      else if (
        n !== document.activeElement ||
        n.dataset.saved === n.value ||
        n.tagName === 'SELECT'
      )
        n.value = s[k]
      if (k === 'caption') {
        n.min = s.mode === 'relaxed' ? 0 : 10
        n.previousSibling.textContent =
          'Caption seconds' + (s.mode === 'relaxed' ? ' (0 = untimed)' : '')
      }
    }
  }
  $('#moreRules').ontoggle = (e) =>
    sessionStorage.setItem('mpg-rules-open', e.target.open ? '1' : '0')
  async function saveSettings(input, changes) {
    input.dataset.saving = String(Number(input.dataset.saving || 0) + 1)
    rules.setAttribute('aria-busy', 'true')
    try {
      await command('settings', { settings: changes })
    } finally {
      const remaining = Number(input.dataset.saving) - 1
      if (remaining) input.dataset.saving = String(remaining)
      else delete input.dataset.saving
      if (!rules.querySelector('[data-saving]')) rules.setAttribute('aria-busy', 'false')
    }
  }
  $$('[data-setting]', rules).forEach(
    (n) =>
      (n.onchange = guard(async () => {
        if (!n.checkValidity()) {
          n.reportValidity()
          return
        }
        n.dataset.saved = n.value
        try {
          await saveSettings(n, {
            [n.dataset.setting]:
              n.type === 'checkbox' ? n.checked : n.type === 'number' ? Number(n.value) : n.value,
          })
          if (!n.dataset.saving && n.value === n.dataset.saved && n.type !== 'checkbox')
            n.value = room.settings[n.dataset.setting]
        } catch (error) {
          if (n.type === 'checkbox') n.checked = !!room.settings[n.dataset.setting]
          else n.value = room.settings[n.dataset.setting]
          throw error
        }
      })),
  )
  $$('[data-pack]', rules).forEach(
    (n) =>
      (n.onchange = guard(async () => {
        try {
          await saveSettings(n, {
            packs: $$('[data-pack]:checked', rules).map((x) => x.dataset.pack),
            packNames: Object.fromEntries(list.map((p) => [p.id, p.name])),
          })
        } catch (error) {
          n.checked = room.settings.packs.includes(n.dataset.pack)
          throw error
        }
      })),
  )
  async function sharePacks() {
    await queue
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
        await queue
        if (['custom', 'all'].includes(room.settings.source)) await sharePacks()
        await command('start', { pool: room.settings.source === 'custom' ? [] : await catalog() })
      } finally {
        b.disabled = false
      }
    })
  if (!s.uploads) $('#lobbyShare', rules)?.remove()
  if (s.uploads && !$('#lobbyShare', rules)) {
    const add = document.createElement('button')
    add.id = 'lobbyShare'
    add.textContent = 'Share one of my photos'
    add.onclick = guard(() =>
      choosePhoto(async (p) => {
        const a = await shareAction(p, room.code, room.stamp)
        await command('photo', { photo: a.photo }, p.game)
        toast('Photo shared with this room')
      }),
    )
    $('.lobby-share-slot', rules).append(add)
  }
  if (!r.photos.length) $('#shared', rules).replaceChildren()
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
  const key = draftKey(r)
  let saved
  try {
    saved = JSON.parse(sessionStorage.getItem(key))
  } catch {}
  const drafts = saved?.drafts || (saved?.template ? { [saved.template]: saved.boxes } : {})
  let ownPhoto = saved?.custom ?? saved?.template
  let t =
    (r.settings.replace &&
      r.settings.mode !== 'same' &&
      r.photos.find((p) => p.mine && p.id === ownPhoto)) ||
    r.assignment
  const saveDrafts = () => sessionStorage.setItem(key, JSON.stringify({ custom: ownPhoto, drafts }))
  const switchPhoto = async (photo, custom = null) => {
    ownPhoto = custom
    saveDrafts()
    await launch(photo)
  }
  if (!t) {
    el.innerHTML = '<section class="panel">The assigned photo was removed.</section>'
    return
  }
  el.innerHTML =
    '<section class="panel"><div class="sectionline"><h2>' +
    esc(r.topic || t.name) +
    '</h2></div><div id="editArea" style="margin-top:14px"></div></section>'
  const launch = async (t) => {
    const src = await mediaURL(t, r.code)
    if (seq !== ticket) return
    const navigation = r.settings.shuffle && r.settings.mode !== 'same' && !r.submitted
    const canShuffle =
      navigation && (!r.settings.shuffleLimit || r.shuffles < r.settings.shuffleLimit)
    $('h2', el).textContent = r.topic || t.name
    const extra =
      (navigation
        ? '<button id="previousMeme" ' +
          (r.hasPrevious ? '' : 'disabled') +
          '>← Previous Meme</button><button id="shuffleMeme" ' +
          (canShuffle ? '' : 'disabled') +
          '>Shuffle Meme</button>'
        : '') +
      (r.settings.replace && r.settings.mode !== 'same' ? button('usePhoto', 'Use my photo') : '')
    const save = (boxes) => {
      drafts[t.id] = boxes
      saveDrafts()
    }
    await editor($('#editArea', el), t, src, {
      initial: drafts[t.id],
      extra,
      showSave: false,
      onBroken:
        r.settings.mode !== 'same' || mine()
          ? async () => {
              ownPhoto = null
              saveDrafts()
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
    for (const [id, op] of [
      ['shuffleMeme', 'shuffle'],
      ['previousMeme', 'previous'],
    ]) {
      const b = $('#' + id, el)
      if (!b || b.disabled) continue
      b.onclick = guard(async () => {
        const old = ownPhoto
        b.disabled = true
        ownPhoto = null
        saveDrafts()
        try {
          await command(op, { from: r.assignment.id })
        } catch (error) {
          ownPhoto = old
          saveDrafts()
          throw error
        } finally {
          if (b.isConnected) b.disabled = false
        }
      })
    }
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
                await switchPhoto(chosen, chosen.id)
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
                  await switchPhoto(p, p.id)
                })),
            )
            if ($('#pickNew', d)) $('#pickNew', d).onclick = guard(pick)
            $('#assigned', d).onclick = guard(async () => {
              d.close()
              await switchPhoto(r.assignment)
            })
          },
        )
      })
  }
  await launch(t)
}
let ballotObserver, measureBallot
const queueBallotSize = () => requestAnimationFrame(() => measureBallot?.())
window.addEventListener('resize', queueBallotSize)
window.visualViewport?.addEventListener('resize', queueBallotSize)
function fitBallot(el) {
  const panel = $('.voting', el),
    dock = $('.vote-dock', el),
    title = $('h2', panel)
  const measure = () => {
    const height = window.visualViewport?.height || innerHeight
    const creditHeight =
      ($('.credit', panel)?.offsetHeight || 0) + ($('.enlarge', panel)?.offsetHeight || 0)
    const margin = 2 * parseFloat(getComputedStyle(panel).paddingTop) + 40
    panel.style.setProperty(
      '--media-height',
      Math.max(60, height - dock.offsetHeight - title.offsetHeight - creditHeight - margin) + 'px',
    )
  }
  ballotObserver?.disconnect()
  measureBallot = measure
  ballotObserver = new ResizeObserver(queueBallotSize)
  for (const part of [dock, title]) ballotObserver.observe(part)
  measure()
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
    '<div class="vote-dock"><small class="vote-clock">Time left <b id="voteTime"></b></small><div id="ballot"></div></div></section>'
  fitBallot(el)
  countdown()
  if (c.template) {
    try {
      const src = await mediaURL(c.template, r.code)
      if (seq !== ticket) return
      const reveal = $('#reveal', el)
      reveal.append(stage(c.template, src, c.boxes))
      enlargeControl(reveal, c.template, src, c.boxes)
      queueBallotSize()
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
  ballot(box, room)
}
function enlargeControl(target, t, src, boxes) {
  const b = document.createElement('button')
  b.type = 'button'
  b.className = 'enlarge'
  b.textContent = 'Enlarge meme'
  if (target.classList.contains('gallery-picture')) target.closest('article').append(b)
  else target.after(b)
  b.onclick = () =>
    modal(t.name || 'Full meme', '<div class="expanded-picture"></div>', (d) => {
      $('.expanded-picture', d).append(stage(t, src, boxes))
    })
}
function ballot(box, r) {
  const c = r.card
  if (!c) return
  const key = [r.stamp, c.choice, c.voted, c.progress, c.myBuddy, r.buddyUsed].join('/')
  if (box.dataset.key === key || box.dataset.pending) return
  box.dataset.key = key
  if (c.mine || !r.participant) {
    box.innerHTML =
      '<p>' +
      (c.mine ? 'Your meme is up!' : c.voted ? 'Vote received.' : 'Watching this round.') +
      '</p>'
  } else {
    const choices = [
      ['up', 'Upvote', 1],
      ['meh', 'Meh', 0],
      ...(r.settings.negative ? [['down', 'Downvote', -1]] : []),
    ]
    box.innerHTML =
      '<div class="vote-buttons">' +
      choices
        .map(
          ([id, label, value]) =>
            '<button id="' +
            id +
            '" class="vote ' +
            id +
            '" aria-pressed="' +
            (c.choice === value) +
            '" ' +
            (c.voted ? 'disabled' : '') +
            '>' +
            sticker(id) +
            '<span>' +
            label +
            '</span></button>',
        )
        .join('') +
      '</div><p role="status" class="vote-status">' +
      (c.voted ? '✓ Vote received.' : 'Choose your vote.') +
      '</p>' +
      (r.settings.buddy
        ? '<button id="giveBuddy" class="buddy-button ' +
          (c.myBuddy ? 'awarded' : '') +
          '" ' +
          (r.buddyUsed ? 'disabled' : '') +
          '>' +
          sticker('buddy') +
          (c.myBuddy
            ? '✓ Meme Buddy awarded'
            : r.buddyUsed
              ? 'Meme Buddy used'
              : 'Award Meme Buddy') +
          '</button>'
        : '')
    const send = async (button, op, args) => {
      box.dataset.pending = 'yes'
      for (const b of $$('button', box)) b.disabled = true
      if (op === 'vote') button.setAttribute('aria-pressed', 'true')
      $('.vote-status', box).textContent = op === 'vote' ? 'Sending vote…' : 'Awarding Buddy…'
      try {
        await command(op, args)
        if (op === 'buddy') ping(true)
      } finally {
        delete box.dataset.pending
        delete box.dataset.key
        if (box.isConnected && room?.card?.id === c.id) ballot(box, room)
      }
    }
    for (const [id, , value] of choices)
      $('#' + id, box).onclick = guard((e) => send(e.currentTarget, 'vote', { card: c.id, value }))
    if ($('#giveBuddy', box))
      $('#giveBuddy', box).onclick = guard((e) => send(e.currentTarget, 'buddy', { card: c.id }))
  }
  if (c.progress !== null)
    box.insertAdjacentHTML('beforeend', '<small>' + c.progress + ' votes received</small>')
}
function roundHistory() {
  const snapshot = room
  modal(
    'Round history',
    '<label>Round<select id="pastRound">' +
      snapshot.history
        .map((h) => '<option value="' + h.round + '">Round ' + h.round + '</option>')
        .join('') +
      '</select></label><div id="pastResults"></div>',
    (d) => {
      d.addEventListener(
        'close',
        () => {
          if (!d.open && $('#pastResults', d)) d.replaceChildren()
        },
        { once: true },
      )
      const select = $('#pastRound', d),
        content = $('#pastResults', d)
      select.value = snapshot.history.at(-1).round
      const show = () => results(content, snapshot, ticket, Number(select.value))
      select.onchange = show
      show()
    },
  )
}
async function results(el, r, seq, archivedRound) {
  const final = r.phase === 'final' && !archivedRound,
    rounds = archivedRound
      ? r.history.filter((h) => h.round === archivedRound)
      : final
        ? r.history
        : r.history.slice(-1),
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
  const points = (p) => (final ? p.score : last.earned[p.id])
  rank.sort(
    (a, b) =>
      points(b) - points(a) || a.name.localeCompare(b.name, 'en') || a.id.localeCompare(b.id),
  )
  const leaders = rank.filter((p) => points(p) === points(rank[0]))
  const top = leaders.map((p) => p.name).join(' & ')
  const placeFor = (p) => 1 + rank.findIndex((other) => points(other) === points(p))
  const scoreFor = (p) => points(p).toLocaleString('en-US') + ' <span>points</span>'
  function podiumEntry(p, index) {
    return (
      '<article class="podium-player podium-' +
      (index + 1) +
      '"><b class="podium-place">#' +
      placeFor(p) +
      '</b>' +
      avatar(p) +
      '<b class="podium-name">' +
      esc(p.name) +
      '</b><strong class="podium-score">' +
      scoreFor(p) +
      '</strong></article>'
    )
  }
  const podium = rank.length
    ? '<div class="podium">' + rank.slice(0, 3).map(podiumEntry).join('') + '</div>'
    : ''
  const remaining = rank
    .slice(3)
    .map(
      (p) =>
        '<div class="rank"><b>' +
        placeFor(p) +
        '</b>' +
        avatar(p) +
        '<div class="rank-byline"><span>' +
        esc(p.name) +
        '</span><strong>' +
        scoreFor(p) +
        '</strong></div></div>',
    )
    .join('')

  el.innerHTML =
    '<section class="panel celebrate"><h2>' +
    esc(
      relaxed
        ? 'The gallery is open'
        : rank.length
          ? top + (leaders.length > 1 ? ' tie!' : ' wins!')
          : 'No entries this round',
    ) +
    '</h2>' +
    (!relaxed ? podium + remaining : '') +
    (!final && !relaxed
      ? '<p>Overall · ' + sorted.map((p) => esc(p.name) + ' ' + p.score).join(' · ') + '</p>'
      : '') +
    '</section><section class="panel"><div class="sectionline"><h2>' +
    (final ? 'Match gallery' : relaxed ? 'Round gallery' : 'Ranked memes') +
    '</h2>' +
    (rows.length ? button('zip', 'Download gallery ZIP') : '<p>No memes were submitted.</p>') +
    '</div><div class="gallery" style="margin-top:14px"></div></section><div class="room-actions" style="margin-top:15px">' +
    (mine() && final
      ? button('replay', 'Play again', 'primary') + button('toLobby', 'Return to lobby')
      : '') +
    '</div>'
  if (
    !archivedRound &&
    !relaxed &&
    rank.length &&
    prefs.motion &&
    !matchMedia('(prefers-reduced-motion: reduce)').matches
  )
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
  for (const [id, op] of [
    ['replay', 'replay'],
    ['toLobby', 'lobby'],
  ])
    if ($('#' + id, el)) $('#' + id, el).onclick = guard(() => command(op))
  if (!final && !relaxed) rows.sort((a, b) => b.cardScore - a.cardScore || a.id.localeCompare(b.id))
  let place = 0
  for (const [index, c] of rows.entries()) {
    if (!index || c.cardScore !== rows[index - 1].cardScore) place = index + 1
    const a = document.createElement('article')
    $('.gallery', el).append(a)
    const player = r.players.find((p) => p.id === c.author) || { avatar: 0 }
    const placeLabel = final ? 'Round ' + c.round : relaxed ? 'Reveal ' + (index + 1) : '#' + place
    a.className = 'result-card' + (!final && !relaxed && place === 1 ? ' winner' : '')
    a.innerHTML =
      '<div class="result-byline"><b class="place">' +
      placeLabel +
      '</b>' +
      avatar(player) +
      '<strong>' +
      esc(c.creatorName || who(c.author)) +
      '</strong></div><div class="gallery-picture"></div>' +
      (relaxed
        ? ''
        : '<div class="meme-score">' +
          c.cardScore.toLocaleString() +
          ' <span>points</span></div><div class="buddy-line">' +
          (c.buddyNames?.length
            ? '<b>Meme Buddies</b> ' +
              c.buddyNames
                .map((name) => '<span>' + sticker('buddy') + esc(name) + '</span>')
                .join(' ')
            : c.received
              ? 'Buddy names unavailable for this earlier round'
              : 'No Meme Buddies') +
          '</div><details class="score-details"><summary>Score details</summary><small>Up ' +
          c.up +
          ' · Meh ' +
          c.meh +
          ' · Down ' +
          c.down +
          '<br>Base ' +
          c.base +
          ' · Received Buddy points ' +
          c.received +
          ' · Creator’s separate Buddy pick bonus ' +
          c.bonus +
          '</small></details>') +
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
          if (!a.isConnected || (!archivedRound && seq !== ticket)) return
          const display = $('.gallery-picture', a)
          display.append(stage(c.template, src, c.boxes))
          enlargeControl(display, c.template, src, c.boxes)
        })
        .catch(() => ($('.gallery-picture', a).textContent = 'Photo unavailable'))
      a.insertAdjacentHTML('beforeend', credit(c.template))
    }
  }
  if (final && rows.length > 1) {
    let index = 0
    const gallery = $('.gallery', el),
      cards = [...gallery.children],
      nav = document.createElement('div')
    nav.className = 'gallery-nav'
    nav.innerHTML =
      '<button id="prevEntry">← Previous</button><span aria-live="polite"></span><button id="nextEntry">Next →</button>'
    gallery.before(nav)
    function select(next) {
      index = next
      if (next !== 0 || nav.dataset.ready) cards[index].scrollIntoView({ block: 'start' })
      nav.dataset.ready = '1'
      $('span', nav).textContent = index + 1 + ' / ' + cards.length
      $('#prevEntry', nav).disabled = index === 0
      $('#nextEntry', nav).disabled = index === cards.length - 1
    }
    $('#prevEntry', nav).onclick = () => select(index - 1)
    $('#nextEntry', nav).onclick = () => select(index + 1)
    select(0)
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
