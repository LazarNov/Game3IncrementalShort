/**
 * Plays the toy in a real browser and saves pictures, to check by eye what a change did.
 *   npm run build && npx vite preview --port 4173 &
 *   node tools/shots.cjs            (URL=http://localhost:4173/  OUT=shots  STAGES=0,1,2)
 */
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');

const URL = process.env.URL || 'http://localhost:4173/';
const OUT = process.env.OUT || 'shots';
const STAGES = (process.env.STAGES || '0,1,2').split(',').map(Number);
const NAMES = ['start', 'middle', 'late'];
const W = Number(process.env.W || 1280), H = Number(process.env.H || 720);

async function glide(page, x0, y0, x1, y1, ms) {
  const steps = Math.max(2, Math.round(ms / 16));
  for (let i = 1; i <= steps; i++) {
    await page.mouse.move(x0 + ((x1 - x0) * i) / steps, y0 + ((y1 - y0) * i) / steps);
    await page.waitForTimeout(16);
  }
}

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: 1 });
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  await page.goto(URL);
  await page.waitForTimeout(400);
  await page.screenshot({ path: path.join(OUT, 'menu.png') });
  const shot = (name) => page.screenshot({ path: path.join(OUT, name + '.png') });

  {
    await page.click('[data-toy="ball"]');
    await page.waitForTimeout(900);
    for (const st of STAGES) {
      await page.click(`[data-stage="${st}"]`);
      await page.mouse.move(W * 0.06, H * 0.3);
      await page.waitForTimeout(1500);
      await shot(`ball-${NAMES[st]}-0-standing`);
      // Swing in from the left: down a little, then across the site and back up.
      await glide(page, W * 0.06, H * 0.3, W * 0.2, H * 0.52, 350);
      await glide(page, W * 0.2, H * 0.52, W * 0.45, H * 0.5, 450);
      await shot(`ball-${NAMES[st]}-1-first-hit`);
      await glide(page, W * 0.45, H * 0.5, W * 0.9, H * 0.45, 900);
      await shot(`ball-${NAMES[st]}-2-across`);
      await page.waitForTimeout(700);
      await shot(`ball-${NAMES[st]}-3-after`);
      await page.waitForTimeout(2500);
      await shot(`ball-${NAMES[st]}-4-settled`);
    }
  }

  if (errors.length) console.log('PAGE ERRORS:\n' + errors.join('\n'));
  else console.log('no page errors');
  await browser.close();
})();
