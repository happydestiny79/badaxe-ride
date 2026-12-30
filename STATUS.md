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

- Hermes town pass, one PR per step: move the 14 delivery houses to a 6-12 m road-edge setback with driveways/porches, fill the corridor with sidewalks/mailboxes/fences/trees and a couple of landmark buildings, mark every delivery house, and keep the route smoke tests + rider-view CI screenshots green. Open a new `Ready for playtest` issue only after the PRs merge.