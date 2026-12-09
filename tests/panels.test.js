import test from 'node:test'
import assert from 'node:assert/strict'
import { panelLayout } from '../web/js/panels.js'
test('local panel detection finds two or four gutters and ignores flat backgrounds', () => {
  for (const count of [2, 4]) {
    const w = 80,
      h = 100,
      p = new Uint8ClampedArray(w * h * 4)
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        const idx = 4 * (y * w + x),
          v = y === 52 || (count === 4 && x === 31) ? 255 : 120
        p.set([v, v, v, 255], idx)
      }
    const b = panelLayout(p, w, h, count)
    assert.equal(b.length, count)
    assert.ok(b.every((c) => c.x + c.w <= 1 && c.y + c.h <= 1))
  }
  assert.equal(panelLayout(new Uint8ClampedArray(80 * 80 * 4), 80, 80, 3), null)
})
