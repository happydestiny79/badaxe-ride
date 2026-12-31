import * as THREE from '../vendor/three.module.js';
import { createWorld } from './world.js?v=7';

const $ = (id) => document.getElementById(id);
const T = await (await fetch('./tile.json?v=route6')).json();
const W = T.meta.bbox[0], S = T.meta.bbox[1], E = T.meta.bbox[2], N = T.meta.bbox[3];
const lat0 = (S + N) / 2;
const KX = 111320 * Math.cos((lat0 * Math.PI) / 180);
const KZ = 110540;
const CITY_W = (E - W) * KX;
const CITY_D = (N - S) * KZ;
const ZMIN = -CITY_D;

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;
const touchMode = window.matchMedia('(pointer: coarse)').matches || innerWidth <= 760;
const completeEl = $('complete');

// ---------------------------------------------------------------- renderer / scene
const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance', preserveDrawingBuffer: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, touchMode ? 1.5 : 2));
renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
renderer.outputColorSpace = THREE.SRGBColorSpace;
$('app').appendChild(renderer.domElement);

const scene = new THREE.Scene();
window.__scene = scene; window.__renderer = renderer;
scene.fog = new THREE.Fog(0xd9c3a6, 550, 2500);
const camera = new THREE.PerspectiveCamera(55, innerWidth / innerHeight, 0.5, 6000);
camera.position.set(1412, 8, -1000);

addEventListener('resize', () => {
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
});

// ---------------------------------------------------------------- world
$('loadFill').style.width = '18%';
const world = await createWorld(T, renderer);
scene.add(world.group);
scene.environment = world.envTexture;
let matKey = 0;
const PLAIN = new URLSearchParams(location.search).has('plain');
world.group.traverse((o) => {
  if (!o.isMesh || !o.material || !o.material.map) return;
  const uv = o.geometry.attributes.uv;
  const pos = o.geometry.attributes.position;
  if (!uv || uv.itemSize !== 2 || uv.array.length !== pos.count * 2) {
    console.error('BAD_UV', o.material.type, o.geometry.type, pos.count, uv ? uv.array.length : 'none');
  }
  if (o.material.map && !o.material.map.matrix) o.material.map.matrix = new THREE.Matrix3();
  if (o.material.normalMap && !o.material.normalMap.matrix) o.material.normalMap.matrix = new THREE.Matrix3();
  if (o.material.roughnessMap && !o.material.roughnessMap.matrix) o.material.roughnessMap.matrix = new THREE.Matrix3();
  if (PLAIN) {
    o.material.map = null;
    o.material.normalMap = null;
    o.material.roughnessMap = null;
    o.material.needsUpdate = true;
  } else {
    const c = o.material.clone();
    c.customProgramCacheKey = () => 'uvmat-' + (matKey++);
    o.material = c;
  }
});
$('loadFill').style.width = '55%';

// ---------------------------------------------------------------- light
const sun = new THREE.DirectionalLight(0xffb36b, 2.7);
sun.position.copy(world.sunPosition);
sun.castShadow = true;
sun.shadow.mapSize.set(touchMode ? 1024 : 2048, touchMode ? 1024 : 2048);
sun.shadow.camera.left = -1250;
sun.shadow.camera.right = 1250;
sun.shadow.camera.top = 1250;
sun.shadow.camera.bottom = -1250;
sun.shadow.camera.near = 100;
sun.shadow.camera.far = 2600;
sun.shadow.bias = -0.0006;
sun.shadow.normalBias = 1.4;
scene.add(sun);
scene.add(sun.target);
const hemi = new THREE.HemisphereLight(0x9db4cc, 0x5a4a3a, 0.85);
scene.add(hemi);

// ---------------------------------------------------------------- bike + kid
const bike = new THREE.Group();
const bikeMat = new THREE.MeshStandardMaterial({ color: 0xc22b22, roughness: 0.55, metalness: 0.25 });
const blackMat = new THREE.MeshStandardMaterial({ color: 0x1b1c1e, roughness: 0.8 });
const steelMat = new THREE.MeshStandardMaterial({ color: 0xb9b6ac, roughness: 0.4, metalness: 0.8 });
const jacketMat = new THREE.MeshStandardMaterial({ color: 0x2f5d8a, roughness: 0.9 });
const skinMat = new THREE.MeshStandardMaterial({ color: 0xd9a077, roughness: 0.8 });
const paperMat = new THREE.MeshStandardMaterial({ color: 0xf2ead8, roughness: 0.95 });

