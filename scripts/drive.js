import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
export const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
let initialDevice
export function checkDrive() {
  const mount = '/Volumes/My Passport'
  const device = fs.statSync(mount).dev
  initialDevice ??= device
  if (
    device !== initialDevice ||
    root !== mount + '/MemePartyGame' ||
    fs.statSync(mount).dev === fs.statSync('/Volumes').dev ||
    fs.statSync(root).dev !== fs.statSync(mount).dev
  )
    throw new Error('Reconnect My Passport and run from its MemePartyGame checkout.')
}
