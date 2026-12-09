import { paint } from './editor.js'
import { esc, download } from './common.js'
function blobOf(c) {
  return new Promise((ok, no) =>
    c.toBlob((b) => (b ? ok(b) : no(Error('Canvas export failed'))), 'image/png'),
  )
}
function dataURL(blob) {
  return new Promise((ok, no) => {
    const f = new FileReader()
    f.onload = () => ok(f.result)
    f.onerror = no
    f.readAsDataURL(blob)
  })
}
async function movie(t, blob, layer) {
  if (
    !window.MediaRecorder ||
    !HTMLCanvasElement.prototype.captureStream ||
    !MediaRecorder.isTypeSupported('video/webm')
  )
    throw Error('WebM recording is unavailable in this browser')
  const canvas = document.createElement('canvas')
  canvas.width = layer.width
  canvas.height = layer.height
  const ctx = canvas.getContext('2d')
  let source, decoder, frame, url, stream, rec
  try {
    let duration = 0,
      frames = [],
      i = 0
    if (blob.type.includes('video') || /\.mp4/.test(t.url)) {
      source = document.createElement('video')
      source.muted = true
      source.playsInline = true
      url = URL.createObjectURL(blob)
      source.src = url
      await source.play()
      duration = source.duration * 1000
      if (!Number.isFinite(duration) || duration > 20000)
        throw Error('Use the full-length browser export for long clips')
    } else {
      if (!window.ImageDecoder) throw Error('Animated image decoding unavailable')
      decoder = new ImageDecoder({ data: await blob.arrayBuffer(), type: 'image/gif' })
      await decoder.tracks.ready
      for (let n = 0; n < decoder.tracks.selectedTrack.frameCount && duration < 20000; n++) {
        const { image } = await decoder.decode({ frameIndex: n })
        duration += Math.max(20, (image.duration || 100000) / 1000)
        frames.push(duration)
        image.close()
      }
    }
    stream = canvas.captureStream(24)
    rec = new MediaRecorder(stream, { mimeType: 'video/webm' })
    const chunks = []
    rec.ondataavailable = (e) => {
      if (e.data.size) chunks.push(e.data)
    }
    const done = new Promise((ok, no) => {
      rec.onstop = () => ok(new Blob(chunks, { type: 'video/webm' }))
      rec.onerror = () => no(Error('Recording failed'))
    })
    rec.start()
    const start = performance.now()
    do {
      const elapsed = performance.now() - start
      if (decoder) {
        while (i < frames.length - 1 && elapsed > frames[i]) i++
        frame = (await decoder.decode({ frameIndex: i })).image
      }
      ctx.drawImage(frame || source, 0, 0, canvas.width, canvas.height)
      ctx.drawImage(layer, 0, 0)
      frame?.close()
      frame = null
      await new Promise((resolve) => setTimeout(resolve, 42))
    } while (performance.now() - start < duration)
    rec.stop()
    return await done
  } finally {
    frame?.close()
    if (rec?.state === 'recording') rec.stop()
    stream?.getTracks().forEach((t) => t.stop())
    source?.pause()
    decoder?.close()
    if (url) URL.revokeObjectURL(url)
  }
}
export async function renderFile(t, url, boxes, preferMovie = true) {
  if (!t) throw Error('This shared photo was removed')
  const overlay = document.createElement('canvas')
  overlay.width = Math.max(1, Math.round(Math.min(1600, (1800 * t.width) / t.height)))
  overlay.height = Math.max(1, Math.round((overlay.width * t.height) / t.width))
  paint(overlay, boxes)
  let blob
  try {
    const r = await fetch(url, { signal: AbortSignal.timeout(12000) })
    if (r.ok) blob = await r.blob()
  } catch {}
  if (blob && t.kind !== 'gif' && !/\.(mp4|gif)$/i.test(t.url)) {
    const im = new Image(),
      src = URL.createObjectURL(blob)
    try {
      im.src = src
      await im.decode()
      const c = document.createElement('canvas')
      c.width = overlay.width
      c.height = overlay.height
      const ctx = c.getContext('2d')
      ctx.drawImage(im, 0, 0, c.width, c.height)
      ctx.drawImage(overlay, 0, 0)
      return { blob: await blobOf(c), ext: 'png' }
    } finally {
      URL.revokeObjectURL(src)
    }
  }
  if (blob && (blob.type === 'image/gif' || /\.gif$/i.test(t.url)))
    try {
      return { blob: await (await import('./gif.js')).encodeGif(blob, { overlay }), ext: 'gif' }
    } catch {}
  if (blob && preferMovie)
    try {
      return { blob: await movie(t, blob, overlay), ext: 'webm' }
    } catch {}
  if (!blob && !/^https:\/\/i\.imgflip\.com\//.test(url)) throw Error('Photo bytes are unavailable')
  const source = blob ? await dataURL(blob) : url,
    video = /\.mp4/i.test(t.url)
  const html =
    '<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>' +
    esc(t.name) +
    '</title><style>body{margin:0;background:#211e2d;color:white;font:16px system-ui}main{position:relative;width:min(100vw,calc(92vh * ' +
    t.width +
    '/' +
    t.height +
    '));margin:auto}img,video{display:block;width:100%}.text{position:absolute;inset:0}a{color:white}</style><main>' +
    (video
      ? '<video muted autoplay loop playsinline controls src="' + esc(source) + '"></video>'
      : '<img src="' + esc(source) + '" alt="' + esc(t.name) + '">') +
    '<img class="text" alt="Captions" src="' +
    overlay.toDataURL() +
    '"></main>' +
    (/^https:\/\/i\.imgflip\.com\//.test(t.url)
      ? '<a href="https://imgflip.com/">Template via Imgflip</a>'
      : '')
  return {
    blob: new Blob([html], { type: 'text/html' }),
    ext: 'html',
    note: blob ? 'Animated browser copy' : 'Linked browser copy • internet required',
  }
}
export async function exportOne(t, url, boxes) {
  const f = await renderFile(t, url, boxes)
  download(f.blob, 'caption-club.' + f.ext)
  return f.note || f.ext.toUpperCase() + ' downloaded'
}
