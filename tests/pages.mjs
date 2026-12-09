import assert from 'node:assert/strict'
import http from 'node:http'
import fs from 'node:fs/promises'
import path from 'node:path'
import { once } from 'node:events'
import { root } from '../scripts/drive.js'
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright'),
  web = path.join(root, 'dist')
const server = http.createServer(async (req, res) => {
  try {
    const prefix = '/MemePartyGame/',
      url = new URL(req.url, 'http://localhost')
    if (!url.pathname.startsWith(prefix)) {
      res.writeHead(404).end()
      return
    }
    const f = path.join(web, url.pathname.slice(prefix.length) || 'index.html')
    const bytes = await fs.readFile(f)
    res
      .writeHead(200, {
        'content-type':
          {
            '.js': 'text/javascript',
            '.html': 'text/html',
            '.css': 'text/css',
            '.svg': 'image/svg+xml',
            '.woff2': 'font/woff2',
            '.json': 'application/json',
          }[path.extname(f)] || 'application/octet-stream',
      })
      .end(bytes)
  } catch {
    res.writeHead(404).end()
  }
})
server.listen(0, '127.0.0.1')
await once(server, 'listening')
const browser = await chromium.launch()
try {
  const p = await browser.newPage(),
    failed = []
  p.on('pageerror', (e) => failed.push(e.message))
  p.on('response', (r) => {
    if (r.status() >= 400) failed.push(r.url())
  })
  const u = 'http://127.0.0.1:' + server.address().port + '/MemePartyGame/'
  await p.goto(u)
  await p.locator('#create').waitFor()
  await p.locator('.menu-card[data-nav=studio]').click()
  await p.locator('#templateStudio').waitFor()
  assert.deepEqual(failed, [])
  for (const f of [
    '.git/config',
    '.private/rooms.sqlite',
    'backups/',
    'supabase/functions/party/index.ts',
  ])
    assert.equal((await fetch(u + f)).status, 404)
  console.log(
    'Built frontend loaded at repository subpath; backend, Git and private data paths absent',
  )
} finally {
  await browser.close()
  server.close()
}
