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

## Locked
- None explicitly locked by the owner. Treat the M-142 route data and the 14-stop set as stable pending approval.

## In review
- PR #TBD — chore: add STATUS.md and branch/PR workflow (this PR).

## Known issues
- `github-handoff-workflow` is not installed; using `github-pr-workflow` + `game-quality-standards`.
- Prior paper-route/realism work was committed directly to `main` before this branch rule; this PR does not rewrite history. Future slices use feature branches + PRs.
- No `.github/workflows` in the repo; no OpenWiki Update workflow present (keep absent/disabled).
- Windows/doors remain flat-color (re-adding their textures re-triggers a shader error); heights are estimates; only the M-142 photo is a real road view; yearbook pages are copyrighted research-only.
- Parked project paths were not present under `~/Projects`; no changes made.

## Single next step
- Await owner approval/merge of this status PR. Do not start the next slice until approved.
