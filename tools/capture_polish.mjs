import fs from 'node:fs';
import { chromium } from 'playwright';

const base = process.env.BASE_URL || 'http://localhost:8790/';
const outDir = process.env.OUT_DIR || 'shots/before';
const shots = [
  { name: 'phone', viewport: { width: 390, height: 844 }, dsf: 2, touch: true, mobile: true },
  { name: 'desktop', viewport: { width: 1440, height: 900 }, dsf: 1, touch: false, mobile: false },
];

/** Fixed mid-route facade shot: delivery #7, camera on M-142 looking at the house wall. */
const POSE = { deliveryIndex: 6, px: -13.5, py: 6.2, pz: 17, tx: 1.5, ty: 2.8, tz: 0 };

fs.mkdirSync(outDir, { recursive: true });

const browser = await chromium.launch({
  args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox'],
});

for (const s of shots) {
  const ctx = await browser.newContext({
    viewport: s.viewport,
    deviceScaleFactor: s.dsf,
    hasTouch: s.touch,
    isMobile: s.mobile,
  });
  const page = await ctx.newPage();
  await page.goto(base, { waitUntil: 'load' });
  await page.waitForFunction(() => window.__game?.ready === true, null, { timeout: 90000 });
  await page.evaluate((pose) => {
    document.getElementById('load')?.classList.add('done');
    const tip = document.getElementById('mobileTip');
    if (tip) { tip.hidden = true; tip.classList.remove('show'); }
    window.__game.frameShot(
      pose.deliveryIndex, pose.px, pose.py, pose.pz, pose.tx, pose.ty, pose.tz,
    );
    for (let i = 0; i < 4; i++) window.__game.step(1, 1 / 60);
  }, POSE);
  await page.waitForTimeout(900);
  await page.screenshot({ path: `${outDir}/${s.name}.png`, fullPage: false, timeout: 120000, animations: 'disabled' });
  await ctx.close();
}

await browser.close();
console.log('CAPTURE_OK', outDir, POSE);