function tube(a, b, r, mat) {
  const dir = new THREE.Vector3().subVectors(b, a);
  const len = dir.length();
  const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, len, 7), mat);
  m.position.copy(a).add(b).multiplyScalar(0.5);
  m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
  return m;
}

const wheelGeo = new THREE.TorusGeometry(0.34, 0.075, 8, 22);
const rimGeo = new THREE.CylinderGeometry(0.22, 0.22, 0.12, 18);
const wheelSpots = [[-0.55, 0.34, 0], [0.55, 0.34, 0]];
for (const [x, y, z] of wheelSpots) {
  const tire = new THREE.Mesh(wheelGeo, blackMat);
  tire.rotation.z = Math.PI / 2;
  tire.position.set(x, y, z);
  const rim = new THREE.Mesh(rimGeo, steelMat);
  rim.rotation.z = Math.PI / 2;
  rim.position.set(x, y, z);
  bike.add(tire, rim);
}
// frame
bike.add(tube(new THREE.Vector3(0, 0.48, 0.18), new THREE.Vector3(0, 0.98, -0.32), 0.045, bikeMat));
bike.add(tube(new THREE.Vector3(0, 0.98, -0.32), new THREE.Vector3(0, 0.72, -0.78), 0.04, bikeMat));
bike.add(tube(new THREE.Vector3(0, 0.72, -0.78), new THREE.Vector3(0, 0.55, 0.18), 0.04, bikeMat));
bike.add(tube(new THREE.Vector3(0, 0.55, 0.18), new THREE.Vector3(0, 0.42, 0.55), 0.035, bikeMat));
bike.add(tube(new THREE.Vector3(0, 0.98, -0.32), new THREE.Vector3(0, 0.62, -0.62), 0.035, bikeMat));
// seat + handlebar
const seat = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.08, 0.34), blackMat);
seat.position.set(0, 0.98, -0.34);
bike.add(seat);
const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.5, 8), blackMat);
bar.rotation.z = Math.PI / 2;
bar.position.set(0, 1.02, -0.8);
bike.add(bar);
const grip = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.08, 0.24), blackMat);
grip.position.set(0, 1.02, -1.02);
bike.add(grip);
// crank + pedals
const crank = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.34, 8), steelMat);
crank.rotation.z = Math.PI / 2;
crank.position.set(0, 0.44, 0.18);
bike.add(crank);

// kid
const kid = new THREE.Group();
kid.position.set(0, 0.98, -0.1);
const torso = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.46, 0.2), jacketMat);
torso.position.y = 0.28;
kid.add(torso);
const head = new THREE.Mesh(new THREE.SphereGeometry(0.145, 14, 12), skinMat);
head.position.y = 0.68;
kid.add(head);
const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 0.045, 14), new THREE.MeshStandardMaterial({ color: 0xe8e2d4, roughness: 0.9 }));
cap.position.y = 0.81;
kid.add(cap);
const brim = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.03, 0.12), cap.material);
brim.position.set(0, 0.8, 0.08);
kid.add(brim);
const armL = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.38, 0.1), jacketMat);
armL.position.set(-0.24, 0.28, 0.06);
armL.rotation.z = 0.25;
kid.add(armL);
const armR = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.38, 0.1), jacketMat);
armR.position.set(0.24, 0.3, 0.18);
armR.rotation.z = -0.45;
kid.add(armR);
const legL = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.48, 0.12), jacketMat);
legL.position.set(-0.11, -0.28, 0.02);
kid.add(legL);
const legR = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.48, 0.12), jacketMat);
legR.position.set(0.11, -0.28, 0.02);
kid.add(legR);
const paper = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.52, 10), paperMat);
paper.rotation.x = Math.PI / 2;
paper.position.set(0.34, 0.34, 0.22);
kid.add(paper);
bike.add(kid);

