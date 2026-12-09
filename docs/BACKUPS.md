# Backup and recovery
| Data | Location | Recovery |
| --- | --- | --- |
| Game source and original assets | Passport Git repository | Git bundle in each snapshot and optional GitHub source remote |
| Built-in layouts and API metadata | web/data on Passport | Snapshot copies and Git |
| Personal originals, thumbnails, optimized copies, packs, favorite flags and saved layouts | IndexedDB in each player's browser profile and site origin | Studio ZIP export and restore |
| Nickname, preferences and device identity | Browser local storage or Supabase Auth session | Retain browser profile; clearing site data creates a new player identity |
| Draft and active room pointer | Session storage in the current tab | Reload the same tab |
| Local matches and privately shared copies | .private/rooms.sqlite on Passport | SQLite online backup includes committed WAL contents |
| Hosted rooms and shared copies | Supabase Postgres and private mpg-photos bucket | Authenticated cloud snapshot |

## Create a snapshot
Use Studio's **Export library** with **All packs** selected. Save each player's ZIP with a distinct filename in `backups/library/` on Passport. Save custom preset exports there too. An export contains private photos. Treat this folder and any copy of it as private.

From the master checkout, run:

```sh
node scripts/backup.js backup
node scripts/backup.js verify TIMESTAMP_FOLDER_NAME
```

The script verifies the external mount before writes, creates a new timestamp directory, creates a Git bundle, captures project settings and layouts, includes library exports and copies the local database consistently. SHA-256 verification covers each payload. A snapshot without a completed manifest is incomplete. Commit shareable source changes to include them in the next Git bundle. A snapshot on the same physical drive helps with accidental changes. Protect against drive failure by copying a verified snapshot to separate private storage.

## Include Supabase data
Run the backup with a private process environment containing `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY`. Use a password manager or an untracked, access-restricted environment file. Node 24 supports `node --env-file=.env.private scripts/backup.js backup --cloud`. The service-role key is required only by the administrator. Keep it out of the browser, screenshots, terminal history and exported ZIPs.

```sh
node scripts/backup.js backup --cloud
```

Cloud export captures the game's authoritative records and each referenced storage object through the authorized APIs. It checks versions before and after the copy. Close game tabs first to stop heartbeats. Supabase Auth credentials, unrelated schemas and third-party image files are outside the game snapshot.

## Restore
1. Prepare the master directory on the verified Passport mount. To recover committed source into an empty checkout, clone the snapshot's `source.bundle`. Keep any existing working checkout intact.
2. Place the verified snapshot under the project's `backups/`. Run `node scripts/backup.js verify TIMESTAMP`, then `node scripts/backup.js restore TIMESTAMP`. Configuration, layouts and browser exports are recovered to the printed `.private/restored-…` directory for inspection. An absent local database is restored in place. An existing database is preserved and a recovered copy is written separately. Stop the local server before intentionally replacing an existing database.
3. Open **Meme Studio → Restore ZIP**. The transactional import merges missing photos, packs and layouts while preserving existing IDs. Use **Restore layouts** for a standalone JSON export. Review the restored config before applying it.
4. For hosted recovery, apply the migration and deploy the Edge Function to a fresh project first. Run `node scripts/backup.js restore TIMESTAMP --cloud` with the destination's private admin environment. Occupied room codes cause the restore to stop. Reused private objects must match their archived checksum.
5. Supabase anonymous identities belong to their original project. To recover a playable session in a new project, have the returning players open a temporary new lobby, then collect their **Recovery player ID** values from their profile. The administrator privately pairs those with the corresponding old member UUIDs from `cloud/rooms.json`. Save a private JSON object mapping old UUIDs to new UUIDs. Use `restore TIMESTAMP --cloud --members=/absolute/private/path/members.json`. This updates ownership, votes and rankings consistently, refreshes dormancy timestamps and pauses active phases for the host to resume. Without this option, state and past deadlines are preserved exactly.
6. Keep the browser library export as the recovery source for local originals. Cloud room photos are the optimized shared copies. The source bundle and Pages artifact exclude both.

Reconnect My Passport before starting the server, taking snapshots or restoring. The local tooling validates the mounted device. Browsers choose download destinations through their normal save dialog.
