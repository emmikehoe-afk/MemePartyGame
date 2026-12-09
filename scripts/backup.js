import fs from 'node:fs/promises'
import path from 'node:path'
import crypto from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { DatabaseSync, backup as sqliteBackup } from 'node:sqlite'
import { root, checkDrive } from './drive.js'
checkDrive()
const [command = 'backup', target, ...flags] = process.argv.slice(2)
const base = path.join(root, 'backups')
const iso = () => new Date().toISOString().replace(/[:.]/g, '-')
const sha = (b) => crypto.createHash('sha256').update(b).digest('hex')
const exists = async (f) => {
  try {
    await fs.access(f)
    return true
  } catch {
    return false
  }
}
function inside(dir, relative) {
  const p = path.resolve(dir, relative)
  if (!p.startsWith(dir + path.sep)) throw Error('Invalid archive path')
  return p
}
async function save(file, data) {
  checkDrive()
  await fs.mkdir(path.dirname(file), { recursive: true, mode: 0o700 })
  await fs.writeFile(file, data, { flag: 'wx', mode: 0o600 })
}
async function cloud(route, options = {}) {
  const base = process.env.SUPABASE_URL,
    token = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!base || !token || new URL(base).protocol !== 'https:')
    throw Error('Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in the private process environment')
  const r = await fetch(new URL(route, base), {
    ...options,
    headers: { apikey: token, authorization: 'Bearer ' + token, ...options.headers },
  })
  if (!r.ok) throw Error('Supabase returned ' + r.status + ' for ' + route.split('?')[0])
  return r
}
async function rows() {
  const list = []
  for (let offset = 0; ; offset += 200) {
    const page = await (
      await cloud('/rest/v1/mpg_rooms?select=state,version&order=code&limit=200&offset=' + offset)
    ).json()
    list.push(...page)
    if (page.length < 200) return list
  }
}
async function files(dir) {
  const result = []
  for (const d of await fs.readdir(dir, { withFileTypes: true })) {
    const f = path.join(dir, d.name)
    if (d.isSymbolicLink()) throw Error('Unexpected symlink')
    if (d.isDirectory()) result.push(...(await files(f)))
    else result.push(f)
  }
  return result
}
async function verify(folder) {
  const manifest = JSON.parse(await fs.readFile(path.join(folder, 'manifest.json'), 'utf8'))
  if (manifest.version !== 1) throw Error('Unsupported snapshot')
  for (const [name, hash] of Object.entries(manifest.hashes)) {
    if (sha(await fs.readFile(inside(folder, name))) !== hash)
      throw Error('Checksum mismatch: ' + name)
  }
  return manifest
}
async function snapshot() {
  const folder = path.join(base, iso())
  await fs.mkdir(folder, { mode: 0o700 })
  for (const f of [
    'web/config.js',
    'web/data/template-layouts.json',
    'web/data/catalog.json',
    'supabase/config.toml',
    'supabase/migrations/202612080001_rooms.sql',
  ])
    await save(inside(folder, f), await fs.readFile(inside(root, f)))
  if (await exists(path.join(root, '.git'))) {
    const head = execFileSync('git', ['rev-parse', '--verify', 'HEAD'], {
      cwd: root,
      encoding: 'utf8',
    }).trim()
    execFileSync('git', ['bundle', 'create', path.join(folder, 'source.bundle'), '--all'], {
      cwd: root,
    })
    console.log('Archived Git commit ' + head.slice(0, 10))
  }
  const exportsDir = path.join(base, 'library')
  if (await exists(exportsDir)) {
    for (const f of await files(exportsDir))
      if (/\.(zip|json)$/i.test(f))
        await save(inside(folder, 'library/' + path.relative(exportsDir, f)), await fs.readFile(f))
  }
  const local = path.join(root, '.private/rooms.sqlite')
  if (await exists(local)) {
    const db = new DatabaseSync(local, { readOnly: true })
    try {
      await sqliteBackup(db, path.join(folder, 'local.sqlite'))
    } finally {
      db.close()
    }
  }
  if (target === '--cloud') {
    const before = await rows()
    for (const { state } of before)
      for (const p of state.photos) {
        const f = await cloud(
          '/storage/v1/object/authenticated/mpg-photos/' + state.code + '/' + p.id,
        )
        await save(
          inside(folder, 'cloud/photos/' + state.code + '/' + p.id),
          new Uint8Array(await f.arrayBuffer()),
        )
      }
    const after = await rows()
    if (
      JSON.stringify(before.map((x) => [x.state.code, x.version])) !==
      JSON.stringify(after.map((x) => [x.state.code, x.version]))
    )
      throw Error('Room changed during backup. Retry with games idle. This snapshot is incomplete.')
    await save(path.join(folder, 'cloud/rooms.json'), JSON.stringify(before))
  }
  const hashes = {}
  for (const f of await files(folder)) hashes[path.relative(folder, f)] = sha(await fs.readFile(f))
  await save(
    path.join(folder, 'manifest.json'),
    JSON.stringify({ version: 1, created: new Date().toISOString(), hashes }, null, 2),
  )
  await verify(folder)
  console.log('Verified ' + folder)
}
async function restore(folder) {
  const manifest = await verify(folder)
  const withCloud = flags.includes('--cloud')
  // Restore project configuration into a separate import directory, preserving the working copy.
  const restored = path.join(root, '.private', 'restored-' + iso())
  for (const name of Object.keys(manifest.hashes).filter(
    (f) => f.startsWith('web/') || f.startsWith('supabase/') || f.startsWith('library/'),
  ))
    await save(inside(restored, name), await fs.readFile(inside(folder, name)))
  if (manifest.hashes['local.sqlite']) {
    const dest = path.join(root, '.private/rooms.sqlite')
    if (await exists(dest))
      console.log('Existing local DB preserved. Recovered database: ' + restored + '/local.sqlite')
    await save(
      (await exists(dest)) ? path.join(restored, 'local.sqlite') : dest,
      await fs.readFile(path.join(folder, 'local.sqlite')),
    )
  }
  if (withCloud) {
    const records = JSON.parse(await fs.readFile(path.join(folder, 'cloud/rooms.json'), 'utf8'))
    const mapArg = flags.find((f) => f.startsWith('--members='))
    if (mapArg) {
      const map = JSON.parse(await fs.readFile(mapArg.slice(10), 'utf8'))
      const { recoverMembers } = await import('./recover-members.js')
      for (const record of records) recoverMembers(record.state, map)
    }
    const occupied = new Set((await rows()).map((x) => x.state.code))
    for (const { state } of records)
      if (occupied.has(state.code))
        throw Error('Destination already has room ' + state.code + '. Restore to a fresh project.')
    for (const { state } of records) {
      for (const p of state.photos) {
        const key = 'cloud/photos/' + state.code + '/' + p.id
        if (!manifest.hashes[key]) throw Error('Missing verified cloud photo')
        const body = await fs.readFile(inside(folder, key))
        const { imageType } = await import('../supabase/functions/_shared/service.js')
        const route = '/storage/v1/object/mpg-photos/' + state.code + '/' + p.id
        // An interrupted restore may have written this immutable object already.
        let found
        try {
          found = await cloud(route.replace('/object/', '/object/authenticated/'))
        } catch {}
        if (found) {
          if (sha(Buffer.from(await found.arrayBuffer())) !== sha(body))
            throw Error('Conflicting stored photo')
        } else
          await cloud(route, {
            method: 'POST',
            headers: { 'content-type': imageType(body), 'x-upsert': 'false' },
            body,
          })
      }
      const r = await cloud('/rest/v1/rpc/mpg_commit', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ s: state, expected: 0, notify_clients: true }),
      })
      if (!(await r.json())) throw Error('Room appeared during restore')
    }
  }
  console.log('Restored configuration and presets: ' + restored)
}
if (command === 'backup') await snapshot()
else if (command === 'verify' || command === 'restore') {
  if (!target || path.basename(target) !== target)
    throw Error('Use the timestamp folder name in backups/')
  const folder = inside(base, target)
  if (command === 'restore') await restore(folder)
  else {
    await verify(folder)
    console.log('Checksums verified')
  }
} else throw Error('Use backup [--cloud], verify TIMESTAMP, or restore TIMESTAMP [--cloud]')
