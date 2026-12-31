// Pure layout helpers for the Bad Axe route pass. No Three.js, no DOM:
// imported by js/world.js at runtime and by tools/route_layout_test.mjs in CI.
//
// The route is a real OSM road. Delivery houses are sometimes far back from it
// (25-120 m in the source tile), so their doors/boxes end up across town. This
// module slides the 14 delivery houses to a 6-12 m road-edge setback, keeps a
// clear gap from every other footprint, and reports the front edge / door side
// used by the renderer and the delivery markers.

const EPS = 1e-9;

export function polyFromBuilding(b) {
  const poly = (b.p || []).map(([x, z]) => [x, z]);
  if (poly.length > 1 && poly[0][0] === poly[poly.length - 1][0] && poly[0][1] === poly[poly.length - 1][1]) {
    poly.pop();
  }
  return poly;
}

export function bounds(poly) {
  let minX = Infinity, minZ = Infinity, maxX = -Infinity, maxZ = -Infinity;
  for (const [x, z] of poly) {
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (z < minZ) minZ = z;
    if (z > maxZ) maxZ = z;
  }
  return { minX, minZ, maxX, maxZ };
}

export function boundsOverlap(a, b, pad = 0) {
  return !(a.maxX + pad < b.minX || b.maxX + pad < a.minX ||
           a.maxZ + pad < b.minZ || b.maxZ + pad < a.minZ);
}

export function centroid(poly) {
  const b = bounds(poly);
  return [(b.minX + b.maxX) / 2, (b.minZ + b.maxZ) / 2];
}

export function shiftPoly(poly, dx, dz) {
  return poly.map(([x, z]) => [x + dx, z + dz]);
}

// Closest points between two segments, plus the distance.
export function segmentClosest(x1, z1, x2, z2, x3, z3, x4, z4) {
  const dx = x2 - x1, dz = z2 - z1;
  const ex = x4 - x3, ez = z4 - z3;
  const den = dx * ex + dz * ez;
  if (Math.abs(den) < EPS) {
    const l2 = dx * dx + dz * dz;
    const t = l2 > EPS ? Math.max(0, Math.min(1, ((x3 - x1) * dx + (z3 - z1) * dz) / l2)) : 0;
    const px = x1 + dx * t, pz = z1 + dz * t;
    return { a: [px, pz], b: [x3, z3], d: Math.hypot(px - x3, pz - z3) };
  }
  let t = ((x3 - x1) * dx + (z3 - z1) * dz) / den;
  t = Math.max(0, Math.min(1, t));
  let u = ((x1 + dx * t - x3) * dx + (z1 + dz * t - z3) * dz) / (ex * ex + ez * ez || EPS);
  u = Math.max(0, Math.min(1, u));
  const ax = x1 + dx * t, az = z1 + dz * t;
  const bx = x3 + ex * u, bz = z3 + ez * u;
  return { a: [ax, az], b: [bx, bz], d: Math.hypot(ax - bx, az - bz) };
}

function projectOnSegment(px, pz, x1, z1, x2, z2) {
  const vx = x2 - x1, vz = z2 - z1;
  const l2 = vx * vx + vz * vz;
  if (l2 < EPS) return { x: x1, z: z1, t: 0, dx: 0, dz: 0, len: 0 };
  let t = ((px - x1) * vx + (pz - z1) * vz) / l2;
  t = Math.max(0, Math.min(1, t));
  const x = x1 + vx * t, z = z1 + vz * t;
  return { x, z, t, dx: px - x, dz: pz - z, len: Math.hypot(px - x, pz - z) };
}

