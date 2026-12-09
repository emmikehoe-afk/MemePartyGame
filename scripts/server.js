import http from 'node:http'
import { DatabaseSync } from 'node:sqlite'
import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import { networkInterfaces } from 'node:os'
import { checkDrive, root } from './drive.js'
import { dispatch } from '../supabase/functions/_shared/service.js'
checkDrive()
const local = path.join(root, '.private')
fs.mkdirSync(local, { recursive: true, mode: 0o700 })
const db = new DatabaseSync(path.join(local, 'rooms.sqlite'))
db.exec(
  'PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON; CREATE TABLE IF NOT EXISTS rooms(code TEXT PRIMARY KEY,state TEXT,version INTEGER DEFAULT 1); CREATE TABLE IF NOT EXISTS photos(room TEXT REFERENCES rooms(code) ON DELETE CASCADE,id TEXT PRIMARY KEY,bytes BLOB,type TEXT);',
)
const sql = (s, ...args) => db.prepare(s).run(...args)
const store = {
  get(code) {
    const row = db.prepare('SELECT * FROM rooms WHERE code=?').get(code)
    return row && { state: JSON.parse(row.state), version: row.version }
  },
  insert(r) {
    return sql('INSERT OR IGNORE INTO rooms(code,state) VALUES(?,?)', r.code, JSON.stringify(r))
      .changes
  },
  commit(r, v) {
    return sql(
      'UPDATE rooms SET state=?,version=version+1 WHERE code=? AND version=?',
      JSON.stringify(r),
      r.code,
      v,
    ).changes
  },
  put(room, id, bytes, type) {
    sql('INSERT INTO photos VALUES(?,?,?,?)', room, id, bytes, type)
  },
  read(room, id) {
    const f = db.prepare('SELECT * FROM photos WHERE room=? AND id=?').get(room, id)
    if (!f) throw Error('Photo unavailable')
    return new Response(f.bytes, {
      headers: { 'Content-Type': f.type, 'Cache-Control': 'private, no-store' },
    })
  },
  drop(room, id) {
    sql('DELETE FROM photos WHERE room=? AND id=?', room, id)
  },
}
function cleanup() {
  checkDrive()
  sql("DELETE FROM rooms WHERE json_extract(state,'$.updated')<?", Date.now() - 86400000)
}
cleanup()
setInterval(cleanup, 3600000).unref()
const types = {
  '.html': 'text/html',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.json': 'application/json',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.m4a': 'audio/mp4',
  '.woff2': 'font/woff2',
}
const server = http.createServer(async (req, res) => {
  try {
    checkDrive()
    const url = new URL(req.url, 'http://localhost')
    if (url.pathname === '/lan-info') {
      const addresses = Object.values(networkInterfaces())
        .flat()
        .filter((n) => n.family === 'IPv4' && !n.internal)
        .map((n) => n.address)
      res
        .writeHead(200, { 'Content-Type': 'application/json' })
        .end(JSON.stringify({ addresses: bind === '0.0.0.0' ? addresses : [] }))
      return
    }
    if (url.pathname === '/api') {
      const secret = req.headers.authorization?.slice(7)
      if (!/^[a-f0-9]{64}$/.test(secret || '')) throw Error('Session required')
      const id = crypto.createHash('sha256').update(secret).digest('hex').slice(0, 32)
      const chunks = []
      let size = 0
      for await (const part of req) {
        size += part.length
        if (size > 11 * 1024 * 1024) throw Error('Request too large')
        chunks.push(part)
      }
      const request = new Request(url, {
        method: req.method,
        headers: req.headers,
        ...(chunks.length ? { body: Buffer.concat(chunks) } : {}),
      })
      const result = await dispatch(request, id, store)
      res.writeHead(result.status, {
        'Cache-Control': 'no-store',
        'X-Content-Type-Options': 'nosniff',
        ...Object.fromEntries(result.headers),
      })
      res.end(Buffer.from(await result.arrayBuffer()))
      return
    }
    const publicRoot = path.join(root, 'web'),
      file = path.resolve(
        publicRoot,
        '.' + decodeURIComponent(url.pathname === '/' ? '/index.html' : url.pathname),
      )
    if (
      !file.startsWith(publicRoot + path.sep) ||
      !fs.statSync(file, { throwIfNoEntry: false })?.isFile()
    ) {
      res.writeHead(404).end()
      return
    }
    res.writeHead(200, {
      'Content-Type': types[path.extname(file)] || 'application/octet-stream',
      'X-Content-Type-Options': 'nosniff',
    })
    fs.createReadStream(file).pipe(res)
  } catch (e) {
    res
      .writeHead(400, { 'Content-Type': 'application/json' })
      .end(JSON.stringify({ error: e.message }))
  }
})
const port = Number(process.env.PORT || 4173),
  bind = process.env.HOST || '127.0.0.1'
server.listen(port, bind, () => {
  console.log('Meme Party Game at http://' + bind + ':' + port)
  if (bind === '0.0.0.0')
    for (const nic of Object.values(networkInterfaces()).flat())
      if (!nic.internal && nic.family === 'IPv4')
        console.log('LAN invite base: http://' + nic.address + ':' + port)
})
