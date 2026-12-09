import assert from 'node:assert/strict'
import { root, checkDrive } from '../scripts/drive.js'
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright')
checkDrive()
const browser = await chromium.launch()
try {
  const p = await browser.newPage({ viewport: { width: 1250, height: 1050 } })
  await p.goto(process.env.TEST_URL || 'http://127.0.0.1:4173')
  await p.locator('#create').waitFor()
  const measured = await p.evaluate(async () => {
    const ts = await (await fetch('./data/catalog.json')).json(),
      presets = await (await fetch('./data/template-layouts.json')).json(),
      { layout, stage } = await import('./js/editor.js')
    const grid = document.createElement('div')
    grid.style.cssText = 'display:grid;grid-template-columns:repeat(5,1fr);gap:5px'
    document.body.replaceChildren(grid)
    const samples = await Promise.all(
      Object.keys(presets).map(async (id) => {
        const t = ts.find((t) => t.id === id)
        if (!t) return null
        const box = document.createElement('div'),
          im = new Image()
        im.src = t.url
        const available = await im.decode().then(
          () => true,
          () => false,
        )
        const layouts = await layout(t)
        box.innerHTML = '<small></small>'
        box.firstChild.textContent = t.name
        const s = stage(
          t,
          t.url,
          layouts.map((b, i) => ({ ...b, text: String(i + 1) })),
        )
        s.style.width = 'min(100%, calc(155px * ' + t.width / t.height + '))'
        box.append(s)
        grid.append(box)
        return { id, available, boxes: layouts.length, expected: t.box_count }
      }),
    )
    const autoplay = ts
      .filter((t) => t.url.endsWith('.mp4'))
      .slice(0, 2)
      .map((t) => {
        const display = stage(t, t.url, [])
        display.style.width = '180px'
        document.body.prepend(display)
        return display.querySelector('video')
      })
    await Promise.all(
      autoplay.map(
        (video) =>
          new Promise((resolve, reject) => {
            const timer = setTimeout(() => reject(Error('Imgflip clip did not autoplay')), 10000)
            if (video.currentTime > 0) {
              clearTimeout(timer)
              resolve()
            }
            video.addEventListener(
              'timeupdate',
              () => {
                clearTimeout(timer)
                resolve()
              },
              { once: true },
            )
          }),
      ),
    )
    return { samples: samples.filter(Boolean), video: autoplay.map((v) => v.currentTime) }
  })
  await p.screenshot({ path: root + '/test-results/template-inspection.png' })
  assert.equal(measured.video.length, 2)
  assert.ok(measured.video.every((time) => time > 0))
  assert.ok(measured.samples.every((s) => s.available && s.boxes === s.expected))
  console.log(
    measured.samples.length +
      ' live template layouts inspected; Imgflip animated playback advanced ' +
      measured.video.map((time) => time.toFixed(2) + 's').join(' and ') +
      ' across two clips',
  )
  const exports = await p.evaluate(async () => {
    const { renderFile } = await import('./js/exports.js'),
      ts = await (await fetch('./data/catalog.json')).json()
    const t = ts.find((x) => x.url.endsWith('.jpg')),
      m = ts.find((x) => x.url.endsWith('.mp4'))
    const still = await renderFile(t, t.url, []),
      clip = await renderFile({ ...m, kind: 'gif' }, m.url, [])
    return { still: still.ext, clip: clip.ext, clipSize: clip.blob.size }
  })
  assert.ok(['png', 'html'].includes(exports.still))
  assert.ok(['webm', 'html'].includes(exports.clip) && exports.clipSize > 100)
  console.log('Live remote export formats:', exports)
  const gif = await p.evaluate(async () => {
    const bytes = Uint8Array.from(
      atob(
        'R0lGODlhCAAIAIEAAP8AAAAAAAAAAAAAACH/C05FVFNDQVBFMi4wAwEAAAAh+QQADAAAACwAAAAACAAIAAAIDwABCBxIsKDBgwgTKkwYEAAh+QQBDAABACwAAAAACAAIAIEAAP8AAAAAAAAAAAAIDwABCBxIsKDBgwgTKkwYEAA7',
      ),
      (c) => c.charCodeAt(0),
    )
    const { transform } = await import('./js/library.js'),
      { renderFile } = await import('./js/exports.js'),
      { parseGIF } = await import('./vendor/gif-codecs.js')
    const src = new Blob([bytes], { type: 'image/gif' }),
      edit = await transform(src, { turn: 1, crop: 0.5 })
    const f = await renderFile(
      {
        id: 'x',
        kind: 'gif',
        private: true,
        url: '',
        name: 'test',
        width: edit.width,
        height: edit.height,
      },
      URL.createObjectURL(edit.game),
      [],
    )
    const g = parseGIF(await f.blob.arrayBuffer())
    return [f.ext, g.lsd.width, g.lsd.height, g.frames.filter((f) => f.image).length]
  })
  assert.deepEqual(gif, ['gif', 4, 4, 2])
  console.log('Animated crop, rotation and GIF export preserved both frames')
} finally {
  await browser.close()
}
