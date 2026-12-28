# Bad Axe Paper Route — STATUS

Last updated: 2026-12-27
Project: Bad Axe paper route (`badaxe-ride`, local clone `~/Projects/city-bike`)
Live: https://happydestiny79.github.io/badaxe-ride/
Thread: `1586182425984376974`

## Accepted
- Paper route on Sand Beach Road / M-142: 14 unique stops, **E** delivers, $70 route, **R** resets.
- Clock starts 7:00 AM (whole minutes); no hidden collision damage.
- Spawn moved to the M-142 / Sand Beach Road junction (3300, -613) facing east down the street: the
  first delivery house is 57 m ahead and the 14-stop row runs away from the camera. The old spawn
  (3200, -613, yaw 1.57) faced **west**, away from the route, which is why the live page opened on an
  empty plain of ground.
- Building heights varied (route houses 6.8–7.7 m; tile 3–18 m), still flagged estimates — OSM has no height tags.
- Stops spread to 200 m off the road; parked cars along parts of the route.
- Mobile/debug slice: touch joystick, Deliver/Reset buttons, in-app PNG screenshot download; HUD overlaps fixed.
- Window/door canvas textures enabled; 9 map meshes including 128×128 window cards with valid UVs.
- Touch copy/prompt: mobile strings use “Tap Deliver”/“Tap Reset”; desktop keeps E/R. Full 14-delivery
  loop verified headless (0 papers/$70 → Reset 14/$0).
- Slice 4: mobile quality caps (pixelRatio 1.5 / shadow 1024 vs desktop 2 / 2048) + debug
  `heightAt`/`inspectNearest`/`quality`; inspect prefers a small house.
- Slice 5: route-complete overlay + `inspectNearest` frames the nearest unfinished delivery's house.
- PR #13 merged: headless smoke (`tools/smoke_test.py`) + GitHub Actions workflow; CI green; local SMOKE_OK (14/$0 → first stop 13/$5; 870/1797/14; no console/page errors).
- PR #15: route-complete/reset CI coverage (`tools/smoke_route_test.py` + workflow step); local ROUTE_SMOKE_OK (14 deliveries → 0/$70 overlay → reset 14/$0/hidden); CI run pending.
- PRs #10/#11 merged: public-repo cleanup and a live-scene visual pass.
  - Removed ~20 MB of dead weight from the public repo: `refs/` (11 MB incl. the copyrighted 1959
    *Bad Axian* scans), `shots/` (6.7 MB QA PNGs), `baxe_raw.json`, `tile-westbutler-backup.json`,
    `baxe_store.json`, plus the stale `history.html` / `compare.html` / `index-tampa.html` /
    `tampa_tile.py`. Repo content: 69 MB → 22 MB. `.gitignore` now covers the caches.
  - `README.md` rewritten for Bad Axe (the old one was the Tampa README and pointed at the Tampa
    Pages URL); `deploy.sh` no longer says Tampa.
  - Ground plane enlarged to cover the whole tile (4200 × 2400) and every OSM way clipped to the tile,
    so roads no longer run past the edge of the ground into black.
  - Sky sphere parked on the tile centre; the camera used to sit outside it (black sky).
  - Cloud sprites deleted — they rendered as a hard-edged grey slab across the dawn sky.
  - Puddles brightened and capped (they read as black holes at close range, metalness 0.95 on a
    colour-0x0a1418 surface).
  - Intro message is now a compact toast under the street bar (was 34 px bold text across the middle
    of the spawn view) and lasts 2.6 s instead of 4.2 s.
- Headless smoke test `tools/smoke_test.py` + `.github/workflows/smoke.yml`; local SMOKE_OK (14/$0 → first stop 13/$5; 870/1797/14; no console/page errors); GitHub Actions run pending.

## Locked
- None explicitly locked by the owner. Treat the M-142 route data and the 14-stop set as stable pending approval.

## In review
- PR #15 — test: route-complete/reset CI coverage (this PR), stacked on PR #14.
- PR #14 — chore: sync STATUS.md after PR #13 merge (in review; included in PR #15).

## Known issues
- Prior paper-route/realism work was committed directly to `main` before this branch rule; earlier work
  does not rewrite history. All changes since use feature branches + PRs.
- PR #13 adds a headless Playwright smoke (`tools/smoke_test.py`) plus a GitHub Actions workflow (`.github/workflows/smoke.yml`); CI green. OpenWiki Update stays absent/disabled.
- Heights are estimates — OSM has no height tags in this tile.
- Building art is still flat brick/roof cards; no vegetation or props along the route corridor, and the
  houses read as plain orange boxes at close range. Visual polish belongs to the Grok Bot lane once the
  owner hands it over.
- Headless SwiftShader is slow: 1280×800 at dpr 2 wedges `Page.captureScreenshot`; verification shots
  use dpr 1 or the in-page `window.__game.shot()`.
- Mobile caps are code-verified (1.5/1024 vs 2/2048), not device-measured.
- GitHub Actions CI green (PR #13). PR #15 route/reset CI run pending; local route test passes. Visual polish/mobile/live QA are Grok Bot lane per STATUS handoff; Hermes pauses visual edits. Content repo status report is current/pushed.

## Handoff
- One owner at a time. This repo currently sits in the Hermes (0-to-1) lane: gameplay, core loop, tests.
  Visual polish / mobile ergonomics / live QA move to Grok Bot when the owner says so — from that point
  Hermes pauses edits here until it is handed back.

- Single next step
- Approve/merge PR #15 (route/reset CI coverage); next slice per handoff: Grok Bot visual/mobile/live QA, or Hermes core-loop/test follow-ups — not started pending approval.