// delivery boxes
const boxMat = new THREE.MeshStandardMaterial({ color: 0x2b6ea8, roughness: 0.8 });
const paperStackMat = new THREE.MeshStandardMaterial({ color: 0xe9e0cc, roughness: 0.95 });
const deliveryBoxes = [];
for (const d of world.deliveries) {
  const g = new THREE.Group();
  const box = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.75, 0.7), boxMat);
  box.position.y = 0.38;
  const stack = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.12, 0.4), paperStackMat);
  stack.position.set(0, 0.82, 0);
  g.add(box, stack);
  g.position.set(d.x, d.y ?? world.heightAt(d.x, d.z) + 0.02, d.z);
  g.rotation.y = Math.atan2(d.x - 3200, d.z + 613);
  scene.add(g);
  deliveryBoxes.push({ group: g, def: d, done: false });
}

// ---------------------------------------------------------------- state
// Spawn on the M-142 / Sand Beach Road junction at the west end of the route,
// facing east down the street: the first houses (and the whole 14-stop row) are
// then in frame instead of an empty plain.
const spawn = { x: 3300, z: -613, yaw: -1.525 };
const player = { x: spawn.x, z: spawn.z, yaw: spawn.yaw, speed: 0, health: 100, cash: 0, papers: 14 };
const keys = {};
const touch = { fwd: 0, steer: 0 };
let minutes = 7 * 60;
let mode = 'follow';
const spawnFx = -Math.sin(spawn.yaw), spawnFz = -Math.cos(spawn.yaw);
const spawnY = world.heightAt(spawn.x, spawn.z);
const camSmooth = new THREE.Vector3(spawn.x - spawnFx * 4.8, spawnY + 2.9, spawn.z - spawnFz * 4.8);
const lookSmooth = new THREE.Vector3(spawn.x + spawnFx * 9, spawnY + 1.4, spawn.z + spawnFz * 9);
const msgTimer = { t: 0, text: '' };

function showMsg(text, ms = 1600) {
  $('msg').textContent = text;
  $('msg').classList.add('show');
  msgTimer.t = ms / 1000;
  msgTimer.text = text;
}

// ---------------------------------------------------------------- minimap
const map = $('map');
const mctx = map.getContext('2d');
const MSCALE = 206 / CITY_W;
const MAX_X = 12, MAP_Y0 = 38;
function mapX(x) { return MAX_X + x * MSCALE; }
function mapY(z) { return MAP_Y0 + (z - ZMIN) * MSCALE; }

