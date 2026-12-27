// World: real OSM data + DEM terrain, roads, buildings, trees, puddles.
import * as THREE from '../vendor/three.module.js';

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
  const wallWood = [], wallBrick = [], roofClayA = [], roofGreyA = [], roofFlatA = [],
    winGeo = [], winLit = [], doorGeo = [], foundGeo = [], chimGeo = [], churchGeo = [],
    boxGeo = [], potholeGeo = [], puddleGeo = [], treeTrunk = [], treeLeaf = [];

  const tri = (arr, a, b, c) => { arr.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]); };
  const quad = (arr, uv, a, b, c, d, u0, v0, u1, v1, u2, v2, u3, v3) => {
    tri(arr, a, b, c); tri(arr, a, c, d);
    uv.push(u0, v0, u1, v1, u2, v2, u0, v0, u2, v2, u3, v3);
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

  const houseTints = [0xffffff, 0xf1e3cc, 0xe8d6bd, 0xdfd2c2];
  const brickTints = [0xffffff, 0xe8d6cc, 0xd9c4b8];
  const roofTints = [0xffffff, 0xe8e0d6, 0xd8d0c4];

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
    const isHouse = ['yes', 'detached', 'house', 'terrace', 'semi'].includes(b.type);
    const isCommercial = ['retail', 'commercial', 'service', 'warehouse', 'industrial'].includes(b.type);
    const isSchool = b.type === 'school' || b.type === 'kindergarten';
    const isChurch = b.type === 'church';
    const useBrick = isCommercial || isSchool || isChurch || (!isHouse && rnd() < 0.35);
    const wallArr = useBrick ? wallBrick : wallWood;
    const tint = useBrick ? brickTints[Math.floor(rnd() * brickTints.length)] : houseTints[Math.floor(rnd() * houseTints.length)];
    const roofArr = b.roof === 'flat' ? roofFlatA : (rnd() < 0.5 ? roofClayA : roofGreyA);
    const roofTint = roofTints[Math.floor(rnd() * roofTints.length)];

    // foundations: a dark skirt around the footprint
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

      // windows
      const winW = 1.45, winH = 1.35, sill = 1.15;
      const maxWins = Math.floor((e.len - 1.5) / 3.6);
      for (let k = 0; k < maxWins; k++) {
        const h1 = rnd();
        if (h1 < 0.12) continue;
        const along = 1.2 + (k + 0.35 + (rnd() - 0.5) * 0.5) * Math.min(3.6, (e.len - 1.5) / Math.max(1, maxWins));
        if (along > e.len - 1.2) continue;
        const wx = e.ax + (e.bx - e.ax) * (along / e.len);
        const wz = e.az + (e.bz - e.az) * (along / e.len);
        const px = wx + e.nx * 0.045, pz = wz + e.nz * 0.045;
        const rx = e.nx * 0 - (-e.nz) / 1; // tangent = (dz,-dx)?? use perpendicular in-plane
        // tangent along the wall (outward perpendicular)
        const tx = e.bx - e.ax, tz = e.bz - e.az;
        const tl = Math.hypot(tx, tz) || 1;
        const ux = tx / tl, uz = tz / tl;
        const hw = winW / 2, hh = winH / 2;
        const cx = px + ux * 0, cz = pz + uz * 0;
        const x0 = cx - ux * hw, z0 = cz - uz * hw;
        const x1 = cx + ux * hw, z1 = cz + uz * hw;
        const y0w = sill, y1w = sill + winH;
        const arr = rnd() < 0.18 ? winLit : winGeo;
        quad(arr, [],
          [x0 - e.nx * 0.02, y0w, z0 - e.nz * 0.02],
          [x1 - e.nx * 0.02, y0w, z1 - e.nz * 0.02],
          [x1 - e.nx * 0.02, y1w, z1 - e.nz * 0.02],
          [x0 - e.nx * 0.02, y1w, z0 - e.nz * 0.02],
          0, 0, 1, 0, 1, 1, 0, 1);
      }

      // door on the street-facing edge
      if (ei === bestEdge && b.h > 3.5) {
        const dw = 1.25, dh = 2.2;
        const along = Math.min(Math.max(1.5, e.len / 2 - 0.8), e.len - dw - 1.0);
        const wx = e.ax + (e.bx - e.ax) * (along / e.len);
        const wz = e.az + (e.bz - e.az) * (along / e.len);
        const px = wx + e.nx * 0.05, pz = wz + e.nz * 0.05;
        const tx = (e.bx - e.ax) / (Math.hypot(e.bx - e.ax, e.bz - e.az) || 1);
        const tz = (e.bz - e.az) / (Math.hypot(e.bx - e.ax, e.bz - e.az) || 1);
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
      const ridgeY = topY + Math.min(3.4, 0.42 * Math.min(bw, bd));
      const cx0 = minX - ex, cx1 = maxX + ex, cz0 = minZ - ex, cz1 = maxZ + ex;
      const alongX = bw >= bd;
      const arr = rnd() < 0.5 ? roofClayA : roofGreyA;
      if (alongX) {
        const zr = (minZ + maxZ) / 2;
        quad(arr, [],
          [cx0, topY, cz0], [cx1, topY, cz0], [cx1, ridgeY, zr], [cx0, ridgeY, zr],
          0, 0, bw / 2, 0, bw / 2, 1.2, 0, 1.2);
        quad(arr, [],
          [cx1, topY, cz1], [cx0, topY, cz1], [cx0, ridgeY, zr], [cx1, ridgeY, zr],
          0, 0, bw / 2, 0, bw / 2, 1.2, 0, 1.2);
        // gable ends
        const gz0 = cz0, gz1 = cz1;
        tri(arr, [cx0, topY, gz0], [cx0, ridgeY, zr], [cx0, topY, gz1]);
        tri(arr, [cx1, topY, gz1], [cx1, ridgeY, zr], [cx1, topY, gz0]);
      } else {
        const xr = (minX + maxX) / 2;
        quad(arr, [],
          [maxX, topY, cz0], [maxX, topY, cz1], [xr, ridgeY, cz1], [xr, ridgeY, cz0],
          0, 0, bd / 2, 0, bd / 2, 1.2, 0, 1.2);
        quad(arr, [],
          [minX, topY, cz0], [xr, ridgeY, cz0], [xr, ridgeY, cz1], [minX, topY, cz1],
          0, 0, bd / 2, 0, bd / 2, 1.2, 0, 1.2);
        tri(arr, [minX, topY, cz0], [xr, ridgeY, cz0], [minX, topY, cz1]);
        tri(arr, [maxX, topY, cz1], [xr, ridgeY, cz1], [maxX, topY, cz0]);
      }
      // ridge cap
      if (alongX) {
        const zr = (minZ + maxZ) / 2;
        quad(chimGeo, [],
          [minX - ex, ridgeY - 0.05, zr - 0.18], [maxX + ex, ridgeY - 0.05, zr - 0.18],
          [maxX + ex, ridgeY + 0.18, zr + 0.18], [minX - ex, ridgeY + 0.18, zr + 0.18],
          0, 0, 1, 0, 1, 1, 0, 1);
      } else {
        const xr = (minX + maxX) / 2;
        quad(chimGeo, [],
          [xr - 0.18, ridgeY - 0.05, minZ - ex], [xr + 0.18, ridgeY - 0.05, minZ - ex],
          [xr + 0.18, ridgeY + 0.18, maxZ + ex], [xr - 0.18, ridgeY + 0.18, maxZ + ex],
          0, 0, 1, 0, 1, 1, 0, 1);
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

  function makeMesh(arr, uv, mat) {
    if (!arr.length) return null;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(arr, 3));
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

  const wallWoodMat = new THREE.MeshStandardMaterial({ map: woodDiff, color: 0xffffff, roughness: 0.9, envMapIntensity: 0.25 });
  // separate tinted wood materials would need more arrays; use one with vertex colours omitted
  const wallBrickMat = new THREE.MeshStandardMaterial({ map: brickDiff, normalMap: brickNor, roughness: 0.92, envMapIntensity: 0.25 });
  const roofClayMat = new THREE.MeshStandardMaterial({ map: roofClay, roughness: 0.92, envMapIntensity: 0.25 });
  const roofGreyMat = new THREE.MeshStandardMaterial({ map: roofGrey, roughness: 0.95, envMapIntensity: 0.25 });
  const roofFlatMat = new THREE.MeshStandardMaterial({ color: 0x9a988f, roughness: 0.95 });
  const foundMat = new THREE.MeshStandardMaterial({ color: 0x77736a, roughness: 0.96 });
  const chimMat = new THREE.MeshStandardMaterial({ color: 0x6d5f55, roughness: 0.9 });
  const churchMat = new THREE.MeshStandardMaterial({ color: 0xa89a8c, roughness: 0.9 });

  const mw = makeMesh(wallWood, null, wallWoodMat);
  const mb = makeMesh(wallBrick, null, wallBrickMat);
  const rc = makeMesh(roofClayA, null, roofClayMat);
  const rg = makeMesh(roofGreyA, null, roofGreyMat);
  const rf = makeMesh(roofFlatA, null, roofFlatMat);
  const cf = makeMesh(foundGeo, null, foundMat);
  const ch = makeMesh(chimGeo, null, chimMat);
  const us = makeMesh(churchGeo, null, churchMat);
  if (mw) group.add(mw);
  if (mb) group.add(mb);
  if (rc) group.add(rc);
  if (rg) group.add(rg);
  if (rf) group.add(rf);
  if (cf) group.add(cf);
  if (ch) group.add(ch);
  if (us) group.add(us);

  // windows / doors (transparent cards, one per window)
  let winTex = makeCanvas(128, 128, (g, w, h) => {
    g.clearRect(0, 0, w, h);
    g.fillStyle = '#2b3a44'; g.fillRect(6, 6, w - 12, h - 12);
    g.fillStyle = '#1a242a'; g.fillRect(14, 14, w - 28, h - 28);
    g.fillStyle = '#5b6f78';
    g.fillRect(14, 14, w - 28, 7); g.fillRect(14, 14, 7, h - 28);
    g.fillRect(w - 21, 14, 7, h - 28); g.fillRect(14, h - 21, w - 28, 7);
    g.fillStyle = '#33464f';
    g.fillRect(63, 16, 3, h - 32); g.fillRect(16, 63, w - 32, 3);
    g.fillStyle = 'rgba(160,190,200,0.35)';
    g.fillRect(24, 24, 22, 22); g.fillRect(82, 70, 18, 18);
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

  // ---------------------------------------------------------------- delivery points
  const deliveries = [];
  for (const b of T.buildings) {
    if (!b.deliver) continue;
    // door near the street: closest point on WB to the building centroid
    let best = null, bd = 1e9;
    if (wbP.length) {
      for (let i = 0; i < wbP.length - 1; i++) {
        const [x1, z1] = wbP[i], [x2, z2] = wbP[i + 1];
        const vx = x2 - x1, vz = z2 - z1, L2 = vx * vx + vz * vz;
        if (!L2) continue;
        const t = Math.max(0, Math.min(1, ((b.cx - x1) * vx + (b.cz - z1) * vz) / L2));
        const px = x1 + vx * t, pz = z1 + vz * t;
        const d = Math.hypot(b.cx - px, b.cz - pz);
        if (d < bd) { bd = d; best = [px, pz]; }
      }
    }
    if (!best) continue;
    deliveries.push({ x: best[0], z: best[1], building: b, done: false });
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
  };
}
