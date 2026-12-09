# Caption Club
A private browser party game for 2–30 people. Play Normal, Same Meme, Topics or Relaxed with Imgflip templates, animated clips and your own photos. This independently developed game uses original artwork and sound.

## Play online
Open [Caption Club](https://emmikehoe-afk.github.io/MemePartyGame/), choose **Create Game**, and send **Copy invite link** to your group. Friends can join from other networks while your Mac is offline. Choose **Meme Studio** on the hosted site to import photos or restore a library ZIP from the local game. Each site address has its own browser library.

## Play on this Mac or the same Wi-Fi
1. Connect **My Passport** and open `/Volumes/My Passport/MemePartyGame`.
2. Double-click **scripts/start.command**. Keep its Terminal window open. The launcher uses Node 24 from your PATH or the installed ChatGPT app. For a fresh GitHub download, run `zsh scripts/start.command` from the checkout. A terminal alternative is `HOST=0.0.0.0 node scripts/server.js` from the project folder.
3. Open the LAN address printed by the launcher. Choose **Create Game**, enter a nickname and choose an avatar.
4. Select **Copy invite link**. Friends on the same Wi-Fi open the link, enter a nickname and join. If macOS asks about incoming connections, allow the game on your private network.
5. Choose your settings and start with at least two players. Use separate browser profiles or devices when testing two players. Each browser profile remembers one identity per site.

This local server runs real multiplayer with the same rules used by the Supabase function. The Mac must stay awake with My Passport connected. Use the same LAN address each time to return to the same browser library. The internet deployment uses Supabase and GitHub Pages. See [deployment](docs/DEPLOY.md).

## Play with personal photos
Open **Meme Studio → Import photos**. Review the thumbnails, choose a pack and confirm. Find the pack in the lobby by choosing **Custom photos only** or **Imgflip + custom photos**. Only enabled packs are uploaded when you start. Use **Share enabled packs** to choose a particular photo for Same Meme before starting.

To let individuals choose photos during captioning, enable **Allow players to use their own photos**. Enable **Allow new photo uploads** for importing during the round. Each player can also share an existing photo from the lobby. Same Meme keeps a common assignment. Remove a shared copy through the room's shared-photo controls. Originals and the local library are managed separately in Studio.

## Editor and gallery
Type into a caption field. Drag its numbered rectangle to move it or its lime handle to resize. Style controls offer rotation, position, dimensions, typeface, size, colors, alignment and outline. **Save layout** stores empty default boxes for the template on this device. **Edit template layout** opens the Imgflip catalog in Studio. Export layouts for the Passport master library.

Results show votes, base points, received Buddies, giver bonuses, overall scores and the gallery. Still images export as PNG and custom GIFs as animated GIF files when decoding succeeds. Where supported, Imgflip video clips export as WebM. The ZIP uses playable HTML for video clips to avoid serial real-time recording. A browser copy using a remote URL needs internet. The ZIP includes a format report.

## Backup
In Studio, **Export library** with **All packs** selected. Save the ZIP under `backups/library/` on My Passport. Use the same folder for exported layout JSON. Run `node scripts/backup.js backup` to snapshot committed source, configuration, presets, local rooms and those exports. Read [backup and restore](docs/BACKUPS.md) for private cloud backups and recovery.

## Project map
| Location | Purpose |
| --- | --- |
| web/ | Static HTML, CSS, ES modules, original illustrations, pinned browser libraries and template metadata |
| supabase/functions/_shared/ | Authoritative match engine, scoring, privacy projections and requests |
| supabase/functions/party/ | Authenticated Edge Function with private Storage access |
| supabase/migrations/ | Postgres tables, compare-and-swap RPC, RLS and Realtime publication |
| scripts/ | Local server, Pages build, cleanup, backup and restore |
| tests/ | Rule, service, PostgreSQL, HTTP multiplayer and browser checks |
| .private/, backups/, test-results/, dist/ | Local-only runtime data, snapshots, verification artifacts and static build |

## Verification
Run `node --test tests/*.test.js` for the dependency-free checks. See [test evidence](docs/TESTING.md), [rule decisions](docs/ARCHITECTURE.md) and the [implementation checklist](docs/CHECKLIST.md).

### Playtest controls

Use **Settings** to choose Light, Dark or System default, adjust music and effects independently, mute audio, or enable countdown warnings. An original continuous soundtrack plays across the menu and every match phase. Browser playback begins after interaction. Under **Player profile**, choose an animal or upload a photo and adjust its circular crop.

During captioning, **Shuffle Meme** draws another eligible template while your clock continues. The host controls the shuffle limit and time between reveals. After submitting, follow your friends’ progress on the waiting screen. Give your gold **Meme Buddy** and cast your vote in either order. When everyone eligible has voted, up to three seconds remain to give a Buddy. Every meme fits its viewer. Use **Enlarge meme** for a closer look. Round results show a player podium above the ranked meme gallery. The next round starts automatically after the host’s configured review time. Open **Round history** during play to revisit completed memes. Tied scores share a rank.
