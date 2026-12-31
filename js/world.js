// World: real OSM data + DEM terrain, roads, buildings, trees, puddles.
import * as THREE from '../vendor/three.module.js';
import { relocateDeliveryHouses, deliveryPointFor, projectPoint, findClearSpot } from './route_layout.mjs';

const mulberry32 = (a) => () => {
  a |= 0; a = a + 0x6D2B79F5 | 0;
  let t = Math.imul(a ^ a >>> 15, 1 | a);
  t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
  return ((t ^ t >>> 14) >>> 0) / 4294967296;
};

function loadTex(loader, url, srgb = true, repeat = [1, 1], aniso = 8) {
  return new Promise((res) => {
    loader.load(url, (t) => {
      t.wrapS = t.wrapT = THREE.RepeatWrapping;
      t.repeat.set(repeat[0], repeat[1]);
      t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
      t.anisotropy = aniso;
      res(t);
    }, undefined, () => res(null));
  });
}

function makeCanvas(w, h, draw) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  return c;
}

export async function createWorld(T, renderer) {
  console.log('WORLD start');
  const group = new THREE.Group();
  const W = T.meta.bbox[0], S = T.meta.bbox[1], E = T.meta.bbox[2], N = T.meta.bbox[3];
  const lat0 = (S + N) / 2;
  const KX = 111320 * Math.cos((lat0 * Math.PI) / 180);
  const KZ = 110540;
  const grid = T.grid, GX = grid.nx, GZ = grid.nz, GV = grid.values;

  function heightAt(x, z) {
    const lon = W + x / KX;
    const lat = S - z / KZ;
    const fx = ((lon - W) / (E - W)) * (GX - 1);
    const fy = ((N - lat) / (N - S)) * (GZ - 1);
    const x0 = Math.max(0, Math.min(GX - 2, Math.floor(fx)));
    const y0 = Math.max(0, Math.min(GZ - 2, Math.floor(fy)));
    const ax = fx - x0, ay = fy - y0;
    const g = (ix, iy) => GV[iy * GX + ix];
    const a = g(x0, y0), b = g(x0 + 1, y0), c = g(x0, y0 + 1), d = g(x0 + 1, y0 + 1);
    return (a * (1 - ax) + b * ax) * (1 - ay) + (c * (1 - ax) + d * ax) * ay;
  }

  // ---------------------------------------------------------------- tile clip
  // An Overpass way that crosses the tile edge comes back with its full geometry,
  // so a route road can run kilometres past the data (and past the ground plane).
  // Keep only the points inside the tile, splitting each way into contiguous runs.
  const IN_X = (E - W) * KX, IN_ZMIN = -(N - S) * KZ;
  const inTile = (x, z) => x > -40 && x < IN_X + 40 && z > IN_ZMIN - 40 && z < 40;
  const streets = [];
  for (const st of T.streets) {
    let run = [];
    for (const pt of st.p) {
      if (inTile(pt[0], pt[1])) run.push(pt);
      else { if (run.length > 1) streets.push({ ...st, p: run }); run = []; }
    }
    if (run.length > 1) streets.push({ ...st, p: run });
  }

  const loader = new THREE.TextureLoader();
  const rnd = mulberry32(987654321);

  // ---------------------------------------------------------------- textures
  const clapboardTex = makeCanvas(256, 256, (g, w, h) => {
    g.fillStyle = '#ece6dc';
    g.fillRect(0, 0, w, h);
    for (let y = 8; y < h; y += 16) {
      g.fillStyle = 'rgba(0,0,0,0.055)';
      g.fillRect(0, y, w, 2);
      g.fillStyle = 'rgba(255,255,255,0.1)';
      g.fillRect(0, y - 5, w, 1);
    }
    for (let i = 0; i < 600; i++) {
      const x = Math.floor(rnd() * w), y = Math.floor(rnd() * h);
      g.fillStyle = `rgba(0,0,0,${0.012 + rnd() * 0.02})`;
      g.fillRect(x, y, 1, 1);
    }
  });

  const [groundTex, asphaltDiff, asphaltNor, asphaltRough,
    brickDiff, brickNor, woodDiff, roofClay, roofGrey] = await Promise.all([
    loadTex(loader, './textures/aerial_grass_rock_diffuse_1k.jpg', true, [160, 120], 4),
    loadTex(loader, './textures/asphalt_01_diffuse_1k.jpg', true, [1, 1], 8),
    loadTex(loader, './textures/asphalt_01_nor_gl_1k.jpg', false, [1, 1], 8),
    loadTex(loader, './textures/asphalt_01_rough_1k.jpg', false, [1, 1], 8),
    loadTex(loader, './textures/brick_wall_001_diffuse_1k.jpg', true, [1, 1], 8),
    loadTex(loader, './textures/brick_wall_001_nor_gl_1k.jpg', false, [1, 1], 8),
    loadTex(loader, './textures/wood_planks_diffuse_1k.jpg', true, [1, 1], 8),
    loadTex(loader, './textures/clay_roof_tiles_diffuse_1k.jpg', true, [1, 1], 8),
    loadTex(loader, './textures/grey_roof_tiles_diffuse_1k.jpg', true, [1, 1], 8),
  ]);

  // ---------------------------------------------------------------- terrain
  const GND_W = 4200, GND_D = 2400;
  const groundGeo = new THREE.PlaneGeometry(GND_W, GND_D, 280, 240);
  groundGeo.rotateX(-Math.PI / 2);
  // The city spans local x 0..(E-W)*KX and z -(N-S)*KZ..0. Centre the ground on it.
  const cityCX = ((E - W) * KX) / 2;
  const cityCZ = (-(N - S) * KZ) / 2;
  groundGeo.translate(cityCX, 0, cityCZ);
  {
    const p = groundGeo.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), z = p.getZ(i);
      p.setY(i, heightAt(x, z));
    }
    groundGeo.computeVertexNormals();
  }
  const ground = new THREE.Mesh(groundGeo, new THREE.MeshStandardMaterial({
    map: groundTex, color: 0xb9b99a, roughness: 1, metalness: 0, envMapIntensity: 0.25,
  }));
  ground.receiveShadow = true;
  group.add(ground);

  // ---------------------------------------------------------------- buffers
  const roadP = [], roadUV = [], dashP = [], dashUV = [], curbP = [], curbUV = [];
  const wallWood = [], wallWoodC = [], wallBrick = [], wallBrickC = [], roofClayA = [], roofGreyA = [], roofFlatA = [],
    winGeo = [], winLit = [], doorGeo = [], foundGeo = [], trimGeo = [], shutterGeo = [], porchGeo = [],
    chimGeo = [], churchGeo = [],
    boxGeo = [], potholeGeo = [], puddleGeo = [], treeTrunk = [], treeLeaf = [];

  const tri = (arr, a, b, c) => { arr.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]); };
  const quad = (arr, uv, a, b, c, d, u0, v0, u1, v1, u2, v2, u3, v3) => {
    tri(arr, a, b, c); tri(arr, a, c, d);
    uv.push(u0, v0, u1, v1, u2, v2, u0, v0, u2, v2, u3, v3);
  };
  const quadColors = (col, hex) => {
    const r = ((hex >> 16) & 255) / 255, g = ((hex >> 8) & 255) / 255, b = (hex & 255) / 255;
    for (let i = 0; i < 6; i++) col.push(r, g, b);
  };
  const push = (arr, x, y, z) => arr.push(x, y, z);

  // ---------------------------------------------------------------- roads
  const dashClasses = new Set(['motorway', 'trunk', 'primary', 'secondary']);
  for (const st of streets) {
    const p = st.p, w = st.w;
    // walk in segments, splitting long ones
    let carry = null, carryD = 0;
    for (let i = 0; i < p.length - 1; i++) {
      let [x1, z1] = p[i], [x2, z2] = p[i + 1];
      if (carry) { x1 = carry[0]; z1 = carry[1]; }
      const dx = x2 - x1, dz = z2 - z1;
      const len = Math.hypot(dx, dz);
      if (len < 0.4) continue;
      const steps = Math.max(1, Math.ceil(len / 12));
      for (let s = 0; s < steps; s++) {
        const t0 = s / steps, t1 = (s + 1) / steps;
        const ax = x1 + dx * t0, az = z1 + dz * t0;
        const bx = x1 + dx * t1, bz = z1 + dz * t1;
        const px = -(bz - az), pz = (bx - ax);
        const pl = Math.hypot(px, pz) || 1;
        const nx = px / pl, nz = pz / pl;
        const hw = w / 2;
        const yA = heightAt(ax, az) + 0.07, yB = heightAt(bx, bz) + 0.07;
        // surface quad
        quad(roadP, roadUV,
          [ax - nx * hw, yA, az - nz * hw], [ax + nx * hw, yA, az + nz * hw],
          [bx + nx * hw, yB, bz + nz * hw], [bx - nx * hw, yB, bz - nz * hw],
          0, 0, w / 3, 0, w / 3, (t1 - t0) * len / 3, 0, (t1 - t0) * len / 3);
        // curbs: thin concrete lips on both edges
        const cyA = yA + 0.10, cyB = yB + 0.10;
        quad(curbP, curbUV,
          [ax - nx * hw - nx * 0.22, yA, az - nz * hw - nz * 0.22],
          [ax - nx * hw, yA, az - nz * hw],
          [bx - nx * hw, yB, bz - nz * hw],
          [bx - nx * hw - nx * 0.22, yB, bz - nz * hw - nz * 0.22],
          0, 0, 0.22 / 3, 0, 0.22 / 3, (t1 - t0) * len / 3, 0, (t1 - t0) * len / 3);
        quad(curbP, curbUV,
          [ax + nx * hw, yA, az + nz * hw],
          [ax + nx * hw + nx * 0.22, yA, az + nz * hw + nz * 0.22],
          [bx + nx * hw + nx * 0.22, yB, bz + nz * hw + nz * 0.22],
          [bx + nx * hw, yB, bz + nz * hw],
          0, 0, 0.22 / 3, 0, 0.22 / 3, (t1 - t0) * len / 3, 0, (t1 - t0) * len / 3);
        // centre dashes on bigger roads
        if (dashClasses.has(st.c)) {
          const mx = (ax + bx) / 2, mz = (az + bz) / 2;
          const dl = 2.6, dw = 0.55;
          if (((i * 1000 + s * 17) % 16) < 11) {
            quad(dashP, dashUV,
              [mx - nx * dw / 2, yB + 0.02, mz - nz * dw / 2],
              [mx + nx * dw / 2, yB + 0.02, mz + nz * dw / 2],
              [mx + nx * dw / 2 + nx * dl * 0.4, yB + 0.02, mz + nz * dw / 2 + nz * dl * 0.4],
              [mx - nx * dw / 2 + nx * dl * 0.4, yB + 0.02, mz - nz * dw / 2 + nz * dl * 0.4],
              0, 0, dw / 3, 0, dw / 3, dl / 3, 0, dl / 3);
          }
        }
        carry = [bx, bz];
      }
    }
  }

  function merged(arr, uv) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(arr, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.computeVertexNormals();
    return g;
  }

  const roadMesh = new THREE.Mesh(merged(roadP, roadUV), new THREE.MeshStandardMaterial({
    map: asphaltDiff, normalMap: asphaltNor, roughnessMap: asphaltRough,
    roughness: 1, metalness: 0, envMapIntensity: 0.35,
  }));
  roadMesh.receiveShadow = true;
  group.add(roadMesh);
  const dashMesh = new THREE.Mesh(merged(dashP, dashUV), new THREE.MeshStandardMaterial({
    color: 0xd9d5c8, roughness: 0.9,
  }));
  dashMesh.receiveShadow = true;
  group.add(dashMesh);
  const curbMesh = new THREE.Mesh(merged(curbP, curbUV), new THREE.MeshStandardMaterial({
    color: 0x8d8b82, roughness: 0.95,
  }));
  curbMesh.receiveShadow = true;
  group.add(curbMesh);

  console.log('WORLD roads');
  await new Promise((r) => setTimeout(r, 0));
  // ---------------------------------------------------------------- buildings
  const ROUTE_NAMES = new Set(['Sand Beach Road', 'M-142', 'M 142', 'East Huron Avenue', 'West Butler Street']);
  const _roadLen = (s) => { const p = s.p || []; let L = 0; for (let i = 0; i < p.length - 1; i++) L += Math.hypot(p[i+1][0]-p[i][0], p[i+1][1]-p[i][1]); return L; };
  let wb = null;
  // NOTE: the route road is picked from the UNCLIPPED ways. Clipping shortens the far
  // end of Sand Beach Road below East Huron Avenue, which would switch `wb` to the wrong
  // road and stack all 14 delivery doors on one point (East Huron's east end).
  for (const s of T.streets) if (ROUTE_NAMES.has(s.n) && (!wb || _roadLen(s) > _roadLen(wb))) wb = s;
  const wbP = wb ? wb.p : [];

  // Slide the 14 delivery houses to a 6-12 m road-edge setback before any
  // geometry, collision or minimap data is generated from them.
  const routeLayout = relocateDeliveryHouses(T.buildings, wb, { targets: [14, 12, 16, 18] });
  for (const b of T.buildings) if (b._route) b.gy = heightAt(b.cx, b.cz);
  if (routeLayout.issues.length) console.warn('ROUTE_LAYOUT_ISSUES', routeLayout.issues);

  // A few landmark buildings near the route: a general store, an elementary
  // school and a fire station. They are placed on clear spots before the main
  // building pass so they get the same walls/roofs/doors and collide normally.
  const landmarkSpecs = [
    { name: 'Forward Store', kind: 'retail', preferred: [3900, -650], size: [13, 9], h: 6.5, sign: 'FORWARD STORE' },
    { name: 'Bad Axe Elementary', kind: 'school', preferred: [3550, -620], size: [20, 12], h: 8, flag: 'BAD AXE ELEMENTARY' },
    { name: 'Bad Axe Fire Station', kind: 'fire', preferred: [4200, -660], size: [15, 11], h: 9, sign: 'FIRE STATION' },
  ];
  for (const spec of landmarkSpecs) {
    const spot = findClearSpot(T.buildings, wb, spec.preferred, spec.size, {
      offsets: [24, 28, 32, 36],
      alongs: [-40, -20, 0, 20, 40],
      pad: 1.2,
      gap: 0.6,
    });
    if (!spot) {
      console.warn('LANDMARK_NO_SPOT', spec.name);
      continue;
    }
    T.buildings.push({
      p: spot.poly.map(([x, z]) => [x, z]),
      type: spec.kind,
      h: spec.h,
      w: spot.w,
      d: spot.d,
      roof: 'gable',
      cx: spot.cx,
      cz: spot.cz,
      gy: heightAt(spot.cx, spot.cz),
      landmark: true,
      name: spec.name,
      sign: spec.sign || null,
      flag: spec.flag || null,
    });
  }

  function distToWB(x, z) {
    if (!wbP.length) return 1e9;
    let best = 1e9;
    for (let i = 0; i < wbP.length - 1; i++) {
      const [x1, z1] = wbP[i], [x2, z2] = wbP[i + 1];
      const vx = x2 - x1, vz = z2 - z1, L2 = vx * vx + vz * vz;
      if (!L2) continue;
      const t = Math.max(0, Math.min(1, ((x - x1) * vx + (z - z1) * vz) / L2));
      best = Math.min(best, Math.hypot(x - (x1 + vx * t), z - (z1 + vz * t)));
    }
    return best;
  }

  const ringArea = (ring) => {
    let a = 0;
    for (let i = 0; i < ring.length; i++) {
      const [x1, z1] = ring[i], [x2, z2] = ring[(i + 1) % ring.length];
      a += x1 * z2 - x2 * z1;
    }
    return a / 2;
  };

  const houseTints = [0xf8f4ec, 0xf0e8dc, 0xe4ecf4, 0xf2e8d4, 0xe8dfd0, 0xfffaf4, 0xdce8dc, 0xf5ebe0];
  const brickTints = [0xf2ebe4, 0xe8ddd4, 0xddd0c4, 0xc9b8a8];
  const roofTints = [0xffffff, 0xe8e0d6, 0xd8d0c4, 0xc8c4bc];
  const clapboardMap = new THREE.CanvasTexture(clapboardTex);
  clapboardMap.wrapS = clapboardMap.wrapT = THREE.RepeatWrapping;
  clapboardMap.colorSpace = THREE.SRGBColorSpace;
  clapboardMap.anisotropy = 8;

  let bi = 0;
  for (const b of T.buildings) {
    bi++;
    if (bi % 200 === 0) await new Promise((r) => setTimeout(r, 0));
    let ring = b.p.map((p) => [p[0], p[1]]);
    if (ring.length > 1 && ring[0][0] === ring[ring.length - 1][0] && ring[0][1] === ring[ring.length - 1][1]) ring.pop();
    if (ring.length < 3) continue;
    if (ringArea(ring) < 0) ring.reverse();
    const xs = ring.map((p) => p[0]), zs = ring.map((p) => p[1]);
    const minX = Math.min(...xs), maxX = Math.max(...xs), minZ = Math.min(...zs), maxZ = Math.max(...zs);
    const bw = maxX - minX, bd = maxZ - minZ;
    if (bw < 0.8 || bd < 0.8) continue;
    const baseY = b.gy - 0.45;
    const topY = b.gy + b.h;
    const brnd = mulberry32(((b.cx * 374761) ^ (b.cz * 668265)) | 0);
    const isHouse = ['yes', 'detached', 'house', 'terrace', 'semi'].includes(b.type);
    const isCommercial = ['retail', 'commercial', 'service', 'warehouse', 'industrial'].includes(b.type);
    const isSchool = b.type === 'school' || b.type === 'kindergarten';
    const isChurch = b.type === 'church';
    const houseBrickAccent = isHouse && brnd() < 0.12;
    const useBrick = isCommercial || isSchool || isChurch || houseBrickAccent || (!isHouse && brnd() < 0.35);
    const wallArr = useBrick ? wallBrick : wallWood;
    const wallCol = useBrick ? wallBrickC : wallWoodC;
    const tint = useBrick ? brickTints[Math.floor(brnd() * brickTints.length)] : houseTints[Math.floor(brnd() * houseTints.length)];
    const roofArr = b.roof === 'flat' ? roofFlatA : (brnd() < 0.55 ? roofClayA : roofGreyA);

    // foundations: a dark skirt around the footprint + soft ground contact pad
    const padY = baseY - 0.08;
    quad(foundGeo, [],
      [minX - 0.35, padY, minZ - 0.35], [maxX + 0.35, padY, minZ - 0.35],
      [maxX + 0.35, padY, maxZ + 0.35], [minX - 0.35, padY, maxZ + 0.35],
      0, 0, bw / 2, 0, bw / 2, bd / 2, 0, bd / 2);
    for (let i = 0; i < ring.length; i++) {
      const [ax, az] = ring[i], [bx, bz] = ring[(i + 1) % ring.length];
      const dx = bx - ax, dz = bz - az, len = Math.hypot(dx, dz) || 1;
      const nx = -dz / len, nz = dx / len;
      const y0 = baseY - 0.55, y1 = baseY + 0.22;
      quad(foundGeo, [],
        [ax - nx * 0.15, y0, az - nz * 0.15], [ax + nx * 0.15, y0, az + nz * 0.15],
        [bx + nx * 0.15, y1, bz + nz * 0.15], [bx - nx * 0.15, y1, bz - nz * 0.15],
        0, 0, 1, 0, 1, 1, 0, 1);
    }

    // walls + windows + door
    let bestEdge = 0, bestD = 1e9;
    const edges = [];
    for (let i = 0; i < ring.length; i++) {
      const [ax, az] = ring[i], [bx, bz] = ring[(i + 1) % ring.length];
      const dx = bx - ax, dz = bz - az, len = Math.hypot(dx, dz);
      if (len < 0.4) continue;
      const nx = -dz / len, nz = dx / len; // outward for CCW
      edges.push({ ax, az, bx, bz, len, nx, nz, mx: (ax + bx) / 2, mz: (az + bz) / 2 });
      const d = distToWB((ax + bx) / 2, (az + bz) / 2);
      if (d < bestD) { bestD = d; bestEdge = edges.length - 1; }
    }

    for (let ei = 0; ei < edges.length; ei++) {
      const e = edges[ei];
      const y0 = baseY, y1 = topY;
      quad(wallArr, [],
        [e.ax, y0, e.az], [e.bx, y0, e.bz], [e.bx, y1, e.bz], [e.ax, y1, e.az],
        0, 0, e.len / 2, 0, e.len / 2, b.h / 2, 0, b.h / 2);
      quadColors(wallCol, tint);

      // white trim: water table + frieze under the eaves (Michigan farmhouse cue)
      if (isHouse && e.len > 1.2) {
        const tb = 0.22, te = 0.18;
        quad(trimGeo, [],
          [e.ax, y0, e.az], [e.bx, y0, e.bz], [e.bx, y0 + tb, e.bz], [e.ax, y0 + tb, e.az],
          0, 0, e.len / 2, 0, e.len / 2, 1, 0, 1);
        quad(trimGeo, [],
          [e.ax, y1 - te, e.az], [e.bx, y1 - te, e.bz], [e.bx, y1, e.bz], [e.ax, y1, e.az],
          0, 0, e.len / 2, 0, e.len / 2, 1, 0, 1);
      }

      // windows
      const winW = isHouse ? 1.55 : 1.45, winH = isHouse ? 1.42 : 1.35, sill = 1.12;
      const maxWins = Math.floor((e.len - 1.5) / 3.6);
      for (let k = 0; k < maxWins; k++) {
        const h1 = brnd();
        if (h1 < 0.1) continue;
        const along = 1.2 + (k + 0.35 + (brnd() - 0.5) * 0.5) * Math.min(3.6, (e.len - 1.5) / Math.max(1, maxWins));
        if (along > e.len - 1.2) continue;
        const wx = e.ax + (e.bx - e.ax) * (along / e.len);
        const wz = e.az + (e.bz - e.az) * (along / e.len);
        const px = wx + e.nx * 0.055, pz = wz + e.nz * 0.055;
        const tx = e.bx - e.ax, tz = e.bz - e.az;
        const tl = Math.hypot(tx, tz) || 1;
        const ux = tx / tl, uz = tz / tl;
        const hw = winW / 2;
        const x0 = px - ux * hw, z0 = pz - uz * hw;
        const x1 = px + ux * hw, z1 = pz + uz * hw;
        const y0w = baseY + sill, y1w = baseY + sill + winH;
        const wOut = 0.09;
        const arr = brnd() < 0.22 ? winLit : winGeo;
        quad(arr, [],
          [x0 - e.nx * wOut, y0w, z0 - e.nz * wOut],
          [x1 - e.nx * wOut, y0w, z1 - e.nz * wOut],
          [x1 - e.nx * wOut, y1w, z1 - e.nz * wOut],
          [x0 - e.nx * wOut, y1w, z0 - e.nz * wOut],
          0, 0, 1, 0, 1, 1, 0, 1);
        // sill + header trim
        if (isHouse) {
          const sw = winW + 0.35, sh = 0.11;
          quad(trimGeo, [],
            [x0 - ux * 0.18 - e.nx * 0.04, y0w - 0.04, z0 - uz * 0.18 - e.nz * 0.04],
            [x1 + ux * 0.18 - e.nx * 0.04, y0w - 0.04, z1 + uz * 0.18 - e.nz * 0.04],
            [x1 + ux * 0.18 - e.nx * 0.04, y0w - 0.04 + sh, z1 + uz * 0.18 - e.nz * 0.04],
            [x0 - ux * 0.18 - e.nx * 0.04, y0w - 0.04 + sh, z0 - uz * 0.18 - e.nz * 0.04],
            0, 0, 1, 0, 1, 1, 0, 1);
          quad(trimGeo, [],
            [x0 - ux * 0.18 - e.nx * 0.04, y1w + 0.02, z0 - uz * 0.18 - e.nz * 0.04],
            [x1 + ux * 0.18 - e.nx * 0.04, y1w + 0.02, z1 + uz * 0.18 - e.nz * 0.04],
            [x1 + ux * 0.18 - e.nx * 0.04, y1w + 0.02 + sh, z1 + uz * 0.18 - e.nz * 0.04],
            [x0 - ux * 0.18 - e.nx * 0.04, y1w + 0.02 + sh, z0 - uz * 0.18 - e.nz * 0.04],
            0, 0, 1, 0, 1, 1, 0, 1);
          if (brnd() < 0.62) {
            const shw = 0.42, shh = winH * 0.92;
            const side = brnd() < 0.5 ? -1 : 1;
            const ox = px + ux * side * (hw + shw * 0.45);
            const oz = pz + uz * side * (hw + shw * 0.45);
            quad(shutterGeo, [],
              [ox - ux * shw / 2, y0w, oz - uz * shw / 2],
              [ox + ux * shw / 2, y0w, oz + uz * shw / 2],
              [ox + ux * shw / 2, y0w + shh, oz + uz * shw / 2],
              [ox - ux * shw / 2, y0w + shh, oz - uz * shw / 2],
              0, 0, 1, 0, 1, 1, 0, 1);
          }
        }
      }

      // door on the street-facing edge (the relocated front edge for route houses)
      const doorEdgeIndex = b._front
        ? edges.findIndex((ed) => Math.hypot(ed.mx - b._front.mid[0], ed.mz - b._front.mid[1]) < 0.25)
        : -1;
      const doorEdgePos = doorEdgeIndex >= 0 ? doorEdgeIndex : bestEdge;
      if (ei === doorEdgePos && b.h > 3.5) {
        const dw = 1.25, dh = 2.2;
        const along = Math.min(Math.max(1.5, e.len / 2 - 0.8), e.len - dw - 1.0);
        const wx = e.ax + (e.bx - e.ax) * (along / e.len);
        const wz = e.az + (e.bz - e.az) * (along / e.len);
        const px = wx + e.nx * 0.05, pz = wz + e.nz * 0.05;
        const tx = (e.bx - e.ax) / (Math.hypot(e.bx - e.ax, e.bz - e.az) || 1);
        const tz = (e.bz - e.az) / (Math.hypot(e.bx - e.ax, e.bz - e.az) || 1);
        b._door = { x: px, z: pz, nx: e.nx, nz: e.nz, tx, tz, w: dw, h: dh, edge: doorEdgePos };
        quad(doorGeo, [],
          [px - tx * dw / 2 - e.nx * 0.03, baseY, pz - tz * dw / 2 - e.nz * 0.03],
          [px + tx * dw / 2 - e.nx * 0.03, baseY, pz + tz * dw / 2 - e.nz * 0.03],
          [px + tx * dw / 2 - e.nx * 0.03, baseY + dh, pz + tz * dw / 2 - e.nz * 0.03],
          [px - tx * dw / 2 - e.nx * 0.03, baseY + dh, pz - tz * dw / 2 - e.nz * 0.03],
          0, 0, 1, 0, 1, 1, 0, 1);
        // step
        const sy = baseY - 0.05;
        quad(foundGeo, [],
          [px - tx * (dw / 2 + 0.5) - e.nx * 0.4, sy, pz - tz * (dw / 2 + 0.5) - e.nz * 0.4],
          [px + tx * (dw / 2 + 0.5) - e.nx * 0.4, sy, pz + tz * (dw / 2 + 0.5) - e.nz * 0.4],
          [px + tx * (dw / 2 + 0.5) - e.nx * 0.4, sy + 0.14, pz + tz * (dw / 2 + 0.5) - e.nz * 0.4],
          [px - tx * (dw / 2 + 0.5) - e.nx * 0.4, sy + 0.14, pz - tz * (dw / 2 + 0.5) - e.nz * 0.4],
          0, 0, 1, 0, 1, 1, 0, 1);
        // shallow front porch roof (Huron County ranch / Cape)
        if (isHouse && brnd() < 0.78) {
          const pw = dw + 1.6, pd = 1.15, py = baseY + dh + 0.05;
          const fx = px + e.nx * pd * 0.55, fz = pz + e.nz * pd * 0.55;
          quad(porchGeo, [],
            [fx - tx * pw / 2, py, fz - tz * pw / 2],
            [fx + tx * pw / 2, py, fz + tz * pw / 2],
            [fx + tx * pw / 2, py + 0.12, fz + tz * pw / 2],
            [fx - tx * pw / 2, py + 0.12, fz - tz * pw / 2],
            0, 0, 1, 0, 1, 1, 0, 1);
        }
      }
    }

    // roof
    const ex = 0.55;
    if (b.roof === 'flat') {
      const y = topY + 0.18;
      quad(roofFlatA, [],
        [minX - ex, y, minZ - ex], [maxX + ex, y, minZ - ex],
        [maxX + ex, y, maxZ + ex], [minX - ex, y, maxZ + ex],
        0, 0, bw / 2, 0, bw / 2, bd / 2, 0, bd / 2);
      // parapet
      const ph = 0.42, py = y + ph / 2;
      quad(roofFlatA, [],
        [minX - ex, y, minZ - ex], [maxX + ex, y, minZ - ex],
        [maxX + ex, py, minZ - ex], [minX - ex, py, minZ - ex],
        0, 0, 1, 0, 1, 1, 0, 1);
      quad(roofFlatA, [],
        [minX - ex, y, maxZ + ex], [maxX + ex, y, maxZ + ex],
        [maxX + ex, py, maxZ + ex], [minX - ex, py, maxZ + ex],
        0, 0, 1, 0, 1, 1, 0, 1);
      quad(roofFlatA, [],
        [minX - ex, y, minZ - ex], [minX - ex, y, maxZ + ex],
        [minX - ex, py, maxZ + ex], [minX - ex, py, minZ - ex],
        0, 0, 1, 0, 1, 1, 0, 1);
      quad(roofFlatA, [],
        [maxX + ex, y, minZ - ex], [maxX + ex, y, maxZ + ex],
        [maxX + ex, py, maxZ + ex], [maxX + ex, py, minZ - ex],
        0, 0, 1, 0, 1, 1, 0, 1);
    } else {
      const ridgeY = topY + Math.min(3.4, 0.42 * Math.min(bw, bd)) + 0.06;
      const eave = topY + 0.05;
      const cx0 = minX - ex, cx1 = maxX + ex, cz0 = minZ - ex, cz1 = maxZ + ex;
      const alongX = bw >= bd;
      const arr = brnd() < 0.55 ? roofClayA : roofGreyA;
      const gableCap = (ax, az0, az1, azMid) => {
        tri(arr, [ax, eave, az0], [ax, ridgeY, azMid], [ax, eave, az1]);
        tri(arr, [ax, eave, az1], [ax, ridgeY, azMid], [ax, eave, az0]);
      };
      if (alongX) {
        const zr = (minZ + maxZ) / 2;
        quad(arr, [],
          [cx0, eave, cz0], [cx1, eave, cz0], [cx1, ridgeY, zr], [cx0, ridgeY, zr],
          0, 0, bw / 2, 0, bw / 2, 1.2, 0, 1.2);
        quad(arr, [],
          [cx1, eave, cz1], [cx0, eave, cz1], [cx0, ridgeY, zr], [cx1, ridgeY, zr],
          0, 0, bw / 2, 0, bw / 2, 1.2, 0, 1.2);
        gableCap(cx0, cz0, cz1, zr);
        gableCap(cx1, cz1, cz0, zr);
        quad(arr, [],
          [cx0, ridgeY - 0.04, zr - 0.22], [cx1, ridgeY - 0.04, zr - 0.22],
          [cx1, ridgeY + 0.22, zr + 0.22], [cx0, ridgeY + 0.22, zr + 0.22],
          0, 0, bw / 2, 0, bw / 2, 0.3, 0, 0.3);
      } else {
        const xr = (minX + maxX) / 2;
        quad(arr, [],
          [cx1, eave, cz0], [cx1, eave, cz1], [xr, ridgeY, cz1], [xr, ridgeY, cz0],
          0, 0, bd / 2, 0, bd / 2, 1.2, 0, 1.2);
        quad(arr, [],
          [cx0, eave, cz0], [xr, ridgeY, cz0], [xr, ridgeY, cz1], [cx0, eave, cz1],
          0, 0, bd / 2, 0, bd / 2, 1.2, 0, 1.2);
        gableCap(cx0, cz0, cz1, xr);
        gableCap(cx1, cz1, cz0, xr);
        quad(arr, [],
          [xr - 0.22, ridgeY - 0.04, cz0], [xr + 0.22, ridgeY - 0.04, cz0],
          [xr + 0.22, ridgeY + 0.22, cz1], [xr - 0.22, ridgeY + 0.22, cz1],
          0, 0, 0.3, 0, 0.3, bd / 2, 0, bd / 2);
      }
      // chimney
      if (b.h > 5.5 && rnd() < 0.55) {
        const chX = minX + bw * (0.35 + rnd() * 0.3);
        const chZ = minZ + bd * (0.35 + rnd() * 0.3);
        const chBase = topY + Math.min(2.2, (0.42 * Math.min(bw, bd)) * 0.55);
        quad(chimGeo, [],
          [chX - 0.45, chBase, chZ - 0.45], [chX + 0.45, chBase, chZ - 0.45],
          [chX + 0.45, chBase + 1.5, chZ + 0.45], [chX - 0.45, chBase + 1.5, chZ + 0.45],
          0, 0, 1, 0, 1, 1, 0, 1);
        quad(chimGeo, [],
          [chX - 0.55, chBase + 1.5, chZ - 0.55], [chX + 0.55, chBase + 1.5, chZ - 0.55],
          [chX + 0.55, chBase + 1.62, chZ + 0.55], [chX - 0.55, chBase + 1.62, chZ + 0.55],
          0, 0, 1, 0, 1, 1, 0, 1);
      }
      if (isChurch) {
        // simple steeple
        const sx = (minX + maxX) / 2, sz = (minZ + maxZ) / 2;
        quad(churchGeo, [],
          [sx - 1.1, topY, sz - 1.1], [sx + 1.1, topY, sz - 1.1],
          [sx + 1.1, topY + 4.0, sz + 1.1], [sx - 1.1, topY + 4.0, sz + 1.1],
          0, 0, 1, 0, 1, 1, 0, 1);
        quad(churchGeo, [],
          [sx - 1.1, topY, sz + 1.1], [sx + 1.1, topY, sz + 1.1],
          [sx + 1.1, topY + 4.0, sz + 1.1], [sx - 1.1, topY + 4.0, sz + 1.1],
          0, 0, 1, 0, 1, 1, 0, 1);
        quad(churchGeo, [],
          [sx - 1.1, topY, sz - 1.1], [sx - 1.1, topY, sz + 1.1],
          [sx - 1.1, topY + 4.0, sz + 1.1], [sx - 1.1, topY + 4.0, sz - 1.1],
          0, 0, 1, 0, 1, 1, 0, 1);
        quad(churchGeo, [],
          [sx + 1.1, topY, sz - 1.1], [sx + 1.1, topY, sz + 1.1],
          [sx + 1.1, topY + 4.0, sz + 1.1], [sx + 1.1, topY + 4.0, sz - 1.1],
          0, 0, 1, 0, 1, 1, 0, 1);
        // spire
        tri(churchGeo, [sx - 1.2, topY + 4.0, sz - 1.2], [sx + 1.2, topY + 4.0, sz - 1.2], [sx, topY + 6.4, sz]);
        tri(churchGeo, [sx + 1.2, topY + 4.0, sz - 1.2], [sx + 1.2, topY + 4.0, sz + 1.2], [sx, topY + 6.4, sz]);
        tri(churchGeo, [sx + 1.2, topY + 4.0, sz + 1.2], [sx - 1.2, topY + 4.0, sz + 1.2], [sx, topY + 6.4, sz]);
        tri(churchGeo, [sx - 1.2, topY + 4.0, sz + 1.2], [sx - 1.2, topY + 4.0, sz - 1.2], [sx, topY + 6.4, sz]);
      }
    }
  }

  function makeMesh(arr, uv, mat, col = null) {
    if (!arr.length) return null;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(arr, 3));
    if (col && col.length === arr.length && col.length > 0) {
      g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    }
    if (uv && uv.length) {
      g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    } else {
      // world-aligned per-triangle UVs so the photo textures actually map
      const uvs = [];
      for (let i = 0; i < arr.length; i += 9) {
        const ax = arr[i], ay = arr[i + 1], az = arr[i + 2];
        const bx = arr[i + 3], by = arr[i + 4], bz = arr[i + 5];
        const cx = arr[i + 6], cy = arr[i + 7], cz = arr[i + 8];
        const ux = bx - ax, uy = by - ay, uz = bz - az;
        const vx = cx - ax, vy = cy - ay, vz = cz - az;
        const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
        let u0, u1, u2, v0, v1, v2;
        if (Math.abs(ny) > 0.5) { u0 = ax / 2; u1 = bx / 2; u2 = cx / 2; v0 = az / 2; v1 = bz / 2; v2 = cz / 2; }
        else if (Math.abs(nx) > Math.abs(nz)) { u0 = az / 2; u1 = bz / 2; u2 = cz / 2; v0 = ay / 2; v1 = by / 2; v2 = cy / 2; }
        else { u0 = ax / 2; u1 = bx / 2; u2 = cx / 2; v0 = ay / 2; v1 = by / 2; v2 = cy / 2; }
        uvs.push(u0, v0, u1, v1, u2, v2);
      }
      g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    }
    g.computeVertexNormals();
    const m = new THREE.Mesh(g, mat);
    m.castShadow = true;
    m.receiveShadow = true;
    return m;
  }

  const wallWoodMat = new THREE.MeshStandardMaterial({
    map: clapboardMap, vertexColors: true, roughness: 0.88, envMapIntensity: 0.28,
  });
  const wallBrickMat = new THREE.MeshStandardMaterial({
    map: brickDiff, normalMap: brickNor, vertexColors: true, roughness: 0.92, envMapIntensity: 0.25,
  });
  const roofClayMat = new THREE.MeshStandardMaterial({
    map: roofClay, roughness: 0.92, envMapIntensity: 0.28, side: THREE.DoubleSide,
  });
  const roofGreyMat = new THREE.MeshStandardMaterial({
    map: roofGrey, roughness: 0.95, envMapIntensity: 0.28, side: THREE.DoubleSide,
  });
  const roofFlatMat = new THREE.MeshStandardMaterial({ color: 0x9a988f, roughness: 0.95 });
  const foundMat = new THREE.MeshStandardMaterial({ color: 0x5e5a52, roughness: 0.98 });
  const trimMat = new THREE.MeshStandardMaterial({ color: 0xfaf8f4, roughness: 0.82, envMapIntensity: 0.2 });
  const shutterMat = new THREE.MeshStandardMaterial({ color: 0x3d5c45, roughness: 0.9 });
  const porchMat = new THREE.MeshStandardMaterial({ color: 0x6a5d52, roughness: 0.86 });
  const chimMat = new THREE.MeshStandardMaterial({ color: 0x6d5f55, roughness: 0.9 });
  const churchMat = new THREE.MeshStandardMaterial({ color: 0xa89a8c, roughness: 0.9 });

  const mw = makeMesh(wallWood, null, wallWoodMat, wallWoodC);
  const mb = makeMesh(wallBrick, null, wallBrickMat, wallBrickC);
  const rc = makeMesh(roofClayA, null, roofClayMat);
  const rg = makeMesh(roofGreyA, null, roofGreyMat);
  const rf = makeMesh(roofFlatA, null, roofFlatMat);
  const cf = makeMesh(foundGeo, null, foundMat);
  const ch = makeMesh(chimGeo, null, chimMat);
  const us = makeMesh(churchGeo, null, churchMat);
  const mt = makeMesh(trimGeo, null, trimMat);
  const ms = makeMesh(shutterGeo, null, shutterMat);
  const mp = makeMesh(porchGeo, null, porchMat);
  if (mw) group.add(mw);
  if (mb) group.add(mb);
  if (mt) group.add(mt);
  if (ms) group.add(ms);
  if (mp) group.add(mp);
  if (rc) group.add(rc);
  if (rg) group.add(rg);
  if (rf) group.add(rf);
  if (cf) group.add(cf);
  if (ch) group.add(ch);
  if (us) group.add(us);

  // ---------------------------------------------------------------- landmark details
  function makeSignTexture(text, bg, fg) {
    const c = document.createElement('canvas');
    c.width = 512; c.height = 160;
    const g = c.getContext('2d');
    g.fillStyle = bg; g.fillRect(0, 0, 512, 160);
    g.strokeStyle = fg; g.lineWidth = 8; g.strokeRect(10, 10, 492, 140);
    g.fillStyle = fg; g.font = 'bold 38px system-ui, sans-serif';
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(text, 256, 84);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;
    return tex;
  }

  function makeFlagTexture(text, bg, fg) {
    const c = document.createElement('canvas');
    c.width = 256; c.height = 256;
    const g = c.getContext('2d');
    g.fillStyle = bg; g.fillRect(0, 0, 256, 256);
    g.strokeStyle = fg; g.lineWidth = 10; g.strokeRect(8, 8, 240, 240);
    g.fillStyle = fg; g.font = 'bold 110px system-ui, sans-serif';
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(text, 128, 142);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;
    return tex;
  }

  for (const b of T.buildings) {
    if (!b.landmark) continue;
    const d = b._door;
    if (!d) continue;
    const ry = Math.atan2(d.nx, d.nz);
    if (b.sign) {
      const bw = 4.8, bh = 1.45;
      const board = new THREE.Mesh(
        new THREE.BoxGeometry(bw + 0.3, bh + 0.3, 0.18),
        new THREE.MeshStandardMaterial({ color: 0x2f2a24, roughness: 0.9 }),
      );
      board.position.set(d.x + d.nx * 0.08, b.gy + 3.2, d.z + d.nz * 0.08);
      board.rotation.y = ry;
      group.add(board);
      const tex = makeSignTexture(b.sign, b.type === 'school' ? '1f4e79' : '243b2a', 'f6e7c1');
      const sign = new THREE.Mesh(
        new THREE.PlaneGeometry(bw, bh),
        new THREE.MeshStandardMaterial({ map: tex, roughness: 0.8, side: THREE.DoubleSide }),
      );
      sign.position.set(d.x + d.nx * 0.19, b.gy + 3.2, d.z + d.nz * 0.19);
      sign.rotation.y = ry;
      group.add(sign);
    }
    if (b.flag) {
      const px = d.x + d.tx * (b.w * 0.32) + d.nx * 1.2;
      const pz = d.z + d.tz * (b.w * 0.32) + d.nz * 1.2;
      const poleH = 7;
      const pole = new THREE.Mesh(
        new THREE.CylinderGeometry(0.09, 0.12, poleH, 8),
        new THREE.MeshStandardMaterial({ color: 0xc9c2b4, roughness: 0.6, metalness: 0.3 }),
      );
      pole.position.set(px, b.gy + poleH / 2, pz);
      group.add(pole);
      const flagTex = makeSignTexture(b.flag, 'b23a3a', 'f7f1e3');
      const flag = new THREE.Mesh(
        new THREE.PlaneGeometry(2.2, 1.3),
        new THREE.MeshStandardMaterial({ map: flagTex, roughness: 0.9, side: THREE.DoubleSide }),
      );
      flag.position.set(px + 0.1, b.gy + poleH - 0.7, pz);
      flag.rotation.y = ry;
      group.add(flag);

      // schoolyard: green pad, swing frame and a bench
      const play = new THREE.Mesh(
        new THREE.BoxGeometry(9, 0.12, 7),
        new THREE.MeshStandardMaterial({ color: 0x5d7a4a, roughness: 1 }),
      );
      play.position.set(d.x + d.nx * 6.0, b.gy + 0.06, d.z + d.nz * 6.0);
      group.add(play);
      const postMat = new THREE.MeshStandardMaterial({ color: 0x6b4a32, roughness: 1 });
      for (const sz of [-3.2, 3.2]) {
        const post = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 2.6, 6), postMat);
        post.position.set(d.x + d.nx * 6.0 + d.tx * sz, b.gy + 1.3, d.z + d.nz * 6.0);
        group.add(post);
      }
      const bar = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.09, 7.0), postMat);
      bar.position.set(d.x + d.nx * 6.0, b.gy + 2.6, d.z + d.nz * 6.0);
      bar.rotation.y = Math.atan2(d.tx, d.nz);
      group.add(bar);
      const bench = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.12, 0.7), postMat);
      bench.position.set(d.x + d.nx * 8.5 - d.tx * 1.5, b.gy + 0.45, d.z + d.nz * 8.5 - d.nz * 1.5);
      bench.rotation.y = Math.atan2(d.nx, d.nz);
      group.add(bench);
    }
    if (b.type === 'fire') {
      const bay = new THREE.Mesh(
        new THREE.BoxGeometry(7, 4.6, 0.25),
        new THREE.MeshStandardMaterial({ color: 0x2c3034, roughness: 0.8 }),
      );
      bay.position.set(d.x + d.nx * 0.15, b.gy + 2.3, d.z + d.nz * 0.15);
      bay.rotation.y = ry;
      group.add(bay);
      const lightMat = new THREE.MeshStandardMaterial({
        color: 0xf2c94c, roughness: 0.4, emissive: 0x8a6400, emissiveIntensity: 0.4,
      });
      for (const lx of [-2.2, 2.2]) {
        const light = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.35, 0.15), lightMat);
        light.position.set(d.x + d.nx * 0.22 + d.tx * lx, b.gy + 5.0, d.z + d.nz * 0.22);
        light.rotation.y = ry;
        group.add(light);
      }
    }
  }

  // windows / doors (transparent cards, one per window)
  let winTex = makeCanvas(128, 128, (g, w, h) => {
    g.clearRect(0, 0, w, h);
    g.fillStyle = '#eef2f4'; g.fillRect(4, 4, w - 8, h - 8);
    g.fillStyle = '#2b3a44'; g.fillRect(8, 8, w - 16, h - 16);
    g.fillStyle = '#1a242a'; g.fillRect(16, 16, w - 32, h - 32);
    g.fillStyle = '#e8ecef';
    g.fillRect(8, 8, w - 16, 6); g.fillRect(8, 8, 6, h - 16);
    g.fillRect(w - 14, 8, 6, h - 16); g.fillRect(8, h - 14, w - 16, 6);
    g.fillStyle = '#33464f';
    g.fillRect(63, 16, 3, h - 32); g.fillRect(16, 63, w - 32, 3);
    g.fillStyle = 'rgba(170,200,215,0.42)';
    g.fillRect(22, 22, 28, 28); g.fillRect(78, 72, 22, 20);
  });
  const winTexLit = winTex; // lit windows reuse the glass card, warmed by emissive
  const winMat = new THREE.MeshStandardMaterial({ alphaTest: 0.05, side: THREE.DoubleSide, roughness: 0.5, metalness: 0.1, envMapIntensity: 0.6 });
  const winMatLit = new THREE.MeshStandardMaterial({ alphaTest: 0.05, side: THREE.DoubleSide, roughness: 0.4, metalness: 0.2, emissive: 0x3a2410, emissiveIntensity: 0.4 });
  let doorTex = makeCanvas(64, 128, (g, w, h) => {
    g.fillStyle = '#4a3226'; g.fillRect(0, 0, w, h);
    g.fillStyle = '#5d4132'; g.fillRect(6, 8, w - 12, h - 16);
    g.fillStyle = '#6d4b39'; g.fillRect(14, 20, w - 28, h - 52);
    g.fillStyle = '#3d291f'; g.fillRect(14, h - 40, w - 28, 24);
    g.fillStyle = '#c9a45c'; g.fillRect(w - 20, 66, 6, 6);
  });
  winTex = new THREE.CanvasTexture(winTex);
