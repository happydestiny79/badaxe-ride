#!/usr/bin/env python3
"""West Butler Street, Bad Axe, MI -> tile.json (three.js scene data).

One real OSM extract for West Butler Street and the neighbourhood around it,
projected to local metres, with a Copernicus/terrarium DEM for the hills.

Usage:
  python3 baxe_tile.py --out tile.json
  python3 baxe_tile.py --osm baxe_raw.json --out tile.json
"""
import argparse, json, math, os, urllib.parse, urllib.request
import io
import zipfile  # noqa: F401  (kept out of the way)
from PIL import Image

BBOX = (-83.022, 43.797, -82.990, 43.813)   # W, S, E, N
OVERPASS = "https://overpass-api.de/api/interpreter"
UA = "hermes-badaxe-recon/1.0 (one-scene three.js)"
LEVEL_M = 3.2
DEM_Z = 15


def fetch_osm(bbox, dest):
    if os.path.exists(dest) and os.path.getsize(dest) > 10000:
        return dest
    W, S, E, N = bbox
    q = (f"[out:json][timeout:240];"
         f"(way['highway']({S},{W},{N},{E});way['building']({S},{W},{N},{E});"
         f"way['leisure']({S},{W},{N},{E});way['landuse']({S},{W},{N},{E});"
         f"way['natural']({S},{W},{N},{E});way['waterway']({S},{W},{N},{E}););out geom tags;")
    req = urllib.request.Request(OVERPASS, data=urllib.parse.urlencode({"data": q}).encode(),
                                headers={"User-Agent": UA})
    with urllib.request.urlopen(req, timeout=300) as r, open(dest, "wb") as f:
        f.write(r.read())
    return dest


def fetch_store(bbox, dest):
    """The corner store is a node, not a way; pull it separately."""
    if os.path.exists(dest):
        return json.load(open(dest))
    W, S, E, N = bbox
    q = (f"[out:json][timeout:60];node[\"name\"=\"Forward Convenience Store\"]({S},{W},{N},{E});out;")
    req = urllib.request.Request(OVERPASS, data=urllib.parse.urlencode({"data": q}).encode(),
                                headers={"User-Agent": UA})
    with urllib.request.urlopen(req, timeout=120) as r:
        d = json.loads(r.read())
    if d.get("elements"):
        json.dump(d, open(dest, "w"))
    return d


def deg2num(lat, lon, z):
    n = 2 ** z
    x = (lon + 180.0) / 360.0 * n
    y = (1.0 - math.log(math.tan(math.radians(lat)) + 1 / math.cos(math.radians(lat))) / math.pi) / 2.0 * n
    return x, y


def _dem_image(bbox):
    W, S, E, N = bbox

    def deg2num(lat, lon, z):
        n = 2 ** z
        x = (lon + 180.0) / 360.0 * n
        y = (1.0 - math.log(math.tan(math.radians(lat)) + 1 / math.cos(math.radians(lat))) / math.pi) / 2.0 * n
        return x, y

    x0, y0 = deg2num(N, W, DEM_Z)
    x1, y1 = deg2num(S, E, DEM_Z)
    minx, miny = math.floor(x0), math.floor(y0)
    maxx, maxy = math.floor(x1), math.floor(y1)
    canvas = Image.new("RGB", ((maxx - minx + 1) * 256, (maxy - miny + 1) * 256))
    for tx in range(minx, maxx + 1):
        for ty in range(miny, maxy + 1):
            url = f"https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{DEM_Z}/{tx}/{ty}.png"
            last = None
            for attempt in range(4):
                try:
                    req = urllib.request.Request(url, headers={"User-Agent": UA})
                    with urllib.request.urlopen(req, timeout=60) as r:
                        im = Image.open(io.BytesIO(r.read())).convert("RGB")
                    break
                except Exception as e:  # transient S3 resets
                    last = e
                    import time; time.sleep(1.5 * (attempt + 1))
            else:
                raise last
            canvas.paste(im, ((tx - minx) * 256, (ty - miny) * 256))
    return canvas, minx, miny


