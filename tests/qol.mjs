import assert from 'node:assert/strict'
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright')
const browser = await chromium.launch()
const base = process.env.TEST_URL || 'http://127.0.0.1:4175/'
const pages = []
try {
  for (let i = 0; i < 3; i++) {
    const context = await browser.newContext({
      viewport: { width: i ? 390 : 1100, height: 820 },
      hasTouch: !!i,
    })
    const p = await context.newPage()
    p.on('pageerror', (e) => console.error(e.message))
    await p.addInitScript(() => {
      window.tones = []
      const play = AudioBufferSourceNode.prototype.start
      AudioBufferSourceNode.prototype.start = function (...args) {
        window.theme = this
        return play.apply(this, args)
      }
      const start = OscillatorNode.prototype.start
      OscillatorNode.prototype.start = function (...args) {
        window.tones.push([this.frequency.value, performance.now()])
        return start.apply(this, args)
      }
    })
    await p.goto(base)
    await p.locator('#create').waitFor()
    pages.push(p)
  }
  const [h, g, k] = pages
  const action = (p, args) => p.evaluate(async (a) => (await import('./js/api.js')).call(a), args)
  let r = await action(h, { op: 'create', name: 'Host' })
  const code = r.code,
    cmd = (p, op, args = {}) => action(p, { op, code, stamp: r.stamp, ...args })
  await cmd(g, 'join', { name: 'Frog' })
  await cmd(k, 'join', { name: 'Owl' })
  r = await cmd(h, 'settings', {
    settings: {
      ...r.settings,
      source: 'custom',
      packs: ['tall'],
      caption: 18,
      voting: 7,
      shuffleLimit: 1,
      results: 12,
    },
  })
  for (let i = 0; i < 3; i++)
    await h.evaluate(
      async ({ code, stamp, i }) => {
        const canvas = document.createElement('canvas')
        canvas.width = 300
        canvas.height = 1300 + i
        const ctx = canvas.getContext('2d')
        ctx.fillStyle = ['#da7', '#7db', '#c8d'][i]
        ctx.fillRect(0, 0, 300, canvas.height)
        ctx.fillStyle = '#223'
        ctx.fillText('Bottom panel', 60, 1250)
        const bytes = await new Promise((resolve) => canvas.toBlob(resolve))
        await (
          await import('./js/api.js')
        ).call(
          {
            op: 'photo',
            code,
            stamp,
            photo: { name: 'Panels ' + i, pack: 'tall', box_count: i + 1 },
          },
          bytes,
        )
      },
      { code, stamp: r.stamp, i },
    )
  await Promise.all(
    pages.map(async (p, i) => {
      await p.evaluate(
        async ({ code, i }) => {
          const { prefs, savePrefs } = await import('./js/common.js')
          Object.assign(prefs, { name: ['Host', 'Frog', 'Owl'][i], theme: i ? 'dark' : 'light' })
          savePrefs()
          sessionStorage.setItem('mpg-room', code)
        },
        { code, i },
      )
      await p.reload()
      await p.locator('.roomcode').waitFor()
      await p.locator('.roomcode').click()
    }),
  )
  await g.waitForFunction(() => window.theme?.loop === true)
  r = await cmd(h, 'start', { pool: [] })
  await Promise.all(pages.map((p) => p.locator('.caption-fields textarea').first().waitFor()))
  const before = await cmd(h, 'view')
  await h.locator('.caption-fields textarea').first().fill('Keep this draft')
  await h.locator('#shuffleMeme').click()
  await h.locator('#previousMeme:enabled').waitFor()
  const after = await cmd(h, 'view')
  assert.notEqual(after.assignment.id, before.assignment.id)
  assert.equal(after.deadline, before.deadline)
  await h
    .locator('.caption-fields textarea')
    .nth(after.assignment.box_count - 1)
    .waitFor()
  assert.equal(await h.locator('.caption-fields textarea').count(), after.assignment.box_count)
  assert.ok(await h.locator('#shuffleMeme').isDisabled())
  await h.locator('#previousMeme').click()
  await h.waitForFunction(
    () => document.querySelector('.caption-fields textarea')?.value === 'Keep this draft',
  )
  assert.equal((await cmd(h, 'view')).assignment.id, before.assignment.id)
  assert.ok(await h.locator('#previousMeme').isDisabled())
  assert.equal(await h.locator('[data-save]').count(), 0)
  assert.equal(
    await h
      .locator('.chips .pill')
      .allTextContents()
      .then((a) => a.includes('Normal')),
    false,
  )
  await h.locator('.submit').click()
  await h.locator('.wait-player.complete').waitFor()
  assert.equal(await h.locator('.wait-player.working').count(), 2)
  await g.locator('.submit').click()
  await h.waitForFunction(() => document.querySelectorAll('.wait-player.complete').length === 2)
  await h.waitForFunction(() => window.tones.filter((x) => x[0] === 620).length >= 2)
  await k.locator('.submit').click()
  await Promise.all(pages.map((p) => p.locator('#reveal .stage').waitFor()))
  const voters = []
  for (const p of pages) if (await p.locator('#up').count()) voters.push(p)
  assert.equal(voters.length, 2)
  const [first, second] = voters
  const contained = await second.locator('#reveal').evaluate((el) => {
    el.scrollTop = el.scrollHeight
    const stage = el.firstChild,
      canvas = stage.querySelector('canvas'),
      img = stage.querySelector('img')
    return (
      el.scrollTop === 0 &&
      el.scrollHeight <= el.clientHeight + 1 &&
      img.clientHeight === canvas.clientHeight &&
      img.clientWidth === canvas.clientWidth
    )
  })
  assert.ok(contained)
  assert.equal(
    await second.locator('#down').evaluate((el) => getComputedStyle(el).backgroundColor),
    'rgb(255, 146, 143)',
  )
  await first.locator('#giveBuddy').click()
  await first.locator('#down').click()
  await second.locator('#meh').click()
  await first.getByText('✓ Meme Buddy awarded').waitFor()
  await second.getByText('✓ Vote received.').waitFor()
  for (const size of [
    { width: 320, height: 568 },
    { width: 667, height: 375 },
    { width: 820, height: 1180 },
  ]) {
    await second.setViewportSize(size)
    await second.evaluate(
      () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))),
    )
    const fits = await second.evaluate(() => {
      const stage = document.querySelector('#reveal .stage'),
        dock = document.querySelector('.vote-dock'),
        votes = [...document.querySelectorAll('.vote-buttons button')].map((b) =>
          b.getBoundingClientRect(),
        )
      return (
        stage.clientHeight + dock.offsetHeight < innerHeight &&
        document.documentElement.scrollWidth <= innerWidth + 1 &&
        votes.every((b, i) => !i || votes[i - 1].right <= b.left)
      )
    })
    assert.ok(fits, 'Voting fits ' + size.width + ' × ' + size.height)
  }
  const windowVotes = await cmd(first, 'view')
  assert.equal(windowVotes.card.choice, -1)
  assert.equal(windowVotes.card.myBuddy, true)
  assert.ok(windowVotes.deadline - windowVotes.now <= 3000)
  await first.locator('.interval').waitFor()
  await Promise.all(pages.map((p) => p.locator('.interval').waitFor()))
  const gap = await cmd(h, 'view')
  assert.equal(gap.phase, 'intermission')
  assert.equal(gap.card, null)
  assert.ok(gap.prefetch)
  await first.locator('#reveal').waitFor()
  const next = await cmd(first, 'view')
  assert.equal(next.cursor, 1)
  assert.ok(next.deadline - next.now > 5000)
  await first.locator('.enlarge').click()
  await first.locator('.expanded-picture .stage').waitFor()
  await first.locator('#closeDialog').click()
  await first.getByRole('heading', { name: 'Round results', exact: true }).waitFor()
  for (const p of pages) {
    await p.locator('.gallery article').nth(2).waitFor()
    const scores = (await p.locator('.meme-score').allTextContents()).map((s) =>
      parseInt(s.replaceAll(',', ''), 10),
    )
    assert.deepEqual(scores, [0, 0, -490])
    assert.deepEqual(await p.locator('.place').allTextContents(), ['#1', '#1', '#3'])
    assert.equal(await p.locator('.buddy-line span').count(), 1)
  }
  await first.locator('footer [data-nav=settings]').click()
  await first.locator('[data-pref=muteAll]').check()
  assert.equal(
    await first.evaluate(() => JSON.parse(localStorage.getItem('mpg-profile')).muteAll),
    true,
  )
  console.log(
    'Three browsers verified safe shuffle, layout and timer, waiting updates, menu audio, warning tones, tall media, down/neutral voting, separate Buddy, synchronized buffer and fresh deadline.',
  )
} finally {
  await browser.close()
}
