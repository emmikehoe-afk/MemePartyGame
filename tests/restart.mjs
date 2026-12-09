import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { randomBytes } from 'node:crypto'
import { createServer } from 'node:net'
import { root, checkDrive } from '../scripts/drive.js'
checkDrive()
const probe = createServer()
probe.listen(0, '127.0.0.1')
await once(probe, 'listening')
const port = probe.address().port
await new Promise((ok) => probe.close(ok))
let server
async function start() {
  server = spawn(process.execPath, ['scripts/server.js'], {
    cwd: root,
    env: { ...process.env, PORT: String(port), HOST: '127.0.0.1' },
    stdio: ['ignore', 'pipe', 'inherit'],
  })
  await once(server.stdout, 'data')
}
async function stop() {
  if (server?.exitCode === null && server.signalCode === null) {
    const end = once(server, 'exit')
    server.kill('SIGTERM')
    await end
  }
}
const token = randomBytes(32).toString('hex')
async function request(op, extra = {}) {
  const r = await fetch('http://127.0.0.1:' + port + '/api', {
    method: 'POST',
    headers: { authorization: 'Bearer ' + token, 'content-type': 'application/json' },
    body: JSON.stringify({ op, ...extra }),
  })
  assert.ok(r.ok)
  return r.json()
}
try {
  await start()
  const room = await request('create', { name: 'Restart test' })
  await stop()
  await start()
  const after = await request('join', { code: room.code })
  assert.equal(after.me, room.me)
  assert.equal(after.match, room.match)
  assert.equal(after.host, room.host)
  await request('leave', { code: room.code })
  console.log('Server process restart preserved the room, match and player identity')
} finally {
  await stop()
}