def fetch_dem(bbox, dest):
    if os.path.exists(dest):
        return json.load(open(dest))
    W, S, E, N = bbox
    img, minx, miny = _dem_image(bbox)

    def elev_at(lat, lon):
        x, y = deg2num(lat, lon, DEM_Z)
        tx, ty = math.floor(x) - minx, math.floor(y) - miny
        fx, fy = (x - math.floor(x)) * 256, (y - math.floor(y)) * 256
        px, py = int(fx), int(fy)
        px2, py2 = min(255, px + 1), min(255, py + 1)

        def get(ix, iy):
            r, g, b = img.getpixel(((tx * 256) + ix, (ty * 256) + iy))
            return (r * 256 + g + b / 256.0) - 32768.0
        a, b = get(px, py), get(px2, py)
        c, d = get(px, py2), get(px2, py2)
        ax, ay = fx - px, fy - py
        return (a * (1 - ax) + b * ax) * (1 - ay) + (c * (1 - ax) + d * ax) * ay

    nx, nz = 257, 177
    lons = [W + (E - W) * i / (nx - 1) for i in range(nx)]
    lats = [N - (N - S) * j / (nz - 1) for j in range(nz)]
    vals = [round(elev_at(lat, lon), 2) for lat in lats for lon in lons]
    out = {"nx": nx, "nz": nz, "values": vals}
    json.dump(out, open(dest, "w"), separators=(",", ":"))
    return out


def load_elements(path):
    if path.endswith(".json"):
        return json.load(open(path))["elements"]
    import xml.etree.ElementTree as ET
    nodes, ways = {}, []
    for _, el in ET.iterparse(path, events=("end",)):
        if el.tag == "node":
            nodes[el.get("id")] = (float(el.get("lat")), float(el.get("lon")))
            el.clear()
        elif el.tag == "way":
            refs = [(nd.get("ref"), nd.get("lat"), nd.get("lon")) for nd in el.findall("nd")]
            tags = {t.get("k"): t.get("v") for t in el.findall("tag")}
            ways.append({"type": "way", "id": el.get("id"), "tags": tags, "refs": refs})
            el.clear()
    out = []
    for w in ways:
        if all(r[1] is None for r in w["refs"]):
            pts = []
            for ref, _, _ in w["refs"]:
                if ref in nodes:
                    pts.append({"lat": nodes[ref][0], "lon": nodes[ref][1]})
            w["geometry"] = pts
        out.append(w)
    return out


