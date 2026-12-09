import { $, $$, esc, uid, modal, toast, guard, download, icon } from './common.js'
import {
  all,
  get,
  put,
  del,
  transform,
  importPhoto,
  exportLibrary,
  restoreLibrary,
  detect,
} from './library.js'
import { layoutRecord } from './layout-file.js'
import { catalog } from './api.js'
import { editor, layout, credit } from './editor.js'
import { exportOne } from './exports.js'
let urls = [],
  lastPack = '',
  cachedURLs = new WeakMap()
const url = (b) => {
  if (cachedURLs.has(b)) return cachedURLs.get(b)
  const u = URL.createObjectURL(b)
  urls.push(u)
  cachedURLs.set(b, u)
  return u
}
export function disposeStudio() {
  urls.forEach(URL.revokeObjectURL)
  urls = []
  cachedURLs = new WeakMap()
}
async function packs() {
  let list = await all('packs')
  if (!list.length) {
    await put('packs', { id: uid(), name: 'My photos' })
    list = await all('packs')
  }
  return list
}
export async function shareAction(photo, code, stamp) {
  const saved = await get('layouts', photo.id)
  return {
    op: 'photo',
    code,
    stamp,
    photo: {
      name: photo.name,
      width: photo.width,
      height: photo.height,
      box_count: Math.max(1, saved?.boxes.length || 2),
      layout: saved?.boxes || [],
      pack: photo.pack,
    },
  }
}
function packOptions(list, id) {
  return list
    .map(
      (p) =>
        '<option value="' +
        esc(p.id) +
        '" ' +
        (p.id === id ? 'selected' : '') +
        '>' +
        esc(p.name) +
        '</option>',
    )
    .join('')
}
export async function choosePhoto(callback, { allowUpload = true } = {}) {
  const list = await all('photos'),
    ps = await packs()
  modal(
    'Choose your photo',
    '<div class="choose-grid">' +
      list
        .map(
          (p, i) =>
            '<button data-p="' +
            i +
            '"><img src="' +
            url(p.thumb) +
            '" alt=""><span>' +
            esc(p.name) +
            '</span></button>',
        )
        .join('') +
      '</div>' +
      (!list.length ? '<p>Your photo library is empty.</p>' : '') +
      (allowUpload
        ? '<label class="button">Import a new photo<input type="file" class="sr" accept="image/jpeg,image/png,image/webp,image/gif"></label>'
        : ''),
    (d) => {
      $$('[data-p]', d).forEach(
        (b) =>
          (b.onclick = guard(async () => {
            d.close()
            await callback(list[+b.dataset.p])
          })),
      )
      if ($('input', d))
        $('input', d).onchange = guard(async (e) => {
          if (e.target.files[0]) {
            const p = await importPhoto(e.target.files[0], ps[0].id)
            d.close()
            await callback(p)
          }
        })
    },
  )
}
export async function studio(root, mode = 'studio', filters = {}) {
  disposeStudio()
  const ps = await packs(),
    photos = await all('photos')
  if (!ps.some((p) => p.id === lastPack)) lastPack = ''
  let selected = new Set(),
    search = filters.search || '',
    sort = filters.sort || 'new',
    favorite = !!filters.favorite
  root.innerHTML =
    '<div class="page-title"><div><h1>' +
    (mode === 'packs' ? 'My meme packs' : 'Meme Studio') +
    '</h1><p>' +
    (mode === 'packs'
      ? 'Organize the photos you bring to game night.'
      : 'Import photos, set captions and make them yours.') +
    '</p></div><button class="primary" id="import">' +
    icon('upload') +
    ' Import photos</button></div><section class="panel"><div class="toolbar"><label>Pack<select id="pack"><option value="">All packs</option>' +
    packOptions(ps, lastPack) +
    '</select></label><button id="newpack">＋ New pack</button><label>Search<input type="search" id="search" placeholder="Photo name"></label><label>Sort<select id="sort"><option value="new">Newest</option><option value="name">Name</option><option value="old">Oldest</option></select></label><label class="check"><input type="checkbox" id="favorites"> Favorites</label></div><div class="pack-row"></div><div id="grid" class="photo-grid"></div><p class="small" id="usage"></p><div class="toolbar"><button id="batch">Delete selected</button><button id="backup">Export ' +
    (lastPack ? 'pack' : 'library') +
    '</button><label class="button">Restore ZIP<input id="restore" class="sr" type="file" accept=".zip"></label><button id="templateStudio">Edit template layout</button><button id="exportLayouts">Export layouts</button><label class="button">Restore layouts<input id="restoreLayouts" class="sr" type="file" accept=".json"></label></div></section><input type="file" hidden id="files" multiple accept="image/jpeg,image/png,image/webp,image/gif">'
  $('#search', root).value = search
  $('#sort', root).value = sort
  $('#favorites', root).checked = favorite
  const refresh = () => studio(root, mode, { search, sort, favorite })
  if (mode === 'packs')
    $('.pack-row', root).innerHTML = ps
      .map(
        (p) =>
          '<button class="packtile" data-pack="' +
          esc(p.id) +
          '">' +
          icon('packs') +
          ' ' +
          esc(p.name) +
          ' <small>' +
          photos.filter((x) => x.pack === p.id).length +
          ' photos</small></button>',
      )
      .join('')
  $$('[data-pack]', root).forEach(
    (b) =>
      (b.onclick = () => {
        lastPack = b.dataset.pack
        refresh()
      }),
  )
  $('#newpack', root).onclick = guard(async () => {
    const name = prompt('New pack name')?.trim()
    if (!name) return
    const p = { id: uid(), name: name.slice(0, 80) }
    await put('packs', p)
    lastPack = p.id
    await refresh()
  })
  $('#pack', root).onchange = (e) => {
    lastPack = e.target.value
    refresh()
  }
  function grid() {
    const list = photos
      .filter(
        (p) =>
          (!lastPack || p.pack === lastPack) &&
          p.name.toLowerCase().includes(search.toLowerCase()) &&
          (!favorite || p.favorite),
      )
      .sort((a, b) =>
        sort === 'name'
          ? a.name.localeCompare(b.name)
          : sort === 'old'
            ? a.created - b.created
            : b.created - a.created,
      )
    $('#grid', root).innerHTML = list.length
      ? list
          .map(
            (p) =>
              '<article class="photocard"><button data-open="' +
              p.id +
              '"><img alt="" src="' +
              url(p.thumb) +
              '"><strong>' +
              esc(p.name) +
              '</strong></button><label class="check"><input data-select="' +
              p.id +
              '" type="checkbox" ' +
              (selected.has(p.id) ? 'checked' : '') +
              '> Select</label></article>',
          )
          .join('')
      : '<div class="dropzone">' +
        icon('upload') +
        '<h3>' +
        (photos.length ? 'No matching photos' : 'Drop your photos here') +
        '</h3><p>JPEG, PNG, WebP and animated GIF</p></div>'
    $$('[data-open]', root).forEach(
      (b) =>
        (b.onclick = guard(() =>
          photoDetails(
            photos.find((p) => p.id === b.dataset.open),
            ps,
            refresh,
          ),
        )),
    )
    $$('[data-select]', root).forEach(
      (b) =>
        (b.onchange = () => {
          if (b.checked) selected.add(b.dataset.select)
          else selected.delete(b.dataset.select)
          $('#batch', root).disabled = !selected.size
        }),
    )
    $('#batch', root).disabled = !selected.size
  }
  $('#search', root).oninput = (e) => {
    search = e.target.value
    grid()
  }
  $('#sort', root).onchange = (e) => {
    sort = e.target.value
    grid()
  }
  $('#favorites', root).onchange = (e) => {
    favorite = e.target.checked
    grid()
  }
  async function preview(files) {
    if (!files.length) return
    const valid = [],
      errors = []
    for (const f of files) {
      try {
        await detect(f)
        valid.push(f)
      } catch (e) {
        errors.push(e.message)
      }
    }
    modal(
      'Import photos',
      '<div class="choose-grid">' +
        valid
          .map(
            (f) =>
              '<figure><img src="' +
              url(f) +
              '" alt=""><figcaption>' +
              esc(f.name) +
              '</figcaption></figure>',
          )
          .join('') +
        '</div><p>' +
        esc(errors.join(' · ')) +
        '</p><label>Destination pack<select id="dest">' +
        packOptions(ps, lastPack) +
        '</select></label><button id="confirmImport" class="primary wide" ' +
        (!valid.length ? 'disabled' : '') +
        '>Import ' +
        valid.length +
        ' photos</button>',
      (d) => {
        $('#confirmImport', d).onclick = guard(async (e) => {
          e.target.disabled = true
          try {
            let count = 0
            for (const f of valid) {
              await importPhoto(f, $('#dest', d).value)
              count++
            }
            d.close()
            await refresh()
            toast(count + ' photos imported')
          } finally {
            e.target.disabled = false
          }
        })
      },
    )
  }
  $('#import', root).onclick = () => $('#files', root).click()
  $('#files', root).onchange = guard((e) => preview([...e.target.files]))
  root.ondragover = (e) => e.preventDefault()
  root.ondrop = guard((e) => {
    e.preventDefault()
    return preview([...e.dataTransfer.files])
  })
  $('#batch', root).onclick = guard(async () => {
    if (!confirm('Delete ' + selected.size + ' local photos and their originals?')) return
    for (const id of selected) {
      await del('photos', id)
      await del('layouts', id)
    }
    await refresh()
  })
  $('#backup', root).onclick = guard(() => exportLibrary(lastPack))
  $('#restore', root).onchange = guard(async (e) => {
    if (!e.target.files[0]) return
    await restoreLibrary(e.target.files[0])
    await refresh()
    toast('Backup merged. Existing items were kept.')
  })
  $('#templateStudio', root).onclick = guard(async () => {
    const list = await catalog()
    modal(
      'Template layouts',
      '<label>Choose an Imgflip template<select id="presetChoice">' +
        list.map((t, i) => '<option value="' + i + '">' + esc(t.name) + '</option>').join('') +
        '</select></label><button class="primary wide" id="openPreset">Open editor</button>',
      (d) => {
        $('#openPreset', d).onclick = guard(async () => {
          const t = list[Number($('#presetChoice', d).value)]
          modal(t.name, '<div id="presetEditor"></div>')
          await editor($('#presetEditor'), t, t.url, {
            label: 'Download meme',
            onSubmit: async (boxes) => toast(await exportOne(t, t.url, boxes)),
          })
        })
      },
    )
  })
  $('#exportLayouts', root).onclick = guard(async () =>
    download(
      new Blob([JSON.stringify(await all('layouts'), null, 2)], { type: 'application/json' }),
      'caption-layouts.json',
    ),
  )
  $('#restoreLayouts', root).onchange = guard(async (e) => {
    if (!e.target.files[0]) return
    const list = JSON.parse(await e.target.files[0].text())
    if (!Array.isArray(list) || list.some((row) => !row.id || !Array.isArray(row.boxes)))
      throw Error('Invalid layout file')
    for (const row of list.map(layoutRecord))
      if (!(await get('layouts', row.id))) await put('layouts', row)
    toast('Layouts restored')
  })
  grid()
  const estimate = await navigator.storage?.estimate?.()
  if ($('#usage', root))
    $('#usage', root).textContent = estimate
      ? Math.round(estimate.usage / 1048576) +
        ' MiB used of ' +
        Math.round(estimate.quota / 1048576) +
        ' MiB available to this site'
      : photos.length + ' photos on this device'
}
function photoDetails(p, ps, refresh) {
  modal(
    p.name,
    '<img class="photo-detail" src="' +
      url(p.game) +
      '" alt=""><div class="toolbar"><label>Name<input id="photoName" maxlength="80" value="' +
      esc(p.name) +
      '"></label><label>Pack<select id="dest">' +
      packOptions(ps, p.pack) +
      '</select></label><label class="check"><input id="fav" type="checkbox" ' +
      (p.favorite ? 'checked' : '') +
      '> Favorite</label></div><div class="edit-actions"><button id="layout">Caption editor</button><button id="crop">Crop / rotate</button><button id="duplicate">Duplicate</button><button id="original">Download original</button><button id="delete">Delete</button></div><button class="primary wide" id="save">Save changes</button>',
    (d) => {
      $('#save', d).onclick = guard(async () => {
        await put('photos', {
          ...p,
          name: $('#photoName', d).value.trim() || p.name,
          pack: $('#dest', d).value,
          favorite: $('#fav', d).checked,
        })
        d.close()
        await refresh()
      })
      $('#original', d).onclick = () =>
        download(p.original, p.original.name || p.name + '.' + p.original.type.split('/')[1])
      $('#delete', d).onclick = guard(async () => {
        if (confirm('Delete this photo and its local original?')) {
          await del('photos', p.id)
          await del('layouts', p.id)
          d.close()
          await refresh()
        }
      })
      $('#duplicate', d).onclick = guard(async () => {
        const id = uid()
        await put('photos', { ...p, id, name: p.name + ' copy', created: Date.now() })
        const l = await get('layouts', p.id)
        if (l) await put('layouts', { ...l, id })
        d.close()
        await refresh()
      })
      $('#layout', d).onclick = guard(async () => {
        const t = { ...p, localId: p.id, box_count: 2 },
          src = url(p.game)
        modal('Photo captions', '<div id="studioEditor"></div>')
        await editor($('#studioEditor'), t, src, {
          label: 'Download meme',
          onSubmit: async (boxes) => toast(await exportOne(t, src, boxes)),
        })
      })
      $('#crop', d).onclick = () => {
        modal(
          'Crop & rotate',
          '<p>Adjust the gameplay copy. Your original stays in the library.</p><img class="photo-detail" id="cropPreview" src="' +
            url(p.game) +
            '" alt="Crop preview"><label>Rotation<select id="turn">' +
            [0, 1, 2, 3].map((x) => '<option value="' + x + '">' + 90 * x + '°</option>').join('') +
            '</select></label>' +
            [
              ['crop', 'Crop area', 0.1, 1, 1],
              ['cx', 'Horizontal position', 0, 1, 0.5],
              ['cy', 'Vertical position', 0, 1, 0.5],
            ]
              .map(
                ([id, n, min, max, v]) =>
                  '<label>' +
                  n +
                  '<input type="range" id="' +
                  id +
                  '" min="' +
                  min +
                  '" max="' +
                  max +
                  '" step=".01" value="' +
                  v +
                  '"></label>',
              )
              .join('') +
            '<button class="primary wide" id="applyCrop">Apply to gameplay copy</button>',
          (dlg) => {
            let seq = 0
            const options = () => ({
              turn: +$('#turn', dlg).value,
              crop: +$('#crop', dlg).value,
              cx: +$('#cx', dlg).value,
              cy: +$('#cy', dlg).value,
            })
            $$('input,select', dlg).forEach(
              (n) =>
                (n.onchange = guard(async () => {
                  const cur = ++seq
                  const result = await transform(p.original, options())
                  if (cur === seq) $('#cropPreview', dlg).src = url(result.game)
                })),
            )
            $('#applyCrop', dlg).onclick = guard(async () => {
              await put('photos', { ...p, ...(await transform(p.original, options())) })
              dlg.close()
              await refresh()
            })
          },
        )
      }
    },
  )
}
