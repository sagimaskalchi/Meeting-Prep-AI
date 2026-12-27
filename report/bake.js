// שומר את הדוח אחרי רינדור, כך שהמספרים והגרפים מופיעים גם בתצוגה מקדימה שלא מריצה JavaScript.
// node report/bake.js real/<client>/report.html   (דורש Playwright: npm i -D playwright && npx playwright install chromium)
const { chromium } = require('playwright'); const fs = require('fs'); const path = require('path');
(async () => {
  const f = path.resolve(process.argv[2]); const b = await chromium.launch(); const p = await b.newPage();
  const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.route('**/cdnjs.cloudflare.com/**', (r) => r.abort());
  await p.goto('file://' + f); await p.waitForTimeout(400);
  fs.writeFileSync(f, '<!doctype html>\n' + (await p.evaluate(() => document.documentElement.outerHTML)));
  await b.close(); console.log(errs.length ? 'שגיאות: ' + errs.join(' | ') : 'נשמר מרונדר: ' + f);
})();