function drawMapBG() {
  mctx.fillStyle = '#0c1a12';
  mctx.fillRect(0, 0, map.width, map.height);
  // greens
  mctx.fillStyle = '#24402b';
  for (const g of T.greens) {
    mctx.beginPath();
    g.p.forEach(([x, z], i) => i ? mctx.lineTo(mapX(x), mapY(z)) : mctx.moveTo(mapX(x), mapY(z)));
    mctx.closePath(); mctx.fill();
  }
  // water
  mctx.fillStyle = '#28617d';
  for (const w of T.waters) {
    mctx.beginPath();
    w.p.forEach(([x, z], i) => i ? mctx.lineTo(mapX(x), mapY(z)) : mctx.moveTo(mapX(x), mapY(z)));
    mctx.closePath(); mctx.fill();
  }
  // streets
  const widthFor = { motorway: 2.4, trunk: 2.2, primary: 2.0, secondary: 1.8, tertiary: 1.5, residential: 1.1, unclassified: 1.1, service: 0.8, living_street: 1.0, footway: 0.6, cycleway: 0.6, path: 0.5, steps: 0.5 };
  for (const st of T.streets) {
    mctx.strokeStyle = st.c === 'residential' || st.c === 'unclassified' ? '#7b6f5d' : '#9a8f79';
    mctx.lineWidth = widthFor[st.c] || 1;
    mctx.beginPath();
    st.p.forEach(([x, z], i) => i ? mctx.lineTo(mapX(x), mapY(z)) : mctx.moveTo(mapX(x), mapY(z)));
    mctx.stroke();
  }
  // buildings
  mctx.fillStyle = '#c9bda6';
  for (const b of T.buildings) {
    const w = Math.max(1, b.w * MSCALE), d = Math.max(1, b.d * MSCALE);
    mctx.fillRect(mapX(b.cx - b.w / 2), mapY(b.cz + b.d / 2), w, d);
  }
  // landmarks
  for (const l of T.landmarks) {
    if (l.kind === 'school') { mctx.fillStyle = '#ff5b4a'; mctx.beginPath(); mctx.arc(mapX(l.x), mapY(l.z), 4, 0, 7); mctx.fill(); }
    else if (l.kind === 'park') { mctx.fillStyle = '#8fd18f'; mctx.beginPath(); mctx.arc(mapX(l.x), mapY(l.z), 4, 0, 7); mctx.fill(); }
    else { mctx.fillStyle = '#69c7e8'; mctx.beginPath(); mctx.arc(mapX(l.x), mapY(l.z), 4, 0, 7); mctx.fill(); }
  }
  // border + north + scale
  mctx.strokeStyle = '#ffb45e66'; mctx.lineWidth = 2; mctx.strokeRect(1, 1, map.width - 2, map.height - 2);
  mctx.fillStyle = '#ffb45e'; mctx.font = 'bold 12px sans-serif'; mctx.textAlign = 'center';
  mctx.fillText('N', map.width / 2, 16);
  mctx.fillStyle = '#c9bda9'; mctx.font = '9px sans-serif'; mctx.textAlign = 'left';
  mctx.fillText('0', 4, map.height - 5);
  mctx.fillText('100 m', 48, map.height - 5);
}
drawMapBG();

function drawPlayerMap() {
  const px = mapX(player.x), py = mapY(player.z);
  mctx.save();
  mctx.translate(px, py);
  mctx.rotate(-player.yaw);
  mctx.fillStyle = '#ffffff';
  mctx.beginPath();
  mctx.moveTo(0, -8); mctx.lineTo(5, 6); mctx.lineTo(0, 3); mctx.lineTo(-5, 6);
  mctx.closePath(); mctx.fill();
  mctx.restore();
}

// ---------------------------------------------------------------- HUD
function updateHUD(prompt) {
  $('cash').textContent = `$${player.cash}`;
  const total = Math.floor(minutes);
  const hh = Math.floor(total / 60) % 24, mm = total % 60;
  const ampm = hh >= 12 ? 'PM' : 'AM';
  const h12 = hh % 12 === 0 ? 12 : hh % 12;
  $('time').textContent = `${h12}:${String(mm).padStart(2, '0')} ${ampm}`;
  $('papersLeft').textContent = player.papers;
  const obj = player.papers > 0
    ? (prompt
        ? (touchMode ? 'Deliver to the marked houses on M-142. Tap Deliver.' : 'Deliver to the marked houses on M-142. Deliver with E.')
        : (touchMode ? 'Sand Beach Road (M-142) · 14 papers. Tap Deliver at each house.' : 'Sand Beach Road (M-142) · 14 papers. Deliver with E.'))
    : (touchMode ? 'Route complete — $70 earned. Tap Reset for another route.' : 'Route complete — $70 earned. Press R for another route.');
  $('objective').textContent = obj;
  const tipText = $('mobileTipText');
  if (tipText && touchMode && player.papers > 0) tipText.textContent = obj;
  $('prompt').classList.toggle('show', prompt);
  if (prompt) $('prompt').textContent = touchMode ? 'Deliver — tap Deliver' : 'E — deliver newspaper';
  completeEl.hidden = player.papers > 0;
}

// ---------------------------------------------------------------- input
addEventListener('keydown', (e) => {
  const k = e.key.toLowerCase();
  keys[k] = true;
  if (k === 'r') resetRun();
  if (k === 'e') tryDeliver();
});
addEventListener('keyup', (e) => { keys[e.key.toLowerCase()] = false; });

