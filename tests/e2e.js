/*
 * בדיקת קצה-לקצה בדפדפן אמיתי (Playwright):
 *   node tests/e2e.js [outDir]
 * טוען את הקבצים הסינתטיים, מקשר לנתונים הרשמיים, עונה על שאלות, בונה הצעה ומייצא Excel/PDF.
 */
const { chromium } = require('playwright');
const path = require('path');
const fs = require('fs');

const root = path.resolve(__dirname, '..');
const out = path.resolve(process.argv[2] || path.join(root, 'tests', 'out'));
fs.mkdirSync(out, { recursive: true });

function assert(cond, msg) { if (!cond) { throw new Error('FAIL: ' + msg); } console.log('  ✓ ' + msg); }

(async () => {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 1400, height: 950 }, deviceScaleFactor: 1, acceptDownloads: true, locale: 'he-IL' });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });

  await page.goto('file://' + path.join(root, 'index.html'));
  await page.fill('#caseName', 'משפחת בדיקה (סינתטי)');
  await page.dispatchEvent('#caseName', 'input');
  await page.setInputFiles('#fileInput', [
    path.join(root, 'tests/fixtures/SYNTHETIC_client_A.xml'),
    path.join(root, 'tests/fixtures/SYNTHETIC_client_B.xml')
  ]);
  await page.waitForFunction(() => /✓|⚠/.test(document.querySelector('#govStatus').textContent), null, { timeout: 90000 });
  console.log('gov:', await page.textContent('#govStatus'));

  const st = await page.evaluate(() => {
    const S = MP.state, M = MP.model;
    const a = M.aggregate(M.currentPositions());
    return {
      products: S.products.length, members: Object.keys(S.members).length, total: a.total,
      stock: a.expo.stockPct, questions: M.questions().map((q) => q.kind + ':' + q.msg),
      gov: Object.keys(S.gov)
    };
  });
  console.log(JSON.stringify(st, null, 1));
  assert(st.products === 3, '3 מוצרים זוהו');
  assert(st.members === 2, '2 בני משפחה זוהו');
  assert(st.total === 420000 + 180000 + 210000, 'סך צבירה = 810,000');
  assert(st.questions.some((q) => q.includes('99999')), 'מסלול לא קיים מוצג כשאלה');
  assert(st.questions.some((q) => q.includes('שונה מסכום המסלולים')), 'אי-התאמה בצבירה מסומנת');
  assert(st.questions.some((q) => q.startsWith('payout')), 'שאלת הוני/קצבתי עבור קופת גמל');
  assert(st.gov.includes('pensia:1589') && st.gov.includes('gemel:103') && st.gov.includes('gemel:13342'), 'מסלולים קושרו למאגרים הנכונים');

  // ייצוא "מבנה בלבד" לא מדליף פרטים אישיים
  const structure = await page.evaluate(() => MP.parser.structureOnly(MP.state.docs['SYNTHETIC_client_A.xml']));
  assert(!structure.includes('דנה') && !structure.includes('000000018') && !structure.includes('420000'), 'ייצוא מבנה בלבד ללא שם / ת"ז / סכומים');
  assert(structure.includes('<KOD-MASLUL-HASHKAA>1589</KOD-MASLUL-HASHKAA>'), 'ייצוא מבנה שומר קודי מסלול ציבוריים');

  // תשובה: קופת הגמל - משולב, 100,000 הוני
  const gemelUid = await page.evaluate(() => MP.state.products.find((p) => p.accountNumber.v === 'G-2002').uid);
  await page.evaluate((uid) => {
    MP.model.setOverride(uid, 'payout', 'mixed'); MP.model.setOverride(uid, 'capitalAmount', 100000);
    MP.model.setOverride(uid, 'feeDeposit', 0); MP.model.setOverride(uid, 'monthlyDeposit', 0);
    MP.ui.renderAll();
  }, gemelUid);
  await page.screenshot({ path: path.join(out, '1-intake.png'), fullPage: true });

  await page.click('[data-tab=current]');
  await page.waitForTimeout(300);
  await page.screenshot({ path: path.join(out, '2-current.png'), fullPage: true });

  // הצעה: ניוד קופת הגמל למסלול S&P במיטב גמל להשקעה? -> נשתמש בחיפוש אמיתי
  await page.click('[data-tab=proposal]');
  await page.selectOption(`select[data-act=propAction][data-uid="${gemelUid}"]`, 'move');
  await page.click(`button[data-act=propTarget][data-uid="${gemelUid}"]`);
  await page.fill('#searchText', 'אלטשולר שחם גמל מניות');
  await page.selectOption('#searchDs', 'gemel');
  await page.click('#searchGo');
  await page.waitForSelector('#searchResults tr[data-act=pick]', { timeout: 60000 });
  await page.screenshot({ path: path.join(out, '3a-search.png') });
  await page.click('#searchResults tr[data-act=pick]');
  await page.fill(`input[data-act=propFee][data-k=feeBalance][data-uid="${gemelUid}"]`, '0.4');
  await page.dispatchEvent(`input[data-act=propFee][data-k=feeBalance][data-uid="${gemelUid}"]`, 'change');
  await page.fill(`input[data-act=propFee][data-k=feeDeposit][data-uid="${gemelUid}"]`, '0');
  await page.dispatchEvent(`input[data-act=propFee][data-k=feeDeposit][data-uid="${gemelUid}"]`, 'change');
  await page.screenshot({ path: path.join(out, '3-proposal.png'), fullPage: true });

  await page.click('[data-tab=compare]');
  await page.waitForTimeout(300);
  await page.screenshot({ path: path.join(out, '4-compare.png'), fullPage: true });

  await page.click('[data-tab=sources]');
  await page.screenshot({ path: path.join(out, '5-sources.png'), fullPage: true });

  // Excel
  const [dl] = await Promise.all([page.waitForEvent('download'), page.click('#btnExcel')]);
  const xlsx = path.join(out, 'export.xlsx');
  await dl.saveAs(xlsx);
  assert(fs.statSync(xlsx).size > 5000, 'קובץ Excel נוצר');

  // PDF (תצוגת הדפסה)
  await page.evaluate(() => { window.print = () => {}; });
  await page.click('#btnPdf');
  await page.waitForTimeout(200);
  await page.emulateMedia({ media: 'print' });
  await page.pdf({ path: path.join(out, 'report.pdf'), format: 'A4', landscape: true, printBackground: true });
  assert(fs.statSync(path.join(out, 'report.pdf')).size > 10000, 'PDF נוצר');

  assert(errors.length === 0, 'אין שגיאות JavaScript' + (errors.length ? ': ' + errors.join(' | ') : ''));
  await browser.close();
  console.log('ALL PASSED · outputs in ' + out);
})().catch((e) => { console.error(e); process.exit(1); });
