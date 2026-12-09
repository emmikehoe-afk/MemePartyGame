# Test evidence
Tests were run on macOS from the My Passport checkout. Browser and PostgreSQL test tools were installed in temporary development-tool directories. The published frontend and local game server require no npm dependency installation.

| Check | Evidence |
| --- | --- |
| Authoritative rules and service | 19 Node tests cover 2/4/8/30-player three-round matches, replay, signed Buddy rounding, role and voting restrictions, custom assignment, pause, late joining, host migration, four modes, family filtering, duplicate prevention, atomic write contention, layout bounds, private byte access and restore validation. |
| Actual concurrent HTTP rooms | Independent 2-, 4-, 8- and 30-client rooms each completed two rounds against the SQLite-backed server. Requests had randomized short delays and concurrent submissions and votes. A non-host uploaded a private GIF during captioning and another authorized player read it. |
| Browser match | Separate Chromium contexts and separate WebKit contexts played a one-round Same Meme match on a shared private GIF. A player refreshed during captioning and recovered their draft. Both awarded Buddies, scored 1515 points each, downloaded the gallery and returned to the lobby. |
| Browser persistence | A fresh profile restored a ZIP exported by another profile. A three-box saved layout survived refresh. WebKit storage uses binary buffers to preserve photo bytes across reloads. |
| Studio | Tablet-sized Chromium exercised batch PNG import, pack creation, rename, favorite, crop, rotation, duplicate, sorting, search, confirmed batch deletion, caption add/delete/reset, undo/redo, font changes, still export and layout JSON export/restore. |
| Media | The mixed API call returned 100 stills. The GIF call returned 100 MP4s. Twenty-one named presets were checked against real images and API counts. The headless browser measured advancing playback time on an Imgflip clip. Re-encoding a two-frame GIF after cropping and rotation preserved both frames. A live remote still exported as PNG. The tested remote clip used the animated HTML fallback. |
| Responsive layout | Tested desktop 1280×850, tablet 820×1180 and touch phone viewport 390×844. The phone menu and caption editor were checked for horizontal overflow. Screenshots stay in ignored test-results/. |
| Server durability | Stopped and restarted an isolated Node server process; the same session rejoined the persisted room with its original match ID, player identity and host assignment. |
| PostgreSQL and Edge | Applied the migration in PGlite PostgreSQL with local stand-ins for the Supabase roles, publication, Auth and Storage schemas. Exercised the real CAS SQL, conflicting versions, member notification policy, raw-state read denial and private bucket declaration. The Edge Function passed Deno type checking. |
| Static hosting | Built dist/ and served it under /MemePartyGame/. Browser modules and assets loaded, Studio opened, and requests for private database, Git, backup and backend paths returned 404. |

The Passport snapshot passed SHA-256 verification and Git bundle verification. A separate restore recovered 19 test rooms and 14 shared test objects. SQLite integrity checking returned `ok`, and the restored template layouts matched the working copy byte for byte. The live local database was preserved.

## Running checks again
Use Node 24. Start the local server first for network and browser tests.

```sh
node --test tests/*.test.js
node tests/restart.mjs
node tests/network.mjs
node scripts/build.js
node tests/browser.mjs
TEST_ENGINE=webkit node tests/browser.mjs
node tests/studio.mjs
node tests/media.mjs
node tests/pages.mjs
node tests/postgres.mjs
deno check --no-config --no-lock supabase/functions/party/index.ts
```

Browser scripts import Playwright. Install its matching Chromium headless shell and WebKit test browsers. Set `PLAYWRIGHT_MODULE` to an absolute Playwright ESM entry when using an external tooling install. Set `PLAYWRIGHT_BROWSERS_PATH` if the test browsers live outside the normal cache. PostgreSQL tests accept `PGLITE_MODULE` pointing to PGlite's ESM entry. `TEST_URL` can point browser checks at another local server. The network harness expects the local API. The media test needs internet access to Imgflip.

## Hosted release
The GitHub Pages build and deployment succeeded. Independent host and phone-sized guest browser sessions played through a custom animated-GIF match on the hosted site, restored a draft across refresh, awarded Buddies, reached the expected final score, downloaded the gallery, returned to the lobby and restored a pack and layout. A separate live test subscribed to an authorized Postgres change through Supabase Realtime and checked private photo access before joining, during membership, after leaving and after removal. Direct bucket reads by a nonmember were denied.

