import fs from 'node:fs';
import { chromium } from 'playwright';

const url = process.env.LIVE_URL;
const shots = [
  { name: 'phone', viewport: { width: 390, height: 844 }, dsf: 2, touch: true, mobile: true },
  { name: 'desktop', viewport: { width: 1440, height: 900 }, dsf: 1, touch: false, mobile: false },
];

const browser = await chromium.launch({
  args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox'],
});

fs.mkdirSync('shots/ci', { recursive: true });

for (const s of shots) {
  const ctx = await browser.newContext({
    viewport: s.viewport,
    deviceScaleFactor: s.dsf,
    hasTouch: s.touch,
    isMobile: s.mobile,
  });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });

  await page.goto(url, { waitUntil: 'load' });
  await page.waitForFunction(
    () => {
      if (window.__game && window.__game.ready === true) return true;
      const c = document.querySelector('canvas');
      return !!(c && c.width > 100 && c.height > 100);
    },
    null,
    { timeout: 45000 }
  ).catch(() => {});
  await page.waitForTimeout(1500);

  const varied = await page.evaluate(() => {
    const c = document.querySelector('canvas');
    if (!c) return false;
    try {
      const t = document.createElement('canvas');
      t.width = 32;
      t.height = 32;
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
    } catch {
      return null;
    }
  });

  await page.screenshot({ path: `shots/ci/${s.name}.png`, fullPage: false });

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
