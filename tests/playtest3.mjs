import assert from 'node:assert/strict'
import { resolve } from 'node:path'
const engines = await import(process.env.PLAYWRIGHT_MODULE || 'playwright')
const browser = await engines[process.env.TEST_ENGINE || 'chromium'].launch()
const base = process.env.TEST_URL || 'http://127.0.0.1:4173/'
const errors = []
try {
  const pages = []
  for (const [i, size] of [
    { width: 1440, height: 900 },
    { width: 320, height: 568 },
    { width: 667, height: 375 },
    { width: 820, height: 1180 },
  ].entries()) {
    const p = await browser.newPage({ viewport: size, hasTouch: i > 0, reducedMotion: 'reduce' })
    p.on('pageerror', (e) => errors.push(e.message))
    await p.goto(base)
    await p.locator('#create').waitFor()
    pages.push(p)
  }
  const [host, ...guests] = pages
  const call = (p, args) =>
    p.evaluate(async (args) => (await import('./js/api.js')).call(args), args)
  let state = await call(host, { op: 'create', name: 'Alex' })
  const code = state.code
  const command = (p, op, extra = {}) => call(p, { code, op, stamp: state.stamp, ...extra })
  const names = ['Alex', 'Blair', 'Casey', 'Drew']
  for (const [i, p] of guests.entries()) await command(p, 'join', { name: names[i + 1] })
  await Promise.all(
    pages.map(async (p, i) => {
      await p.evaluate(
        async ({ code, name, dark }) => {
          const { prefs, savePrefs } = await import('./js/common.js')
          Object.assign(prefs, { name, theme: dark ? 'dark' : 'light' })
          savePrefs()
          sessionStorage.setItem('mpg-room', code)
        },
        { code, name: names[i], dark: i > 0 },
      )
      await p.reload()
      await p.locator('.roomcode').waitFor()
    }),
  )
  async function change(setting, value) {
    const locator = host.locator('[data-setting=' + setting + ']')
    const data = await locator.evaluate((el, value) => {
      el.scrollIntoView({ block: 'center' })
      el.focus({ preventScroll: true })
      const y = window.scrollY
      const previous = el.value
      if (el.type === 'checkbox') el.checked = value
      else el.value = String(value)
      el.dispatchEvent(new Event('change', { bubbles: true }))
      window.lastSetting = el
      return { y, previous }
    }, value)
    await host.waitForFunction(
      async ({ setting, value, code }) => {
        const { call } = await import('./js/api.js')
        return (await call({ op: 'view', code })).settings[setting] === value
      },
      { setting, value, code },
    )
    await host.locator('#roomSettings[aria-busy=false]').waitFor({ state: 'attached' })
    const stability = await locator.evaluate(
      (el, y) => ({
        same: el === window.lastSetting,
        focused: document.activeElement === el,
        focus: document.activeElement?.dataset.setting,
        before: y,
        after: scrollY,
      }),
      data.y,
    )
    assert.ok(
      stability.same && stability.focused && Math.abs(stability.before - stability.after) <= 1,
      setting + ' ' + JSON.stringify(stability),
    )
  }
  await change('mode', 'topics')
  await change('topics', 'A very urgent sandwich')
  await change('source', 'images')
  await change('rounds', 2)
  await change('caption', 20)
  await host.locator('#moreRules summary').click()
  const toggles = [
    'late',
    'ready',
    'recent',
    'uploads',
    'replace',
    'negative',
    'buddy',
    'progress',
    'family',
    'unlocked',
    'early',
    'shuffle',
  ]
  for (const k of toggles) {
    const before = await host.locator('[data-setting=' + k + ']').isChecked()
    await change(k, !before)
    await change(k, before)
  }
  for (const [k, v] of [
    ['capacity', 9],
    ['voting', 10],
    ['buffer', 3],
    ['shuffleLimit', 4],
    ['results', 8],
    ['gif', 25],
  ])
    await change(k, v)
  await change('mode', 'same')
  await host.locator('[data-setting=fixed] option').nth(1).waitFor({ state: 'attached' })
  const fixed = await host.locator('[data-setting=fixed] option').nth(1).getAttribute('value')
  await change('fixed', fixed)
  await change('mode', 'normal')
  await host.locator('footer [data-nav=settings]').click()
  const prefs = host.locator('#dialog')
  await prefs.locator('[data-pref=theme]').selectOption('dark')
  for (const name of ['motion', 'sound', 'warnings', 'muteAll']) {
    const item = prefs.locator('[data-pref=' + name + ']')
    const checked = await item.isChecked()
    await item.setChecked(!checked)
    await item.setChecked(checked)
  }
  await prefs.locator('#muteMusic').check()
  await prefs.locator('#muteMusic').uncheck()
  await prefs.locator('[data-pref=musicVolume]').fill('0.28')
  await prefs.locator('[data-pref=volume]').fill('0.45')
  assert.equal(await prefs.getByRole('heading', { name: 'Settings', exact: true }).count(), 1)
  await prefs.locator('#closeDialog').click()
  assert.equal(await host.locator('html').getAttribute('data-theme'), 'dark')

  state = await command(host, 'view')
  const fixture = {
    id: '531',
    name: 'Panel',
    url: 'https://i.imgflip.com/1g8my4.jpg',
    width: 440,
    height: 600,
    box_count: 2,
  }
  state = await command(host, 'start', { pool: [fixture] })
  for (let round = 1; round <= 2; round++) {
    await Promise.all(pages.map((p) => p.locator('.caption-fields textarea').first().waitFor()))
    state = await command(host, 'view')
    assert.equal(state.round, round)
    if (round === 2) {
      await host.getByRole('button', { name: 'Round history' }).click()
      await host.locator('#pastResults .gallery article').nth(3).waitFor()
      await host.locator('#closeDialog').click()
    }
    await Promise.all(
      pages.map(async (p, i) => {
        await p
          .locator('.caption-fields textarea')
          .first()
          .fill(names[i] + ' caption')
        await p.locator('.submit').click()
      }),
    )
    for (let reveal = 0; reveal < 4; reveal++) {
      await host
        .getByRole('heading', { name: 'Reveal ' + (reveal + 1) + ' of 4', exact: true })
        .waitFor()
      state = await command(host, 'view')
      const ballot = await Promise.all(pages.map((p) => command(p, 'view')))
      const eligible = pages.filter((_, i) => !ballot[i].card.mine)
      const card = state.card.id
      if (reveal === 0) await command(eligible[0], 'buddy', { card })
      await Promise.all(
        eligible.map((p, i) =>
          command(p, 'vote', { card, value: reveal < 2 ? 1 : reveal === 2 ? 0 : -1 }),
        ),
      )
      const shortened = await command(host, 'view')
      assert.ok(shortened.deadline - shortened.now <= 3000)
      if (reveal === 0) await command(eligible[1], 'buddy', { card })
      if (reveal < 3)
        await host.getByRole('heading', { name: 'Next meme…', exact: true, level: 1 }).waitFor()
    }
    await Promise.all(
      pages.map((p) => p.getByRole('heading', { name: 'Round results', exact: true }).waitFor()),
    )
    if (round === 1) {
      state = await command(host, 'view')
      const deadline = state.deadline
      await host.locator('#pause').click()
      await host.getByRole('button', { name: 'Resume', exact: true }).waitFor()
      assert.equal(await host.locator('#game .gallery article').count(), 4)
      await host.locator('#pause').click()
      const resumed = await command(host, 'view')
      assert.ok(resumed.deadline >= deadline)
    }
    for (const p of pages) {
      assert.equal(await p.locator('#game .gallery article').count(), 4)
      const geometry = await p.evaluate(() => {
        const rect = (n) => document.querySelector(n).getBoundingClientRect()
        const [first, second, third] = [1, 2, 3].map((n) => rect('.podium-' + n + ' .avatar'))
        return {
          fits: document.documentElement.scrollWidth <= innerWidth + 1,
          order:
            second.left < first.left &&
            first.left < third.left &&
            first.width > second.width &&
            second.width > third.width,
          scoreBelow: rect('.podium-1 .podium-score').top > rect('.podium-1 .podium-name').top,
          remainingInline:
            Math.abs(rect('.rank-byline span').top - rect('.rank-byline strong').top) < 16,
          startsBeforeGallery: rect('.podium').bottom < rect('.gallery').top,
        }
      })
      assert.ok(Object.values(geometry).every(Boolean), JSON.stringify(geometry))
      if (round === 1 && p === guests[0])
        await p.screenshot({ path: resolve('test-results/podium-phone.png'), fullPage: true })
      if (round === 1 && p === host)
        await p.screenshot({ path: resolve('test-results/podium-desktop.png') })
      assert.equal(await p.locator('#advance').count(), 0)
    }
  }
  await Promise.all(
    pages.map((p) => p.getByRole('heading', { name: 'Final gallery', exact: true }).waitFor()),
  )
  assert.equal(await host.locator('#game .gallery article').count(), 8)
  assert.deepEqual(errors, [])
  console.log(
    'Four browsers verified settings focus and scroll, synchronized two-round auto progression, live round history, podium geometry, inline standings, Buddy before voting and full final gallery.',
  )
} finally {
  await browser.close()
}
