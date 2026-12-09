import {
  parseGIF,
  decompressFrame,
  GIFEncoder,
  quantize,
  applyPalette,
} from '../vendor/gif-codecs.js'
export async function encodeGif(blob, { turn = 0, crop = 1, cx = 0.5, cy = 0.5, overlay } = {}) {
  const gif = parseGIF(await blob.arrayBuffer()),
    { width, height } = gif.lsd
  const canvas = (w, h) => {
    const c = document.createElement('canvas')
    c.width = w
    c.height = h
    return c
  }
  const source = canvas(width, height),
    ctx = source.getContext('2d', { willReadFrequently: true })
  const sw = Math.max(1, Math.round(width * crop)),
    sh = Math.max(1, Math.round(height * crop)),
    scale = Math.min(1, 960 / Math.max(sw, sh)),
    odd = turn % 2 !== 0
  const w = Math.max(1, Math.round((odd ? sh : sw) * scale)),
    h = Math.max(1, Math.round((odd ? sw : sh) * scale))
  const out = canvas(w, h),
    draw = out.getContext('2d', { willReadFrequently: true }),
    encoder = GIFEncoder()
  let previous, saved
  for (const raw of gif.frames.filter((f) => f.image)) {
    if (previous?.disposalType === 2) {
      const d = previous.dims
      ctx.clearRect(d.left, d.top, d.width, d.height)
    } else if (previous?.disposalType === 3 && saved) ctx.putImageData(saved, 0, 0)
    const fr = decompressFrame(raw, gif.gct, true),
      d = fr.dims
    saved = fr.disposalType === 3 ? ctx.getImageData(0, 0, width, height) : null
    const patch = canvas(d.width, d.height)
    patch.getContext('2d').putImageData(new ImageData(fr.patch, d.width, d.height), 0, 0)
    ctx.drawImage(patch, d.left, d.top)
    draw.clearRect(0, 0, w, h)
    draw.save()
    draw.translate(w / 2, h / 2)
    draw.rotate((turn * Math.PI) / 2)
    draw.drawImage(
      source,
      (width - sw) * cx,
      (height - sh) * cy,
      sw,
      sh,
      (-sw * scale) / 2,
      (-sh * scale) / 2,
      sw * scale,
      sh * scale,
    )
    draw.restore()
    if (overlay) draw.drawImage(overlay, 0, 0, w, h)
    const rgba = draw.getImageData(0, 0, w, h).data,
      palette = quantize(rgba, 256, { format: 'rgba4444', oneBitAlpha: true }),
      idx = palette.findIndex((p) => p[3] === 0)
    encoder.writeFrame(applyPalette(rgba, palette, 'rgba4444'), w, h, {
      palette,
      delay: fr.delay || 100,
      repeat: 0,
      dispose: 2,
      transparent: idx >= 0,
      transparentIndex: Math.max(0, idx),
    })
    previous = fr
    await new Promise((resolve) => setTimeout(resolve, 0))
  }
  encoder.finish()
  return new Blob([encoder.bytes()], { type: 'image/gif' })
}
