import fs from 'node:fs';
import { chromium } from 'playwright';

const base = process.env.BASE_URL || 'http://localhost:8790/';
const outDir = process.env.OUT_DIR || 'shots/before';
const shots = [
  { name: 'phone', viewport: { width: 390, height: 844 }, dsf: 2, touch: true, mobile: true },
  { name: 'desktop', viewport: { width: 1440, height: 900 }, dsf: 1, touch: false, mobile: false },
];

/** Fixed mid-route facade shot: rider approach to delivery #7 (house #7), camera on M-142 looking at the porch. */
const DELIVERY_INDEX = 6;

fs.mkdirSync(outDir, { recursive: true });

const browser = await chromium.launch({
  args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox'],
});

const errors = [];

for (const s of shots) {
  const ctx = await browser.newContext({
    viewport: s.viewport,
    deviceScaleFactor: s.dsf,
    hasTouch: s.touch,
    isMobile: s.mobile,
  });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  await page.goto(base, { waitUntil: 'load' });
  await page.waitForFunction(() => window.__game?.ready === true, null, { timeout: 90000 });
  await page.evaluate((idx) => {
    document.getElementById('load')?.classList.add('done');
    const tip = document.getElementById('mobileTip');
    if (tip) { tip.hidden = true; tip.classList.remove('show'); }
    // Back up along the street normal to the road edge, eye height, looking at
    // the porch/door: a rider-approach view with the house filling the frame.
    const d = window.__game.deliveryDebug()[idx];
    const nx = d.nx, nz = d.nz;
    window.__game.frameShot(
      idx,
      -nx * 6.0, 2.8, -nz * 6.0,
      -nx * 1.4, 1.0, -nz * 1.4,
    );
    for (let i = 0; i < 4; i++) window.__game.step(1, 1 / 60);
  }, DELIVERY_INDEX);
  await page.waitForTimeout(900);
  const varied = await page.evaluate(() => {
    const c = document.querySelector('canvas');
    if (!c) return false;
    try {
      const t = document.createElement('canvas');
      t.width = 32; t.height = 32;
      t.getContext('2d').drawImage(c, 0, 0, 32, 32);
      const d = t.getContext('2d').getImageData(0, 0, 32, 32).data;
      let first = null;
      let different = false;
      for (let i = 0; i < d.length; i += 4) {
        const key = `${d[i]},${d[i + 1]},${d[i + 2]}`;
        if (first === null) first = key;
        else if (key !== first) { different = true; break; }
      }
      return different;
    } catch { return null; }
  });
  await page.screenshot({ path: `${outDir}/${s.name}.png`, fullPage: false, timeout: 120000, animations: 'disabled' });
  if (varied !== true) {
    console.error(`FAIL: ${s.name} frame is flat or not sampleable (sample=${varied})`);
    process.exitCode = 1;
  }
  if (errors.length) {
    console.error(`${s.name} console/page errors:`, errors.slice(0, 5));
    process.exitCode = 1;
  }
  await ctx.close();
}

await browser.close();
console.log('CAPTURE_OK', outDir, { deliveryIndex: DELIVERY_INDEX });