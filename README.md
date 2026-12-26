# Cable Locator

Guides you to a cable from AutoCAD data. Steps 1-4 of the MVP: DXF import, UTM to lat/lon with Google Maps check links, guidance engine with simulator, live GPS with smoothing.

## Run
```
npm install
npm run dev      # https://localhost:3000 (HTTPS is needed later for phone GPS and compass)
```

## Backend: Neon + Prisma, with user accounts
Cables and users live in a Neon Postgres database. People pick a cable by name; it is saved on their phone so it still opens with no signal.

Pages: `/` pick a layout (search, or "Nearest to me"), `/locate/<layout>` guidance, `/admin` add, rename and delete layouts and lines, `/admin/users` accounts and roles, `/account` change password, `/login`.

Sign-in uses real accounts: the company file number and a password. Roles: Administrator (manage cables and users) and Engineer (find cables). Passwords are stored as salted scrypt hashes, wrong attempts are simply refused (no lockout), and disabling an account takes effect immediately.

Setup:
1. Create a Neon project and copy the pooled and direct connection strings.
2. Copy `.env.example` to `.env` and fill in `DATABASE_URL`, `DIRECT_URL` and `SESSION_SECRET`.
3. `npm install` (this also runs `prisma generate`), then `npm run db:push` to create or update the tables (if it asks about a unique constraint, accept it).
4. `npm run dev` and open the site. The first time, the sign-in page asks you to create the first administrator.
5. Add your engineers under Manage, then Users. They get a temporary password and choose their own at first sign-in.
6. On Vercel, add the same three values as environment variables.

## Layouts and lines
A layout is one drawing with many separate lines (ETC, IRR, PW and so on). Upload the DXF under Manage, name the layout, then name and colour each kind of line and rename single lines. Everything is drawn on the map, each line in its own colour with its name.

On site the app always guides you to the **nearest visible line** and shows its name. The target changes only when another line is clearly closer (3 m), so it does not flicker between two lines side by side. Tap a line on the map, or use "Other lines nearby", to lock onto one. Tap the colour chips to hide a kind of line.

## Two modes
- **Find** (far from the line): arrow and distance, using walking direction or the compass, on a satellite or street map.
- **Follow** (within 10 m, back to Find beyond 15 m): the line is a vertical bar and you are a dot. It says how far to move left or right using the line's own direction, with no compass, and flips left/right by itself if GPS shows you walking the other way.

## On the phone
The layout is one column on a phone (cable picker, arrow and answer, plan, numbers) and two columns on a wide screen. Controls are 48 px tall, the screen stays awake while Live GPS is on, and light/dark follows the phone. Open the site over HTTPS in Safari and use Share > Add to Home Screen to run it full screen.

## Prepare the DXF
Model space only. One polyline per cable, each on its own layer (layer name becomes the cable name). Real Easting/Northing coordinates in metres, saved as ASCII DXF (AutoCAD 2018). Use PASTEORIG when copying cables into a clean drawing.

## Files
- `app/page.tsx` owns all state and connects the pieces
- `components/Controls.tsx` settings bar
- `components/MapView.tsx` the cable and you on a real map (Leaflet); tap the map to move in the simulator
- `components/LaneView.tsx` Follow mode: cable as a line, you as a dot with the GPS uncertainty band
- `lib/map.ts` map tile sources (change here to use Google, MapTiler or Mapbox)
- `components/Readout.tsx` the answer panel and map check links
- `lib/engine.ts` pure guidance logic (nearest point, left/right, chainage, bend look-ahead)
- `lib/dxf.ts` DXF parsing
- `lib/geo.ts` UTM zone <-> WGS84 and Google Maps links
- `components/CompassArrow.tsx` arrow to the cable, relative to the way you face
- `lib/compass.ts` phone compass hook (iPhone permission, smoothing)
- `lib/facing.ts` picks walking direction or compass
- `lib/angle.ts` degree helpers
- `lib/gps.ts` live GPS hook: accuracy-weighted smoothing, walking direction from movement
- `lib/wakelock.ts` keeps the screen on during Live GPS
- `app/manifest.ts`, `app/icon.svg` Add to Home Screen support
- `lib/demo.ts` demo cable

## Drawings with linked files (xrefs) and DWG files
A sheet layout often links other drawings (external references) instead of containing their lines. A DXF only stores the link, so the lines are in the linked files. On Manage, choose the sheet. The app reads which drawings it links to and lists them with the folder the sheet expects them in. A web page cannot open files on your computer by itself, so then press **Pick the folder with them** (Chrome or Edge on a computer): the app searches that folder and its subfolders, reads only the files the sheet needs (matched by name, ignoring folders, capitals and .dwg/.dxf), follows links inside links, and lists anything still missing. You can also choose the files one by one. Add more files at any time; a file with the same name replaces the old one.