// Project a point onto the road; returns the nearest segment, tangent, normal
// (left side of travel) and the side sign (+1 left, -1 right).
export function projectPoint(x, z, road) {
  let best = null;
  const p = road.p;
  for (let i = 0; i < p.length - 1; i++) {
    const s = projectOnSegment(x, z, p[i][0], p[i][1], p[i + 1][0], p[i + 1][1]);
    if (!best || s.len < best.len) {
      const vx = p[i + 1][0] - p[i][0], vz = p[i + 1][1] - p[i][1];
      const len = Math.hypot(vx, vz) || 1;
      best = {
        x: s.x, z: s.z, t: s.t, len: s.len,
        seg: i,
        tangent: [vx / len, vz / len],
        normal: [-vz / len, vx / len],
        side: Math.sign(vx * (z - p[i][1]) - vz * (x - p[i][0])) || 1,
      };
    }
  }
  return best;
}

export function polyRoadDistance(poly, road) {
  let best = Infinity;
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i], b = poly[(i + 1) % poly.length];
    for (let j = 0; j < road.p.length - 1; j++) {
      const s = segmentClosest(a[0], a[1], b[0], b[1], road.p[j][0], road.p[j][1], road.p[j + 1][0], road.p[j + 1][1]);
      if (s.d < best) best = s.d;
    }
  }
  return best;
}

export function nearestPolyRoad(poly, road) {
  let best = null;
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i], b = poly[(i + 1) % poly.length];
    for (let j = 0; j < road.p.length - 1; j++) {
      const s = segmentClosest(a[0], a[1], b[0], b[1], road.p[j][0], road.p[j][1], road.p[j + 1][0], road.p[j + 1][1]);
      if (!best || s.d < best.d) best = { d: s.d, polyPt: s.a, roadPt: s.b };
    }
  }
  return best;
}

// Slide a polygon to a target distance from the road centreline. `opposite`
// starts on the far side of the road; the iteration re-reads the nearest point
// so angled/long footprints still land on target.
export function placeSide(poly, target, opposite, road) {
  let p = poly.map(([x, z]) => [x, z]);
  if (opposite) {
    const near = nearestPolyRoad(p, road);
    let dx = near.polyPt[0] - near.roadPt[0];
    let dz = near.polyPt[1] - near.roadPt[1];
    const len = Math.hypot(dx, dz) || 1;
    p = shiftPoly(p, -(dx / len) * (near.d + target), -(dz / len) * (near.d + target));
  }
  for (let i = 0; i < 60; i++) {
    const near = nearestPolyRoad(p, road);
    if (Math.abs(near.d - target) < 0.05) break;
    const dx = near.polyPt[0] - near.roadPt[0];
    const dz = near.polyPt[1] - near.roadPt[1];
    const len = Math.hypot(dx, dz) || 1;
    const delta = target - near.d;
    p = shiftPoly(p, (dx / len) * delta, (dz / len) * delta);
  }
  return p;
}

export function polygonDistance(a, b) {
  let best = Infinity;
  for (let i = 0; i < a.length; i++) {
    const p = a[i], q = a[(i + 1) % a.length];
    for (let j = 0; j < b.length; j++) {
      const r = b[j], s = b[(j + 1) % b.length];
      const d = segmentClosest(p[0], p[1], q[0], q[1], r[0], r[1], s[0], s[1]).d;
      if (d < best) best = d;
    }
  }
  return best;
}

export function isClear(poly, placed, buildings, skip, pad, gap) {
  const b = bounds(poly);
  for (const other of placed) {
    if (other.building === skip) continue;
    if (!boundsOverlap(b, bounds(other.poly), pad)) continue;
    if (polygonDistance(poly, other.poly) < gap) return false;
  }
  for (const building of buildings) {
    if (building === skip) continue;
    const other = polyFromBuilding(building);
    if (!boundsOverlap(b, bounds(other), pad)) continue;
    if (polygonDistance(poly, other) < gap) return false;
  }
  return true;
}

