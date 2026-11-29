/*
 * מודל התיק: משפחה, מוצרים, השלמות ידניות, קישור למקור הרשמי, הצעה וחישובי סיכום.
 * כל ערך מחושב נושא מקור. ערך חסר נשאר חסר ומופיע כשאלה - הוא לא מוחלף בהערכה.
 */
(function () {
  const S = {
    caseName: '',
    createdAt: new Date().toISOString(),
    files: [],
    docs: {},            // XML Document לפי שם קובץ (לא נשמר בתיק)
    products: [],
    members: {},         // clientId -> { id, name, relation }
    overrides: {},       // uid -> field -> { v, src:'user', at }
    trackMatch: {},      // uid -> [ { status, candidates:[govKey], chosen: govKey|null, confirmed } ]
    gov: {},             // govKey -> נתוני מסלול רשמיים (תמונת מצב)
    proposal: {},        // uid -> { action, target: govKey, feeBalance, feeDeposit, note }
    added: []            // מוצרים חדשים בהצעה
  };
  MP.state = S;

  const govKey = (f) => `${f.dataset}:${f.fundId}`;

  // ---------- הגדרות שנלמדו (לא אישיות): מיפוי קוד סוג מוצר ----------
  function learned(name) {
    try { return JSON.parse(localStorage.getItem('mp.' + name) || '{}'); } catch (e) { return {}; }
  }
  function learn(name, code, value) {
    const m = learned(name); m[code] = value;
    try { localStorage.setItem('mp.' + name, JSON.stringify(m)); } catch (e) { /* ignore */ }
  }
  const typeCodeMap = () => learned('typeCodeMap');
  const setTypeCode = (code, type) => learn('typeCodeMap', code, type);
  // קוד סוג יתרה (KOD-SUG-ITRA) -> הוני/קצבתי: מובנה (מאומת) + מה שהמשתמש לימד
  function itraKind(code) {
    const b = MP.config.xml.balanceKindCodes[code];
    if (b) return { v: b, src: 'file' };
    const l = learned('itraCodeMap')[code];
    return l ? { v: l, src: 'user' } : null;
  }
  const setItraCode = (code, kind) => learn('itraCodeMap', code, kind);

  // ---------- קליטה ----------
  function addParseResults(results) {
    for (const r of results) {
      if (S.files.some((f) => f.fileName === r.fileName)) continue;
      S.files.push({ fileName: r.fileName, encoding: r.encoding, header: r.header, issues: r.issues, recognized: r.recognized, productCount: r.products.length });
      if (r.doc) S.docs[r.fileName] = r.doc;
      for (const p of r.products) {
        const dup = S.products.find((q) => sameAccount(q, p));
        if (dup) {
          p.issues.push({ level: 'warn', msg: `החשבון מופיע גם בקובץ ${dup.sourceFile}. הרשומה הכפולה לא נספרה.` });
          dup.duplicates = (dup.duplicates || []).concat(p.sourceFile);
          continue;
        }
        S.products.push(p);
        const cid = p.clientId ? p.clientId.v : null;
        if (cid && !S.members[cid]) {
          const nm = [p.firstName && p.firstName.v, p.lastName && p.lastName.v].filter(Boolean).join(' ');
          S.members[cid] = { id: cid, name: nm || null, relation: Object.keys(S.members).length ? '' : 'לקוח' };
        }
      }
    }
  }
  function sameAccount(a, b) {
    const k = (p) => [p.producerId && p.producerId.v, p.accountNumber && p.accountNumber.v, p.clientId && p.clientId.v].join('|');
    return a.accountNumber && b.accountNumber && k(a) === k(b);
  }

  // ---------- ערך אפקטיבי ----------
  function eff(p, field) {
    const o = S.overrides[p.uid] && S.overrides[p.uid][field];
    if (o) return o;
    return p[field] || null;
  }
  function setOverride(uid, field, v) {
    S.overrides[uid] = S.overrides[uid] || {};
    if (v === null || v === '' || v === undefined) delete S.overrides[uid][field];
    else S.overrides[uid][field] = { v, src: 'user', path: 'הוזן ידנית', at: new Date().toISOString() };
  }
  const val = (x) => (x ? x.v : null);

  function memberOf(p) {
    const o = eff(p, 'member');
    if (o && o.src === 'user') return o.v;
    return p.clientId ? p.clientId.v : null;
  }
  function memberLabel(id) {
    const m = S.members[id];
    if (!m) return id ? 'לא משויך' : 'לא משויך';
    return m.name || ('ת"ז ' + maskId(m.id));
  }
  function maskId(id) { return id ? '•••' + String(id).slice(-4) : ''; }

  // ---------- קישור מסלולים למקור הרשמי ----------
  async function matchTracks(onProgress) {
    let i = 0;
    for (const p of S.products) {
      i++;
      if (S.trackMatch[p.uid]) continue;
      const known = typeFromCode(p);
      const prefDs = known && MP.config.productTypes[known] ? [MP.config.productTypes[known].dataset].filter(Boolean) : null;
      const res = [];
      for (const t of p.tracks) {
        const code = t.fundId ? String(t.fundId.v) : null;
        if (!code) { res.push({ status: 'none', candidates: [], chosen: null, reason: 'אין קוד מסלול מספרי בקובץ' }); continue; }
        let found = [];
        try { found = await MP.gov.lookup(code, prefDs); if (!found.length && prefDs) found = await MP.gov.lookup(code); }
        catch (e) { res.push({ status: 'error', candidates: [], chosen: null, reason: e.message }); continue; }
        found.forEach((f) => { S.gov[govKey(f)] = f; });
        if (!found.length) { res.push({ status: 'none', candidates: [], chosen: null, reason: `מסלול ${code} לא נמצא בגמל-נט / פנסיה-נט / ביטוח-נט` }); continue; }
        if (found.length > 1) {
          // הכרעה רק כשהשם בקובץ תואם בבירור למועמד אחד בלבד
          const strong = found.filter((f) => (MP.gov.nameSimilarity(t.name && t.name.v, f.name) || 0) >= 0.5);
          if (strong.length === 1) { res.push({ status: 'matched', candidates: found.map(govKey), chosen: govKey(strong[0]), confirmed: true, reason: 'הוכרע לפי שם המסלול בקובץ' }); continue; }
          res.push({ status: 'ambiguous', candidates: found.map(govKey), chosen: null, reason: `מספר ${code} קיים ביותר ממאגר אחד` }); continue;
        }
        const sim = MP.gov.nameSimilarity(t.name && t.name.v, found[0].name);
        const ok = sim === null ? !(t.name && t.name.v) : sim >= 0.5;
        res.push({ status: ok ? 'matched' : 'confirm', candidates: [govKey(found[0])], chosen: govKey(found[0]), confirmed: ok, similarity: sim });
      }
      S.trackMatch[p.uid] = res;
      if (onProgress) onProgress(i, S.products.length);
    }
  }

  function trackGov(p, idx) {
    const m = S.trackMatch[p.uid] && S.trackMatch[p.uid][idx];
    if (!m || !m.chosen || !m.confirmed) return null;
    return S.gov[m.chosen] || null;
  }

  // מסלולים אפקטיביים: מהקובץ + מסלול שקושר ידנית כשאין מסלול בקובץ
  function effTracks(p) {
    const bal = val(eff(p, 'balance'));
    const list = p.tracks.map((t, i) => {
      const ov = S.overrides[p.uid] && S.overrides[p.uid]['trackBalance' + i];
      let b = ov ? ov.v : (t.balance ? t.balance.v : null);
      if (b === null && p.tracks.length === 1 && bal !== null) b = bal;
      return { name: t.name ? t.name.v : null, code: t.fundId ? String(t.fundId.v) : (t.code ? t.code.v : null), balance: b, gov: trackGov(p, i), feeBalance: t.feeBalance ? t.feeBalance.v : null };
    });
    const manual = S.overrides[p.uid] && S.overrides[p.uid].manualTrack;
    if (!list.length && manual && S.gov[manual.v]) {
      const g = S.gov[manual.v];
      list.push({ name: g.name, code: String(g.fundId), balance: bal, gov: g });
    }
    return list;
  }

  // ---------- סוג מוצר ----------
  function typeFromCode(p) {
    const code = p.typeCode ? p.typeCode.v : null;
    if (!code) return null;
    return typeCodeMap()[code] || MP.config.typeCodes[code] || null;
  }
  function productType(p) {
    const o = S.overrides[p.uid] && S.overrides[p.uid].type;
    if (o) return { v: o.v, src: 'user', path: 'נקבע ידנית' };
    const govTypes = new Set();
    effTracks(p).forEach((t) => { if (t.gov) { const ty = MP.gov.typeFromClassification(t.gov.dataset, t.gov.classification); if (ty) govTypes.add(ty); } });
    if (govTypes.size === 1) return { v: [...govTypes][0], src: 'gov', path: 'סיווג הקופה במקור הרשמי' };
    const c = typeFromCode(p);
    if (c) return { v: c, src: typeCodeMap()[p.typeCode.v] ? 'user' : 'file', path: `SUG-MUTZAR=${p.typeCode.v}` };
    return null;
  }
  const typeLabel = (t) => (t && MP.config.productTypes[t] ? MP.config.productTypes[t].label : 'לא ידוע');

  // ---------- הוני / קצבתי ----------
  function payout(p) {
    const o = S.overrides[p.uid] && S.overrides[p.uid].payout;
    const bal = val(eff(p, 'balance'));
    if (o) {
      if (o.v === 'mixed') {
        const cap = S.overrides[p.uid].capitalAmount ? S.overrides[p.uid].capitalAmount.v : null;
        if (cap === null || bal === null) return { kind: 'mixed', capital: null, annuity: null, src: 'user', incomplete: true };
        return { kind: 'mixed', capital: cap, annuity: bal - cap, src: 'user' };
      }
      return { kind: o.v, capital: o.v === 'capital' ? bal : 0, annuity: o.v === 'annuity' ? bal : 0, src: 'user' };
    }
    // מהקובץ: פירוק היתרות לפי KOD-SUG-ITRA
    const kinds = p.balanceByKind || {};
    const codes = Object.keys(kinds).filter((c) => Math.abs(kinds[c]) > 0.005);
    if (codes.length) {
      let capital = 0, annuity = 0, unknown = 0, userUsed = false;
      const unknownCodes = [];
      for (const c of codes) {
        const k = itraKind(c);
        if (!k) { unknown += kinds[c]; unknownCodes.push(c); continue; }
        if (k.src === 'user') userUsed = true;
        if (k.v === 'capital') capital += kinds[c]; else annuity += kinds[c];
      }
      if (!unknownCodes.length) {
        const kind = capital && annuity ? 'mixed' : (capital ? 'capital' : 'annuity');
        return { kind, capital, annuity, src: userUsed ? 'user' : 'file', path: `KOD-SUG-ITRA: ${codes.map((c) => c + '=' + Math.round(kinds[c]).toLocaleString('he-IL')).join(', ')}` };
      }
      return { kind: 'unknown', capital, annuity, incomplete: true, unknownCodes, unknownAmount: unknown };
    }
    const t = productType(p);
    const d = t && MP.config.payoutDefaults[t.v];
    if (d) return { kind: d, capital: d === 'capital' ? bal : 0, annuity: d === 'annuity' ? bal : 0, src: 'rule', path: `${typeLabel(t.v)} - ${d === 'capital' ? 'הוני' : 'קצבתי'} לפי סוג המוצר` };
    return null;
  }

  // ---------- גוף מנהל (לפיזור) ----------
  const BRANDS = ['מגדל', 'הראל', 'כלל', 'מנורה', 'הפניקס', 'מיטב', 'אלטשולר', 'מור', 'אנליסט', 'ילין', 'אינפיניטי', 'הלמן', 'איילון', 'הכשרה', 'ישיר', 'פסגות', 'אקסלנס', 'מבטחים', 'עמיתים', 'דקלה', 'סלייס', 'פרופיט', 'אומגה', 'הנדסאים', 'גלובל', 'אי.בי.אי', 'מיטב-דש', 'גאמא', 'רום', 'וי.אי.פי', 'יהב', 'קו הבריאות'];
  function brandOf(name) {
    if (!name) return null;
    const tokens = name.replace(/["'׳״\(\),]/g, ' ').split(/[\s\-]+/);
    for (const b of BRANDS) if (b.includes(' ') ? name.includes(b) : tokens.includes(b)) return b;
    return name;
  }
  function producerOf(p, tracks) {
    const g = tracks.find((t) => t.gov);
    const fileName = val(eff(p, 'producerName'));
    const full = fileName || (g ? g.gov.managingCorp : null);
    return { full, brand: brandOf(fileName) || (g ? brandOf(g.gov.controllingCorp || g.gov.managingCorp) : null) };
  }

  // ---------- פוזיציות (יחידת חישוב) ----------
  function currentPositions() {
    return S.products.map((p) => {
      const tracks = effTracks(p);
      const pr = producerOf(p, tracks);
      const t = productType(p);
      return {
        uid: p.uid, scenario: 'current', member: memberOf(p),
        type: t ? t.v : null, typeSrc: t ? t.src : null,
        producer: pr.brand, producerFull: pr.full,
        account: val(p.accountNumber), plan: val(p.planName),
        balance: val(eff(p, 'balance')), balanceSrc: (eff(p, 'balance') || {}).src,
        feeBalance: val(eff(p, 'feeBalance')), feeDeposit: val(eff(p, 'feeDeposit')),
        monthlyDeposit: val(eff(p, 'monthlyDeposit')),
        payout: payout(p), tracks,
        monthlyPension: p.projection ? p.projection.monthlyPension : null,
        projection: p.projection || null, status: p.statusLabel || (p.status ? 'קוד ' + p.status.v : null),
        ytdReturn: p.ytdReturn ? p.ytdReturn.v : null
      };
    });
  }

  function proposedPositions() {
    const cur = currentPositions();
    const out = cur.map((c) => {
      const pr = S.proposal[c.uid];
      if (!pr || !pr.action || pr.action === 'keep') return Object.assign({}, c, { scenario: 'proposed', action: 'keep' });
      const g = pr.target ? S.gov[pr.target] : null;
      const n = Object.assign({}, c, { scenario: 'proposed', action: pr.action, note: pr.note || '' });
      n.tracks = g ? [{ name: g.name, code: String(g.fundId), balance: c.balance, gov: g }] : [];
      n.missingTarget = !g;
      if (pr.action === 'move' && g) {
        n.producer = brandOf(g.controllingCorp || g.managingCorp);
        n.producerFull = g.managingCorp;
        const ty = MP.gov.typeFromClassification(g.dataset, g.classification);
        if (ty) n.type = ty;
      }
      n.feeBalance = pr.feeBalance !== undefined && pr.feeBalance !== '' && pr.feeBalance !== null ? Number(pr.feeBalance) : (pr.action === 'move' ? null : c.feeBalance);
      n.feeDeposit = pr.feeDeposit !== undefined && pr.feeDeposit !== '' && pr.feeDeposit !== null ? Number(pr.feeDeposit) : (pr.action === 'move' ? null : c.feeDeposit);
      return n;
    });
    for (const a of S.added) {
      const g = a.target ? S.gov[a.target] : null;
      const bal = Number(a.amount) || 0;
      out.push({
        uid: a.id, scenario: 'proposed', action: 'new', member: a.member || null,
        type: a.type || (g ? MP.gov.typeFromClassification(g.dataset, g.classification) : null),
        producer: g ? brandOf(g.controllingCorp || g.managingCorp) : null, producerFull: g ? g.managingCorp : null,
        account: 'חדש', plan: g ? g.name : '', balance: bal, feeBalance: a.feeBalance === '' ? null : Number(a.feeBalance),
        feeDeposit: a.feeDeposit === '' ? null : Number(a.feeDeposit), monthlyDeposit: a.monthlyDeposit === '' ? null : Number(a.monthlyDeposit),
        payout: a.payout ? { kind: a.payout, capital: a.payout === 'capital' ? bal : 0, annuity: a.payout === 'annuity' ? bal : 0, src: 'user' } : null,
        tracks: g ? [{ name: g.name, code: String(g.fundId), balance: bal, gov: g }] : [], missingTarget: !g, note: a.note || ''
      });
    }
    return out;
  }

  // ---------- סיכום ----------
  function aggregate(positions, memberFilter) {
    const ps = positions.filter((x) => !memberFilter || x.member === memberFilter);
    const known = ps.filter((x) => Number.isFinite(x.balance));
    const total = known.reduce((s, x) => s + x.balance, 0);
    const missingBalance = ps.length - known.length;

    const group = (keyFn) => {
      const m = new Map();
      for (const x of known) { const k = keyFn(x) || 'לא ידוע'; m.set(k, (m.get(k) || 0) + x.balance); }
      return [...m.entries()].map(([k, v]) => ({ key: k, value: v, share: total ? v / total : 0 })).sort((a, b) => b.value - a.value);
    };

    let capital = 0, annuity = 0, unknownPayout = 0;
    for (const x of known) {
      if (!x.payout) unknownPayout += x.balance;
      else if (x.payout.incomplete) { capital += x.payout.capital || 0; annuity += x.payout.annuity || 0; unknownPayout += x.balance - (x.payout.capital || 0) - (x.payout.annuity || 0); }
      else { capital += x.payout.capital || 0; annuity += x.payout.annuity || 0; }
    }

    // חשיפות משוקללות: רק על מסלולים עם צבירה ונתון רשמי. כיסוי מדווח במפורש.
    const expo = {};
    for (const k of ['stockPct', 'foreignPct', 'fxPct', 'avg3', 'avg5']) {
      let w = 0, sum = 0;
      for (const x of known) for (const t of x.tracks) {
        if (t.gov && Number.isFinite(t.balance) && t.gov[k] !== null && t.gov[k] !== undefined) { w += t.balance; sum += t.balance * t.gov[k]; }
      }
      expo[k] = { value: w ? sum / w : null, coverage: total ? w / total : 0, base: w };
    }

    // דמי ניהול
    let feeW = 0, feeSum = 0, cost = 0, costCovered = 0;
    for (const x of known) {
      if (x.feeBalance !== null && x.feeBalance !== undefined) { feeW += x.balance; feeSum += x.balance * x.feeBalance; cost += x.balance * x.feeBalance / 100; costCovered += x.balance; }
    }
    let depCost = 0, depMissing = 0;
    for (const x of ps) {
      if (x.monthlyDeposit && x.feeDeposit !== null && x.feeDeposit !== undefined) depCost += x.monthlyDeposit * 12 * x.feeDeposit / 100;
      else if (x.monthlyDeposit === null || x.monthlyDeposit === undefined || x.feeDeposit === null || x.feeDeposit === undefined) depMissing++;
    }

    let pension = 0, pensionN = 0;
    for (const x of ps) if (x.monthlyPension) { pension += x.monthlyPension; pensionN++; }
    return {
      count: ps.length, total, missingBalance, monthlyPension: pensionN ? pension : null,
      byType: group((x) => typeLabel(x.type)),
      byProducer: group((x) => x.producer),
      byMember: group((x) => memberLabel(x.member)),
      capital, annuity, unknownPayout,
      expo,
      avgFeeBalance: feeW ? feeSum / feeW : null, feeCoverage: total ? feeW / total : 0,
      annualBalanceFeeCost: cost, costCoverage: total ? costCovered / total : 0,
      annualDepositFeeCost: depCost, depositFeeMissing: depMissing
    };
  }

  // ---------- שאלות פתוחות ----------
  function questions() {
    const q = [];
    for (const p of S.products) {
      const tag = `${memberLabel(memberOf(p))} · ${val(eff(p, 'producerName')) || 'גוף לא ידוע'} · ${val(p.accountNumber) || 'ללא מספר'}`;
      const push = (o) => q.push(Object.assign({ uid: p.uid, tag }, o));
      for (const is of p.issues) {
        if (is.field && S.overrides[p.uid] && S.overrides[p.uid][is.field]) continue;
        if (is.level === 'ask') continue; // מטופל בשאלות הדינמיות למטה
        push({ kind: 'note', level: is.level, msg: is.msg });
      }
      if (!memberOf(p)) push({ kind: 'member', level: 'ask', msg: 'לא נמצאה תעודת זהות בקובץ. לאיזה בן משפחה שייך המוצר?' });
      if (val(eff(p, 'balance')) === null) push({ kind: 'number', field: 'balance', level: 'ask', msg: 'סך הצבירה לא נמצא בקובץ. נא להזין (₪).' });
      if (!productType(p)) push({ kind: 'type', level: 'ask', msg: `סוג המוצר לא זוהה${p.typeCode ? ` (קוד SUG-MUTZAR=${p.typeCode.v})` : ''}. מה סוג המוצר?` });
      const po = payout(p);
      if (po && po.unknownCodes) {
        const ev = [];
        if (p.projection && p.projection.monthlyPension === 0) ev.push('קצבה צפויה בקובץ: 0');
        if (p.projection && p.projection.monthlyPension > 0) ev.push('קצבה צפויה בקובץ: ₪' + Math.round(p.projection.monthlyPension).toLocaleString('he-IL'));
        po.unknownCodes.forEach((c) => push({ kind: 'itraCode', code: c, level: 'ask', msg: `יתרה בסך ₪${Math.round(p.balanceByKind[c]).toLocaleString('he-IL')} מסומנת בקובץ בקוד סוג יתרה ${c} (KOD-SUG-ITRA), שמשמעותו לא אומתה. האם זו יתרה הונית או קצבתית?${ev.length ? ' (' + ev.join(' · ') + ')' : ''}` }));
      } else if (!po || po.incomplete) push({ kind: 'payout', level: 'ask', msg: 'האם הכספים במוצר הוניים, קצבתיים או משולבים?' });
      if (val(eff(p, 'feeBalance')) === null) push({ kind: 'number', field: 'feeBalance', level: 'ask', msg: 'דמי ניהול מצבירה (%) לא נמצאו בקובץ.' });
      if (val(eff(p, 'feeDeposit')) === null) push({ kind: 'number', field: 'feeDeposit', level: 'ask', msg: 'דמי ניהול מהפקדה (%) לא נמצאו בקובץ.' });
      if (val(eff(p, 'monthlyDeposit')) === null) push({ kind: 'number', field: 'monthlyDeposit', level: 'optional', msg: 'הפקדה חודשית (₪) לא נמצאה בקובץ. נדרש רק לחישוב עלות דמי ניהול מהפקדה (0 אם אין הפקדות).' });
      const tm = S.trackMatch[p.uid] || [];
      p.tracks.forEach((t, i) => {
        const m = tm[i];
        const tn = `${(t.name && t.name.v) || 'מסלול'} (${t.fundId ? 'מסלול ' + t.fundId.v : 'ללא קוד'})`;
        if (!m) return;
        if (m.status === 'confirm' && !m.confirmed) push({ kind: 'confirmTrack', idx: i, level: 'ask', msg: `נא לאשר התאמה: בקובץ "${tn}" ↔ במקור הרשמי "${S.gov[m.chosen].name}" (${S.gov[m.chosen].datasetLabel}).` });
        else if (m.status === 'ambiguous') push({ kind: 'chooseTrack', idx: i, level: 'ask', msg: `${tn}: נמצא ביותר ממאגר אחד. באיזה מדובר?`, options: m.candidates });
        else if (m.status === 'none' || m.status === 'error') push({ kind: 'linkTrack', idx: i, level: 'ask', msg: `${tn}: ${m.reason}. אפשר לקשר ידנית בחיפוש.` });
        if (p.tracks.length > 1 && !(t.balance && Number.isFinite(t.balance.v)) && !(S.overrides[p.uid] && S.overrides[p.uid]['trackBalance' + i])) {
          push({ kind: 'number', field: 'trackBalance' + i, level: 'ask', msg: `${tn}: לא נמצאה צבירה למסלול (נדרש לשקלול החשיפות).` });
        }
      });
      if (!p.tracks.length && !(S.overrides[p.uid] && S.overrides[p.uid].manualTrack)) push({ kind: 'linkProduct', level: 'ask', msg: 'לא נמצא מסלול השקעה בקובץ. נא לקשר מסלול מהמקור הרשמי.' });
    }
    // הצעה
    for (const x of proposedPositions()) {
      if (x.action === 'keep') continue;
      const tag = x.action === 'new' ? 'מוצר חדש בהצעה' : `הצעה · ${x.producerFull || ''} · ${x.account || ''}`;
      if (x.missingTarget) q.push({ uid: x.uid, tag, kind: 'proposal', level: 'ask', msg: 'בהצעה לא נבחר מסלול יעד.' });
      if (x.feeBalance === null || x.feeBalance === undefined) q.push({ uid: x.uid, tag, kind: 'proposal', level: 'ask', msg: 'בהצעה חסרים דמי ניהול מצבירה.' });
      if (x.feeDeposit === null || x.feeDeposit === undefined) q.push({ uid: x.uid, tag, kind: 'proposal', level: 'ask', msg: 'בהצעה חסרים דמי ניהול מהפקדה.' });
    }
    return q;
  }

  // ---------- שמירה / טעינה ----------
  function serialize() {
    const products = S.products.map((p) => { const c = Object.assign({}, p); return c; });
    return JSON.stringify({
      app: 'meeting-prep', version: 1, savedAt: new Date().toISOString(),
      caseName: S.caseName, createdAt: S.createdAt, files: S.files, products, members: S.members,
      overrides: S.overrides, trackMatch: S.trackMatch, gov: S.gov, proposal: S.proposal, added: S.added
    }, null, 1);
  }
  function load(json) {
    const o = JSON.parse(json);
    if (o.app !== 'meeting-prep') throw new Error('הקובץ אינו תיק של המערכת');
    for (const k of ['caseName', 'createdAt', 'files', 'products', 'members', 'overrides', 'trackMatch', 'gov', 'proposal', 'added']) S[k] = o[k] || (Array.isArray(S[k]) ? [] : (typeof S[k] === 'object' ? {} : ''));
    S.docs = {};
  }
  function reset() {
    Object.assign(S, { caseName: '', createdAt: new Date().toISOString(), files: [], docs: {}, products: [], members: {}, overrides: {}, trackMatch: {}, gov: {}, proposal: {}, added: [] });
  }

  MP.model = {
    addParseResults, matchTracks, eff, val, setOverride, memberOf, memberLabel, maskId, effTracks,
    productType, typeLabel, payout, currentPositions, proposedPositions, aggregate, questions,
    serialize, load, reset, setTypeCode, typeCodeMap, setItraCode, itraKind, govKey, brandOf
  };
})();
