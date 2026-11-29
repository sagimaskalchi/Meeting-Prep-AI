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
    const stop = cx.trackNode; // שדות חשבון - לא לקחת מתוך רמת מסלול
    const issues = [];
    const producerEl = ancestor(acc, cx.producerNode);
    const productEl = ancestor(acc, cx.productNode);

    const f = (names, el = acc, s = stop) => pickText(el, names, s);

    // לקוח: קודם בתוך מוצר, אחר כך בתוך החשבון
    const clientEl = (productEl && findAll(productEl, cx.clientNode)[0]) || findAll(acc, cx.clientNode)[0] || null;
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
      typeCode: productEl ? f(cx.product.typeCode, productEl, cx.accountNode) : f(cx.product.typeCode),
      accountNumber: f(cx.account.number),
      planName: f(cx.account.planName),
      status: f(cx.account.status),
      joinDate: f(cx.account.joinDate),
      valueDate: f(cx.account.valueDate),
      feeBalance: numField(f(cx.account.feeOnBalance), 'שיעור דמי ניהול מצבירה', issues, [0, 3]),
      feeDeposit: numField(f(cx.account.feeOnDeposit), 'שיעור דמי ניהול מהפקדה', issues, [0, 7]),
      monthlyDeposit: numField(f(cx.account.monthlyDeposit), 'הפקדה חודשית', issues, [0, 1e6]),
      tracks: [],
      balance: null,
      issues
    };
    if (p.joinDate) p.joinDate.v = fmtDate(p.joinDate.v);
    if (p.valueDate) p.valueDate.v = fmtDate(p.valueDate.v);
    if (p.birthDate) p.birthDate.v = fmtDate(p.birthDate.v);

    // ---- מסלולים ----
    for (const t of findAll(acc, cx.trackNode)) {
      const code = pickText(t, cx.track.code);
      const name = pickText(t, cx.track.name);
      const bal = numField(pickText(t, cx.track.balance), 'צבירה במסלול', issues, [-1e9, 1e10]);
      p.tracks.push({ code, name, balance: bal });
    }

    // ---- צבירה כוללת: התאמה בין סכום מסלולים לסך הצבירה בקובץ ----
    const totals = findAll(acc, cx.account.totalBalance, stop).map(textOf).filter((x) => x !== null);
    const distinctTotals = [...new Set(totals.map(parseNum))].filter((x) => !Number.isNaN(x));
    const trackSum = p.tracks.length && p.tracks.every((t) => t.balance && Number.isFinite(t.balance.v))
      ? p.tracks.reduce((s, t) => s + t.balance.v, 0) : null;

    if (distinctTotals.length === 1) {
      p.balance = { v: distinctTotals[0], src: 'file', path: cx.account.totalBalance.find((n) => findAll(acc, [n], stop).length) };
      if (trackSum !== null && Math.abs(trackSum - distinctTotals[0]) > 1) {
        issues.push({ level: 'warn', field: 'balance', msg: `סך הצבירה בקובץ (${fmtILS(distinctTotals[0])}) שונה מסכום המסלולים (${fmtILS(trackSum)}). נא לאמת.` });
      }
    } else if (distinctTotals.length > 1 && trackSum !== null) {
      p.balance = { v: trackSum, src: 'calc', path: 'סכום צבירות המסלולים' };
      issues.push({ level: 'warn', field: 'balance', msg: `בקובץ מופיעים ${distinctTotals.length} ערכי צבירה שונים. נלקח סכום המסלולים (${fmtILS(trackSum)}). נא לאמת.` });
    } else if (trackSum !== null) {
      p.balance = { v: trackSum, src: 'calc', path: 'סכום צבירות המסלולים' };
    } else {
      issues.push({ level: 'ask', field: 'balance', msg: 'לא נמצאה צבירה חד-משמעית בקובץ. נא להזין את סך הצבירה.' });
    }

    if (!p.tracks.length) issues.push({ level: 'ask', field: 'tracks', msg: 'לא נמצא מסלול השקעה בקובץ. נא לקשר מסלול ממאגר הנתונים הרשמי.' });
    if (!p.producerName) issues.push({ level: 'ask', field: 'producerName', msg: 'שם הגוף המנהל לא נמצא בקובץ.' });
    if (!p.feeBalance) issues.push({ level: 'ask', field: 'feeBalance', msg: 'דמי ניהול מצבירה לא נמצאו בקובץ.' });
    if (!p.feeDeposit) issues.push({ level: 'ask', field: 'feeDeposit', msg: 'דמי ניהול מהפקדה לא נמצאו בקובץ.' });
    for (const k of ['clientId', 'producerName', 'accountNumber', 'typeCode']) {
      if (p[k] && p[k].conflict) issues.push({ level: 'warn', field: k, msg: `נמצאו כמה ערכים שונים לשדה ${p[k].path}: ${p[k].conflict.join(' / ')}` });
    }

    // כל השדות הגולמיים של החשבון - לתצוגת "נתונים גולמיים"
    p.raw = [];
    for (const d of walk(acc)) {
      if (d.children.length === 0) {
        const v = textOf(d);
        if (v !== null) p.raw.push({ tag: nameOf(d), parent: nameOf(d.parentElement), v });
      }
    }
    return p;
  }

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
