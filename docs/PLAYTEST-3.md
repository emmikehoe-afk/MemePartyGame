# Third playtest update

Round results lead with a center-first podium and inline standings for players below it. The gallery ranks submissions by meme points, while the podium uses earned round totals including the separate Buddy giver bonus. Equal scores share a rank. The host sets the review duration and can pause the countdown. Round history stays available through progression.

The server validates independent Buddy selections and shortens the vote deadline once all connected round participants eligible for that card have voted. The remaining duration can only decrease. History navigation uses the same authoritative assignment rules as Shuffle. Previous Meme restores the earlier template. Shuffling after going back draws a new eligible template from the current position. The device stores a separate caption draft for each visited template until the phase ends.

**Club After Hours** is an original 32-bar stereo loop at 116 BPM, with a fingered bass line, clean guitar chords, live-kit fills, electric piano, vibraphone and horn accents. The bridge changes the harmony and lead voicing. The final chorus brings the lead hook back with additional percussion and doubling. One Web Audio buffer loops throughout menu and room navigation. Countdown sounds briefly duck it. The rendered theme uses the GeneralUser GS instrument bank by S. Christian Collins. The bank's license permits publishing music made with it. [SoundFont license](https://github.com/mrbumpy409/GeneralUser-GS/blob/main/documentation/LICENSE.txt)

On macOS, reproduce the mix with `swift scripts/render-theme.swift GeneralUser-GS.sf2 theme.wav` and encode it with `afconvert -f m4af -d aac -b 160000 theme.wav web/art/club-after-hours.m4a`. The uncompressed recording and the instrument bank are build inputs.