// ---- touch controls -------------------------------------------------
const stick = $('stick'), knob = $('knob');
let stickId = null;
function stickMoveTo(e) {
  const r = stick.getBoundingClientRect();
  const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
  let dx = e.clientX - cx, dy = e.clientY - cy;
  const max = r.width * 0.32;
  const len = Math.hypot(dx, dy);
  if (len > max) { dx = dx / len * max; dy = dy / len * max; }
  knob.style.transform = `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px))`;
  touch.fwd = clamp(-dy / max, -1, 1);
  touch.steer = clamp(dx / max, -1, 1);
}
function stickStart(e) {
  e.preventDefault();
  stickId = e.pointerId;
  stick.setPointerCapture(e.pointerId);
  stickMoveTo(e);
}
function stickMove(e) {
  if (e.pointerId !== stickId) return;
  e.preventDefault();
  stickMoveTo(e);
}
function stickEnd(e) {
  if (e.pointerId !== stickId) return;
  stickId = null;
  touch.fwd = 0; touch.steer = 0;
  knob.style.transform = 'translate(-50%,-50%)';
}
stick.addEventListener('pointerdown', stickStart);
stick.addEventListener('pointermove', stickMove);
stick.addEventListener('pointerup', stickEnd);
stick.addEventListener('pointercancel', stickEnd);
$('deliverBtn').addEventListener('click', () => tryDeliver());
$('resetBtn').addEventListener('click', () => resetRun());
$('completeReset').addEventListener('click', () => resetRun());

function resetRun() {
  completeEl.hidden = true;
  player.x = spawn.x; player.z = spawn.z; player.yaw = spawn.yaw;
  player.speed = 0; player.health = 100; player.cash = 0; player.papers = 14;
  minutes = 7 * 60;
  for (const b of deliveryBoxes) { b.done = false; b.group.visible = true; }
  camSmooth.set(player.x - spawnFx * 4.8, world.heightAt(player.x, player.z) + 2.9, player.z - spawnFz * 4.8);
  lookSmooth.set(player.x + spawnFx * 9, world.heightAt(player.x, player.z) + 1.4, player.z + spawnFz * 9);
  showMsg('New route', 1200);
}

function nearestDelivery() {
  let best = null, bd = 25;
  for (const b of deliveryBoxes) {
    if (b.done) continue;
    const d = Math.hypot(b.def.x - player.x, b.def.z - player.z);
    if (d < bd) { bd = d; best = b; }
  }
  return best;
}

function tryDeliver() {
  const b = nearestDelivery();
  if (!b) { showMsg('No papers to deliver there', 1100); return; }
  if (player.papers <= 0) { showMsg('All papers delivered', 1200); return; }
  b.done = true;
  b.group.visible = false;
  player.papers--;
  player.cash += 5;
  updateHUD();
  showMsg(`+$${5}  ·  paper delivered`, 1200);
  if (player.papers === 0) {
    const all = deliveryBoxes.every((x) => x.done);
    if (all) {
      completeEl.hidden = false;
      showMsg('Route complete!\n$70 earned', 2600);
    }
  }
}

// ---------------------------------------------------------------- physics / collision
const boxes = T.buildings.map((b) => ({ cx: b.cx, cz: b.cz, hw: b.w / 2 + 0.75, hd: b.d / 2 + 0.75 }));

function collide(x, z) {
  for (const b of boxes) {
    if (x > b.cx - b.hw && x < b.cx + b.hw && z > b.cz - b.hd && z < b.cz + b.hd) {
      const dx = x - b.cx, dz = z - b.cz;
      const px = b.hw - Math.abs(dx), pz = b.hd - Math.abs(dz);
      if (px < pz) x = b.cx + Math.sign(dx || 1) * (b.hw + 0.001);
      else z = b.cz + Math.sign(dz || 1) * (b.hd + 0.001);
      player.speed *= -0.15;
      return { x, z, hit: true };
    }
  }
  // soft world bounds (local coords: x 0..CITY_W, z -CITY_D..0)
  if (x < -20 || x > CITY_W + 20 || z < -CITY_D - 20 || z > 20) {
    return { x, z, hit: true };
  }
  return { x, z, hit: false };
}

