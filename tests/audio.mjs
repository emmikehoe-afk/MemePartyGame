import assert from 'node:assert/strict'
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright')
const b = await chromium.launch()
try {
  const players = []
  for (let i = 0; i < 2; i++) {
    const p = await b.newPage()
    await p.addInitScript(() => {
      window.notes = []
      window.musicStarts = []
      const play = AudioBufferSourceNode.prototype.start
      AudioBufferSourceNode.prototype.start = function (...args) {
        window.musicStarts.push(this)
        return play.apply(this, args)
      }
      window.audioContexts = new Set()
      const start = OscillatorNode.prototype.start
      OscillatorNode.prototype.start = function (...args) {
        window.audioContexts.add(this.context)
        window.notes.push([this.frequency.value, this.type, Date.now()])
        return start.apply(this, args)
      }
    })
    await p.goto(process.env.TEST_URL || 'http://127.0.0.1:4173/')
    await p.locator('#create').waitFor()
    players.push(p)
  }
  const [h, g] = players
  const action = (p, a) => p.evaluate(async (a) => (await import('./js/api.js')).call(a), a)
  let r = await action(h, { op: 'create', name: 'Audio host' }),
    code = r.code
  const cmd = (p, op, extra = {}) => action(p, { code, op, stamp: r.stamp, ...extra })
  await cmd(g, 'join', { name: 'Audio guest' })
  r = await cmd(h, 'settings', {
    settings: { ...r.settings, caption: 13, voting: 6, early: false, rounds: 1, results: 3 },
  })
  for (const p of players) {
    await p.evaluate(async (code) => {
      const { prefs, savePrefs } = await import('./js/common.js')
      prefs.name = 'Audio'
      savePrefs()
      sessionStorage.setItem('mpg-room', code)
    }, code)
    await p.reload()
    await p.locator('.roomcode').click()
  }
  r = await cmd(h, 'start', {
    pool: [
      {
        id: '123',
        url: 'https://i.imgflip.com/1g8my4.jpg',
        name: 'Audio fixture',
        width: 400,
        height: 400,
        box_count: 1,
      },
    ],
  })
  await h.getByRole('heading', { name: 'Caption time' }).waitFor()
  r = await cmd(h, 'view')
  await cmd(h, 'submit', { template: r.assignment.id, boxes: [] })
  await h.locator('#reveal').waitFor()
  await h.getByRole('heading', { name: 'Round results', exact: true }).waitFor()
  await h.getByRole('heading', { name: 'Final gallery', exact: true }).waitFor()
  await h.locator('#toLobby').click()
  await h.locator('.roomcode').waitFor()
  const { notes, contexts } = await h.evaluate(() => ({
    notes: window.notes,
    contexts: window.audioContexts.size,
  }))
  assert.equal(contexts, 1)
  const count = (f) => notes.filter(([freq]) => freq === f).length
  assert.equal(count(620), 5)
  assert.equal(count(698), 2)
  for (const f of [740, 825, 910, 820, 905, 990]) assert.ok(count(f) >= 1, 'Missing warning ' + f)
  assert.equal(count(988), 1)
  assert.equal(count(554), 1)
  const music = await h.evaluate(() =>
    window.musicStarts.map((s) => ({
      channels: s.buffer.numberOfChannels,
      loop: s.loop,
      duration: s.buffer.duration,
    })),
  )
  assert.equal(music.length, 1)
  assert.ok(music[0].loop && music[0].channels === 2 && music[0].duration > 60)
  console.log(
    'One audio context sustained the party track through the match. All countdown pitches, both distinct deadline cues and the return to lobby were observed.',
  )
} finally {
  await b.close()
}
