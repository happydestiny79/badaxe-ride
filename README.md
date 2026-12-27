# Bad Axe Paper Route — Sand Beach Road (M-142)

**Play it: https://happydestiny79.github.io/badaxe-ride/** — repo `happydestiny79/badaxe-ride` (public, Pages from `main` root).

A morning paper route through Bad Axe, Michigan, rebuilt from real data: ~1.6 × 1.0 km of
OpenStreetMap around the M-142 / Sand Beach Road junction, three.js, no imported art.
Tile bbox: `-83.022, 43.797, -82.975, 43.813` (W,S,E,N). Terrain from a Copernicus DEM.

Ride a bike down Sand Beach Road, deliver **14 papers** to the marked houses, earn **$70**.

## Play

| | |
|---|---|
| Desktop | `W`/`S` drive · `A`/`D` steer · `Shift` fast · `E` deliver · `R` reset |
| Phone | left joystick drives/steers · **Deliver** / **Reset** buttons |
| Both | 📷 button saves a PNG of the current view |

The clock runs from 7:00 AM (20 minutes of route time), the HUD prompts the nearest
delivery, and a minimap tracks the route.

## Run locally

```bash
cd ~/Projects/city-bike
python3 -m http.server 8790          # then open http://localhost:8790/
```

`window.__game` is the headless verification API: `step(n, dt)`, `teleport(x, z, yaw)`,
`orbit(px,py,pz, tx,ty,tz)`, `follow()`, `setMinutes(m)`, `deliveries()`, `nearest()`,
`nearestBox()`, `inspectNearest()`, `quality()`, `stats()`, `shot()` (PNG data URL).
Headless Chromium clamps `requestAnimationFrame` on a hidden tab, so verification drives
`step()` explicitly instead of waiting on the render loop.

## Rebuild the tile

```bash
python3 baxe_tile.py --out tile.json                # fetch OSM by bbox, then convert
python3 baxe_tile.py --osm raw.json --out tile.json # convert a saved Overpass reply (offline)
```

`baxe_raw.json` / `baxe_store.json` are throwaway Overpass caches (gitignored, not shipped).

## What is in it (measured)

| | |
|---|---|
| streets | 870 ways, projected and clipped to the tile, width by highway class |
| buildings | 1,797 footprints, earcut top cap + walls |
| heights | OSM has no `height` tags in this tile → type-based estimates, flagged `est` |
| greens / water / landmarks | 11 / 6 / 7 |
| route | Sand Beach Road (M-142), 14 delivery houses between x≈3349 and x≈3752 |
| terrain | Copernicus DEM, 220.6–233.8 m across the tile |

Attribution: map data © OpenStreetMap contributors, ODbL 1.0 · terrain: Copernicus DEM via terrarium tiles.

## Files

- `index.html` — HUD, panels, touch controls; loads `js/main.js`
- `js/main.js` — renderer, bike + rider, state, follow camera, deliveries, HUD, test API
- `js/world.js` — terrain, roads, buildings, trees, puddles, sky, env map
- `baxe_tile.py` — fetch + parse + project + emit `tile.json` (stdlib + PIL)
- `tile.json` — 0.8 MB scene data (streets, buildings, greens, waters, landmarks, DEM grid)
- `textures/` — CC0 1k PBR textures (asphalt, brick, wood, roof tiles, grass/rock)
- `vendor/three.module.js` — three.js, vendored so the page needs no CDN

## Quirks worth knowing

- An Overpass way that crosses the tile edge comes back with its **full** geometry, so the
  M-142 way runs kilometres east of the data. `world.js` clips every way to the tile before
  building road quads; without that clip the road floats past the edge of the ground plane.
- The sky is a back-side sphere parked on the tile centre, not on the camera. Centred on the
  origin it left the camera outside it once the route moved east, which reads as a black sky.
- Shadows on buildings are cast-only (`receiveShadow = false`): self-shadowing with a
  1.4 km shadow camera produced acne stripes on the facades.
- Reference material used during research (a Wikimedia M-142 photo, Bad Axe landmarks) and the
  1959 *Bad Axian* yearbook scans have been **removed from this public repo** — the scans are
  copyrighted and the research pages are not shipped.
- Pages serves the `main` root directly (legacy build); `deploy.sh` is a thin push helper, not a build.