function update(dt) {
  // input
  const fwd = (keys.w ? 1 : 0) - (keys.s ? 0.7 : 0) + touch.fwd;
  const steer = (keys.d ? 1 : 0) - (keys.a ? 1 : 0) + touch.steer;
  const fast = keys.shift;
  const top = fast ? 11 : 7.5;
  const target = fwd * top;
  player.speed = lerp(player.speed, target, Math.min(1, 1.6 * dt));
  if (player.speed < 0.4 && Math.abs(steer) > 0) { /* no steering at crawl */ }
  else player.yaw += steer * (1.35 + player.speed * 0.12) * dt * (fast ? 1.15 : 1);

  const fx = -Math.sin(player.yaw), fz = -Math.cos(player.yaw);
  const prevX = player.x, prevZ = player.z;
  player.x += fx * player.speed * dt;
  player.z += fz * player.speed * dt;
  const col = collide(player.x, player.z);
  player.x = col.x; player.z = col.z;
  if (col.hit) {
    bike.rotation.z += dt * 12;
    if (Math.random() < 0.2) showMsg('Bump!', 500);
  } else bike.rotation.z *= 0.9;

  // bike pose
  bike.position.set(player.x, world.heightAt(player.x, player.z) + 0.36, player.z);
  bike.rotation.y = player.yaw;
  const lean = clamp(-steer * 0.08 * (0.4 + player.speed / 9), -0.42, 0.42);
  bike.rotation.z = lerp(bike.rotation.z, lean, Math.min(1, 6 * dt));
  kid.position.y = 0.98 + Math.sin(performance.now() / 300) * 0.012;
  crank.rotation.z += player.speed * dt * 7;
  const wheelSpin = player.speed * dt * 7;
  bike.children.forEach((c) => { if (c.geometry === wheelGeo) c.rotation.z += wheelSpin; });

  // time
  minutes = Math.min(20 * 60, minutes + dt / 7);
  const t = minutes / 60;
  const k = clamp((t - 18.5) / 1.5, 0, 1);
  sun.position.set(-900, 330 - 210 * k, 520);
  sun.color.setHex(k > 0.55 ? 0xff8a4a : 0xffb36b);
  sun.intensity = 2.7 - 0.6 * k;
  hemi.intensity = 0.85 - 0.15 * k;

  // prompt + HUD
  const d = nearestDelivery();
  updateHUD(!!d);

  // camera
  if (mode === 'follow') {
    const desiredX = player.x - fx * 4.8;
    const desiredZ = player.z - fz * 4.8;
    const desiredY = world.heightAt(player.x, player.z) + 2.9;
    camSmooth.x = lerp(camSmooth.x, desiredX, Math.min(1, 1 - Math.exp(-4 * dt)));
    camSmooth.z = lerp(camSmooth.z, desiredZ, Math.min(1, 1 - Math.exp(-4 * dt)));
    camSmooth.y = lerp(camSmooth.y, desiredY, Math.min(1, 1 - Math.exp(-4 * dt)));
    lookSmooth.x = lerp(lookSmooth.x, player.x + fx * 9, Math.min(1, 1 - Math.exp(-4 * dt)));
    lookSmooth.z = lerp(lookSmooth.z, player.z + fz * 9, Math.min(1, 1 - Math.exp(-4 * dt)));
    lookSmooth.y = lerp(lookSmooth.y, world.heightAt(player.x, player.z) + 1.4, Math.min(1, 1 - Math.exp(-4 * dt)));
    camera.position.copy(camSmooth);
    camera.lookAt(lookSmooth);
  }

  // minimap player dot
  drawPlayerMap();

  // message timer
  if (msgTimer.t > 0) {
    msgTimer.t -= dt;
    if (msgTimer.t <= 0) $('msg').classList.remove('show');
  }
}

// ---------------------------------------------------------------- loop
const clock = new THREE.Clock();
let renderErr = false;
function frame(dt) {
  window.__frames = (window.__frames || 0) + 1;
  update(Math.min(dt, 0.05));
  if (!renderErr) {
    try { renderer.render(scene, camera); }
    catch (err) { renderErr = true; console.error('RENDER_ERROR', err); }
  }
}
renderer.setAnimationLoop(() => frame(clock.getDelta()));

