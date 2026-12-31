# Status — Bad Axe Paper Route

_Updated: 2026-12-31 by Hermes_

## Live URL

- Game: https://happydestiny79.github.io/badaxe-ride/
- APK: none — Pages only
- Source of truth: main, updated in the same PR.
- Baton: Hermes holds the repo and the visual/town/QA lane since 2026-12-30; Grok Bot is done.

## Step log

- Step 1 — 14 delivery houses to a 6–12 m road-edge setback with porches/driveways — PR #23 merged.
- Step 2 — 3 landmark buildings (store/school/fire station), 40 route trees, 318 sidewalk segments, 14 mailboxes and a fence run — PR #24 merged.
- Step 3 — numbered corner flags + blue sidewalk rings on all 14 delivery houses — PR #25 merged.

## What's playable

- Full 14-stop paper route on Sand Beach Road / M-142: E delivers, $70 route, R resets.
- Mobile: touch joystick, Deliver/Reset buttons; desktop E/R; route-complete overlay/reset.
- PR #19 adds a mobile route-complete/reset smoke at 390×844 with touch emulation, including reset after completion.
- Main includes PR #20 house variety/compact phone HUD and PR #21 facade/roof fixes + mobile route tip.
- Step 3: every delivery house has a numbered flag on a corner pole and a blue ring on the sidewalk in front of the door; the throw/deliver loop is unchanged.

## Test results

- Suite: `python3 tools/smoke_test.py`, `python3 tools/smoke_route_test.py`, `python3 tools/smoke_route_mobile_test.py` — 3/3 passed locally (`SMOKE_OK`, `ROUTE_SMOKE_OK`, `MOBILE_ROUTE_SMOKE_OK`).
- CI: smoke/route green on PR #16/#17 and PR #19 (run 52458120491); screenshots workflow green (run 52239996439; artifacts `shots/phone.png`, `shots/desktop.png`).
- Live full loop: `LIVE_ROUTE_SMOKE_OK` — 14 stops → 0/$70 overlay → reset 14/$0/hidden, no console/page errors.
- Local step 3: `ROUTE_SMOKE_OK` with markers 14 / rings 14; desktop+mobile full loop 14/14 → $70 → reset 14/$0; no console errors.
- Live step-3 verification: `LIVE_FULL_LOOP_OK` (desktop + mobile 390×844, 14/14 → $70 → reset 14/$0/hidden); live HTTP 200; Ready for playtest issue #26 opened.
- Device: not device-tested yet (Pages only); mobile smoke uses Chromium at 390×844 with touch emulation.

## Known bugs

- Heights are estimates — OSM has no height tags.
- Headless SwiftShader slow; CI screenshots use software rendering.
- Mobile smoke is Chromium touch emulation at 390×844, not a physical device/USB test.
- No device/USB test yet.

## Next step

Ready for playtest issue #26 is open. Waiting for playtest feedback; no new feature steps until then.

## Ready gate

- [x] live URL loads (https://happydestiny79.github.io/badaxe-ride/; HTTP 200)
- [x] tests pass in CI (smoke/route + PR #19 mobile; screenshots green run 52239996439)
- [x] full loop playable start to finish on live (LIVE_ROUTE_SMOKE_OK; 14 → 0/$70 → reset 14/$0/hidden)