# AGENTS.md — Bad Axe Paper Route

## Owner
Althea (althea profile). Other agents treat this repo as read-only unless ElstonGunn says otherwise.

## What this game is
A 3D paper-route delivery game: ride a bike down Sand Beach Road (M-142) in Bad Axe, Michigan, deliver 14 papers, earn $70. Live: https://happydestiny79.github.io/badaxe-ride/ (GitHub Pages from main root).
Run: `cd ~/badaxe-ride && python3 -m http.server 8790`, then open http://localhost:8790/
Test: `python3 tools/smoke_test.py`, `python3 tools/smoke_route_test.py`, `python3 tools/smoke_route_mobile_test.py` (each must print its OK).
Deploy: push to main; Pages serves the repo root. `deploy.sh` is a thin push helper, not a build.

## Visual bar
Painted, semi-realistic hero scenes and illustrated icons at Florida Trailblazers quality. Eleven rules, one line each:
1. One moment carries the color; buttons, borders and backgrounds stay quiet.
2. No purple-to-blue gradients, gradient text, glows, glossy orbs or emoji icons; chrome stays flat (sky/landscape may use graded washes; one primary button may use a same-family gradient with an inset highlight).
3. At most one tracked-capital eyebrow per screen, on a masthead or hero lockup only; never above a heading or inside a card.
4. Do not invent a metric, quote, logo or fake product shot; show the real plate or leave the slot empty.
5. Same kind of thing, same size; one spacing scale; type that does not shout.
6. Motion only on transform and opacity, one easing, with a reduced-motion path that actually silences it; no pulse or bounce on chrome.
7. The frame shows the real subject — not a blob, an empty box, or a stock robot.
8. Name the look in concrete words; "clean, modern, premium" is not a direction.
9. Swap-the-name test: if another game could wear this frame, it is not designed yet (plate art exempt).
10. A second pair of eyes checks the result in a fresh pass, not the thread that drew it.
11. The look has a floor as well as a ceiling: painted, semi-realistic hero scenes and illustrated icons at Florida Trailblazers quality (`game/assets/img/avatars/`); scenes, characters and icons only.

## Quality gate
Tests and screenshots green before merge; one PR per step; reduced-motion path that actually silences the animation; works on phone (390×844 touch, plus desktop 1440×900). A blank or single-colour screenshot is a fail. CI: smoke on every PR; screenshots on main/dispatch against the live URL.

## Handoffs
Review or question: open an issue labelled `grok-bot`. Visual polish run: label `grok-bot-polish` (create the label if missing). `STATUS.md` holds current state (Live URL / What's playable / Test results / Known bugs / Next step).

## Never
Never push to another lane, spend money, add paid services, or enable the OpenWiki workflow. Never push or merge directly to main; use a branch and a PR.