// ---------------------------------------------------------------- verification API
window.__game = {
  ready: false,
  step(n = 1, dt = 1 / 60) { for (let i = 0; i < n; i++) frame(dt); },
  teleport(x, z, yaw = 0) {
    player.x = x; player.z = z; player.yaw = yaw; player.speed = 0;
    bike.position.set(x, world.heightAt(x, z) + 0.36, z);
    bike.rotation.y = yaw;
    camSmooth.set(x, world.heightAt(x, z) + 2.9, z + 6);
    lookSmooth.set(x, world.heightAt(x, z) + 1.4, z - 8);
    frame(1 / 60);
  },
  orbit(px, py, pz, tx, ty, tz) {
    mode = 'orbit';
    camera.position.set(px, py, pz);
    camera.lookAt(tx, ty, tz);
  },
  /** Mid-route house facade; used by tools/capture_polish.mjs for matching screenshots. */
  frameShot(deliveryIndex = 6, px = -13.5, py = 6.2, pz = 17, tx = 1.5, ty = 2.8, tz = 0) {
    const dels = deliveryBoxes;
    const b = dels[Math.min(deliveryIndex, dels.length - 1)];
    const y = world.heightAt(b.def.x, b.def.z);
    this.orbit(b.def.x + px, y + py, b.def.z + pz, b.def.x + tx, y + ty, b.def.z + tz);
    frame(1 / 60);
  },
  follow() { mode = 'follow'; },
  setMinutes(m) { minutes = clamp(m, 0, 20 * 60); },
  deliveries() {
    return deliveryBoxes.map((b) => ({ x: b.def.x, z: b.def.z, done: b.done }));
  },
  nearest() {
    const b = nearestDelivery();
    return b ? { x: b.def.x, z: b.def.z, done: b.done, d: Math.hypot(b.def.x - player.x, b.def.z - player.z) } : null;
  },
  shot() {
    renderer.render(scene, camera);
    return renderer.domElement.toDataURL('image/png');
  },
  shotBlob() {
    return new Promise((resolve) => {
      renderer.render(scene, camera);
      renderer.domElement.toBlob((b) => resolve(b), 'image/png');
    });
  },
  debug() {
    return { keys: { ...keys }, touch: { ...touch }, speed: player.speed, x: player.x, z: player.z, yaw: player.yaw, mode, papers: player.papers, cash: player.cash };
  },
  nearestBox() {
    let best = null, bd = Infinity;
    for (const b of boxes) {
      const d = Math.hypot(b.cx - player.x, b.cz - player.z);
      if (d < bd) { bd = d; best = b; }
    }
    return best ? { cx: best.cx, cz: best.cz, hw: best.hw, hd: best.hd, d: bd } : null;
  },
  heightAt(x, z) { return world.heightAt(x, z); },
  inspectNearest() {
    let best = null, bd = Infinity;
    for (const del of deliveryBoxes) {
      if (del.done) continue;
      let bb = null, bdd = Infinity;
      for (const b of boxes) {
        const d = Math.hypot(b.cx - del.def.x, b.cz - del.def.z);
        if (d < bdd) { bdd = d; bb = b; }
      }
      if (bb && bdd < bd) { bd = bdd; best = { del, box: bb }; }
    }
    let b, sx, sz, dist;
    if (best) {
      b = best.box;
      const dx = best.del.def.x - b.cx, dz = best.del.def.z - b.cz;
      sx = Math.abs(dx) >= Math.abs(dz) ? (dx >= 0 ? 1 : -1) : 0;
      sz = sx === 0 ? (dz >= 0 ? 1 : -1) : 0;
      dist = Math.max(b.hw, b.hd) + 10;
    } else {
      let bh = null, bhd = Infinity;
      for (const bb of boxes) {
        const d = Math.hypot(bb.cx - player.x, bb.cz - player.z);
        if (Math.max(bb.hw, bb.hd) < 14 && d < bhd) { bhd = d; bh = bb; }
      }
      b = bh || boxes[0];
      if (!b) return null;
      const dx = player.x - b.cx, dz = player.z - b.cz;
      sx = Math.abs(dx) >= Math.abs(dz) ? (dx >= 0 ? 1 : -1) : 0;
      sz = sx === 0 ? (dz >= 0 ? 1 : -1) : 0;
      dist = Math.max(b.hw, b.hd) + 10;
    }
    const y = world.heightAt(b.cx, b.cz);
    camera.position.set(b.cx + sx * dist, y + 2.4, b.cz + sz * dist);
    camera.lookAt(b.cx, y + 2.2, b.cz);
    mode = 'orbit';
    return best ? { delivery: { x: best.del.def.x, z: best.del.def.z, done: best.del.done }, box: { cx: b.cx, cz: b.cz, hw: b.hw, hd: b.hd }, y, dist, sx, sz }
               : { box: { cx: b.cx, cz: b.cz, hw: b.hw, hd: b.hd }, y, dist, sx, sz };
  },
  quality() { return { pixelRatio: renderer.getPixelRatio(), shadowMapSize: sun.shadow.mapSize.x, touchMode, triangles: renderer.info.render.triangles, calls: renderer.info.render.calls }; },
  blockedAt(x, z) {
    for (const b of boxes) {
      if (x > b.cx - b.hw && x < b.cx + b.hw && z > b.cz - b.hd && z < b.cz + b.hd) {
        return { cx: b.cx, cz: b.cz, hw: b.hw, hd: b.hd, x, z };
      }
    }
    return null;
  },
  deliveryDebug() {
    return deliveryBoxes.map((b) => ({
      x: b.def.x, z: b.def.z, done: b.done,
      marker: !!b.def._route?.moved,
      target: b.def._route?.target ?? null,
      setback: b.def._route?.edgeSetback ?? null,
      side: b.def._route?.side ?? null,
      frontEdge: b.def._route?.frontEdge ?? null,
      nx: b.def._door?.nx ?? 0, nz: b.def._door?.nz ?? 0,
      tx: b.def._door?.tx ?? 0, tz: b.def._door?.tz ?? 0,
    }));
  },
  stats() {
    return {
      streets: T.streets.length, buildings: T.buildings.length, deliveries: deliveryBoxes.length,
      routeHouses: world.routeHouses?.length ?? 0,
      landmarks: world.landmarks?.length ?? 0,
      sidewalks: world.dressing?.sidewalks ?? 0,
      mailboxes: world.dressing?.mailboxes ?? 0,
      fences: world.dressing?.fences ?? 0,
      trees: world.dressing?.trees ?? 0,
      markers: world.dressing?.markers ?? 0,
      rings: world.dressing?.rings ?? 0,
      triangles: renderer.info.render.triangles, calls: renderer.info.render.calls,
      health: player.health, cash: player.cash, papers: player.papers, minutes,
      pos: [Math.round(player.x), Math.round(player.z)],
    };
  },
};

