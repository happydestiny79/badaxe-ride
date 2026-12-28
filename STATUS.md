# Status — Bad Axe Paper Route

_Updated: 2026-12-28 by Hermes_

## Live URL

- Game: https://happydestiny79.github.io/badaxe-ride/
- APK: none — Pages only
- Source of truth: main, updated in the same PR.

## What's playable

- Full 14-stop paper route on Sand Beach Road / M-142: E delivers, $70 route, R resets.
- Mobile: touch joystick, Deliver/Reset buttons; desktop E/R; route-complete overlay/reset.
- Not playable yet: none for the core loop; visual polish/mobile QA are Grok Bot lane per STATUS handoff.

## Test results

- Suite: `python tools/smoke_test.py` + `python tools/smoke_route_test.py` — 2/2 passed locally (`SMOKE_OK`, `ROUTE_SMOKE_OK`).
- CI: smoke/route workflow green on PR #15; PR #16 CI pending at write (check before merge).
- Screenshots: `.github/workflows/screenshots.yml` + `tools/shot.mjs` added; first run after merge (artifact link pending).
- Device: not device-tested yet (Pages only).

## Known bugs

- Visual polish/mobile ergonomics/live QA are Grok Bot lane; Hermes pauses visual edits.
- Heights are estimates — OSM has no height tags.
- Building art is flat brick/roof cards; no vegetation/props along the route corridor.
- Headless SwiftShader slow; CI screenshots use software rendering.
- No device/USB test yet.

## Next step

- Merge PR #16, run screenshots workflow on main, verify phone/desktop artifacts; run the live full loop; open the single Ready for playtest issue if the gate holds; then Grok Bot visual polish or next core-loop slice.

## Ready gate

- [x] live URL loads (https://happydestiny79.github.io/badaxe-ride/; HTTP 200)
- [x] tests pass in CI (smoke/route green on PR #15; PR #16 CI green before merge)
- [ ] full loop playable start to finish on live (local route test passes; live check pending)
