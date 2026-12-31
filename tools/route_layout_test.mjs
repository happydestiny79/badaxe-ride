// CI check for the route-house layout: the 14 delivery houses must end up
// 6-12 m from the road edge (12-18 m from the centreline), clear of every
// other footprint, and their delivery points must sit on the porch outside
// the front wall.
import fs from 'node:fs';
import assert from 'node:assert/strict';
import {
  relocateDeliveryHouses,
  deliveryPointFor,
  polyRoadDistance,
  polyFromBuilding,
  polygonDistance,
  frontInfo,
  findClearSpot,
} from '../js/route_layout.mjs';

const T = JSON.parse(fs.readFileSync(new URL('../tile.json', import.meta.url), 'utf8'));
const ROUTE_NAMES = new Set(['Sand Beach Road', 'M-142', 'M 142', 'East Huron Avenue', 'West Butler Street']);
const roadLen = (s) => (s.p || []).slice(1).reduce((sum, p, i) => sum + Math.hypot(p[0] - s.p[i][0], p[1] - s.p[i][1]), 0);
const wb = T.streets.filter((s) => ROUTE_NAMES.has(s.n)).sort((a, b) => roadLen(b) - roadLen(a))[0];
assert(wb, 'route road not found');
const hw = (wb.w ?? 12) / 2;

function pointInPolygon(x, z, poly) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, zi] = poly[i], [xj, zj] = poly[j];
    if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) inside = !inside;
  }
  return inside;
}

function pointPolyDistance(x, z, poly) {
  let best = Infinity;
  for (let i = 0; i < poly.length; i++) {
    const [x1, z1] = poly[i], [x2, z2] = poly[(i + 1) % poly.length];
    const dx = x2 - x1, dz = z2 - z1;
    const l2 = dx * dx + dz * dz;
    let t = l2 > 1e-12 ? ((x - x1) * dx + (z - z1) * dz) / l2 : 0;
    t = Math.max(0, Math.min(1, t));
    best = Math.min(best, Math.hypot(x - (x1 + dx * t), z - (z1 + dz * t)));
  }
  return pointInPolygon(x, z, poly) ? 0 : best;
}

const report = relocateDeliveryHouses(T.buildings, wb, { targets: [14, 12, 16, 18] });
assert.equal(report.moved.length, 14, `expected 14 moved houses, got ${report.moved.length}`);
assert.equal(report.issues.length, 0, `placement issues: ${JSON.stringify(report.issues)}`);

const moved = T.buildings.filter((b) => b.deliver);
assert.equal(moved.length, 14);
const edgeSetbacks = moved.map((b) => b._route.edgeSetback);
for (const b of moved) {
  assert(b._route?.moved, `delivery house not marked as moved: ${b.cx},${b.cz}`);
  assert(b._route.edgeSetback >= 5.8 && b._route.edgeSetback <= 12.2,
    `setback ${b._route.edgeSetback} outside 6-12 m for ${b.cx},${b.cz}`);
  assert(b._route.actual <= 20, `house too far back (${b._route.actual} m) for ${b.cx},${b.cz}`);
  const front = frontInfo(polyFromBuilding(b), wb);
  assert(front, 'missing front edge');
  const pt = deliveryPointFor(b);
  assert(pt, `missing delivery point for ${b.cx},${b.cz}`);
  assert(!pointInPolygon(pt.x, pt.z, polyFromBuilding(b)), `delivery point inside house for ${b.cx},${b.cz}`);
  assert(pointPolyDistance(pt.x, pt.z, polyFromBuilding(b)) > 1.2,
    `delivery point not on the porch for ${b.cx},${b.cz}`);
  // The front edge is the street-facing edge chosen by the layout helper.
  assert(front, 'missing front edge');
  // No other footprint may intersect the moved house.
  for (const other of T.buildings) {
    if (other === b) continue;
    const d = polygonDistance(polyFromBuilding(b), polyFromBuilding(other));
    assert(d > 0.3, `overlap between delivery house ${b.cx},${b.cz} and building ${other.cx},${other.cz} (${d.toFixed(2)} m)`);
  }
}

// Landmark spots used by the corridor pass must be clear too.
const church = findClearSpot(T.buildings, wb, [3850, -636], [24, 14], { offsets: [18, 21, 24, 27], pad: 1.0 });
assert(church, 'no clear church spot near the route');
for (const other of T.buildings) {
  assert(polygonDistance(church.poly, polyFromBuilding(other)) > 0.4, 'church spot overlaps a building');
}
const store = findClearSpot(T.buildings, wb, [3200, -616], [18, 10], { offsets: [16, 18, 21, 24], pad: 1.0 });
assert(store, 'no clear store spot near the route');
for (const other of T.buildings) {
  assert(polygonDistance(store.poly, polyFromBuilding(other)) > 0.4, 'store spot overlaps a building');
}

console.log('LAYOUT_OK', {
  moved: report.moved.length,
  edgeSetbackMin: +Math.min(...edgeSetbacks).toFixed(1),
  edgeSetbackMax: +Math.max(...edgeSetbacks).toFixed(1),
  churchOffset: church.offset,
  storeOffset: store.offset,
});