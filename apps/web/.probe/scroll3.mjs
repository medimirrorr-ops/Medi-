import { chromium, devices } from '@playwright/test';
const b = await chromium.launch();
for (const size of ['', 'lg', 'xl']) {
  const ctx = await b.newContext({ ...devices['Pixel 7'] });
  const p = await ctx.newPage();
  await p.addInitScript((z) => { if (z) localStorage.setItem('mm-text', z); window.__log = []; addEventListener('scroll', () => window.__log.push(Math.round(scrollY))); }, size);
  for (const path of ['/', '/hi', '/faq']) {
    await p.goto('http://localhost:3000' + path, { waitUntil: 'load' });
    await p.waitForTimeout(2500);
    const before = await p.evaluate(() => scrollY);
    // finger swipe up a little, then back to top
    await p.touchscreen.tap(200, 400).catch(() => {});
    await p.mouse.wheel(0, 60); await p.waitForTimeout(400);
    await p.mouse.wheel(0, -200); await p.waitForTimeout(1500);
    const after = await p.evaluate(() => scrollY);
    console.log(size || 'normal', path, 'start', before, 'after back to top', after, 'log', (await p.evaluate(() => window.__log)).slice(-6).join(','));
    await p.evaluate(() => (window.__log = []));
  }
  await ctx.close();
}
await b.close();
