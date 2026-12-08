import { chromium, devices } from '@playwright/test';
const b = await chromium.launch();
for (const [name, opts] of [['m', devices['Pixel 7']], ['d', { viewport: { width: 1366, height: 820 } }]]) {
  const ctx = await b.newContext(opts);
  const p = await ctx.newPage();
  const errs = []; p.on('pageerror', (e) => errs.push(e.message)); p.on('console', (m) => m.type() === 'error' && errs.push(m.text()));
  await p.goto('http://localhost:3000/', { waitUntil: 'load', timeout: 120000 });
  await p.waitForTimeout(2500);
  await p.screenshot({ path: `.probe/hero-${name}.png` });
  await p.getByTestId('site-footer').scrollIntoViewIfNeeded();
  if (name === 'm') await p.getByTestId('footer-section').locator('summary').click();
  await p.waitForTimeout(500);
  await p.getByTestId('site-footer').screenshot({ path: `.probe/footer-${name}.png` });
  console.log(name, 'errors:', errs.slice(0, 5));
  await ctx.close();
}
await b.close();
