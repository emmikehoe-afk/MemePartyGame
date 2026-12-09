import fs from 'node:fs'
import path from 'node:path'
import { root, checkDrive } from './drive.js'
if (process.env.GITHUB_ACTIONS !== 'true') checkDrive()
const out = path.join(root, 'dist')
fs.mkdirSync(out, { recursive: true })
for (const name of ['index.html', 'config.js', 'css', 'js', 'art', 'data', 'vendor'])
  fs.cpSync(path.join(root, 'web', name), path.join(out, name), { recursive: true })
const url = process.env.PUBLIC_SUPABASE_URL,
  key = process.env.PUBLIC_SUPABASE_KEY
if (url || key) {
  if (!url || new URL(url).protocol !== 'https:' || !key)
    throw Error('Provide an HTTPS Supabase URL and a public key')
  let allowed = key.startsWith('sb_publishable_')
  try {
    allowed ||= JSON.parse(Buffer.from(key.split('.')[1], 'base64url')).role === 'anon'
  } catch {}
  if (!allowed)
    throw Error('Only the Supabase publishable or legacy anon key can be included in Pages')
  fs.writeFileSync(
    path.join(out, 'config.js'),
    'export const cloud = ' + JSON.stringify({ url, publishableKey: key }) + ';\n',
  )
}
fs.writeFileSync(path.join(out, '.nojekyll'), '')
console.log('Built static frontend in ' + out)
