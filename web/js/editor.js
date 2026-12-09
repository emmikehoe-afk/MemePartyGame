import { $, $$, esc, guard, toast, download } from './common.js'
import { inspectPanels } from './panels.js'
import { get, put } from './library.js'
const presets = fetch('./data/template-layouts.json').then((r) => r.json())
export const fresh = (x = 0.08, y = 0.35, w = 0.84, h = 0.2) => ({
  text: '',
  x,
  y,
  w,
  h,
  rotation: 0,
  size: 0.07,
  align: 'center',
  upper: true,
  color: '#ffffff',
  stroke: '#111111',
  outline: 0.004,
  font: 'Impact',
})
export async function layout(t, url) {
  const saved = await get('layouts', t.localId || t.id),
    pre = (await presets)[t.id]
  if (saved || t.layout?.length) return structuredClone(saved?.boxes || t.layout)
  const n = Math.max(1, t.box_count || 2)
  const inferred = !pre && !t.private && !t.localId ? await inspectPanels(t, url) : null
  if (inferred) return inferred.map((b) => ({ ...fresh(), ...b }))
  return Array.from({ length: n }, (_, i) => {
    if (pre?.[i]) return { ...fresh(), ...pre[i] }
    if (n <= 2) return fresh(0.035, n === 1 ? 0.72 : i === 0 ? 0.025 : 0.75, 0.93, 0.22)
    const cols =
        t.width / t.height > 1.3 && n > 2
          ? Math.min(n, 3)
          : t.width / t.height > 0.75 && n >= 4
            ? 2
            : 1,
      rows = Math.ceil(n / cols)
    return fresh(
      (i % cols) / cols + 0.025,
      Math.floor(i / cols) / rows + 0.52 / rows,
      1 / cols - 0.05,
      0.42 / rows,
    )
  })
}
function lines(ctx, text, width) {
  const out = []
  for (const paragraph of text.split('\n')) {
    let line = ''
    for (const word of paragraph.split(/\s+/)) {
      if (line && ctx.measureText(line + ' ' + word).width > width) {
        out.push(line)
        line = ''
      }
      if (ctx.measureText(word).width > width) {
        for (const char of word) {
          if (line && ctx.measureText(line + char).width > width) {
            out.push(line)
            line = ''
          }
          line += char
        }
      } else line += (line ? ' ' : '') + word
    }
    out.push(line)
  }
  return out
}
export function paint(canvas, boxes) {
  canvas.setAttribute(
    'aria-label',
    boxes
      .map((b) => b.text)
      .filter(Boolean)
      .join(' / ') || 'Empty captions',
  )
  const c = canvas.getContext('2d'),
    W = canvas.width,
    H = canvas.height
  c.clearRect(0, 0, W, H)
  for (const b of boxes) {
    if (!b.text) continue
    const w = b.w * W,
      h = b.h * H
    c.save()
    c.translate((b.x + b.w / 2) * W, (b.y + b.h / 2) * H)
    c.rotate((b.rotation * Math.PI) / 180)
    c.beginPath()
    c.rect(-w / 2, -h / 2, w, h)
    c.clip()
    let sz = Math.max(1, b.size * W),
      list
    const words = b.upper ? b.text.toUpperCase() : b.text
    for (let i = 0; i < 70; i++) {
      c.font =
        '900 ' +
        sz +
        'px ' +
        (b.font === 'Impact'
          ? 'Impact, Haettenschweiler, "Arial Narrow", sans-serif'
          : '"' + b.font + '", sans-serif')
      list = lines(c, words, w * 0.97)
      if (list.length * sz * 1.12 <= h * 0.98 || sz <= 1) break
      sz *= 0.92
    }
    c.textBaseline = 'middle'
    c.textAlign = b.align
    c.lineJoin = 'round'
    c.fillStyle = b.color
    c.strokeStyle = b.stroke
    c.lineWidth = b.outline * W
    const x = b.align === 'left' ? -w * 0.485 : b.align === 'right' ? w * 0.485 : 0
    list.forEach((s, i) => {
      const y = (i - (list.length - 1) / 2) * sz * 1.12
      if (b.outline) c.strokeText(s, x, y)
      c.fillText(s, x, y)
    })
    c.restore()
  }
}
export function stage(t, url, boxes, edit = false) {
  const el = document.createElement('div')
  el.className = 'stage'
  el.style.aspectRatio = t.width + '/' + t.height
  el.style.setProperty('--aspect', t.width / t.height)
  const video = /\.mp4(?:$|\?)/i.test(url)
  const m = document.createElement(video ? 'video' : 'img')
  if (video) {
    m.autoplay = true
    m.muted = true
    m.loop = true
    m.playsInline = true
    m.defaultMuted = true
    m.setAttribute('muted', '')
    m.setAttribute('playsinline', '')
    m.addEventListener('canplay', () => m.play().catch(() => {}), { once: true })
  } else m.alt = t.name
  m.src = url
  el.append(m)
  const c = document.createElement('canvas')
  c.width = Math.max(1, Math.round(Math.min(1200, (1600 * t.width) / t.height)))
  c.height = Math.max(1, Math.round((c.width * t.height) / t.width))
  c.setAttribute('role', 'img')
  el.append(c)
  paint(c, boxes)
  m.onerror = () => {
    if (el.querySelector('.media-error')) return
    const n = document.createElement('div')
    n.className = 'media-error'
    n.textContent = 'Image unavailable. '
    const b = document.createElement('button')
    b.textContent = 'Retry image'
    b.onclick = () => {
      n.remove()
      m.src = url
    }
    n.append(b)
    el.prepend(n)
  }
  if (edit) el.classList.add('editable')
  return el
}
export function credit(t) {
  return t && !t.private && !t.localId && /^https:\/\/i\.imgflip\.com\//.test(t.url)
    ? '<a class="credit" href="https://imgflip.com/" target="_blank" rel="noopener">Template via Imgflip ↗</a>'
    : ''
}
export async function editor(
  container,
  t,
  url,
  {
    initial,
    onChange = () => {},
    onSubmit,
    onBroken,
    label = 'Submit meme',
    extra = '',
    showSave = true,
  } = {},
) {
  const base = await layout(t, url)
  let boxes = structuredClone(initial ?? base),
    selected = 0,
    past = [],
    future = []
  const snapshot = () => JSON.stringify(boxes)
  function remember() {
    past.push(snapshot())
    if (past.length > 70) past.shift()
    future = []
  }
  function changed() {
    onChange(structuredClone(boxes))
  }
  container.innerHTML =
    '<div class="editor"><div class="preview"><div class="picture"></div>' +
    (extra ? '<div class="meme-navigation">' + extra + '</div>' : '') +
    credit(t) +
    '</div><div class="tools"><div class="sectionline"><h3>Captions</h3><button data-add>＋ Add</button></div><div class="caption-fields"></div><details><summary>Style &amp; position</summary><div class="styler"></div></details><div class="edit-actions"><button data-undo>Undo</button><button data-redo>Redo</button><button data-reset>Reset layout</button>' +
    (showSave ? '<button data-save>Save layout</button>' : '') +
    '</div>' +
    '<button class="primary wide submit">' +
    esc(label) +
    '</button></div></div>'
  const el = stage(t, url, boxes, true)
  $('.picture', container).append(el)
  const c = $('canvas', el)
  if (onBroken) {
    const media = el.querySelector('img,video')
    media.addEventListener('error', () => {
      const n = el.querySelector('.media-error')
      if (n) {
        const b = document.createElement('button')
        b.textContent = 'Use original club artwork'
        b.onclick = guard(onBroken)
        n.append(b)
      }
    })
  }
  function update() {
    paint(c, boxes)
    $$('.box', el).forEach((b) => b.remove())
    boxes.forEach((b, i) => {
      const node = document.createElement('div')
      node.className = 'box' + (i === selected ? ' selected' : '')
      node.style.cssText =
        'left:' +
        100 * b.x +
        '%;top:' +
        100 * b.y +
        '%;width:' +
        100 * b.w +
        '%;height:' +
        100 * b.h +
        '%;transform:rotate(' +
        b.rotation +
        'deg)'
      node.innerHTML = '<span>' + String(i + 1) + '</span><i aria-label="Resize"></i>'
      el.append(node)
      node.onpointerdown = (e) => {
        e.preventDefault()
        selected = i
        remember()
        const from = { ...b },
          rect = el.getBoundingClientRect(),
          px = e.clientX,
          py = e.clientY,
          resize = e.target.tagName === 'I'
        node.setPointerCapture(e.pointerId)
        node.onpointermove = (e) => {
          const dx = (e.clientX - px) / rect.width,
            dy = (e.clientY - py) / rect.height
          if (resize) {
            b.w = Math.max(0.03, Math.min(1 - b.x, from.w + dx))
            b.h = Math.max(0.025, Math.min(1 - b.y, from.h + dy))
          } else {
            b.x = Math.max(0, Math.min(1 - b.w, from.x + dx))
            b.y = Math.max(0, Math.min(1 - b.h, from.y + dy))
          }
          Object.assign(node.style, {
            left: 100 * b.x + '%',
            top: 100 * b.y + '%',
            width: 100 * b.w + '%',
            height: 100 * b.h + '%',
          })
          paint(c, boxes)
          changed()
        }
        node.onpointerup = node.onpointercancel = () => {
          node.onpointermove = null
          render()
        }
      }
    })
    $('[data-undo]', container).disabled = !past.length
    $('[data-redo]', container).disabled = !future.length
  }
  function style() {
    const b = boxes[selected],
      panel = $('.styler', container)
    if (!b) {
      panel.replaceChildren()
      return
    }
    const range = (key, name, min, max, step) =>
      '<label>' +
      name +
      '<input data-key="' +
      key +
      '" type="range" min="' +
      min +
      '" max="' +
      max +
      '" step="' +
      step +
      '" value="' +
      b[key] +
      '"></label>'
    panel.innerHTML =
      '<label>Font<select data-key="font">' +
      ['Impact', 'Arial', 'Georgia', 'Courier New']
        .map((x) => '<option ' + (x === b.font ? 'selected' : '') + '>' + x + '</option>')
        .join('') +
      '</select></label><label>Align<select data-key="align">' +
      ['left', 'center', 'right']
        .map((x) => '<option ' + (x === b.align ? 'selected' : '') + '>' + x + '</option>')
        .join('') +
      '</select></label>' +
      range('size', 'Font size', 0.009, 0.35, 0.001) +
      range('rotation', 'Rotation', -180, 180, 1) +
      range('outline', 'Outline', 0, 0.025, 0.001) +
      range('x', 'Horizontal', 0, 1 - b.w, 0.005) +
      range('y', 'Vertical', 0, 1 - b.h, 0.005) +
      range('w', 'Width', 0.03, 1 - b.x, 0.005) +
      range('h', 'Height', 0.025, 1 - b.y, 0.005) +
      '<label>Text color<input data-key="color" type="color" value="' +
      esc(b.color) +
      '"></label><label>Outline color<input data-key="stroke" type="color" value="' +
      esc(b.stroke) +
      '"></label><label class="check"><input type="checkbox" data-key="upper" ' +
      (b.upper ? 'checked' : '') +
      '> Uppercase</label><button data-delete>Delete caption</button>'
    $$('[data-key]', panel).forEach((n) => {
      n.onfocus = remember
      n.oninput = () => {
        b[n.dataset.key] =
          n.type === 'checkbox' ? n.checked : n.type === 'range' ? Number(n.value) : n.value
        update()
        changed()
      }
      n.onchange = () => style()
    })
    $('[data-delete]', panel).onclick = () => {
      remember()
      boxes.splice(selected, 1)
      selected = Math.max(0, selected - 1)
      render()
      changed()
    }
  }
  function render() {
    selected = Math.min(selected, Math.max(0, boxes.length - 1))
    const fields = $('.caption-fields', container)
    fields.innerHTML = boxes
      .map(
        (b, i) =>
          '<label>Caption ' +
          (i + 1) +
          '<textarea maxlength="500" rows="2" placeholder="Write your caption…">' +
          esc(b.text) +
          '</textarea></label>',
      )
      .join('')
    $$('textarea', fields).forEach((n, i) => {
      let typing = false
      n.onfocus = () => {
        typing = false
        selected = i
        style()
        update()
      }
      n.oninput = () => {
        if (!typing) {
          remember()
          typing = true
        }
        boxes[i].text = n.value
        update()
        changed()
      }
    })
    style()
    update()
  }
  $('[data-add]', container).onclick = () => {
    if (boxes.length >= 100) return toast('Caption limit reached')
    remember()
    boxes.push(fresh())
    selected = boxes.length - 1
    render()
    changed()
    $$('textarea', container).at(-1).focus()
  }
  $('[data-undo]', container).onclick = () => {
    if (past.length) {
      future.push(snapshot())
      boxes = JSON.parse(past.pop())
      render()
      changed()
    }
  }
  $('[data-redo]', container).onclick = () => {
    if (future.length) {
      past.push(snapshot())
      boxes = JSON.parse(future.pop())
      render()
      changed()
    }
  }
  $('[data-reset]', container).onclick = () => {
    remember()
    boxes = structuredClone(base).map((b, i) => ({ ...b, text: boxes[i]?.text || '' }))
    render()
    changed()
  }
  if ($('[data-save]', container))
    $('[data-save]', container).onclick = guard(async () => {
      await put('layouts', { id: t.localId || t.id, boxes: boxes.map((b) => ({ ...b, text: '' })) })
      toast('Default layout saved on this device')
    })
  $('.submit', container).onclick = guard(async () => {
    const button = $('.submit', container)
    button.disabled = true
    try {
      await onSubmit(structuredClone(boxes))
    } finally {
      button.disabled = false
    }
  })
  render()
  return () => structuredClone(boxes)
}
