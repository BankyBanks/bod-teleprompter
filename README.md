# Bank on Dividends Teleprompter (v1.1)

An installable, offline web app that turns Bank on Dividends beat sheets into a one-beat-per-screen teleprompter. It runs on phones and PCs, has no server and no account, and your scripts stay on the device.

## Put it online (once)

It needs to be served over HTTPS once so phones can install it. After that it runs offline. Deploy **only the `app` folder contents** listed below, not `node_modules`, `samples` or `tools`.

**Option A: Netlify Drop (about 2 minutes, no account needed to try)**
1. Unzip `bod-prompter-app.zip`.
2. Go to app.netlify.com/drop and drag the unzipped folder onto the page.
3. You get an https link. Claim the site (free account) so it doesn't expire.

**Option B: GitHub Pages**
1. Create a repo, upload the unzipped files to the root, and commit.
2. Settings → Pages → Deploy from branch → `main` / root.
3. Use the `https://<you>.github.io/<repo>/` link.

## Install on the phone
- **Android (Chrome):** open the link, then menu ⋮ → *Install app* (or the Install button in the app).
- **iPhone (Safari):** open the link, then Share → *Add to Home Screen*.
- Open it once while online. After that, "Works offline ✓" shows at the bottom of the home screen.

## New in v1.1
- Bank on Dividends logo, app icon and Season 2 colours. REC DAY figures are gold and underlined.
- **Paste script** for Google Docs: open the doc, Select all, Copy, then paste in the app.
- **Tour and demo**: offered on first launch, and from the ▶ button. Watch it with voiceover, or step through it yourself.
- **Guests on Zoom**: Copy for chat on question screens, plus a Guest view window on a computer (share it in Zoom).
- Next up strip is bigger and also shows in landscape.

## Use it
1. **Load a beat sheet.** Pick a .docx from Google Drive in the file picker. PDF, .md and .txt also work.
2. **Prep.** Check the outline, switch beats or chapters on and off, fill in **REC DAY** figures, and tick Done.
3. **Open prompter → Start** when you hit record. Tap right (or swipe left) for next and tap left for back. Use **Mark** for edit points and the take button on word-for-word lines.
4. **Finish (✕)** to see time per chapter against target, then export the markers as CSV.

Clicker keys: Page Down / → / Space = next, Page Up / ← = back, S = start or pause, M / B / . = mark, T = take, G = map, F = facts, + / - = text size.

## Files
```
index.html, manifest.webmanifest, sw.js   app shell and offline cache
css/app.css                               styles (brand colours are --bod-blue / --bod-orange at the top)
js/parser.js                              beat sheet → chapters and beats; prompter file import/export
js/ingest.js                              .docx / .pdf / .md → blocks
js/app.js, js/prompter.js, js/ui.js       screens
js/tour.js                                tour and self-playing demo (practice episode inside)
vendor/                                   mammoth (Word) and pdf.js, bundled for offline use
fonts/                                    Atkinson Hyperlegible, bundled
FORMAT.md                                 exact prompter file format plus a prompt for beat sheet chats
tools/                                    dev only: parser test and phone end-to-end test
```

When you change any app file, bump `VERSION` in `sw.js` so phones pick up the update. They update the next time the app is opened online.

## Dev checks
```
npm install
node tools/test-parse.mjs samples/*          # parse every sample and check the export round trip
node tools/e2e.cjs <screenshot-dir>          # phone-emulated end-to-end test (needs Playwright)
```
