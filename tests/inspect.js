/*
 * טעינת קבצי מסלקה אמיתיים לאפליקציה והדפסת סיכום מוסתר (ללא שמות / ת"ז):
 *   node tests/inspect.js <file.zip|file.xml> [...] [--shots outDir]
 * הקבצים לא נשמרים ולא נשלחים לשום מקום. לאינטרנט נשלחים רק מספרי מסלולים (data.gov.il).
 */
const { chromium } = require('playwright');
const path = require('path');
const fs = require('fs');

const args = process.argv.slice(2);
const shotsIdx = args.indexOf('--shots');
const shots = shotsIdx >= 0 ? args.splice(shotsIdx, 2)[1] : null;
const root = path.resolve(__dirname, '..');

(async () => {
  const browser = await chromium.launch();
  const page = await (await browser.newContext({ viewport: { width: 1400, height: 950 }, locale: 'he-IL' })).newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('file://' + path.join(root, 'index.html'));
  await page.setInputFiles('#fileInput', args.map((a) => path.resolve(a)));
  await page.waitForFunction(() => /✓|⚠/.test(document.querySelector('#govStatus').textContent), null, { timeout: 120000 });
  const out = await page.evaluate(() => {
    const S = MP.state, M = MP.model;
    const cur = M.currentPositions();
    return {
      files: S.files.map((f) => ({ name: f.fileName.slice(-40), products: f.productCount, issues: f.issues.map((i) => i.msg) })),
      members: Object.keys(S.members).length,
      products: cur.map((x) => {
        const p = S.products.find((q) => q.uid === x.uid);
        return {
          producer: x.producerFull, type: M.typeLabel(x.type), typeSrc: x.typeSrc, status: x.status,
          balance: x.balance, feeBalance: x.feeBalance, feeDeposit: x.feeDeposit, feeActualAnnual: p.feeBalanceActualAnnual,
          payout: x.payout, byKind: p.balanceByKind, monthlyPension: x.monthlyPension,
          tracks: x.tracks.map((t) => ({ code: t.code, name: t.name, balance: t.balance, gov: t.gov ? `${t.gov.datasetLabel}:${t.gov.fundId} ${t.gov.name} stock=${t.gov.stockPct && t.gov.stockPct.toFixed(1)}%` : null })),
          match: (S.trackMatch[x.uid] || []).map((m) => m.status + (m.similarity !== undefined ? ' sim=' + (m.similarity === null ? 'n/a' : m.similarity.toFixed(2)) : '')),
          issues: p.issues.map((i) => i.level + ': ' + i.msg)
        };
      }),
      questions: M.questions().map((q) => `${q.level} · ${q.msg}`)
    };
  });
  console.log(JSON.stringify(out, null, 1));
  if (shots) {
    fs.mkdirSync(shots, { recursive: true });
    for (const t of ['intake', 'current']) {
      await page.click(`[data-tab=${t}]`); await page.waitForTimeout(300);
      await page.screenshot({ path: path.join(shots, `real-${t}.png`), fullPage: true });
    }
  }
  if (errors.length) console.log('JS ERRORS:', errors);
  await browser.close();
})().catch((e) => { console.error(e); process.exit(1); });