To repeat the hosted privacy check, set `TEST_URL=https://emmikehoe-afk.github.io/MemePartyGame/` and run `node tests/hosted.mjs` with Playwright available. The test creates synthetic anonymous players and removes its test photo.

## Still requires external validation
An administrative cloud restore into a second fresh project and sustained free-tier load have not been rehearsed. Native iOS and Android keyboards, physical device performance, long background suspension and real wide-area packet loss remain unverified. Browser-emulated device sizes and request jitter cover only part of those conditions.

## Playtest update

The updated suite passed 22 Node tests, including shuffle permissions, full voting windows, private profile validation and pause/resume during intermission. HTTP matches with 2, 4, 8 and 30 independent identities completed two rounds each. Three independent Chromium contexts exercised draft-discard cancellation, shuffle limits and layouts, shared clocks, roster updates, actual Web Audio oscillator playback, scrollable tall media with caption alignment, downvotes, neutral votes and post-vote Buddy. The browser suite covered a desktop host and phone-sized guest in Chromium and WebKit, private animated GIFs, saved drafts, upvotes, 1,515-point Buddy scoring, gallery navigation and ZIP export. WebKit also exercised custom portrait removal, synchronization and fallback after reload.

Studio and media checks passed for import, rotation, crop, duplicate, export, layout restoration, 21 live Imgflip layouts and animated playback. The Pages build loaded at its repository subpath. Phone tests used touch-enabled browser viewports. Physical iPhone audio output and native photo-picker behavior were not measured.

## Second playtest

- The 23 rule/service tests cover sorted meme scores, tied and negative results, Buddy name snapshots, secret ballots, uncensored captions, room authorization, restore and all four modes.
- Independent HTTP rooms with 2, 4, 8 and 30 clients completed two rounds. Chromium and WebKit browser matches verified the full ranked GIF gallery, creator and Buddy attribution, score totals, profiles, downloads and pack restoration.
- Three Chromium players verified tall-meme containment, aligned captions, mobile voting controls, the waiting grid, shuffle and synchronized results. Screen checks included 320 × 568, 375 × 667, 667 × 375, 820 × 1180 and 1280 × 850.
- Native file-input chooser events, two-file drops, profile drops, pack previews and error reporting passed in both browser engines. A real HEIC fixture generated on macOS decoded and saved in WebKit. Chromium offered the Apple Photos JPEG export instructions. Safari WebDriver was disabled on this Mac. A standalone Chrome installation and an actual drag from the private Photos library were not tested.
- An instrumented browser match used a single audio context. The rhythm continued from lobby through captioning, voting, results and back to lobby. The browser emitted the escalating warning pitches and distinct deadline cues. Acoustic loudness on speakers was not measured.
- Media checks covered 21 live Imgflip layouts, animated playback, two-frame GIF transforms and export. Studio import/edit/export checks and repository-subpath build checks passed.

Run the browser regressions with the existing Playwright setup using `tests/browser.mjs`, `tests/qol.mjs`, `tests/audio.mjs` and `tests/photo-input.mjs`. To exercise HEIC locally, place a test image at `test-results/import-fixture.heic`.

On the public Pages game, two browsers completed a custom GIF match and confirmed matching ranked galleries, creator portraits, Buddy names and 1,515-point player totals. Three hosted browsers exercised shuffle, private tall photos, timed voting and a 0 / 0 / −490 result with places #1 / #1 / #3. The hosted authorization test passed for Realtime, member-only reads, leave revocation and removed photos. A two-player untimed Relaxed match also completed on the restarted Passport server. SQLite restart persistence and the PostgreSQL migration, permission and concurrency checks passed.

## Third playtest

- The rule suite exercises independent Buddy awards, eligibility and duplicate protection, disconnected voters, deadline clamping at 15, 8, 4, 3, 2 and 1 seconds, pause, synchronized reveal buffers and automatic match completion.
- Four simultaneous browsers completed two rounds through final results and opened the previous round's gallery during play. The browser checks assert stable settings elements, focus and scroll, centered winning portrait, left and right podium places, inline fourth place, and all eight gallery submissions. The layouts cover desktop, tablet, small phone and phone landscape.
- Chromium and WebKit played uploaded GIFs through the caption editor without input. The media test also sampled two different Imgflip clips autoplaying through the game viewer. Custom pack, avatar, dark mode and download tests ran in both engines.
- Browser instrumentation verified one looping stereo source across the match, with countdown and deadline cues. The PCM inspection checked section levels, clipping headroom and continuity across the loop seam. This did not measure acoustic playback on physical phone speakers.
