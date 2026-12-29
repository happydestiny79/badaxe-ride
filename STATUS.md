# Status — Bad Axe Paper Route

_Updated: 2026-12-29 by Hermes_

## Live URL

- Game: https://happydestiny79.github.io/badaxe-ride/
- APK: none — Pages only
- Source of truth: main, updated in the same PR.

## What's playable

- Full 14-stop paper route on Sand Beach Road / M-142: E delivers, $70 route, R resets.
- Mobile: touch joystick, Deliver/Reset buttons; desktop E/R; route-complete overlay/reset.
- Not playable yet: none for the core loop; visual polish/mobile QA are Grok Bot lane per STATUS handoff.

## Test results

- Suite: `python tools/smoke_test.py`, `python tools/smoke_route_test.py`, `python tools/smoke_route_mobile_test.py` — 3/3 passed locally (`SMOKE_OK`, `ROUTE_SMOKE_OK`, `MOBILE_ROUTE_SMOKE_OK`).
- CI: smoke/route workflow green on PR #16 (run 52239517243) and pending PR #19 (mobile step); screenshots workflow green (run 52239996439; artifacts `shots/phone.png`, `shots/desktop.png`).
- Live full loop: `LIVE_ROUTE_SMOKE_OK` — 14 stops → 0/$70 overlay → reset 14/$0/hidden, no console/page errors.
- Device: not device-tested yet (Pages only); mobile smoke uses Chromium at 390×844 with touch emulation.

## Known bugs

- Visual polish/mobile ergonomics/live QA are Grok Bot lane; Hermes pauses visual edits.
- Heights are estimates — OSM has no height tags.
- Building art is flat brick/roof cards; no vegetation/props along the route corridor.
- Headless SwiftShader slow; CI screenshots use software rendering.
- Mobile smoke is Chromium touch emulation at 390×844, not a physical device/USB test.
- No device/USB test yet.

## Next step

- PR #19 open for review; after merge/deploy run the live mobile route smoke and re-open `Ready for playtest` only if the gate holds. Issue #18 stays closed.

## Ready gate

- [x] live URL loads (https://happydestiny79.github.io/badaxe-ride/; HTTP 200)
- [ ] tests pass in CI (PR #19 mobile step pending; PR #16 smoke green)
- [x] full loop playable start to finish on live (LIVE_ROUTE_SMOKE_OK; 14 → 0/$70 → reset 14/$0/hidden)
