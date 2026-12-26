# Bad Axe Paper Route — STATUS

Last updated: 2026-12-26
Project: Bad Axe paper route (`badaxe-ride`)
Thread: `1586182425984376974`

## Accepted
- Paper route on Sand Beach Road / M-142: 14 unique stops, **E** delivers, $70 route, **R** resets.
- Clock starts 7:00 AM (whole minutes); no hidden collision damage; spawn at a road view.
- Building heights varied (route houses 6.8–7.7 m; tile 3–18 m), still flagged estimates — OSM has no height tags.
- Stops spread to 200 m off the road; parked cars along parts of the route.
- Historical picture sources (`history.html`) and comparison page (`compare.html`) are research/reference only; yearbook scans are copyrighted and are not in-game assets.
- Mobile/debug slice: touch joystick (drive/steer), Deliver/Reset buttons, and in-app PNG screenshot download (mobile 81,807 B / 390×844; desktop 228,410 B / 800×450); HUD overlaps fixed; stale “West Butler” boot message removed.
- Window/door canvas textures re-enabled (glass/door cards); scene reports 9 map meshes including 128×128 window cards with valid UVs; no shader/console errors.
- Touch copy/prompt: mobile objective/prompt/route-complete/reset strings use “Tap Deliver”/“Tap Reset”; desktop keeps E/R. Full 14-delivery loop verified headless (0 papers/$70 → Reset 14/$0).
- All PRs #1–#6 merged; PRs #5/#6 merged and live-verified: objective “Tap Deliver…”, 9 map meshes incl. 2×128 window textures, screenshot 189,249 B, zero console/page errors.
- Slice 4: mobile quality caps (pixelRatio 1.5 / shadow 1024 vs desktop 2 / 2048) + debug `heightAt`/`inspectNearest`/`quality`; inspect prefers a small house. Headless 390×844 dpr2 and 800×450 dpr2 verified; quick delivery 14→13/$5; four-side house montage shows a textured door; no console errors.
- Slice 5: route-complete overlay (mobile full loop 0/$70, overlay visible/text, reset via `#completeReset` returns 14/$0; objective/msg correct) + `inspectNearest` frames the nearest unfinished delivery's house from the delivery side (delivery 3349.1,-616.0 / house 3350.5,-586.5, 17.55 m). Desktop full loop headless timed out in SwiftShader; mobile covers the core.

## Locked
- None explicitly locked by the owner. Treat the M-142 route data and the 14-stop set as stable pending approval.

## In review
- PR #8 — feat: route-complete overlay + delivery-side inspect (this PR), stacked on PR #7.
- PR #7 — chore: sync STATUS.md after PR #6 merge (in review; included in PR #8).

## Known issues
- Prior paper-route/realism work was committed directly to `main` before this branch rule; this PR does not rewrite history. Future slices use feature branches + PRs.
- No `.github/workflows` in the repo; no OpenWiki Update workflow present (keep absent/disabled).
- Heights are estimates; only the M-142 photo is a real road view; yearbook pages are copyrighted research-only.
- Parked project paths were not present under `~/Projects`; no changes made.
- Headless SwiftShader is slow: the 1280×720 page.click download timed out on actionability, but the button/download is verified at 800×450 and 390×844; desktop drive is slow in headless, while keyboard/E/R and touch input are verified.
- Inspect single-side still solid: `inspectNearest` now frames the delivery house but the delivery side is wood siding; the four-side montage (PR #6) shows a textured door on one quadrant. Window/door-side selection needs metadata/four-side sheet (slice 6). Window cards remain 128×128 with valid UVs.
- Mobile caps are code-verified (1.5/1024 vs 2/2048), not device-measured; headless SwiftShader is slow and the desktop full loop timed out (mobile full loop/overlay/reset pass).
- Slice 5 partial: route-complete overlay verified mobile; `inspectNearest` frames the delivery house but the delivery side is solid wood siding. The four-side montage (PR #6) shows a textured door on one quadrant; window/door-side selection needs building metadata or a four-side sheet (slice 6).
- Headless HUD lag after the full-delivery loop was a frame-timing artifact; forced frames confirmed the route-complete/reset copy.

## Single next step
- Await owner approval/merge PR #8 (slice 5, stacked on PR #7); then slice 6: inspect door/window-side metadata or four-side sheet + visual pass — not started pending approval.
