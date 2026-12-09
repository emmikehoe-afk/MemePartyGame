import assert from 'node:assert/strict'
import { resolve } from 'node:path'
import { existsSync } from 'node:fs'
const engines = await import(process.env.PLAYWRIGHT_MODULE || 'playwright'),
  engine = process.env.TEST_ENGINE || 'chromium'
const b = await engines[engine].launch()
try {
  const p = await b.newPage({ viewport: { width: 320, height: 568 } }),
    errors = []
  p.on('pageerror', (e) => errors.push(e.message))
  await p.goto(process.env.TEST_URL || 'http://127.0.0.1:4173/')
  const sizes = [
    [320, 568],
    [375, 667],
    [667, 375],
    [820, 1180],
    [1280, 850],
  ]
  async function dimensions() {
    for (const [width, height] of sizes) {
      await p.setViewportSize({ width, height })
      assert.ok(
        await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1),
        'Horizontal overflow at ' + width,
      )
    }
  }
  await dimensions()
  await p.locator('.menu-card[data-nav=settings]').click()
  await dimensions()
  await p.locator('#editProfile').click()
  async function drop(target, names) {
    await p.locator(target).evaluate((el, names) => {
      const canvas = document.createElement('canvas')
      canvas.width = 45
      canvas.height = 180
      const bytes = Uint8Array.from(atob(canvas.toDataURL('image/png').split(',')[1]), (c) =>
        c.charCodeAt(0),
      )
      const dt = new DataTransfer()
      for (const name of names) dt.items.add(new File([bytes], name, { type: '' }))
      el.dispatchEvent(new DragEvent('drop', { dataTransfer: dt, bubbles: true, cancelable: true }))
    }, names)
  }
  await drop('#cropTools', ['Portrait.png'])
  await p.locator('#cropTools canvas:visible').waitFor()
  await dimensions()
  await p.locator('#nick').fill('Import check')
  await p.locator('#identity button.primary').click()
  assert.ok((await p.locator('#profile img').getAttribute('src')).startsWith('data:image/jpeg'))
  await p.locator('.menu-card[data-nav=studio]').click()
  await dimensions()
  await drop('#app', ['Panel One.png', 'Panel Two.png'])
  await p.locator('#confirmImport').waitFor()
  assert.equal(await p.locator('#dialog figure').count(), 2)
  await p.locator('#confirmImport').click()
  await p.locator('.photocard').nth(1).waitFor()
  const path = resolve('test-results/import-fixture.heic')
  if (existsSync(path)) {
    const picker = p.waitForEvent('filechooser')
    await p.locator('#files').click()
    await (await picker).setFiles(path)
    await p.locator('#confirmImport').waitFor()
    if (await p.locator('#confirmImport').isEnabled()) {
      await p.locator('#confirmImport').click()
      await p.locator('.photocard').nth(2).waitFor()
      console.log(engine + ' decoded, previewed and saved the HEIC fixture')
    } else {
      assert.match(await p.locator('#dialog').innerText(), /export it as JPEG/i)
      console.log(engine + ' displayed the JPEG export fallback for HEIC')
    }
  }
  assert.deepEqual(errors, [])
  console.log(engine + ' verified two-file drop, profile drop, pack preview and five screen sizes')
} finally {
  await b.close()
}
