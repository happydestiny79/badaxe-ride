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

## Locked
- None explicitly locked by the owner. Treat the M-142 route data and the 14-stop set as stable pending approval.

## In review
- PR #4 — feat: touch copy/prompt (this PR), stacked on PR #3.
- PR #3 — feat: window/door textures (in review; included in PR #4).
- PR #2 — feat: mobile touch controls, in-app screenshot, HUD fixes (in review; included in PR #4).
- PR #1 — chore: add STATUS.md and branch/PR workflow (bootstrap; close/merge first).

## Known issues
- `github-handoff-workflow` is not installed; using `github-pr-workflow` + `game-quality-standards`.
- Prior paper-route/realism work was committed directly to `main` before this branch rule; this PR does not rewrite history. Future slices use feature branches + PRs.
- No `.github/workflows` in the repo; no OpenWiki Update workflow present (keep absent/disabled).
- Windows/doors remain flat-color (re-adding their textures re-triggers a shader error); heights are estimates; only the M-142 photo is a real road view; yearbook pages are copyrighted research-only.
- Parked project paths were not present under `~/Projects`; no changes made.
- Headless SwiftShader is slow: the 1280×720 page.click download timed out on actionability, but the button/download is verified at 800×450 and 390×844; desktop drive is slow in headless, while keyboard/E/R and touch input are verified.
- Visual close-up confirmation is limited by the headless low-poly/distant view; texture maps and UVs are verified in the scene (9 map meshes, 128×128 window cards). Slice 4 visual/performance polish not started.
- Headless HUD lag after the full-delivery loop was a frame-timing artifact; forced frames confirmed the route-complete/reset copy.

## Single next step
- Await owner approval/merge of PR #4 (stacked on PR #3); close/supersede PRs #2/#3 when merging. Slice 4: visual/performance polish — not started pending approval.
