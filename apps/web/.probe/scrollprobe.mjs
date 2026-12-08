import { chromium, devices } from '@playwright/test';
const base = process.argv[2] || 'http://localhost:3000';
const b = await chromium.launch();
for (const [name, opts] of [['mobile', devices['Pixel 7']], ['desktop', { viewport: { width: 1366, height: 800 } }]]) {
  const ctx = await b.newContext(opts);
  const p = await ctx.newPage();
  await p.addInitScript(() => {
    window.__log = [];
    const orig = Element.prototype.scrollIntoView;
    Element.prototype.scrollIntoView = function (...a) { window.__log.push('scrollIntoView ' + this.tagName + '#' + this.id + '.' + this.className.toString().slice(0, 60) + ' ' + new Error().stack.split('\n').slice(2, 5).join(' | ')); return orig.apply(this, a); };
    const fo = HTMLElement.prototype.focus;
    HTMLElement.prototype.focus = function (...a) { window.__log.push('focus ' + this.tagName + ' ' + (this.getAttribute('data-testid') || this.className.toString().slice(0, 50))); return fo.apply(this, a); };
    for (const k of ['scrollTo', 'scrollBy', 'scroll']) { const o = window[k]; window[k] = function (...a) { window.__log.push('window.' + k + ' ' + JSON.stringify(a) + new Error().stack.split('\n').slice(2, 4).join(' | ')); return o.apply(this, a); }; }
    addEventListener('scroll', () => window.__log.push('scrollY=' + Math.round(scrollY) + ' t=' + Math.round(performance.now())));
  });
  await p.goto(base + '/', { waitUntil: 'load' });
  await p.waitForTimeout(8000);
  console.log(name, 'final scrollY', await p.evaluate(() => scrollY), 'active', await p.evaluate(() => document.activeElement?.tagName + ' ' + document.activeElement?.className?.toString().slice(0, 60)));
  console.log((await p.evaluate(() => window.__log)).slice(0, 25).join('\n'));
  await ctx.close();
}
await b.close();
