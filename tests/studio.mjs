import assert from 'node:assert/strict'
import { root, checkDrive } from '../scripts/drive.js'
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright')
checkDrive()
const browser = await chromium.launch()
try {
  const p = await browser.newPage({ viewport: { width: 820, height: 1180 }, hasTouch: true })
  p.setDefaultTimeout(15000)
  const errors = []
  p.on('pageerror', (e) => errors.push(e.message))
  await p.goto(process.env.TEST_URL || 'http://127.0.0.1:4173')
  await p.locator('.menu-card[data-nav=help]').click()
  await p.locator('#closeDialog').click()
  await p.locator('.menu-card[data-nav=settings]').click()
  await p.locator('[data-pref=sound]').uncheck()
  await p.locator('[data-pref=music]').check()
  await p.locator('[data-pref=music]').uncheck()
  await p.locator('#closeDialog').click()
  await p.locator('.menu-card[data-nav=packs]').click()
  p.once('dialog', (d) => d.accept('Family'))
  await p.locator('#newpack').click()
  await p.getByRole('option', { name: 'Family' }).waitFor({ state: 'attached' })
  const png = await p.evaluate(() => {
    const c = document.createElement('canvas')
    c.width = 40
    c.height = 20
    const ctx = c.getContext('2d')
    ctx.fillStyle = 'coral'
    ctx.fillRect(0, 0, 40, 20)
    return c.toDataURL().split(',')[1]
  })
  await p
    .locator('#files')
    .setInputFiles(
      ['First.png', 'Second.png'].map((name) => ({
        name,
        mimeType: 'image/png',
        buffer: Buffer.from(png, 'base64'),
      })),
    )
  await p.locator('#confirmImport').click()
  await p.locator('.photocard').nth(1).waitFor()
  await p.locator('.photocard>button').first().click()
  await p.locator('#photoName').fill('Family portrait')
  await p.locator('#fav').check()
  await p.locator('#save').click()
  await p.locator('#favorites').check()
  await p.locator('.photocard>button').first().click()
  await p.locator('#crop').click()
  await p.locator('#turn').selectOption('1')
  await p.locator('#applyCrop').click()
  await p.locator('#dialog').waitFor({ state: 'hidden' })
  await p.locator('#sort').selectOption('name')
  await p.locator('#search').fill('Family portrait')
  await p.locator('.photocard>button').click()
  await p.locator('#duplicate').click()
  await p.locator('#dialog').waitFor({ state: 'hidden' })
  await p.locator('#search').fill('copy')
  await p.locator('.photocard>button').click()
  await p.locator('#layout').click()
  await p.locator('textarea').first().fill('Hello!')
  await p.locator('[data-add]').click()
  await p.locator('[data-undo]').click()
  assert.equal(await p.locator('.caption-fields textarea').count(), 2)
  await p.locator('[data-redo]').click()
  await p.locator('.styler').evaluate((n) => (n.parentElement.open = true))
  await p.locator('[data-key=font]').selectOption('Georgia')
  await p.locator('[data-delete]').click()
  await p.locator('[data-reset]').click()
  await p.locator('textarea').first().fill('Family photo')
  const evt = p.waitForEvent('download')
  await p.locator('.submit').click()
  assert.match((await evt).suggestedFilename(), /\.png$/)
  await p.locator('#closeDialog').click()
  await p.locator('#search').fill('copy')
  await p.locator('input[data-select]').check()
  p.once('dialog', (d) => d.accept())
  await p.locator('#batch').click()
  await p.locator('#search').fill('copy')
  await p.getByText('No matching photos').waitFor()
  await p.locator('#search').fill('')
  await p.locator('#templateStudio').click()
  await p.locator('#presetChoice').selectOption({ label: 'Drake Hotline Bling' })
  await p.locator('#openPreset').click()
  await p.locator('.caption-fields textarea').first().fill('My first idea')
  await p.locator('[data-save]').click()
  await p.locator('#closeDialog').click()
  const e = p.waitForEvent('download')
  await p.locator('#exportLayouts').click()
  await (await e).saveAs(root + '/test-results/test-layouts.json')
  await p.locator('#restoreLayouts').setInputFiles(root + '/test-results/test-layouts.json')
  assert.deepEqual(errors, [])
  console.log(
    'Tablet Studio controls, batch import, search, sorting controls, favorites, crop, duplicate, deletion, caption tools, static PNG and preset backup passed',
  )
} finally {
  await browser.close()
}
