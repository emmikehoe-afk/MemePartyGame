import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import { root, checkDrive } from '../scripts/drive.js'
const engines = await import(process.env.PLAYWRIGHT_MODULE || 'playwright')
const engine = process.env.TEST_ENGINE || 'chromium'
checkDrive()
const base = process.env.TEST_URL || 'http://127.0.0.1:4173',
  output = root + '/test-results'
await fs.mkdir(output, { recursive: true })
const browser = await engines[engine].launch({ headless: true })
const errors = []
const fixture = Buffer.from(
  'R0lGODlhCAAIAIEAAP8AAAAAAAAAAAAAACH/C05FVFNDQVBFMi4wAwEAAAAh+QQADAAAACwAAAAACAAIAAAIDwABCBxIsKDBgwgTKkwYEAAh+QQBDAABACwAAAAACAAIAIEAAP8AAAAAAAAAAAAIDwABCBxIsKDBgwgTKkwYEAA7',
  'base64',
)
async function client(width, height) {
  const c = await browser.newContext({
    viewport: { width, height },
    isMobile: width < 500,
    hasTouch: width < 500,
    reducedMotion: 'reduce',
  })
  const p = await c.newPage()
  p.on('pageerror', (err) => errors.push(err.message))
  p.setDefaultTimeout(20000)
  await p.goto(base)
  await p.locator('#create').waitFor()
  return p
}
async function nickname(p, name) {
  await p.locator('#nick').fill(name)
  await p
    .locator('#cropTools input[type=file]')
    .setInputFiles({ name: 'avatar.gif', mimeType: 'image/gif', buffer: fixture })
  await p.locator('#cropTools canvas:visible').waitFor()
  await p.locator('#cropTools input[type=range]').first().fill('42')
  await p.locator('#identity button.primary').click()
}
async function overflow(p) {
  assert.ok(
    await p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1),
    'viewport overflow',
  )
}
try {
  const h = await client(1280, 850),
    g = await client(390, 844)
  await g.locator('.menu-card[data-nav=settings]').click()
  await g.locator('[data-pref=theme]').selectOption('dark')
  await g.reload()
  assert.equal(await g.locator('html').getAttribute('data-theme'), 'dark')
  await h.screenshot({ path: output + '/menu-desktop.png' })
  await g.screenshot({ path: output + '/menu-phone.png' })
  await overflow(g)
  await h.locator('.menu-card[data-nav=studio]').click()
  await h
    .locator('#files')
    .setInputFiles({ name: 'Club test.gif', mimeType: 'image/gif', buffer: fixture })
  await h.locator('#confirmImport').click()
  await h.locator('.photocard').waitFor()
  const exportEvent = h.waitForEvent('download')
  await h.locator('#backup').click()
  const zip = await exportEvent
  await zip.saveAs(output + '/test-pack.zip')
  await h.locator('#brand').click()
  await h.locator('#create').click()
  await nickname(h, 'Host Cat')
  await h.locator('.roomcode').waitFor()
  const code = await h.locator('.roomcode').innerText()
  console.log('Created room and imported GIF')
  const invite = new URL(base)
  invite.searchParams.set('room', code)
  await g.goto(invite.href)
  await g.locator('#joinForm button').click()
  await nickname(g, 'Guest Frog')
  await g.locator('.roomcode').waitFor()
  await h.locator('[data-setting=source]').selectOption('custom')
  await h.locator('input[data-pack]').check()
  await h.locator('[data-setting=mode]').selectOption('same')
  await h.locator('#sharePacks').click()
  await h.locator('#shared summary').waitFor()
  await h.locator('[data-setting=fixed]').selectOption({ label: 'Club test' })
  await h.locator('[data-setting=rounds]').fill('1')
  await h.locator('[data-setting=rounds]').press('Tab')
  await h.locator('#moreRules summary').click()
  await h.locator('[data-setting=voting]').fill('7')
  await h.locator('[data-setting=voting]').press('Tab')
  const resultsSeconds = h.locator('[data-setting=results]')
  await resultsSeconds.fill('6')
  await resultsSeconds.press('Tab')
  assert.equal(await h.locator('.person img[src^="data:image/jpeg"]').count(), 2)
  await h.locator('#start').click()
  await Promise.all([
    h.locator('.caption-fields textarea').first().waitFor(),
    g.locator('.caption-fields textarea').first().waitFor(),
  ])
  await h.locator('.caption-fields textarea').first().fill('Caption by cat')
  await h.reload()
  await h.locator('.caption-fields textarea').first().waitFor()
  assert.equal(await h.locator('.caption-fields textarea').first().inputValue(), 'Caption by cat')
  await g.locator('.caption-fields textarea').first().fill('Caption by frog')
  await overflow(g)
  await g.screenshot({ path: output + '/editor-phone.png' })
  const animated = g.locator('.editor .stage img')
  const frames = []
  for (let i = 0; i < 4; i++) {
    frames.push(await animated.screenshot({ animations: 'allow' }))
    await new Promise((resolve) => setTimeout(resolve, 105))
  }
  assert.ok(
    frames.some((frame) => !frame.equals(frames[0])),
    'Uploaded GIF animated without clicking',
  )
  await h.locator('.submit').click()
  await h.getByText('Meme received!').waitFor()
  assert.equal(await h.locator('.wait-player').count(), 2)
  assert.equal(await h.locator('.wait-player.working').count(), 1)
  assert.equal(await h.locator('#shuffleMeme').count(), 0)
  await g.locator('.submit').click()
  for (let i = 0; i < 2; i++) {
    const vote = await Promise.race(
      [h, g].map(async (p) => {
        await p.locator('#up').waitFor()
        return p
      }),
    )
    await vote.locator('#giveBuddy').waitFor()
    await vote.locator('#giveBuddy').click()
    await vote.locator('#up').click()
    await vote.getByText('✓ Meme Buddy awarded').waitFor()
    assert.equal(await vote.locator('#up').getAttribute('aria-pressed'), 'true')
    await vote.locator('#up').waitFor({ state: 'hidden' })
  }
  await h.getByRole('heading', { name: 'Round results', exact: true }).waitFor()
  await g.getByRole('heading', { name: 'Round results', exact: true }).waitFor()
  for (const p of [h, g]) {
    const cards = p.locator('.result-card')
    assert.equal(await cards.count(), 2)
    assert.equal(await p.locator('.result-card.winner:visible').count(), 2)
    const names = await cards.locator('.result-byline strong').allTextContents()
    const buddies = await cards.locator('.buddy-line span').allTextContents()
    assert.deepEqual([...names].sort(), ['Guest Frog', 'Host Cat'])
    assert.deepEqual(
      buddies,
      names.map((n) => (n === 'Guest Frog' ? 'Host Cat' : 'Guest Frog')),
    )
    assert.deepEqual(await cards.locator('.meme-score').allTextContents(), [
      '1,010 points',
      '1,010 points',
    ])
    assert.deepEqual(await cards.locator('.place').allTextContents(), ['#1', '#1'])
    await overflow(p)
  }
  await g.screenshot({ path: output + '/round-results-phone.png' })
  assert.equal(await h.locator('#advance').count(), 0)
  await h.getByRole('heading', { name: 'Final gallery', exact: true }).waitFor()
  await g.getByRole('heading', { name: 'Final gallery', exact: true }).waitFor()
  assert.equal(await h.locator('.gallery article').count(), 2)
  assert.equal(await h.locator('.podium-score').first().innerText(), '1,515 points')
  assert.deepEqual(await h.locator('.podium-place').allTextContents(), ['#1', '#1'])
  await h.locator('#nextEntry').click()
  assert.equal(await h.locator('.gallery article:visible').count(), 2)
  await h.locator('#prevEntry').click()
  const download = h.waitForEvent('download')
  await h.locator('#zip').click()
  await (await download).saveAs(output + '/test-gallery.zip')
  await h.screenshot({ path: output + '/final.png' })
  await h.locator('#toLobby').click()
  await h.locator('.roomcode').waitFor()
  await g.locator('#profile').click()
  await g.locator('.remove-portrait').click()
  await g.locator('#identity button.primary').click()
  await h.waitForFunction(
    () => document.querySelectorAll('.person img[src^="data:image/jpeg"]').length === 1,
  )
  await g.reload()
  await g.locator('.roomcode').waitFor()
  assert.ok((await g.locator('#profile img').getAttribute('src')).endsWith('.svg'))
  console.log(
    'Two browsers completed a private custom-GIF match, refresh, Buddy scoring, gallery ZIP and return to lobby',
  )
  const lib = await client(390, 844)
  await lib.locator('.menu-card[data-nav=packs]').click()
  await lib.locator('#restore').setInputFiles(output + '/test-pack.zip')
  await lib.locator('.photocard').waitFor()
  await lib.locator('.photocard>button').first().click()
  await lib.locator('#layout').click()
  await lib.locator('[data-add]').click()
  assert.equal(await lib.locator('.caption-fields textarea').count(), 3)
  await lib.locator('[data-save]').click()
  await lib.getByText('Default layout saved on this device', { exact: true }).waitFor()
  await lib.locator('#closeDialog').click()
  await lib.reload()
  await lib.locator('.menu-card[data-nav=studio]').click()
  await lib.locator('.photocard>button').click()
  await lib.locator('#layout').click()
  await lib.locator('.caption-fields textarea').first().waitFor()
  console.log('Restored caption count', await lib.locator('.caption-fields textarea').count())
  await lib.locator('.caption-fields textarea').nth(2).waitFor()
  assert.equal(await lib.locator('.caption-fields textarea').count(), 3)
  assert.deepEqual(errors, [])
  console.log(
    'Pack restoration, saved three-box layout, persistence, desktop and phone-sized checks passed',
  )
} finally {
  await browser.close()
}
