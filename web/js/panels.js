// Detect strong, continuous interior gutters without uploading the image for analysis.
function separators(pixels, w, h, vertical) {
  const length = vertical ? w : h,
    cross = vertical ? h : w,
    runs = []
  let first = -1
  for (let n = 0; n <= length; n++) {
    let isLine = false
    if (n > length * 0.1 && n < length * 0.9) {
      let pale = 0,
        dark = 0
      for (let k = 2; k < cross - 2; k++) {
        const idx = (vertical ? k * w + n : n * w + k) * 4,
          a = pixels[idx + 3]
        const min = Math.min(...pixels.subarray(idx, idx + 3)),
          max = Math.max(...pixels.subarray(idx, idx + 3))
        if (a < 40 || min > 237) pale++
        if (a > 240 && max < 28) dark++
      }
      isLine = Math.max(pale, dark) > (cross - 4) * 0.965
    }
    if (isLine && first < 0) first = n
    if (!isLine && first >= 0) {
      if (n - first <= length * 0.07) runs.push((first + n - 1) / 2 / length)
      first = -1
    }
  }
  return runs.filter((v, i) => !i || v - runs[i - 1] > 0.11)
}
export function panelLayout(pixels, w, h, count) {
  const x = [0, ...separators(pixels, w, h, true), 1],
    y = [0, ...separators(pixels, w, h, false), 1]
  if ((x.length - 1) * (y.length - 1) !== count || count < 2) return null
  const boxes = []
  for (let j = 0; j < y.length - 1; j++)
    for (let i = 0; i < x.length - 1; i++) {
      const pw = x[i + 1] - x[i],
        ph = y[j + 1] - y[j]
      boxes.push({ x: x[i] + pw * 0.04, y: y[j] + ph * 0.57, w: pw * 0.92, h: ph * 0.36 })
    }
  return boxes
}
export async function inspectPanels(t, url) {
  if (!url || t.kind === 'gif' || t.box_count < 2) return null
  try {
    const r = await fetch(url, { signal: AbortSignal.timeout(1200) })
    if (!r.ok) return null
    const bitmap = await createImageBitmap(await r.blob())
    try {
      const w = 120,
        h = Math.max(24, Math.min(200, Math.round((w * t.height) / t.width)))
      const canvas = document.createElement('canvas')
      canvas.width = w
      canvas.height = h
      const ctx = canvas.getContext('2d', { willReadFrequently: true })
      ctx.drawImage(bitmap, 0, 0, w, h)
      return panelLayout(ctx.getImageData(0, 0, w, h).data, w, h, t.box_count)
    } finally {
      bitmap.close()
    }
  } catch {
    return null
  }
}
