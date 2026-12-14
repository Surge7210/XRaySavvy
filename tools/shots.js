// Used by tools/ship.py: iPhone-Safari (WebKit) screenshots of pages at several widths.
//   node tools/shots.js <baseUrl> <outDir> <build> <widths comma list> <page.html> [page2.html ...]
// Writes <outDir>/ship-<build>-<page>-<width>.png (page = file name without .html). Supabase is blocked so shots are stable.
const fs = require('fs');
const path = require('path');
const cands = [process.env.PLAYWRIGHT_CORE, '/usr/local/lib/pnpm/5/node_modules/playwright-core', '/workspace/welcome-preview/tools/pw/node_modules/playwright-core'].filter(Boolean);
const core = cands.find(p => fs.existsSync(p));
if (!core) { console.error('playwright-core not found'); process.exit(2); }
const { webkit, devices } = require(core);
(async () => {
  const [base, out, build, widths, ...pages] = process.argv.slice(2);
  fs.mkdirSync(out, { recursive: true });
  const b = await webkit.launch();
  let n = 0;
  for (const w of widths.split(',').map(Number)) {
    const ctx = await b.newContext({ viewport: { width: w, height: 844 }, deviceScaleFactor: 2, userAgent: devices['iPhone 13'].userAgent, isMobile: true, hasTouch: true });
    await ctx.route(/supabase\.co/, r => r.abort());
    for (const pg of pages) {
      const p = await ctx.newPage();
      const errs = [];
      p.on('pageerror', e => errs.push(String(e.message || e).slice(0, 120)));
      try { await p.goto(base + '/' + pg, { waitUntil: 'load', timeout: 30000 }); } catch (e) { errs.push('goto: ' + e.message.slice(0, 100)); }
      await p.waitForTimeout(1500);
      const file = path.join(out, 'ship-' + build + '-' + pg.replace(/\.html$/, '').replace(/[^\w-]/g, '_') + '-' + w + '.png');
      await p.screenshot({ path: file });
      console.log(file + (errs.length ? '  PAGEERRORS: ' + errs.join(' | ') : ''));
      n++;
      await p.close();
    }
    await ctx.close();
  }
  await b.close();
  console.log('shots ' + n);
})().catch(e => { console.error(e); process.exit(1); });