// The edge whose midpoint is closest to the road is the street-facing front.
export function frontInfo(poly, road) {
  let best = null;
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i], b = poly[(i + 1) % poly.length];
    const mid = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    const proj = projectPoint(mid[0], mid[1], road);
    const d = proj.len;
    if (!best || d < best.d) {
      const segLen = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
      const tx = (b[0] - a[0]) / segLen, tz = (b[1] - a[1]) / segLen;
      let nx = -tz, nz = tx;
      const toRoad = [proj.x - mid[0], proj.z - mid[1]];
      if (nx * toRoad[0] + nz * toRoad[1] < 0) {
        nx = -nx;
        nz = -nz;
      }
      best = {
        edgeIndex: i,
        mid,
        d,
        tangent: [tx, tz],
        normal: [nx, nz],
        length: segLen,
      };
    }
  }
  return best;
}

export function relocateDeliveryHouses(buildings, road, options = {}) {
  const targets = options.targets ?? [14, 12, 16, 18];
  const pad = options.pad ?? 0.25;
  const gap = options.gap ?? 0.35;
  const deliveries = buildings.filter((b) => b.deliver);
  const ordered = deliveries
    .map((b) => {
      const c = centroid(polyFromBuilding(b));
      return { b, t: projectPoint(c[0], c[1], road).t };
    })
    .sort((a, b) => a.t - b.t);

  const placed = [];
  const originals = new Map();
  const originalDistance = new Map();
  const report = { moved: [], issues: [], targets };

  const sideOf = (b) => {
    const c = centroid(polyFromBuilding(b));
    return projectPoint(c[0], c[1], road).side;
  };

  const applyPlacement = (b, poly, side, target) => {
    const front = frontInfo(poly, road);
    b.p = poly.map(([x, z]) => [x, z]);
    const b2 = bounds(poly);
    b.w = +(b2.maxX - b2.minX).toFixed(2);
    b.d = +(b2.maxZ - b2.minZ).toFixed(2);
    b.cx = +((b2.minX + b2.maxX) / 2).toFixed(1);
    b.cz = +((b2.minZ + b2.maxZ) / 2).toFixed(1);
    b._front = front;
    b._route = {
      moved: true,
      side,
      target,
      actual: +polyRoadDistance(poly, road).toFixed(2),
      originalDistance: +originalDistance.get(b).toFixed(1),
      edgeSetback: +(polyRoadDistance(poly, road) - (road.w ?? 12) / 2).toFixed(2),
      frontEdge: front.edgeIndex,
    };
    const idx = placed.findIndex((p) => p.building === b);
    if (idx >= 0) placed.splice(idx, 1);
    placed.push({ building: b, poly });
  };

  for (const { b } of ordered) {
    const original = polyFromBuilding(b);
    originals.set(b, original);
    const c = centroid(original);
    originalDistance.set(b, projectPoint(c[0], c[1], road).len);
    const originalSide = projectPoint(c[0], c[1], road).side;
    const candidates = [];
    const sides = [originalSide, -originalSide];
    for (const side of sides) {
      for (const target of targets) {
        const poly = placeSide(original, target, side !== originalSide, road);
        const actual = polyRoadDistance(poly, road);
        if (Math.abs(actual - target) > 0.75) continue;
        candidates.push({ side, target, poly, actual });
      }
    }
    const chosen = candidates.find((cand) => isClear(cand.poly, placed, buildings, b, pad, gap));
    if (!chosen) {
      report.issues.push({ index: b.cx, z: b.cz, reason: 'no clear placement at ' + targets.join('/') });
      continue;
    }
    applyPlacement(b, chosen.poly, chosen.side, chosen.target);
  }

  // Repair pass: if any pair still touches (for example a house that was
  // placed before a neighbour was moved), try the later house on the other
  // side or at a different legal setback, then restart.
  const repairTargets = [14, 16, 18, 12];
  let guard = 0;
  let changed = true;
  while (changed && guard++ < 80) {
    changed = false;
    outer:
    for (let i = 0; i < placed.length; i++) {
      for (let j = i + 1; j < placed.length; j++) {
        const a = placed[i].building;
        const b = placed[j].building;
        if (polygonDistance(placed[i].poly, placed[j].poly) >= gap) continue;
        const original = originals.get(b);
        if (!original) continue;
        const baseSide = sideOf(b);
        let fixed = false;
        for (const side of [baseSide, -baseSide]) {
          for (const target of repairTargets) {
            const poly = placeSide(original, target, side !== baseSide, road);
            const actual = polyRoadDistance(poly, road);
            if (Math.abs(actual - target) > 0.75) continue;
            if (isClear(poly, placed, buildings, b, pad, gap)) {
              applyPlacement(b, poly, side, target);
              fixed = true;
              changed = true;
              break outer;
            }
          }
          if (fixed) break outer;
        }
      }
    }
  }

  report.moved = placed.map((p) => ({ index: p.building.cx, z: p.building.cz, ...p.building._route }));
  for (let i = 0; i < placed.length; i++) {
    for (let j = i + 1; j < placed.length; j++) {
      const d = polygonDistance(placed[i].poly, placed[j].poly);
      if (d < gap) {
        report.issues.push({
          index: placed[j].building.cx,
          z: placed[j].building.cz,
          reason: `still overlaps ${placed[i].building.cx},${placed[i].building.cz} (${d.toFixed(2)} m)`,
        });
      }
    }
  }
  return report;
}