$('shotBtn').addEventListener('click', async () => {
  try {
    const blob = await window.__game.shotBlob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `badaxe-${new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-')}.png`;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 30000);
    showMsg('Screenshot saved', 1200);
  } catch (err) {
    console.error('SHOT_ERROR', err);
    showMsg('Screenshot failed', 1600);
  }
});

// ---------------------------------------------------------------- boot
await new Promise((res) => requestAnimationFrame(res));
$('loadFill').style.width = '85%';
frame(1 / 30);
world.group.traverse((o) => { if (o.isMesh) { o.frustumCulled = false; } });
$('loadFill').style.width = '100%';
setTimeout(() => $('load').classList.add('done'), 250);
setTimeout(() => { const l = $('load'); if (l) l.style.display = 'none'; }, 1500);
// No boot toast: the route box already names the street, the paper count and the deliver
// key, so a message here just repeats the HUD and covers the middle of the scene.
const mobileTip = $('mobileTip');
const mobileTipDismiss = $('mobileTipDismiss');
if (touchMode && mobileTip && !localStorage.getItem('baxeTipDismiss')) {
  mobileTip.hidden = false;
  mobileTip.classList.add('show');
}
mobileTipDismiss?.addEventListener('click', () => {
  localStorage.setItem('baxeTipDismiss', '1');
  if (mobileTip) {
    mobileTip.classList.remove('show');
    mobileTip.hidden = true;
  }
});

window.__game.ready = true;
