# Status — Bad Axe Paper Route

_Updated: 2026-12-30 by Hermes_

## Live URL

- Game: https://happydestiny79.github.io/badaxe-ride/
- APK: none — Pages only
- Source of truth: main, updated in the same PR.
- Baton: Hermes holds the repo and the visual/town/QA lane since 2026-12-30; Grok Bot is done.

## What's playable

- Full 14-stop paper route on Sand Beach Road / M-142: E delivers, $70 route, R resets.
- Mobile: touch joystick, Deliver/Reset buttons; desktop E/R; route-complete overlay/reset.
- PR #19 adds a mobile route-complete/reset smoke at 390×844 with touch emulation, including reset after completion.
- Main includes PR #20 house variety/compact phone HUD and PR #21 facade/roof fixes + mobile route tip.

## Test results

- Suite: `python3 tools/smoke_test.py`, `python3 tools/smoke_route_test.py`, `python3 tools/smoke_route_mobile_test.py` — 3/3 passed locally (`SMOKE_OK`, `ROUTE_SMOKE_OK`, `MOBILE_ROUTE_SMOKE_OK`).
- CI: smoke/route green on PR #16/#17 and PR #19 (run 52458120491); screenshots workflow green (run 52239996439; artifacts `shots/phone.png`, `shots/desktop.png`).
- Live full loop: `LIVE_ROUTE_SMOKE_OK` — 14 stops → 0/$70 overlay → reset 14/$0/hidden, no console/page errors.
- Device: not device-tested yet (Pages only); mobile smoke uses Chromium at 390×844 with touch emulation.

## Known bugs

- Heights are estimates — OSM has no height tags.
- Headless SwiftShader slow; CI screenshots use software rendering.
- Mobile smoke is Chromium touch emulation at 390×844, not a physical device/USB test.
- No device/USB test yet.

## Next step

- Hermes town pass, one PR per step: move the 14 delivery houses to a 6-12 m road-edge setback with driveways/porches, fill the corridor with sidewalks/mailboxes/fences/trees and a couple of landmark buildings, mark every delivery house, and keep the route smoke tests + rider-view CI screenshots green. Open a new `Ready for playtest` issue only after the PRs merge.

## Ready gate

- [x] live URL loads (https://happydestiny79.github.io/badaxe-ride/; HTTP 200)
- [x] tests pass in CI (smoke/route + PR #19 mobile; screenshots green run 52239996439)
- [x] full loop playable start to finish on live (LIVE_ROUTE_SMOKE_OK; 14 → 0/$70 → reset 14/$0/hidden)