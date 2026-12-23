/*
 * פענוח קבצי XML של המסלקה הפנסיונית.
 *
 * כל ערך שמחולץ נשמר כ-{ v, src, path }:
 *   v    - הערך
 *   src  - מקור: 'file' (קובץ מסלקה) / 'calc' (חישוב מנתוני הקובץ) / 'user' (הזנה ידנית) / 'gov' (מקור רשמי)
 *   path - שם התגית / תיאור החישוב, כדי שאפשר יהיה לבדוק מאיפה הגיע כל מספר.
 * ערך שלא נמצא - לא ממציאים. מחזירים null ומוסיפים "שאלה" לרשימת ההשלמות.
 */
(function () {
  const C = () => MP.config.xml;

  // ---------- כלים כלליים ----------
  const nameOf = (el) => el.localName || el.nodeName;

  function* walk(el, stopAt) {
    for (const ch of el.children) {
      yield ch;
      if (stopAt && stopAt.includes(nameOf(ch))) continue;
      yield* walk(ch, stopAt);
    }
  }

  function findAll(el, names, stopAt) {
    const out = [];
    for (const d of walk(el, stopAt)) if (names.includes(nameOf(d))) out.push(d);
    return out;
  }

  function textOf(el) {
    if (!el) return null;
    const t = (el.textContent || '').trim();
    return t === '' ? null : t;
  }

  // ערך טקסט ראשון מבין שמות התגיות (לפי סדר עדיפות)
  function pickText(el, names, stopAt) {
    for (const n of names) {
      const found = findAll(el, [n], stopAt).map(textOf).filter((x) => x !== null);
      if (found.length) {
        const distinct = [...new Set(found)];
        return { v: distinct[0], src: 'file', path: n, conflict: distinct.length > 1 ? distinct : null };
      }
    }
    return null;
  }

  function ancestor(el, names) {
    let p = el.parentElement;
    while (p) { if (names.includes(nameOf(p))) return p; p = p.parentElement; }
    return null;
  }

  // מספר: רק פורמט מספרי חד-משמעי. אחרת - null (ולא ניחוש)
  function parseNum(s) {
    if (s === null || s === undefined) return null;
    const t = String(s).replace(/,/g, '').replace(/\s/g, '');
    if (!/^-?\d+(\.\d+)?$/.test(t)) return NaN;
    return Number(t);
  }

  function fmtDate(s) {
    if (!s) return null;
    const m = String(s).match(/^(\d{4})(\d{2})(\d{2})/);
    if (m) return `${m[3]}/${m[2]}/${m[1]}`;
    const m2 = String(s).match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (m2) return `${m2[3]}/${m2[2]}/${m2[1]}`;
    return String(s);
  }

  // ---------- קריאת קובץ ----------
  function decode(buf) {
    const head = new TextDecoder('ascii').decode(buf.slice(0, 300));
    const m = head.match(/encoding\s*=\s*["']([^"']+)["']/i);
    let enc = m ? m[1].toLowerCase() : 'utf-8';
    if (enc === 'iso-8859-8' || enc === 'iso-8859-8-i') enc = 'windows-1255';
    try { return { text: new TextDecoder(enc).decode(buf), encoding: enc }; }
    catch (e) { return { text: new TextDecoder('utf-8').decode(buf), encoding: 'utf-8 (ברירת מחדל)' }; }
  }

  async function readFiles(fileList) {
    const out = [];
    for (const f of fileList) {
      const lower = f.name.toLowerCase();
      if (lower.endsWith('.zip')) {
        const zip = await JSZip.loadAsync(await f.arrayBuffer());
        for (const entry of Object.values(zip.files)) {
          if (entry.dir || !entry.name.toLowerCase().endsWith('.xml')) continue;
          out.push({ name: `${f.name} › ${entry.name}`, buf: await entry.async('arraybuffer') });
        }
      } else if (lower.endsWith('.xml')) {
        out.push({ name: f.name, buf: await f.arrayBuffer() });
      } else {
        out.push({ name: f.name, error: 'סוג קובץ לא נתמך (נדרש XML או ZIP)' });
      }
    }
    return out;
  }

  // ---------- פענוח ----------
  function parseXmlText(fileName, text, encoding) {
    const doc = new DOMParser().parseFromString(text, 'application/xml');
    const err = doc.getElementsByTagName('parsererror')[0];
    const result = { fileName, encoding, products: [], issues: [], header: {}, recognized: false, doc: null };
    if (err) {
      result.issues.push({ level: 'error', msg: 'הקובץ אינו XML תקין ולא ניתן לפענח אותו.' });
      return result;
    }
    result.doc = doc;
    const root = doc.documentElement;
    const cx = C();

    const hd = pickText(root, cx.header.fileDate, cx.accountNode);
    result.header.fileDate = hd ? fmtDate(hd.v) : null;
    const sn = pickText(root, cx.header.senderName, cx.accountNode);
    result.header.sender = sn ? sn.v : null;

    const accounts = findAll(root, cx.accountNode);
    if (!accounts.length) {
      result.issues.push({
        level: 'error',
        msg: 'מבנה הקובץ לא זוהה (לא נמצאו רשומות חשבון/פוליסה). אפשר לייצא "מבנה בלבד" ללא פרטים אישיים כדי להתאים את המערכת לקובץ.'
      });
      return result;
    }
    result.recognized = true;

    accounts.forEach((acc, i) => {
      result.products.push(parseAccount(acc, fileName, i, result.header));
    });
    return result;
  }

  function parseAccount(acc, fileName, idx, header) {
    const cx = C();
    const stop = cx.trackNode;
    const issues = [];
    const producerEl = ancestor(acc, cx.producerNode);
    const productEl = ancestor(acc, cx.productNode);
    const f = (names, el = acc, s = stop) => pickText(el, names, s);

    const clientEl = (productEl && findAll(productEl, cx.clientNode)[0]) || null;
    const cf = (names) => (clientEl ? pickText(clientEl, names) : null);

    const p = {
      uid: `${fileName}#${idx}`,
      sourceFile: fileName,
      fileDate: header.fileDate,
      clientId: cf(cx.client.idNumber),
      firstName: cf(cx.client.firstName),
      lastName: cf(cx.client.lastName),
      birthDate: cf(cx.client.birthDate),
      producerId: producerEl ? f(cx.producer.id, producerEl, cx.productNode) : null,
      producerName: producerEl ? f(cx.producer.name, producerEl, cx.productNode) : null,
      typeCode: productEl ? f(cx.product.typeCode, productEl, cx.accountNode) : null,
      accountNumber: f(cx.account.number, acc, stop.concat(['Kisuim'])),
      planName: f(cx.account.planName),
      status: f(cx.account.status),
      joinDate: f(cx.account.joinDate),
      valueDate: f(cx.account.valueDate),
      ytdReturn: numField(f(cx.account.ytdReturn), 'תשואה נטו', issues, [-100, 200]),
      monthlyDeposit: numField(f(cx.account.monthlyDeposit), 'הפקדה חודשית', issues, [0, 1e6]),
      tracks: [], balance: null, feeBalance: null, feeDeposit: null,
      balanceByKind: {}, projection: null, issues
    };
    for (const k of ['joinDate', 'valueDate', 'birthDate']) if (p[k]) p[k].v = fmtDate(p[k].v);
    // ת"ז מופיעה בחלק מהקבצים מרופדת באפסים ל-16 ספרות ובאחרים ל-9 - מנרמלים ל-9
    if (p.clientId && /^\d+$/.test(p.clientId.v)) {
      const sig = p.clientId.v.replace(/^0+/, '');
      if (sig.length <= 9) p.clientId.v = sig.padStart(9, '0');
    }
    if (p.status && MP.config.statusCodes[p.status.v]) p.statusLabel = MP.config.statusCodes[p.status.v];

    // ---- יתרות: שורות PerutYitrot של תאריך הערך האחרון ----
    const B = cx.balances;
    const groups = findAll(acc, B.groupNode).map((g) => ({ el: g, date: (pickText(g, B.groupDate) || {}).v || '' }));
    groups.sort((a, b) => String(b.date).localeCompare(String(a.date)));
    if (groups.length) {
      const latest = groups[0];
      // כמה בלוקים יכולים לשאת את אותו תאריך (למשל תתי-חשבונות בפוליסה) – מסכמים את כולם
      const sameDate = groups.filter((g) => g.date === latest.date);
      const rows = sameDate.flatMap((g) => findAll(g.el, B.rowNode));
      let sum = 0, any = false;
      for (const r of rows) {
        const amt = numField(pickText(r, B.amount), 'יתרה', issues, [-1e9, 1e10]);
        if (!amt) continue;
        any = true; sum += amt.v;
        const kc = (pickText(r, B.kindCode) || {}).v || '?';
        p.balanceByKind[kc] = (p.balanceByKind[kc] || 0) + amt.v;
      }
      if (any) p.balance = { v: round2(sum), src: 'file', path: `סכום ${B.amount[0]} (${rows.length} רכיבים, נכון ל-${fmtDate(latest.date)})` };
      const dates = new Set(groups.map((g) => g.date));
      if (dates.size > 1) issues.push({ level: 'info', msg: `בקובץ ${dates.size} תאריכי יתרה. נלקח העדכני (${fmtDate(latest.date)}).` });
      if (sameDate.length > 1) issues.push({ level: 'info', msg: `${sameDate.length} בלוקי יתרה באותו תאריך (${fmtDate(latest.date)}) – סוכמו יחד.` });
    }

    // ---- מסלולים: מקובצים לפי קוד מסלול (המסלול חוזר לכל רכיב הפרשה) ----
    const byCode = new Map();
    for (const t of findAll(acc, cx.trackNode)) {
      const code = pickText(t, cx.track.code);
      const key = code ? code.v : 'ללא-קוד-' + byCode.size;
      const name = pickText(t, cx.track.name);
      const bal = numField(pickText(t, cx.track.balance), 'צבירה במסלול', issues, [-1e9, 1e10]);
      const fb = numField(pickText(t, cx.fees.trackBalance), 'דמי ניהול מצבירה במסלול', issues, [0, 3]);
      const fd = numField(pickText(t, cx.fees.trackDeposit), 'דמי ניהול מהפקדה במסלול', issues, [0, 7]);
      if (!byCode.has(key)) {
        byCode.set(key, { code, name, fundId: fundIdFrom(code), balance: bal ? { v: 0, src: 'file', path: cx.track.balance[0] + ' (סכום רכיבים)' } : null, parts: 0, feeBalance: fb, feeDeposit: fd });
      }
      const tr = byCode.get(key);
      tr.parts++;
      if (bal) { tr.balance = tr.balance || { v: 0, src: 'file', path: cx.track.balance[0] }; tr.balance.v = round2(tr.balance.v + bal.v); }
      if (fb && tr.feeBalance && fb.v !== tr.feeBalance.v) issues.push({ level: 'warn', msg: `במסלול ${name ? name.v : ''} מופיעים שיעורי דמי ניהול שונים לרכיבים שונים (${tr.feeBalance.v}% / ${fb.v}%).` });
    }
    p.tracks = [...byCode.values()];

    const trackSum = p.tracks.length && p.tracks.every((t) => t.balance) ? round2(p.tracks.reduce((s, t) => s + t.balance.v, 0)) : null;
    if (p.balance && trackSum !== null && Math.abs(trackSum - p.balance.v) > 1) {
      issues.push({ level: 'warn', field: 'balance', msg: `סך היתרות בקובץ (${fmtILS(p.balance.v)}) שונה מסכום המסלולים (${fmtILS(trackSum)}). נא לאמת.` });
    }
    if (!p.balance && trackSum !== null) p.balance = { v: trackSum, src: 'calc', path: 'סכום צבירות המסלולים' };

    // ---- דמי ניהול ----
    const F = cx.fees;
    const rates = { [F.kindBalance]: [], [F.kindDeposit]: [] };
    for (const d of findAll(acc, F.structureNode)) {
      const kind = (pickText(d, F.kind) || {}).v;
      const r = numField(pickText(d, F.rate), 'שיעור דמי ניהול', issues, [0, 7]);
      if (r && rates[kind]) rates[kind].push(r.v);
    }
    const resolveFee = (kind, trackKey, label) => {
      const distinct = [...new Set(rates[kind])];
      if (distinct.length === 1) return { v: distinct[0], src: 'file', path: `${F.rate[0]} (SUG-HOTZAA=${kind})` };
      const withFee = p.tracks.filter((t) => t[trackKey] && t.balance);
      if (withFee.length && withFee.length === p.tracks.length) {
        const w = withFee.reduce((s, t) => s + t.balance.v, 0);
        const v = w ? withFee.reduce((s, t) => s + t.balance.v * t[trackKey].v, 0) / w : withFee[0][trackKey].v;
        if (distinct.length > 1) issues.push({ level: 'info', msg: `${label}: כמה שיעורים בהסכם (${distinct.join(' / ')}%). חושב ממוצע לפי צבירת המסלולים.` });
        return { v: round2(v), src: withFee.length > 1 ? 'calc' : 'file', path: withFee.length > 1 ? `ממוצע ${F[trackKey === 'feeBalance' ? 'trackBalance' : 'trackDeposit'][0]} משוקלל` : F[trackKey === 'feeBalance' ? 'trackBalance' : 'trackDeposit'][0] };
      }
      if (distinct.length > 1) issues.push({ level: 'warn', field: trackKey, msg: `${label}: בקובץ כמה שיעורים שונים (${distinct.join(' / ')}%) ולא ניתן לקבוע שיעור אחד.` });
      return null;
    };
    p.feeBalance = resolveFee(F.kindBalance, 'feeBalance', 'דמי ניהול מצבירה');
    p.feeDeposit = resolveFee(F.kindDeposit, 'feeDeposit', 'דמי ניהול מהפקדה');
    // בקרה: שיעור חודשי בפועל × 12 מול השיעור בהסכם
    const mNode = findAll(acc, F.monthlyActualNode)[0];
    const mRate = mNode ? numField(pickText(mNode, F.monthlyActualBalance), 'דמי ניהול חודשיים בפועל', issues, [0, 1]) : null;
    if (mRate) {
      p.feeBalanceActualAnnual = round2(mRate.v * 12);
      if (p.feeBalance && Math.abs(p.feeBalanceActualAnnual - p.feeBalance.v) > 0.06) {
        issues.push({ level: 'warn', msg: `דמי ניהול בפועל בחודש הדיווח (${mRate.v}% × 12 = ${p.feeBalanceActualAnnual}%) שונים מהשיעור בהסכם (${p.feeBalance.v}%). כדאי לבדוק.` });
      }
      if (!p.feeBalance) issues.push({ level: 'info', msg: `שיעור דמי ניהול בהסכם לא נמצא. בפועל בחודש הדיווח: ${mRate.v}% חודשי (≈${p.feeBalanceActualAnnual}% שנתי). לא נלקח אוטומטית.` });
    }

    // ---- תחזית לגיל פרישה (מהיצרן) ----
    const P = cx.projection;
    const pr = findAll(acc, P.node)[0];
    if (pr) {
      let pension = null;
      for (const k of findAll(pr, P.kupaNode)) {
        if ((pickText(k, P.kupaType) || {}).v !== '1') continue;
        const m = numField(pickText(k, P.monthlyPension), 'קצבה צפויה', issues, [0, 1e6]);
        if (m) pension = (pension || 0) + m.v;
      }
      const age = numField(pickText(pr, P.age), 'גיל פרישה', issues, [40, 80]);
      const ret = numField(pickText(pr, P.assumedReturn), 'תשואה מונחת', issues, [0, 20]);
      p.projection = { monthlyPension: pension, age: age ? age.v : null, assumedReturn: ret ? ret.v : null };
    }

    if (p.balance === null) issues.push({ level: 'ask', field: 'balance', msg: 'לא נמצאה צבירה בקובץ.' });
    if (!p.tracks.length) issues.push({ level: 'ask', field: 'tracks', msg: 'לא נמצא מסלול השקעה בקובץ.' });
    if (!p.producerName) issues.push({ level: 'ask', field: 'producerName', msg: 'שם הגוף המנהל לא נמצא בקובץ.' });
    for (const k of ['clientId', 'producerName', 'accountNumber', 'typeCode']) {
      if (p[k] && p[k].conflict) issues.push({ level: 'warn', field: k, msg: `נמצאו כמה ערכים שונים לשדה ${p[k].path}.` });
    }
    // מוצר לא פעיל (מאומת: STATUS=2) - אין הפקדות שוטפות
    if (!p.monthlyDeposit && p.statusLabel === 'לא פעיל') p.monthlyDeposit = { v: 0, src: 'calc', path: 'מוצר לא פעיל (STATUS-POLISA-O-CHESHBON=2)' };

    p.raw = [];
    for (const d of walk(acc)) {
      if (d.children.length === 0) {
        const v = textOf(d);
        if (v !== null) p.raw.push({ tag: nameOf(d), parent: nameOf(d.parentElement), v });
      }
    }
    return p;
  }

  function fundIdFrom(code) {
    if (!code || !/^\d+$/.test(code.v)) return null;
    const n = C().fundIdDigits;
    const id = code.v.length > n ? Number(code.v.slice(-n)) : Number(code.v);
    if (!id) return null;
    return { v: id, src: 'file', path: code.v.length > n ? `${n} הספרות האחרונות של ${code.path}` : code.path };
  }
  const round2 = (x) => Math.round(x * 100) / 100;

  function numField(field, label, issues, range) {
    if (!field) return null;
    const n = parseNum(field.v);
    if (Number.isNaN(n)) {
      issues.push({ level: 'warn', msg: `${label}: הערך "${field.v}" (${field.path}) אינו מספר תקין ולא נלקח.` });
      return null;
    }
    if (range && (n < range[0] || n > range[1])) {
      issues.push({ level: 'warn', msg: `${label}: הערך ${n} (${field.path}) חריג. נא לאמת.` });
    }
    return { v: n, src: field.src, path: field.path };
  }

  function fmtILS(n) { return '₪' + Math.round(n).toLocaleString('he-IL'); }

  // ---------- ייצוא "מבנה בלבד" - ללא פרטים אישיים ----------
  // שומר שמות תגיות, ומסתיר כל ערך שאינו קוד ציבורי (סוג מוצר, קוד מסלול, שם גוף מנהל).
  const KEEP = /^(SUG-|KOD-SUG|STATUS-|KOD-MASLUL|SHEM-MASLUL|KOD-MEZAHE-YATZRAN|SHEM-YATZRAN|SHEM-TOCHNIT|MISPAR-GIRSAT|SUG-MIMSHAK)/;
  function maskValue(v) {
    return v.replace(/\d/g, '9').replace(/[A-Za-z]/g, 'X').replace(/[֐-׿]/g, 'א');
  }
  function structureOnly(doc) {
    const lines = ['<?xml version="1.0" encoding="UTF-8"?>', '<!-- מבנה בלבד: ערכים אישיים הוחלפו ב-9/X/א -->'];
    (function rec(el, depth) {
      const pad = '  '.repeat(depth);
      const n = nameOf(el);
      if (el.children.length === 0) {
        const v = textOf(el);
        const shown = v === null ? '' : (KEEP.test(n) ? v : maskValue(v));
        lines.push(`${pad}<${n}>${escapeXml(shown)}</${n}>`);
      } else {
        lines.push(`${pad}<${n}>`);
        for (const ch of el.children) rec(ch, depth + 1);
        lines.push(`${pad}</${n}>`);
      }
    })(doc.documentElement, 0);
    return lines.join('\n');
  }
  function escapeXml(s) { return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'); }

  MP.parser = {
    async parseFiles(fileList) {
      const raw = await readFiles(fileList);
      const results = [];
      for (const r of raw) {
        if (r.error) { results.push({ fileName: r.name, products: [], issues: [{ level: 'error', msg: r.error }] }); continue; }
        const { text, encoding } = decode(r.buf);
        results.push(parseXmlText(r.name, text, encoding));
      }
      return results;
    },
    parseXmlText,
    structureOnly,
    parseNum,
    fmtDate
  };
})();