winTex.colorSpace = THREE.SRGBColorSpace;
doorTex = new THREE.CanvasTexture(doorTex);
doorTex.colorSpace = THREE.SRGBColorSpace;
winMat.map = winTex; winMat.needsUpdate = true;
winMatLit.map = winTex; winMatLit.needsUpdate = true;
const doorMat = new THREE.MeshStandardMaterial({ map: doorTex, roughness: 0.85 });
  function card(arr, mat) {
    if (!arr.length) return null;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(arr, 3));
    const uvs = [];
    for (let i = 0; i < arr.length; i += 9) uvs.push(0, 0, 1, 0, 1, 1);
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    g.computeVertexNormals();
    const m = new THREE.Mesh(g, mat);
    m.castShadow = false; m.receiveShadow = false;
    return m;
  }
  const wm = card(winGeo, winMat), wml = card(winLit, winMatLit), dm = card(doorGeo, doorMat);
  if (wm) group.add(wm);
  if (wml) group.add(wml);
  if (dm) group.add(dm);

  // ---------------------------------------------------------------- trees
  const treePositions = [];
  const buildingBoxes = T.buildings.map((b) => ({ cx: b.cx, cz: b.cz, w: b.w, d: b.d }));
  function nearBuilding(x, z, pad = 1) {
    for (const b of buildingBoxes) {
      if (x > b.cx - b.w / 2 - pad && x < b.cx + b.w / 2 + pad && z > b.cz - b.d / 2 - pad && z < b.cz + b.d / 2 + pad) return true;
    }
    return false;
  }
  for (const st of T.streets) {
    if (!['residential', 'tertiary', 'secondary', 'unclassified'].includes(st.c)) continue;
    const p = st.p;
    for (let i = 0; i < p.length - 1; i++) {
      if (rnd() > 0.35) continue;
      const [x1, z1] = p[i], [x2, z2] = p[i + 1];
      const len = Math.hypot(x2 - x1, z2 - z1);
      if (len < 8) continue;
      const t = rnd();
      const x = x1 + (x2 - x1) * t, z = z1 + (z2 - z1) * t;
      const dx = x2 - x1, dz = z2 - z1, L = Math.hypot(dx, dz) || 1;
      const side = rnd() < 0.5 ? -1 : 1;
      const off = 7 + rnd() * 8;
      const px = x - (dz / L) * off * side, pz = z + (dx / L) * off * side;
      if (nearBuilding(px, pz, 1.5)) continue;
      if (Math.hypot(px - 1284, pz + 884) > 1250) continue;
      treePositions.push([px, pz, 0.8 + rnd() * 0.7]);
    }
  }
  // Trees lining the route corridor, clear of houses, driveways and landmarks.
  const routeRng = mulberry32(0x5eed1234);
  const routeDoors = T.buildings.filter((b) => b.deliver && b._door).map((b) => b._door);
  const routeTreeSpots = [];
  for (let i = 0; i < wbP.length - 1 && routeTreeSpots.length < 40; i++) {
    const [x1, z1] = wbP[i], [x2, z2] = wbP[i + 1];
    const dx = x2 - x1, dz = z2 - z1, L = Math.hypot(dx, dz) || 1;
    const steps = Math.max(1, Math.floor(L / 22));
    for (let s = 0; s < steps && routeTreeSpots.length < 40; s++) {
      const t = (s + 0.5) / steps;
      const cx = x1 + dx * t, cz = z1 + dz * t;
      for (const side of [1, -1]) {
        if (routeTreeSpots.some((q) => Math.hypot(q[0] - cx, q[1] - cz) < 18)) continue;
        const off = 10 + routeRng() * 4;
        const px = cx - (dz / L) * off * side, pz = cz + (dx / L) * off * side;
        if (nearBuilding(px, pz, 2.5)) continue;
        if (routeDoors.some((d) => Math.hypot(px - d.x, pz - d.z) < 6)) continue;
        routeTreeSpots.push([px, pz, 0.9 + routeRng() * 0.5]);
      }
    }
  }
  treePositions.push(...routeTreeSpots);
  const treeTrunkGeo = new THREE.CylinderGeometry(0.11, 0.18, 1.6, 6);
  const treeLeafGeo = new THREE.IcosahedronGeometry(1.25, 1);
  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x4b3a2b, roughness: 1 });
  const leafMat = new THREE.MeshStandardMaterial({ color: 0x3f5a35, roughness: 1, flatShading: true });
  const trunks = new THREE.InstancedMesh(treeTrunkGeo, trunkMat, treePositions.length);
  const leaves = new THREE.InstancedMesh(treeLeafGeo, leafMat, treePositions.length);
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), v = new THREE.Vector3(), s = new THREE.Vector3();
  treePositions.forEach(([x, z, sc], i) => {
    e.set(0, rnd() * Math.PI * 2, 0); q.setFromEuler(e);
    v.set(x, heightAt(x, z) + 0.6, z); s.set(sc, sc * (1.1 + rnd() * 0.5), sc);
    m4.compose(v, q, s); trunks.setMatrixAt(i, m4);
    v.set(x, heightAt(x, z) + 1.9, z); m4.compose(v, q, s); leaves.setMatrixAt(i, m4);
  });
  trunks.instanceMatrix.needsUpdate = true; leaves.instanceMatrix.needsUpdate = true;
  trunks.castShadow = leaves.castShadow = true;
  group.add(trunks, leaves);

  // ---------------------------------------------------------------- puddles
  const puddleSpots = [];
  for (let attempt = 0; attempt < 1200 && puddleSpots.length < 150; attempt++) {
    const st = streets[Math.floor(rnd() * streets.length)];
    if (!['residential', 'tertiary', 'secondary', 'unclassified'].includes(st.c)) continue;
    const p = st.p;
    if (p.length < 2) continue;
    const i = Math.floor(rnd() * (p.length - 1));
    const [x1, z1] = p[i], [x2, z2] = p[i + 1];
    const len = Math.hypot(x2 - x1, z2 - z1) || 1;
    const t = rnd();
    const cx = x1 + (x2 - x1) * t, cz = z1 + (z2 - z1) * t;
    const off = (rnd() - 0.35) * st.w * 1.1;
    const px = cx - (z2 - z1) / len * off, pz = cz + (x2 - x1) / len * off;
    if (nearBuilding(px, pz, 1.0)) continue;
    if (puddleSpots.some((q) => Math.hypot(q[0] - px, q[1] - pz) < 3)) continue;
    const r = 0.7 + rnd() * 2.0;
    puddleSpots.push([px, pz, r]);
  }
  for (const [x, z, r] of puddleSpots) {
    const n = 9;
    for (let i = 0; i < n; i++) {
      const a0 = (i / n) * Math.PI * 2, a1 = ((i + 1) / n) * Math.PI * 2;
      const rr = r * (0.75 + rnd() * 0.45);
      const xx = x + Math.cos(a0) * rr * (0.8 + rnd() * 0.3), zz = z + Math.sin(a0) * rr;
      const xx2 = x + Math.cos(a1) * rr * (0.8 + rnd() * 0.3), zz2 = z + Math.sin(a1) * rr;
      const y = heightAt(x, z) + 0.12;
      tri(puddleGeo, [xx, y, zz], [x + Math.cos((a0 + a1) / 2) * rr, y, z + Math.sin((a0 + a1) / 2) * rr], [xx2, y, zz2]);
    }
  }
  const puddleMat = new THREE.MeshStandardMaterial({
    color: 0x2b3a44, roughness: 0.16, metalness: 0.55, envMapIntensity: 1.2,
  });
  const puddles = new THREE.Mesh(merged(puddleGeo, []), puddleMat);
  puddles.receiveShadow = false;
  group.add(puddles);

  // potholes (dark scars on the road)
  for (let i = 0; i < 90; i++) {
    const st = streets[Math.floor(rnd() * streets.length)];
    if (!['residential', 'tertiary', 'secondary'].includes(st.c)) continue;
    const p = st.p;
    if (p.length < 2) continue;
    const i2 = Math.floor(rnd() * (p.length - 1));
    const [x1, z1] = p[i2], [x2, z2] = p[i2 + 1];
    const len = Math.hypot(x2 - x1, z2 - z1) || 1;
    const t = rnd();
    const x = x1 + (x2 - x1) * t, z = z1 + (z2 - z1) * t;
    if (nearBuilding(x, z, 1)) continue;
    const r = 0.35 + rnd() * 0.8;
    tri(potholeGeo, [x - r, heightAt(x, z) + 0.10, z - r * 0.4], [x + r, heightAt(x, z) + 0.10, z - r * 0.4], [x, heightAt(x, z) + 0.10, z + r]);
  }
  const potholes = new THREE.Mesh(merged(potholeGeo, []), new THREE.MeshStandardMaterial({ color: 0x1b1d1f, roughness: 1 }));
  group.add(potholes);

  // ---------------------------------------------------------------- parked cars
  const carBodyMat = new THREE.MeshStandardMaterial({ color: 0x8a3b32, roughness: 0.5, metalness: 0.2 });
  const carGlassMat = new THREE.MeshStandardMaterial({ color: 0x2b3a44, roughness: 0.2, metalness: 0.4 });
  const carBodyGeo = new THREE.BoxGeometry(1.8, 0.62, 4.1);
  const carCabinGeo = new THREE.BoxGeometry(1.65, 0.5, 2.0);
  const carBody = new THREE.Mesh(carBodyGeo, carBodyMat);
  const carCabin = new THREE.Mesh(carCabinGeo, carGlassMat);
  carCabin.position.set(0, 0.62, -0.2);
  const car = new THREE.Group(); car.add(carBody, carCabin);
  const carBoxes = T.buildings.map((b) => ({ cx: b.cx, cz: b.cz, hw: b.w / 2 + 1.5, hd: b.d / 2 + 1.5 }));
  let carCount = 0;
  for (let i = 0; i < wbP.length - 1 && carCount < 24; i += 12) {
    const [x1, z1] = wbP[i], [x2, z2] = wbP[i + 1];
    const vx = x2 - x1, vz = z2 - z1, L = Math.hypot(vx, vz);
    if (!L) continue;
    const t = (i / wbP.length) * 0.8 + 0.1;
    const cx = x1 + vx * t, cz = z1 + vz * t;
    const side = (i % 24 < 12) ? 1 : -1;
    const px = cx + (-vz / L) * side * 5.2, pz = cz + (vx / L) * side * 5.2;
    if (carBoxes.some((b) => px > b.cx - b.hw && px < b.cx + b.hw && pz > b.cz - b.hd && pz < b.cz + b.hd)) continue;
    const c = car.clone();
    c.position.set(px, heightAt(px, pz) + 0.02, pz);
    c.rotation.y = Math.atan2(vx, vz);
    group.add(c);
    carCount++;
  }

  // ---------------------------------------------------------------- driveways + porches
  // The moved houses get a porch deck, a threshold, and a driveway from the
  // curb to the porch. These are decorative (no collision) so the rider can
  // roll up to the delivery point on the porch.
  const routeHouses = T.buildings.filter((b) => b._route?.moved && b._door);
  if (routeHouses.length) {
    const deckMat = new THREE.MeshStandardMaterial({ color: 0x9a9286, roughness: 0.96 });
    const driveMat = new THREE.MeshStandardMaterial({ color: 0x8b877c, roughness: 1 });
    const thresholdMat = new THREE.MeshStandardMaterial({ color: 0xa7a094, roughness: 0.95 });
    const dummy = new THREE.Object3D();
    const addInstances = (mat, items) => {
      if (!items.length) return;
      const mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), mat, items.length);
      items.forEach((it, i) => {
        dummy.position.set(it.x, it.y, it.z);
        dummy.rotation.set(0, it.ry, 0);
        dummy.scale.set(it.w, it.h, it.d);
        dummy.updateMatrix();
        mesh.setMatrixAt(i, dummy.matrix);
      });
      mesh.instanceMatrix.needsUpdate = true;
      mesh.castShadow = false;
      mesh.receiveShadow = true;
      group.add(mesh);
    };
    const porches = [], thresholds = [], drives = [];
    const hw = (wb.w ?? 12) / 2;
    for (const b of routeHouses) {
      const door = b._door;
      const nx = door.nx, nz = door.nz;
      const ry = Math.atan2(nx, nz);
      const setback = b._route?.actual ?? 14;
      const porchW = Math.min(6, Math.max(3.2, (b._front?.length ?? 4) * 0.55));

      porches.push({
        x: door.x + nx * 0.8, z: door.z + nz * 0.8,
        y: b.gy - 0.08, w: porchW, h: 0.16, d: 1.6, ry,
      });
      thresholds.push({
        x: door.x + nx * 1.9, z: door.z + nz * 1.9,
        y: b.gy - 0.05, w: porchW * 0.8, h: 0.10, d: 0.55, ry,
      });

      const base = projectPoint(door.x, door.z, wb);
      const startX = base.x + nx * hw, startZ = base.z + nz * hw;
      const endDist = Math.max(hw + 1, setback - 2.25);
      const length = Math.max(1, endDist - hw);
      const cx = startX + nx * (length / 2);
      const cz = startZ + nz * (length / 2);
      drives.push({
        x: cx, z: cz,
        y: heightAt(cx, cz) + 0.06,
        w: 3.2, h: 0.12, d: length, ry,
      });
    }
    addInstances(deckMat, porches);
    addInstances(thresholdMat, thresholds);
    addInstances(driveMat, drives);
  }

  // ---------------------------------------------------------------- delivery markers
  // A numbered flag on a corner pole at each house, plus a blue ring on the
  // sidewalk in front of the door. Both are visible from the road; the throw
  // loop still uses the porch delivery points.
  const markerHouses = T.buildings.filter((b) => b.deliver);
  let ringCount = 0;
  const poleMat = new THREE.MeshStandardMaterial({ color: 0xd8d2c4, roughness: 0.55, metalness: 0.35 });
  const markerBaseMat = new THREE.MeshStandardMaterial({ color: 0x3b3731, roughness: 0.9 });
  const ringMat = new THREE.MeshStandardMaterial({
    color: 0x1d4ed8, emissive: 0x1d4ed8, emissiveIntensity: 0.45, roughness: 0.4,
  });
  for (let i = 0; i < markerHouses.length; i++) {
    const b = markerHouses[i];
    const d = b._door;
    if (!d) continue;
    const num = String(i + 1).padStart(2, '0');
    const corner = (i % 2 === 0) ? -1 : 1;
    const px = d.x + d.tx * corner * (b.w * 0.42) + d.nx * 2.0;
    const pz = d.z + d.tz * corner * (b.w * 0.42) + d.nz * 2.0;
    const py = heightAt(px, pz);
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.11, 2.6, 8), poleMat);
    pole.position.set(px, py + 1.3, pz);
    group.add(pole);
    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.26, 0.18, 10), markerBaseMat);
    base.position.set(px, py + 0.09, pz);
    group.add(base);
    const flagTex = makeFlagTexture(num, i % 2 === 0 ? '#1d4ed8' : '#b91c1c', '#ffffff');
    const flag = new THREE.Mesh(
      new THREE.PlaneGeometry(1.5, 1.1),
      new THREE.MeshStandardMaterial({ map: flagTex, roughness: 0.9, side: THREE.DoubleSide }),
    );
    flag.position.set(px + d.nx * 0.1, py + 2.15, pz + d.nz * 0.1);
    flag.rotation.y = Math.atan2(d.nx, d.nz);
    group.add(flag);
    const base2 = projectPoint(d.x, d.z, wb);
    if (base2) {
      const rx = base2.x + base2.normal.x * 7.0;
      const rz = base2.z + base2.normal.z * 7.0;
      const ring = new THREE.Mesh(new THREE.RingGeometry(1.0, 1.4, 24), ringMat);
      ring.rotation.x = -Math.PI / 2;
      ring.position.set(rx, heightAt(rx, rz) + 0.04, rz);
      group.add(ring);
      ringCount++;
    }
  }

  // ---------------------------------------------------------------- route dressing
  // Sidewalks, mailboxes and low fences along the delivery corridor. These are
  // decorative instanced props; the delivery points stay on the porches.
  const dressing = { sidewalks: 0, mailboxes: 0, fences: 0, trees: 0 };
  const dummy2 = new THREE.Object3D();
  const addBoxInstances = (mat, items) => {
    if (!items.length) return;
    const mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), mat, items.length);
    items.forEach((it, i) => {
      dummy2.position.set(it.x, it.y, it.z);
      dummy2.rotation.set(0, it.ry || 0, 0);
      dummy2.scale.set(it.w, it.h, it.d);
      dummy2.updateMatrix();
      mesh.setMatrixAt(i, dummy2.matrix);
    });
    mesh.instanceMatrix.needsUpdate = true;
    mesh.castShadow = false;
    mesh.receiveShadow = true;
    group.add(mesh);
  };

  const sidewalkItems = [];
  const mailboxPosts = [], mailboxBoxes = [], mailboxFlags = [];
  const fenceRails = [], fencePosts = [];
  const hw2 = (wb.w ?? 12) / 2;
  const sideOffset = hw2 + 1.0; // 7 m from the centreline, just outside the curb

  // Sidewalks on both sides of the route, in 20 m chunks.
  for (const side of [1, -1]) {
    for (let i = 0; i < wbP.length - 1; i++) {
      const [x1, z1] = wbP[i], [x2, z2] = wbP[i + 1];
      const dx = x2 - x1, dz = z2 - z1, L = Math.hypot(dx, dz) || 1;
      const chunks = Math.max(1, Math.ceil(L / 20));
      for (let c = 0; c < chunks; c++) {
        const t0 = c / chunks, t1 = (c + 1) / chunks;
        const ax = x1 + dx * t0, az = z1 + dz * t0;
        const bx = x1 + dx * t1, bz = z1 + dz * t1;
        const mx = (ax + bx) / 2, mz = (az + bz) / 2;
        const segLen = Math.hypot(bx - ax, bz - az) || 1;
        const tx = (bx - ax) / segLen, tz = (bz - az) / segLen;
        const nx = -tz, nz = tx;
        sidewalkItems.push({
          x: mx + nx * sideOffset * side,
          z: mz + nz * sideOffset * side,
          y: 0.03,
          w: 2.0, h: 0.06, d: segLen,
          ry: Math.atan2(tx, tz),
        });
      }
    }
  }

  // Mailboxes beside each driveway, on the sidewalk.
  const routeHouses2 = T.buildings.filter((b) => b.deliver && b._door);
  routeHouses2.forEach((b, i) => {
    const d = b._door;
    const base = projectPoint(d.x, d.z, wb);
    if (!base) return;
    const side = (i % 2 === 0) ? 1 : -1;
    const mx = base.x + base.normal.x * 7.0 + base.tangent.x * side * 3.0;
    const mz = base.z + base.normal.z * 7.0 + base.tangent.z * side * 3.0;
    const y = heightAt(mx, mz);
    const ry = Math.atan2(base.normal.x, base.normal.z);
    mailboxPosts.push({ x: mx, y: y + 0.5, z: mz, w: 0.14, h: 1.0, d: 0.14, ry: 0 });
    mailboxBoxes.push({ x: mx, y: y + 1.05, z: mz, w: 0.62, h: 0.42, d: 0.42, ry });
    mailboxFlags.push({
      x: mx + base.normal.x * 0.34, y: y + 1.32, z: mz + base.normal.z * 0.34,
      w: 0.08, h: 0.34, d: 0.02, ry,
    });
  });

  // Low fences along the outer sidewalk edge, with gaps at the driveways.
  for (const side of [1, -1]) {
    for (let i = 0; i < wbP.length - 1; i++) {
      const [x1, z1] = wbP[i], [x2, z2] = wbP[i + 1];
      const dx = x2 - x1, dz = z2 - z1, L = Math.hypot(dx, dz) || 1;
      const chunks = Math.max(1, Math.ceil(L / 12));
      for (let c = 0; c < chunks; c++) {
        const t0 = c / chunks, t1 = (c + 1) / chunks;
        const ax = x1 + dx * t0, az = z1 + dz * t0;
        const bx = x1 + dx * t1, bz = z1 + dz * t1;
        const mx = (ax + bx) / 2, mz = (az + bz) / 2;
        const segLen = Math.hypot(bx - ax, bz - az) || 1;
        const tx = (bx - ax) / segLen, tz = (bz - az) / segLen;
        const nx = -tz, nz = tx;
        const nearDoor = routeHouses2.some((b) => {
          const d = b._door;
          const base = projectPoint(d.x, d.z, wb);
          if (!base) return false;
          const along = (mx - base.x) * base.tangent[0] + (mz - base.z) * base.tangent[1];
          return Math.abs(along) < 6;
        });
        if (nearDoor) continue;
        const fx = mx + nx * 8.5 * side, fz = mz + nz * 8.5 * side;
        const ry = Math.atan2(tx, tz);
        fenceRails.push({ x: fx, y: 0.62, z: fz, w: 0.08, h: 0.08, d: segLen, ry });
        fenceRails.push({ x: fx, y: 1.02, z: fz, w: 0.08, h: 0.08, d: segLen, ry });
        const posts = Math.max(1, Math.floor(segLen / 4));
        for (let p = 0; p <= posts; p++) {
          const tt = p / posts;
          const px = ax + (bx - ax) * tt + nx * 8.5 * side;
          const pz = az + (bz - az) * tt + nz * 8.5 * side;
          fencePosts.push({ x: px, y: heightAt(px, pz) + 0.575, z: pz, w: 0.12, h: 1.15, d: 0.12, ry: 0 });
        }
      }
    }
  }

  addBoxInstances(new THREE.MeshStandardMaterial({ color: 0xb8b1a2, roughness: 0.96 }), sidewalkItems);
  addBoxInstances(new THREE.MeshStandardMaterial({ color: 0x3f4a3a, roughness: 0.9 }), mailboxPosts);
  addBoxInstances(new THREE.MeshStandardMaterial({ color: 0x2f5d46, roughness: 0.85 }), mailboxBoxes);
  addBoxInstances(new THREE.MeshStandardMaterial({ color: 0xb23a3a, roughness: 0.9 }), mailboxFlags);
  addBoxInstances(new THREE.MeshStandardMaterial({ color: 0x6d5a45, roughness: 0.95 }), fenceRails);
  addBoxInstances(new THREE.MeshStandardMaterial({ color: 0x5b4838, roughness: 1 }), fencePosts);

  dressing.sidewalks = sidewalkItems.length;
  dressing.mailboxes = mailboxBoxes.length;
  dressing.fences = fencePosts.length;
  dressing.trees = routeTreeSpots.length;
  dressing.markers = markerHouses.length;
  dressing.rings = ringCount;

  // ---------------------------------------------------------------- delivery points
  const deliveries = [];
  for (const b of T.buildings) {
    if (!b.deliver) continue;
    // Porch/door-side point for relocated houses; centroid fallback otherwise.
    const pt = deliveryPointFor(b, 1.4);
    if (!pt) continue;
    deliveries.push({
      x: pt.x, z: pt.z, y: b.gy + 0.02,
      building: b, done: false,
      _route: b._route, _front: b._front, _door: b._door,
    });
  }

  // ---------------------------------------------------------------- sky + clouds
  const SUN_POS = new THREE.Vector3(-900, 330, 520);
  const skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false,
    uniforms: {
      topColor: { value: new THREE.Color(0x6d8fb4) },
      horizonColor: { value: new THREE.Color(0xf0c78f) },
      sunColor: { value: new THREE.Color(0xffd2a0) },
      sunDirection: { value: SUN_POS.clone().normalize() },
    },
    vertexShader: `varying vec3 vDir; void main(){ vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
    fragmentShader: `
      uniform vec3 topColor, horizonColor, sunColor;
      uniform vec3 sunDirection;
      varying vec3 vDir;
      void main(){
        float h = clamp(vDir.y, -1.0, 1.0);
        vec3 col = mix(horizonColor, topColor, pow(clamp(h, 0.0, 1.0), 0.55));
        float s = max(dot(vDir, sunDirection), 0.0);
        col += sunColor * pow(s, 600.0) * 2.2;
        col += sunColor * pow(s, 10.0) * 0.16;
        gl_FragColor = vec4(col, 1.0);
      }`,
  });
  const sky = new THREE.Mesh(new THREE.SphereGeometry(3200, 32, 16), skyMat);
  sky.position.set(cityCX, 220, cityCZ); // sit on the tile centre so the camera is always inside
  group.add(sky);

  // Cloud sprites were removed: the 256x128 canvas stretched to a 700-1600 px
  // sprite read as a hard-edged grey slab over the dawn sky. The sky shader
  // carries the gradient + sun glow on its own.

  console.log('WORLD buildings');
  // ---------------------------------------------------------------- environment map
  // Cheap procedural env map. The old 6-face cube render of the whole city stalls
  // slow GPUs/software rendering, so use a small gradient cubemap instead.
  const NO_ENV = new URLSearchParams(location.search).has('noenv');
  let envTexture = null;
  if (!NO_ENV) {
    const face = (top, horizon, bottom) => {
      const c = document.createElement('canvas'); c.width = c.height = 16;
      const g = c.getContext('2d');
      const grd = g.createLinearGradient(0, 0, 0, 16);
      grd.addColorStop(0, top); grd.addColorStop(0.55, horizon); grd.addColorStop(1, bottom);
      g.fillStyle = grd; g.fillRect(0, 0, 16, 16);
      return c;
    };
    const faces = [
      face('#2b4a6b', '#d9b98a', '#3a3228'), face('#2b4a6b', '#d9b98a', '#3a3228'),
      face('#bfe0f2', '#f2d7ae', '#6b6256'), face('#2a2f38', '#8b7f6c', '#241f1b'),
      face('#2b4a6b', '#d9b98a', '#3a3228'), face('#2b4a6b', '#d9b98a', '#3a3228'),
    ];
    const tex = new THREE.CubeTexture(faces);
    tex.mapping = THREE.CubeReflectionMapping;
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.needsUpdate = true;
    envTexture = tex;
  }
  console.log('BUILD_DONE', T.buildings.length, T.streets.length);
  return {
    group, heightAt, buildings: T.buildings, deliveries, puddleSpots,
    cityCX, cityCZ, width: (E - W) * KX, depth: (N - S) * KZ,
    envTexture, sunPosition: SUN_POS,
    routeHouses: T.buildings.filter((b) => b._route?.moved),
    landmarks: T.buildings.filter((b) => b.landmark),
    dressing,
  };
}