- Grouping is automatic: if a linked drawing separates its utilities by layer (a combined-utilities xref), each layer becomes its own kind with its own colour, so power, water, Etisalat and the rest can be shown and hidden separately on site. If every drawing holds a single layer, each drawing is one kind instead (for example the Etisalat file: many separate lines, one kind). You can override the choice on the upload screen. Layers that are not utilities (road edges, text, dimensions) start unticked. Layouts saved before this change keep their old combined kinds; re-upload the drawing to split them.
- DWG files are read in the browser with LibreDWG (WebAssembly). The reader (about 11 MB) is copied to `public/libredwg` by `npm install` and is loaded as a separate file only when a DWG is chosen, so if it is missing only DWG is unavailable. After updating the project, run `npm install` again.
- **Licence note:** LibreDWG (and the `@mlightcad/libredwg-web` wrapper) is GPL-3.0. Check this is acceptable for how you will deploy the app. To remove DWG support, delete `lib/dwg.ts`, the `import("@/lib/dwg")` line in `components/LayoutUploader.tsx`, `scripts/copy-wasm.mjs` and the package; DXF keeps working.
- Lines shorter than 5 m inside blocks (symbols, arrows) are ignored, and big layer tables are skipped so large DXF files open fast.

## Changelog

**Rule (Sami, 2026-12-26): every version/package update must add an entry here, newest first, saying what was added, fixed or updated in that version. No version ships without its changelog entry.**

### 2026-12-26 — Colour warning fix (`sacl-colour-warning-fix.zip`)
- Recolour near-duplicate warning now names the **nearest** kind, not the first within threshold (live bug: AN-GS 0 set 1 step from AN-GS INT warned about Irrigation).
- Warning threshold tightened (70 → 45) so default muted unknown-kind shades no longer warn against Sewerage/Irrigation; only truly hard-to-tell-apart colours warn. Still never blocks.

### 2026-12-26 — CRUD fixes (`sacl-crud-fixes.zip`)
Fixed the 3 remaining small bugs plus everything the full CRUD test found:
- **Delete user:** admins can now delete an account (in-app confirm naming the person). The server refuses deleting yourself or the last administrator. No migration — it is a row delete, so a leftover test account can be removed after deploying.
- **Temporary passwords:** generated from unambiguous characters only (no 0/O/1/l/I), grouped in fours (`abcd-efgh-jkmn`) to read aloud; the success banner shows it in monospace with **Copy password** and **Dismiss** instead of plain text in a sentence.
- **Confirms:** Disable, Make admin/engineer and Delete ask first in an in-app dialog (Enable stays one tap).
- **Admin pages for engineers:** opening /admin as an engineer now lands home with an "Admin access required" message instead of a silent redirect.
- **Existing-layout warning:** the review reserves a save-bar's height at the bottom and the warning scrolls to mid-screen when it appears, so no line of it hides under the sticky save bar.
- **Unrecognised kinds** (AN-GS 0, AN-GS INT…) each get their own muted shade, deterministic by name and the same on dashboard, admin, locate, map and uploader; admin-chosen colours still win.
- **Recolour warning:** picking a colour very close to another kind in the same layout warns it will be hard to tell apart (admin and uploader) — warned, never blocked.
- **No stale cards:** lists refresh before the success message shows (users, layouts, uploader), so old values no longer flash under it.
- **Small text fixes:** "File no. 999001" spacing guaranteed; temporary-password placeholder shortened so it is not truncated.

### 2026-12-26 — Retest fixes (`sacl-retest-fixes.zip`)
Fixed the 7 remaining bugs from the live retest of the full-test fixes:
- **Users password buttons:** Generate/Copy/Show/Hide no longer overlap at the field's right edge — they sit beside the field and wrap below it on narrow screens (same fix in the reset-password dialog and login).
- **Uploader counts:** the file row now reads "6,215 lines" with thousands separators (links/found and skipped-entity counts too).
- **Map zoom-out floor:** the floor is now set from the layout's own extent (about one step beyond framing it) — C057 (13.9 × 20.2 km) floors at zoom 11 so Fit still frames it, small layouts floor much closer in; no more whole-Dubai speck.
- **Lock stays exact:** locking pins that exact line by id in one step; the map no longer redraws all lines or moves its view when you lock or close Settings (target/position are a separate overlay; container resizes keep centre and zoom).
- **Existing-layout warning:** it has clearance from the sticky save bar, and the save bar itself now repeats "already exists — lines merge in, duplicates skipped".
- **Double-tap zoom:** handled directly (second tap within 500 ms zooms around the tap point) instead of racing Leaflet's handler, so the first double-click zooms reliably; single tap still moves the test dot.
- **Admin tab title:** /admin is "Manage layouts · Cable Locator" from first paint (metadata), /admin/users is "Users · Cable Locator".