def build(osm_path, out_path, bbox, store_path=None):
    W, S, E, N = bbox
    lon0 = (W + E) / 2
    lat0 = (S + N) / 2
    kx = 111320 * math.cos(math.radians(lat0))
    kz = 110540

    def proj(lat, lon):
        return [round((lon - W) * kx, 1), round(-(lat - S) * kz, 1)]

    elements = load_elements(osm_path)
    if store_path and os.path.exists(store_path):
        elements += json.load(open(store_path))["elements"]

    def geometry(el):
        if "geometry" in el:
            return [(p["lat"], p["lon"]) for p in el["geometry"] if "lat" in p]
        refs = el.get("refs", [])
        # refs from the XML path are (ref, lat, lon)
        return [(r[1], r[2]) for r in refs if r[1] is not None]

    streets, greens, waters, buildings, node_points = [], [], [], [], []
    cls_w = {"motorway": 14, "trunk": 13, "primary": 12, "secondary": 10, "tertiary": 8,
             "residential": 7.5, "unclassified": 7.5, "living_street": 6, "service": 4,
             "pedestrian": 5, "footway": 2, "cycleway": 2.5, "path": 2, "steps": 1.6, "track": 5}

    for el in elements:
        tags = el.get("tags", {})
        if el.get("type") == "node":
            if tags.get("name") == "Forward Convenience Store":
                node_points.append((tags, proj(float(el["lat"]), float(el["lon"]))))
            continue
        if tags.get("highway") and "area" not in tags:
            p = [proj(lat, lon) for lat, lon in geometry(el)]
            if len(p) >= 2:
                streets.append({"c": tags["highway"], "p": p, "w": cls_w.get(tags["highway"], 6),
                                "n": tags.get("name", "")})
        if tags.get("building"):
            p = [proj(lat, lon) for lat, lon in geometry(el)]
            if len(p) >= 3:
                b = {"p": p, "type": tags.get("building", "yes"), "est": True}
                h = None
                try:
                    h = float(str(tags.get("height", "")).replace("m", "").strip())
                except ValueError:
                    pass
                if h is None and tags.get("building:levels"):
                    try:
                        h = float(tags["building:levels"]) * LEVEL_M
                    except ValueError:
                        h = None
                if h is None or h < 2 or h > 90:
                    h = None
                b["h"] = h
                buildings.append(b)
        if tags.get("leisure") in ("park", "playground", "garden") or tags.get("landuse") in (
                "grass", "meadow", "cemetery", "forest", "recreation_ground") or tags.get("natural") in (
                "wood", "scrub", "grassland"):
            p = [proj(lat, lon) for lat, lon in geometry(el)]
            if len(p) >= 3:
                greens.append({"p": p, "k": tags.get("leisure") or tags.get("landuse") or tags.get("natural")})
        if tags.get("natural") == "water" or tags.get("waterway") == "riverbank":
            p = [proj(lat, lon) for lat, lon in geometry(el)]
            if len(p) >= 3:
                waters.append({"p": p})

    # DEM grid
    grid_path = os.path.join(os.path.dirname(os.path.abspath(out_path)), "baxe_elev.json")
    grid = fetch_dem(bbox, grid_path)
    gnx, gnz, gvals = grid["nx"], grid["nz"], grid["values"]

    def height_at(x, z):
        lon = W + x / kx
        lat = S - z / kz
        fx = (lon - W) / (E - W) * (gnx - 1)
        fy = (N - lat) / (N - S) * (gnz - 1)
        x0 = max(0, min(gnx - 2, int(fx))); y0 = max(0, min(gnz - 2, int(fy)))
        ax = fx - x0; ay = fy - y0

        def g(ix, iy): return gvals[iy * gnx + ix]
        return (g(x0, y0) * (1 - ax) + g(x0 + 1, y0) * ax) * (1 - ay) + \
               (g(x0, y0 + 1) * (1 - ax) + g(x0 + 1, y0 + 1) * ax) * ay

    def base_height(t):
        t = (t or "yes").lower()
        if t in ("apartments", "apartment", "residential"):
            return 14.0
        if t in ("retail", "commercial", "service", "warehouse", "industrial"):
            return 9.0
        if t in ("school", "kindergarten"):
            return 12.0
        if t == "church":
            return 18.0
        if t == "static_caravan":
            return 3.0
        if t in ("barn", "shed", "garage", "workshop"):
            return 5.0
        return 7.5

    def roof_kind(t, w, d):
        t = (t or "yes").lower()
        if t in ("apartments", "retail", "commercial", "service", "warehouse", "industrial",
                 "school", "kindergarten", "static_caravan"):
            return "flat"
        if max(w, d) / max(1, min(w, d)) > 2.6:
            return "flat"
        return "gable"

    # dedupe overlapping footprints
    uniq = {}
    for b in buildings:
        xs = [p[0] for p in b["p"]]; zs = [p[1] for p in b["p"]]
        key = (round((min(xs) + max(xs)) / 2 / 3), round((min(zs) + max(zs)) / 2 / 3))
        prev = uniq.get(key)
        if prev is None or (b["h"] is not None) > (prev["h"] is not None):
            uniq[key] = b
    buildings = list(uniq.values())

    ROUTE_NAMES = ("Sand Beach Road", "M-142", "M 142", "East Huron Avenue", "West Butler Street")
    def _road_len(s):
        pts = s.get("p") or []
        return sum(math.hypot(pts[i+1][0]-pts[i][0], pts[i+1][1]-pts[i][1]) for i in range(len(pts)-1))
    wb = None
    for _s in streets:
        if _s.get("n") in ROUTE_NAMES and (wb is None or _road_len(_s) > _road_len(wb)):
            wb = _s
    for b in buildings:
        xs = [p[0] for p in b["p"]]; zs = [p[1] for p in b["p"]]
        w = max(xs) - min(xs); d = max(zs) - min(zs)
        h = b.get("h") or base_height(b["type"])
        if b.get("type") in ("yes", "detached", "house", "terrace"):
            _key = sum(round(px, 1) * 7 + round(pz, 1) * 13 for px, pz in b["p"])
            h = round(h * (0.9 + (_key % 17 / 100.0)), 2)
        b["h"] = round(h, 2)
        b["w"] = round(w, 2); b["d"] = round(d, 2)
        b["roof"] = roof_kind(b["type"], w, d)
        b["cx"] = round((min(xs) + max(xs)) / 2, 1)
        b["cz"] = round((min(zs) + max(zs)) / 2, 1)
        b["gy"] = round(height_at(b["cx"], b["cz"]), 2)
        if wb:
            best = 1e9
            for i in range(len(wb["p"]) - 1):
                x1, z1 = wb["p"][i]; x2, z2 = wb["p"][i + 1]
                vx, vz = x2 - x1, z2 - z1
                L2 = vx * vx + vz * vz
                if L2 == 0: continue
                t = max(0, min(1, ((b["cx"] - x1) * vx + (b["cz"] - z1) * vz) / L2))
                px, pz = x1 + vx * t, z1 + vz * t
                best = min(best, math.hypot(b["cx"] - px, b["cz"] - pz))
            if best < 200 and b["w"] < 22 and b["d"] < 22 and b["type"] in ("yes", "detached", "house", "terrace"):
                b["deliver"] = True
    dels = [b for b in buildings if b.get("deliver")]
    if len(dels) > 16:
        dels.sort(key=lambda b: b["cz"])
        step = max(1, len(dels) // 14)
        keep = {dels[i]["cx"] for i in range(0, len(dels), step)[:14]}
        for b in buildings:
            if b.get("deliver") and b["cx"] not in keep:
                b["deliver"] = False

    landmarks = []
    for el in elements:
        tags = el.get("tags", {})
        if el.get("type") != "way":
            continue
        if (tags.get("amenity") == "school" or tags.get("building") == "school") and tags.get("name") in (
                "Bad Axe Elementary School", "Bad Axe Middle School", "Bad Axe High School", "Ascent High School"):
            p = [proj(lat, lon) for lat, lon in geometry(el)]
            if len(p) >= 3:
                xs = [q[0] for q in p]; zs = [q[1] for q in p]
                landmarks.append({"name": tags["name"], "kind": "school",
                                 "x": round((min(xs) + max(xs)) / 2, 1),
                                 "z": round((min(zs) + max(zs)) / 2, 1)})
        if tags.get("leisure") == "park" and tags.get("name") in (
                "Jim Hicks Veterans Memorial Park", "Bad Axe City Park"):
            p = [proj(lat, lon) for lat, lon in geometry(el)]
            if len(p) >= 3:
                xs = [q[0] for q in p]; zs = [q[1] for q in p]
                landmarks.append({"name": tags["name"], "kind": "park",
                                 "x": round((min(xs) + max(xs)) / 2, 1),
                                 "z": round((min(zs) + max(zs)) / 2, 1)})
    for tags, (x, z) in node_points:
        landmarks.append({"name": tags.get("name"), "kind": "store",
                         "x": round(x, 1), "z": round(z, 1), "addr": tags.get("addr:street", ""),
                         "housenumber": tags.get("addr:housenumber", "")})
    # dedupe
    seen, lm2 = set(), []
    for l in landmarks:
        k = (l["name"], l["x"] // 5, l["z"] // 5)
        if k not in seen:
            seen.add(k); lm2.append(l)
    landmarks = lm2

    data = {
        "meta": {
            "title": "Sand Beach Road (M-142), Bad Axe, Michigan",
            "subtitle": "A real OSM newspaper route on M-142, rendered for a bike",
            "bbox": list(bbox),
            "center": [lon0, lat0],
            "attribution": "Map data (c) OpenStreetMap contributors, ODbL 1.0 · Terrain: Copernicus DEM via terrarium tiles",
            "heights": "OSM has no height tags in this tile; building heights are type-based estimates, flagged est=true",
            "counts": {
                "streets": len(streets), "buildings": len(buildings),
                "greens": len(greens), "waters": len(waters), "landmarks": len(landmarks),
                "delivery": sum(1 for b in buildings if b.get("deliver")),
            },
            "grid": {"nx": gnx, "nz": gnz, "min": min(gvals), "max": max(gvals)},
        },
        "streets": streets,
        "buildings": buildings,
        "greens": greens,
        "waters": waters,
        "landmarks": landmarks,
        "grid": {"nx": gnx, "nz": gnz, "min": min(gvals), "max": max(gvals), "values": gvals},
    }
    with open(out_path, "w") as f:
        json.dump(data, f, separators=(",", ":"))
    c = data["meta"]["counts"]
    print(f"{out_path} {os.path.getsize(out_path)/1e6:.2f}MB streets={c['streets']} buildings={c['buildings']} "
          f"greens={c['greens']} water={c['waters']} landmarks={c['landmarks']} delivery={c['delivery']} "
          f"elev {min(gvals):.1f}-{max(gvals):.1f}m")


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--osm")
    ap.add_argument("--store")
    ap.add_argument("--out", default="tile.json")
    ap.add_argument("--bbox", nargs=4, type=float, default=BBOX)
    a = ap.parse_args()
    raw = a.osm or fetch_osm(tuple(a.bbox), "baxe_raw.json")
    store_path = a.store
    if not store_path and not a.osm:
        store_path = "baxe_store.json"
        fetch_store(tuple(a.bbox), store_path)
    build(raw, a.out, tuple(a.bbox), store_path)
