# Status — Bad Axe Paper Route

_Updated: 2026-12-29 by Grok Bot (visual/phone polish pass)_

## Live URL

- Game: https://happydestiny79.github.io/badaxe-ride/
- APK: none — Pages only
- Source of truth: main, updated in the same PR.
- Grok Bot holds the repo during this visual/phone polish PR; Hermes paused on overlapping art edits.

## What's playable

- Full 14-stop paper route on Sand Beach Road / M-142: E delivers, $70 route, R resets.
- Mobile: touch joystick, Deliver/Reset buttons; desktop E/R; route-complete overlay/reset.
- This PR: Michigan-style house siding/trim/shutters/porches (procedural clapboard + footprint-stable tints) and a leaner 390×844 HUD (papers/time/cash top row, minimap above thumb buttons).

## Test results

- Suite: `python3 tools/smoke_test.py` + `python3 tools/smoke_route_test.py` — 2/2 passed locally (`SMOKE_OK`, `ROUTE_SMOKE_OK`) after polish.
- CI: pending on this PR (smoke/route + screenshots workflows).
- Live full loop: not re-run on Pages from this branch; prior `LIVE_ROUTE_SMOKE_OK` on main still holds until deploy.
- Device: not device-tested yet (Pages only).

## Known bugs

- Heights are estimates — OSM has no height tags.
- No vegetation/props along the route corridor yet.
- Headless SwiftShader slow; CI screenshots use software rendering.
- No physical device/USB playtest yet.

## Next step

- Playtest this polish on a real phone at 390×844 (HUD clearance + house readability on Sand Beach Road), then note any regressions before the next core slice.