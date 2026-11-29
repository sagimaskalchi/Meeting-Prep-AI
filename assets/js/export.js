/* ייצוא Excel (ExcelJS, מקומי לחלוטין). כל גיליון בכיוון ימין-לשמאל, עם עמודת מקור לכל נתון. */
(function () {
  const S = MP.state, M = MP.model;
  const SRC = { file: 'קובץ מסלקה', gov: 'רשמי (רשות שוק ההון)', user: 'הזנה ידנית', calc: 'חישוב מנתוני הקובץ', rule: 'כלל לפי סוג מוצר' };
  const v = (f) => (f && f.v !== undefined ? f.v : null);
  const src = (f) => (f ? SRC[f.src] || f.src : 'חסר');
  const payoutLabel = (k) => ({ capital: 'הוני', annuity: 'קצבתי', mixed: 'משולב' }[k] || 'לא ידוע');

  const HEAD = { font: { bold: true, color: { argb: 'FFFFFFFF' } }, fill: { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1B64BE' } }, alignment: { vertical: 'middle', horizontal: 'right', wrapText: true } };

  function sheet(wb, name, columns, rows) {
    const ws = wb.addWorksheet(name, { views: [{ rightToLeft: true, state: 'frozen', ySplit: 1 }] });
    ws.columns = columns.map((c) => ({ header: c.h, key: c.k, width: c.w || 16, style: c.fmt ? { numFmt: c.fmt } : {} }));
    ws.getRow(1).eachCell((cell) => Object.assign(cell, HEAD));
    ws.getRow(1).height = 30;
    rows.forEach((r) => ws.addRow(r));
    ws.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: columns.length } };
    return ws;
  }
  const ILS = '₪#,##0', PCT = '0.00"%"', PCT1 = '0.0"%"';
  const r1 = (x) => (x === null || x === undefined || !Number.isFinite(x) ? null : Math.round(x * 100) / 100);

  async function excel() {
    const wb = new ExcelJS.Workbook();
    wb.creator = 'הכנה לפגישה'; wb.created = new Date();
    const cur = M.currentPositions();
    const pro = M.proposedPositions();

    // --- סיכום ---
    const members = ['', ...Object.keys(S.members)];
    const sumRows = [];
    for (const m of members) {
      const a = M.aggregate(cur, m || null), b = M.aggregate(pro, m || null);
      sumRows.push({
        scope: m ? M.memberLabel(m) : 'כל התיק', total: a.total, capital: a.capital, annuity: a.annuity, unknown: a.unknownPayout,
        stock: r1(a.expo.stockPct.value), foreign: r1(a.expo.foreignPct.value), fx: r1(a.expo.fxPct.value), cov: r1(a.expo.stockPct.coverage * 100),
        fee: r1(a.avgFeeBalance), cost: a.annualBalanceFeeCost + a.annualDepositFeeCost,
        pStock: r1(b.expo.stockPct.value), pForeign: r1(b.expo.foreignPct.value), pFx: r1(b.expo.fxPct.value), pFee: r1(b.avgFeeBalance), pCost: b.annualBalanceFeeCost + b.annualDepositFeeCost,
        saving: (a.annualBalanceFeeCost + a.annualDepositFeeCost) - (b.annualBalanceFeeCost + b.annualDepositFeeCost)
      });
    }
    sheet(wb, 'סיכום', [
      { h: 'טווח', k: 'scope', w: 18 }, { h: 'סך צבירה', k: 'total', fmt: ILS }, { h: 'הוני', k: 'capital', fmt: ILS }, { h: 'קצבתי', k: 'annuity', fmt: ILS }, { h: 'לא מסווג', k: 'unknown', fmt: ILS },
      { h: 'מניות % (קיים)', k: 'stock', fmt: PCT1 }, { h: 'חו"ל % (קיים)', k: 'foreign', fmt: PCT1 }, { h: 'מט"ח % (קיים)', k: 'fx', fmt: PCT1 }, { h: 'כיסוי נתון רשמי %', k: 'cov', fmt: PCT1 },
      { h: 'ד"נ ממוצע מצבירה (קיים)', k: 'fee', fmt: PCT }, { h: 'עלות ד"נ שנתית (קיים)', k: 'cost', fmt: ILS },
      { h: 'מניות % (מוצע)', k: 'pStock', fmt: PCT1 }, { h: 'חו"ל % (מוצע)', k: 'pForeign', fmt: PCT1 }, { h: 'מט"ח % (מוצע)', k: 'pFx', fmt: PCT1 },
      { h: 'ד"נ ממוצע מצבירה (מוצע)', k: 'pFee', fmt: PCT }, { h: 'עלות ד"נ שנתית (מוצע)', k: 'pCost', fmt: ILS }, { h: 'חיסכון שנתי', k: 'saving', fmt: ILS }
    ], sumRows);

    // --- מוצרים קיימים ---
    sheet(wb, 'מוצרים קיימים', [
      { h: 'בן משפחה', k: 'member', w: 16 }, { h: 'סוג מוצר', k: 'type' }, { h: 'מקור סוג', k: 'typeSrc' }, { h: 'גוף מנהל', k: 'producer', w: 28 }, { h: 'מספר חשבון', k: 'account' },
      { h: 'שם תוכנית', k: 'plan', w: 24 }, { h: 'צבירה', k: 'balance', fmt: ILS }, { h: 'מקור צבירה', k: 'balanceSrc' },
      { h: 'ד"נ מצבירה', k: 'feeB', fmt: PCT }, { h: 'מקור', k: 'feeBSrc' }, { h: 'ד"נ מהפקדה', k: 'feeD', fmt: PCT }, { h: 'מקור', k: 'feeDSrc' },
      { h: 'הפקדה חודשית', k: 'dep', fmt: ILS }, { h: 'הוני/קצבתי', k: 'payout' }, { h: 'סכום הוני', k: 'cap', fmt: ILS }, { h: 'סכום קצבתי', k: 'ann', fmt: ILS }, { h: 'מקור הוני/קצבתי', k: 'paySrc' },
      { h: 'סטטוס', k: 'status' }, { h: 'תשואה נטו (קובץ) %', k: 'ytd', fmt: PCT }, { h: 'ד"נ בפועל בחודש הדיווח ×12', k: 'feeAct', fmt: PCT },
      { h: 'קצבה חודשית צפויה (יצרן)', k: 'pension', fmt: ILS }, { h: 'גיל פרישה בתחזית', k: 'age' }, { h: 'תשואה מונחת בתחזית %', k: 'assumed', fmt: PCT },
      { h: 'תאריך נכונות', k: 'valueDate' }, { h: 'קובץ מקור', k: 'file', w: 30 }
    ], cur.map((x) => {
      const p = S.products.find((q) => q.uid === x.uid); const t = M.productType(p);
      return {
        member: M.memberLabel(x.member), type: M.typeLabel(x.type), typeSrc: t ? SRC[t.src] : 'חסר', producer: x.producerFull, account: x.account, plan: x.plan,
        balance: x.balance, balanceSrc: src(M.eff(p, 'balance')), feeB: x.feeBalance, feeBSrc: src(M.eff(p, 'feeBalance')), feeD: x.feeDeposit, feeDSrc: src(M.eff(p, 'feeDeposit')),
        dep: x.monthlyDeposit, payout: x.payout && !x.payout.incomplete ? payoutLabel(x.payout.kind) : 'לא ידוע', cap: x.payout ? x.payout.capital : null, ann: x.payout ? x.payout.annuity : null,
        paySrc: x.payout && !x.payout.incomplete ? SRC[x.payout.src] : 'חסר', valueDate: v(M.eff(p, 'valueDate')), file: p.sourceFile,
        status: x.status, ytd: x.ytdReturn, feeAct: p.feeBalanceActualAnnual ?? null,
        pension: x.monthlyPension, age: x.projection ? x.projection.age : null, assumed: x.projection ? x.projection.assumedReturn : null
      };
    }));

    // --- מסלולים ונתונים רשמיים ---
    const trackRows = [];
    const addTracks = (positions, label) => positions.forEach((x) => x.tracks.forEach((t) => trackRows.push({
      scen: label, member: M.memberLabel(x.member), producer: x.producerFull, account: x.account, code: t.code, name: t.name, balance: t.balance,
      ds: t.gov ? t.gov.datasetLabel : 'לא קושר', gname: t.gov ? t.gov.name : null, period: t.gov ? t.gov.periodLabel : null,
      stock: t.gov ? r1(t.gov.stockPct) : null, foreign: t.gov ? r1(t.gov.foreignPct) : null, fx: t.gov ? r1(t.gov.fxPct) : null,
      ytd: t.gov ? t.gov.ytd : null, avg3: t.gov ? t.gov.avg3 : null, avg5: t.gov ? t.gov.avg5 : null, sd: t.gov ? t.gov.sd : null, sharpe: t.gov ? t.gov.sharpe : null, avgFee: t.gov ? t.gov.avgFeeBalance : null
    })));
    addTracks(cur, 'קיים');
    addTracks(pro.filter((x) => x.action !== 'keep'), 'מוצע');
    sheet(wb, 'מסלולים', [
      { h: 'תרחיש', k: 'scen', w: 8 }, { h: 'בן משפחה', k: 'member' }, { h: 'גוף מנהל', k: 'producer', w: 26 }, { h: 'חשבון', k: 'account' }, { h: 'קוד מסלול', k: 'code' }, { h: 'שם מסלול', k: 'name', w: 30 },
      { h: 'צבירה במסלול', k: 'balance', fmt: ILS }, { h: 'מאגר רשמי', k: 'ds' }, { h: 'שם במאגר', k: 'gname', w: 30 }, { h: 'חודש נתון', k: 'period' },
      { h: 'מניות %', k: 'stock', fmt: PCT1 }, { h: 'חו"ל %', k: 'foreign', fmt: PCT1 }, { h: 'מט"ח %', k: 'fx', fmt: PCT1 },
      { h: 'תשואה מתחילת שנה %', k: 'ytd', fmt: PCT }, { h: 'תשואה שנתית ממוצעת 3ש %', k: 'avg3', fmt: PCT }, { h: 'תשואה שנתית ממוצעת 5ש %', k: 'avg5', fmt: PCT },
      { h: 'סטיית תקן', k: 'sd' }, { h: 'שארפ', k: 'sharpe' }, { h: 'ד"נ ממוצע במסלול %', k: 'avgFee', fmt: PCT }
    ], trackRows);

    // --- הצעה ---
    const curMap = new Map(cur.map((x) => [x.uid, x]));
    sheet(wb, 'הצעה', [
      { h: 'בן משפחה', k: 'member' }, { h: 'פעולה', k: 'act' }, { h: 'גוף קיים', k: 'cp', w: 24 }, { h: 'מסלול קיים', k: 'ct', w: 28 }, { h: 'גוף מוצע', k: 'pp', w: 24 }, { h: 'מסלול מוצע', k: 'pt', w: 28 },
      { h: 'צבירה', k: 'bal', fmt: ILS }, { h: 'ד"נ צבירה קיים', k: 'cfb', fmt: PCT }, { h: 'ד"נ צבירה מוצע', k: 'pfb', fmt: PCT }, { h: 'ד"נ הפקדה קיים', k: 'cfd', fmt: PCT }, { h: 'ד"נ הפקדה מוצע', k: 'pfd', fmt: PCT }, { h: 'הערה', k: 'note', w: 30 }
    ], pro.map((x) => {
      const c = curMap.get(x.uid);
      return {
        member: M.memberLabel(x.member), act: { keep: 'ללא שינוי', changeTrack: 'החלפת מסלול', move: 'ניוד', new: 'מוצר חדש' }[x.action],
        cp: c ? c.producerFull : null, ct: c ? c.tracks.map((t) => t.name).join(', ') : null, pp: x.producerFull, pt: x.tracks.map((t) => t.name).join(', '),
        bal: x.balance, cfb: c ? c.feeBalance : null, pfb: x.feeBalance, cfd: c ? c.feeDeposit : null, pfd: x.feeDeposit, note: x.note || ''
      };
    }));

    // --- שאלות פתוחות ---
    sheet(wb, 'שאלות פתוחות', [{ h: 'סוג', k: 'lvl', w: 10 }, { h: 'מוצר', k: 'tag', w: 40 }, { h: 'פירוט', k: 'msg', w: 80 }],
      M.questions().map((q) => ({ lvl: { ask: 'להשלמה', warn: 'לבדיקה', error: 'שגיאה', optional: 'רשות' }[q.level] || q.level, tag: q.tag, msg: q.msg })));

    // --- מקורות ---
    sheet(wb, 'מקורות', [{ h: 'מקור', k: 's', w: 40 }, { h: 'פירוט', k: 'd', w: 90 }], [
      { s: 'קבצי מסלקה', d: S.files.map((f) => f.fileName + (f.header && f.header.fileDate ? ` (${f.header.fileDate})` : '')).join(' | ') },
      { s: 'גמל-נט / פנסיה-נט / ביטוח-נט', d: 'רשות שוק ההון, ביטוח וחיסכון, דרך data.gov.il. חשיפות מחושבות כאחוז מסך נכסי המסלול.' },
      { s: 'תאריך הפקה', d: new Date().toLocaleString('he-IL') },
      { s: 'הבהרה', d: 'תשואות עבר אינן מבטיחות תשואות בעתיד. עלות דמי ניהול מחושבת על הצבירה וההפקדות הנוכחיות, ללא הנחת תשואה.' }
    ]);

    const buf = await wb.xlsx.writeBuffer();
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
    a.download = `${(S.caseName || 'תמונת_מצב').replace(/[\\/:*?"<>|]/g, '_')}_${new Date().toISOString().slice(0, 10)}.xlsx`;
    a.click();
  }

  MP.exporter = { excel };
})();
