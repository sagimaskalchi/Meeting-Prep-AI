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

  await page.goto('file://' + (process.env.APP ? path.resolve(process.env.APP) : path.join(root, 'index.html')));
  await page.fill('#caseName', 'משפחת בדיקה (סינתטי)');
  await page.dispatchEvent('#caseName', 'input');
  await page.setInputFiles('#fileInput', [
    path.join(root, 'tests/fixtures/SYNTHETIC_client_A_KGM.xml'),
    path.join(root, 'tests/fixtures/SYNTHETIC_family_ING.xml')
  ]);
  await page.waitForFunction(() => /✓|⚠/.test(document.querySelector('#govStatus').textContent), null, { timeout: 90000 });
  console.log('gov:', await page.textContent('#govStatus'));

  const st = await page.evaluate(() => {
    const S = MP.state, M = MP.model;
    const cur = M.currentPositions();
    const a = M.aggregate(cur);
    const by = (n) => cur.find((x) => x.account === n);
    return {
      products: S.products.length, members: Object.keys(S.members).length, total: a.total, pension: a.monthlyPension,
      dana: cur.filter((x) => x.member === '000000018').length,
      fees: { P: by('P-1001').feeBalance, Pd: by('P-1001').feeDeposit, G: by('G-2002').feeBalance, H: by('H-3003').feeBalance },
      phoenix: by('H-3003').payout, types: cur.map((x) => x.account + ':' + x.type),
      tracksG: by('G-2002').tracks.map((t) => t.code + '=' + t.balance),
      questions: M.questions().map((q) => q.kind + ':' + q.msg), gov: Object.keys(S.gov)
    };
  });
  console.log(JSON.stringify(st, null, 1));
  assert(st.products === 4, '4 מוצרים זוהו');
  assert(st.members === 2 && st.dana === 3, '2 בני משפחה; ת"ז מרופדת ל-16 ספרות אוחדה עם ת"ז של 9 ספרות');
  assert(st.total === 830000, 'סך צבירה = 830,000 (סכום שורות PerutYitrot)');
  assert(st.fees.P === 0.22 && st.fees.Pd === 1.5 && st.fees.G === 0.65 && st.fees.H === 0.7, 'דמי ניהול שנתיים מ-MivneDmeiNihul (ולא השיעור החודשי)');
  assert(st.phoenix.capital === 100000 && st.phoenix.annuity === 110000, 'הוני/קצבתי לפי KOD-SUG-ITRA (1=הוני, 2=קצבתי)');
  assert(st.tracksG.includes('9951=150000') && st.tracksG.includes('999999=30000'), 'מסלולים קובצו לפי קוד; מספר מסלול = 6 ספרות אחרונות');
  assert(st.pension === 5850, 'קצבה חודשית צפויה = סכום תחזיות היצרנים');
  assert(st.types.includes('P-1001:pension') && st.types.includes('G-2002:gemel') && st.types.includes('H-3003:pureSavings'), 'סוגי מוצר: רשמי / SUG-MUTZAR');
  assert(st.questions.some((q) => q.startsWith('itraCode') && q.includes('קוד סוג יתרה 3')), 'קוד יתרה 3 לא מאומת - נשאלת שאלה');
  assert(st.questions.some((q) => q.includes('999999')), 'מסלול שלא קיים במאגר - נשאלת שאלה');
  assert(st.questions.some((q) => q.includes('שונה מסכום המסלולים')), 'אי-התאמה בין יתרות למסלולים מסומנת');
  assert(st.questions.some((q) => q.includes('בפועל בחודש הדיווח')), 'פער בין דמי ניהול בפועל להסכם מסומן');
  assert(st.questions.some((q) => q.startsWith('number:') && q.includes('הפקדה חודשית')), 'הפקדה חודשית חסרה במוצר פעיל - נשאלת');
  assert(!st.questions.some((q) => q.includes('C-4004') && q.includes('הפקדה')), 'מוצר לא פעיל - הפקדה 0 ללא שאלה');
  assert(['pensia:1589', 'gemel:9951', 'bituach:471', 'bituach:4'].every((k) => st.gov.includes(k)), 'כל המסלולים קושרו למאגר הנכון');

  // ייצוא "מבנה בלבד" לא מדליף פרטים אישיים
  const structure = await page.evaluate(() => MP.parser.structureOnly(MP.state.docs['SYNTHETIC_client_A_KGM.xml']));
  assert(!structure.includes('דנה') && !structure.includes('000000018') && !structure.includes('210000'), 'ייצוא מבנה בלבד ללא שם / ת"ז / סכומים');
  assert(structure.includes('<KOD-MASLUL-HASHKAA>' + '512065202000000000000000001589'), 'ייצוא מבנה שומר קודי מסלול ציבוריים');

  // מענה דרך הממשק: קוד יתרה 3 = הוני
  const gemelUid = await page.evaluate(() => MP.state.products.find((p) => p.accountNumber.v === 'G-2002').uid);
  const btn = await page.$('button[data-act=setItra]');
  await btn.click();
  const after = await page.evaluate(() => { const a = MP.model.aggregate(MP.model.currentPositions()); return { cap: a.capital, unk: a.unknownPayout }; });
  assert(after.cap === 280000 && after.unk === 0, 'אחרי מענה: 180,000 הוני (גמל) + 100,000 (הפניקס)');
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