// The delivery point sits on the porch/door, not at the centroid projected to
// the road. Returns a point ~1.4 m outside the front face (on the porch).
export function deliveryPointFor(b, offset = 1.4) {
  const door = b._door;
  if (door && Number.isFinite(door.x) && Number.isFinite(door.z)) {
    return {
      x: door.x + door.nx * offset,
      z: door.z + door.nz * offset,
      source: 'door',
      normal: [door.nx, door.nz],
      tangent: [door.tx, door.tz],
    };
  }
  const front = b._front;
  if (front) {
    return {
      x: front.mid[0] + front.normal[0] * offset,
      z: front.mid[1] + front.normal[1] * offset,
      source: 'front',
      normal: front.normal,
      tangent: front.tangent,
    };
  }
  return null;
}

// Search for a clear rectangular landmark footprint near a preferred point.
// size is [width along the road, depth away from the road].
export function findClearSpot(buildings, road, preferred, size, options = {}) {
  const pad = options.pad ?? 1.0;
  const gap = options.gap ?? 0.4;
  const offsets = options.offsets ?? [14, 16, 18, 21, 24];
  const alongs = options.alongshifts ?? [-30, -20, -10, 0, 10, 20, 30];
  const [w, d] = size;
  for (const side of [1, -1]) {
    for (const offset of offsets) {
      for (const along of alongs) {
        const base = projectPoint(preferred[0], preferred[1], road);
        if (!base) continue;
        const cx = base.x + base.tangent[0] * along + base.normal[0] * offset * side;
        const cz = base.z + base.tangent[1] * along + base.normal[1] * offset * side;
        const tx = base.tangent[0], tz = base.tangent[1];
        const nx = base.normal[0], nz = base.normal[1];
        const poly = [
          [cx - tx * w / 2 - nx * d / 2, cz - tz * w / 2 - nz * d / 2],
          [cx + tx * w / 2 - nx * d / 2, cz + tz * w / 2 - nz * d / 2],
          [cx + tx * w / 2 + nx * d / 2, cz + tz * w / 2 + nz * d / 2],
          [cx - tx * w / 2 + nx * d / 2, cz - tz * w / 2 + nz * d / 2],
        ];
        if (isClear(poly, [], buildings, null, pad, gap)) {
          return {
            poly,
            cx: +((poly[0][0] + poly[2][0]) / 2).toFixed(1),
            cz: +((poly[0][1] + poly[2][1]) / 2).toFixed(1),
            w: +w.toFixed(1),
            d: +d.toFixed(1),
            side,
            offset,
            along,
          };
        }
      }
    }
  }
  return null;
}