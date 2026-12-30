import fs from 'node:fs';
import { chromium } from 'playwright';

const base = process.env.BASE_URL || 'http://localhost:8790/';
const outDir = process.env.OUT_DIR || 'shots/before';
const shots = [
  { name: 'phone', viewport: { width: 390, height: 844 }, dsf: 1, touch: true, mobile: true },
  { name: 'desktop', viewport: { width: 1440, height: 900 }, dsf: 1, touch: false, mobile: false },
];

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
  await page.waitForFunction(() => window.__game?.ready === true, null, { timeout: 60000 });
  await page.evaluate(() => {
    document.getElementById('load')?.classList.add('done');
    const d = window.__game.deliveries().find((x) => !x.done) || window.__game.deliveries()[0];
    window.__game.teleport(d.x - 8, d.z + 14, -0.6);
    window.__game.follow();
    for (let i = 0; i < 60; i++) window.__game.step(1, 1 / 60);
  });
  await page.waitForTimeout(1200);
  await page.screenshot({ path: `${outDir}/${s.name}.png`, fullPage: false, timeout: 120000, animations: 'disabled' });
  await ctx.close();
}

await browser.close();
console.log('CAPTURE_OK', outDir);