### 2026-12-26 — Full-test fixes (`sacl-full-test-fixes.zip`)
Fixed all 14 bugs from the full live test of the app:
- **No fake guidance without GPS:** the "next part ends / Go to it" banner (and target highlight) no longer shows while waiting for a fix or when location is blocked.
- **Admin lines list:** "Colours and lines" no longer expands all 5,474 lines at once — it is searchable and paged (50 at a time, "Show more"), sorted numerically (1, 2, 10…), with clear labels ("Electrical 1100 · 59 m").
- **Uploader overwrite warning:** saving under an existing layout name now warns clearly that lines merge into that layout (duplicates skipped, nothing deleted) and suggests renaming for a separate layout. Saving is not blocked — the choice stays with the admin.
- **No native browser popups:** rename layout/line, delete confirmations, user edit, password reset and the missing-drawings confirm are styled in-app dialogs (Escape/backdrop closes them).
- **Locate chips:** an "All" chip with the total count, shown even for single-kind layouts; the chip row fades at the edge so cut-off chips read as scrollable.
- **Map:** zoom +/− buttons, double-tap zooms in test mode (single tap still moves your dot), zoom-out floor so you cannot strand yourself over a blank map, dark tile background with a "Loading map…" indicator instead of grey patchwork, compass no longer clipped under the sticky header.
- **Far-away wording:** "Nearest lines" instead of "nearby" beyond 500 m; position-along-the-line numbers hide when you are far from the line; Find mode explains the lane view starts within 10 m.
- **Distinct utility colours:** new palette with no collisions (Telephone no longer Etisalat-purple, Gas bright yellow vs Street Light orange, Storm Water light sky vs Water deep blue…). Standard category colours now win over old stored guessed colours everywhere; admin-chosen colours still win. Proposed work keeps its "(Proposed)" name with a striped chip and dashed map lines.
- **ETC = Etisalat:** a saved line named "ETC 1" with a blank/"Other" layer now shows as Etisalat, not grey "Other".
- **Dashboard counts:** the "x of y" count is consistent and labelled "incl. Demo".
- **Numbers:** thousands separators everywhere (5,474 lines).
- **Account menu** closes on Escape and on scroll, not only outside tap.
- **Users:** temporary password is generated on demand after name + file number are entered (Generate/Copy/Show), file-number hint added, lighter loading skeleton.
- **Demo labels** alternate above/below their lines instead of overlapping; login card trimmed to logo + SACL + Sign in (footer line removed); 404 page has its own tab title; "Saved on this device" badge only shows for an actual offline copy.

### 2026-12-26 — Proposed choice (`sacl-proposed-choice.zip`)
- Proposed/future work stays **ticked by default** (the admin's choice is never forced) but appears as its own tickable kind per utility ("Storm Water (Proposed)", "DU (Proposed)"…) so it can be unticked with one box.
- An explicit utility named in a layer beats the source-drawing prefix ("DU PROPOSED ETISALAT LINE" is Etisalat, not DU).
- Drawing furniture inside utility drawings starts unticked; unmapped kinds (AN-GS INT/0) are grey.

### 2026-12-26 — Clean utility names (`sacl-utility-names.zip`)
- Raw drawing kinds ("ET etisalat DUCT", "ST 16m Ex. 2x600 HPS") display as clean categories — Electrical, Street Light, Etisalat, DU, Telephone, Water, Irrigation, Sewerage, Storm Water, Gas — on dashboard, admin, locate chips, guidance and nearby lines, with standard colours and no re-upload of saved layouts.
- Future uploads merge same-category layers into one kind; admin recolouring a category recolours all its raw layers.

### 2026-12-26 — Save fix v2 (`sacl-save-fix-v2.zip`)
- Saving a big layout is idempotent: 100-line chunks, 3 in parallel, 120 s timeout, mm-rounded coordinates, duplicates skipped — pressing Save again safely resumes a partial save with no duplicates.

### 2026-12-26 — Bound-xref fix (`sacl-bound-fix.zip`)
- AutoCAD-bound xrefs are read in place (bound blocks keep their old xref path; the reader no longer ignores their entities) — Sami's bound C057 file went from 7 lines found to 62,581.
- Per-source line cap so road/planning drawings cannot starve the utilities.

### 2026-12-22 — Design system ("Site Instrument")
- Full design-system rebuild: dark high-contrast theme, amber accent, huge distance readout, glove-sized touch targets, shared header/cards/chips, "S Cable" logo, professional dashboard/admin/locate screens.
- Layer grouping inside xrefs, ZIP/eTransmit upload, hard warning before saving with linked drawings missing, login lockout removed at Sami's request.

## Tests
- `npm test` runs fast checks: left/right and distance maths, awkward lines, DXF reading (including `tests/fixtures/ETISALAT_cables.dxf`), colours, walking-or-standing detection with simulated GPS noise, and the whole locate screen driven by simulated GPS (nearest-line choice, 3 m rule, lock, hide kinds, Find/Follow at 10/15 m, direction flip).
- `npm run test:e2e` builds the app and runs about 190 checks over HTTP against an in-memory database (no Neon needed): sign-in, no-lockout after wrong attempts, roles, disabled accounts, forged cookies, every API and page.
- These do not talk to a real Neon database. After deploying, create the first admin, add a layout from a DXF, and open it on a phone.
- To also run the real-DWG check: `SACL_TEST_DWG=path/to/file.dwg npm test`.
