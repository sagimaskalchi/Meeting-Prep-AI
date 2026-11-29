/*
 * נתונים רשמיים של רשות שוק ההון: גמל-נט, פנסיה-נט, ביטוח-נט
 * (דרך ה-API של פורטל הנתונים הממשלתי data.gov.il).
 *
 * פרטיות: לשרת נשלחים רק מספרי מסלולים / טקסט חיפוש של שם קופה. אף פעם לא פרטי לקוח.
 * חשיפות (מניות / חו"ל / מט"ח) מתפרסמות במקור במיליוני ₪, ולכן מחושבות כאחוז מסך הנכסים.
 */
(function () {
  const G = () => MP.config.gov;
  const memo = new Map();
  const latestPeriod = {};

  function cacheGet(key) {
    try {
      const raw = localStorage.getItem('mp.gov.' + key);
      if (!raw) return undefined;
      const o = JSON.parse(raw);
      if (Date.now() - o.t > G().cacheHours * 3600e3) return undefined;
      return o.d;
    } catch (e) { return undefined; }
  }
  function cacheSet(key, d) {
    try { localStorage.setItem('mp.gov.' + key, JSON.stringify({ t: Date.now(), d })); } catch (e) { /* ignore */ }
  }

  async function call(params) {
    const url = new URL(G().apiBase);
    for (const [k, v] of Object.entries(params)) url.searchParams.set(k, typeof v === 'string' ? v : JSON.stringify(v));
    const res = await fetch(url.toString());
    if (!res.ok) throw new Error(`שגיאה בפנייה למאגר הרשמי (${res.status})`);
    const j = await res.json();
    if (!j.success) throw new Error('המאגר הרשמי החזיר שגיאה');
    return j.result;
  }

  function pct(part, total) {
    if (part === null || part === undefined || !total) return null;
    return (part / total) * 100;
  }

  function normalize(dsKey, r) {
    const ds = G().datasets[dsKey];
    return {
      dataset: dsKey,
      datasetLabel: ds.label,
      fundId: r.FUND_ID,
      name: r.FUND_NAME,
      classification: r.FUND_CLASSIFICATION || null,
      managingCorp: r.MANAGING_CORPORATION || r.PARENT_COMPANY_NAME || null,
      controllingCorp: r.CONTROLLING_CORPORATION || null,
      period: r.REPORT_PERIOD,
      periodLabel: r.REPORT_PERIOD ? `${String(r.REPORT_PERIOD).slice(4, 6)}/${String(r.REPORT_PERIOD).slice(0, 4)}` : null,
      totalAssetsM: r.TOTAL_ASSETS,
      avgFeeBalance: r.AVG_ANNUAL_MANAGEMENT_FEE,
      avgFeeDeposit: r.AVG_DEPOSIT_FEE,
      ytd: r.YEAR_TO_DATE_YIELD,
      y3: r.YIELD_TRAILING_3_YRS,
      y5: r.YIELD_TRAILING_5_YRS,
      avg3: r.AVG_ANNUAL_YIELD_TRAILING_3YRS,
      avg5: r.AVG_ANNUAL_YIELD_TRAILING_5YRS,
      sd: r.STANDARD_DEVIATION,
      sharpe: r.SHARPE_RATIO,
      stockPct: pct(r.STOCK_MARKET_EXPOSURE, r.TOTAL_ASSETS),
      foreignPct: pct(r.FOREIGN_EXPOSURE, r.TOTAL_ASSETS),
      fxPct: pct(r.FOREIGN_CURRENCY_EXPOSURE, r.TOTAL_ASSETS),
      liquidPct: r.LIQUID_ASSETS_PERCENT,
      fetchedAt: new Date().toISOString(),
      sourceUrl: ds.url
    };
  }

  async function getLatestPeriod(dsKey) {
    if (latestPeriod[dsKey]) return latestPeriod[dsKey];
    const c = cacheGet('period.' + dsKey);
    if (c) return (latestPeriod[dsKey] = c);
    const r = await call({ resource_id: G().datasets[dsKey].id, sort: 'REPORT_PERIOD desc', limit: '1', fields: 'REPORT_PERIOD' });
    const p = r.records[0] && r.records[0].REPORT_PERIOD;
    cacheSet('period.' + dsKey, p);
    return (latestPeriod[dsKey] = p);
  }

  // הנתון העדכני ביותר למסלול במאגר מסוים
  async function fetchFund(dsKey, fundId) {
    const id = Number(fundId);
    if (!Number.isInteger(id)) return null;
    const key = `fund.${dsKey}.${id}`;
    if (memo.has(key)) return memo.get(key);
    const c = cacheGet(key);
    if (c !== undefined) { memo.set(key, c); return c; }
    const r = await call({ resource_id: G().datasets[dsKey].id, filters: { FUND_ID: id }, sort: 'REPORT_PERIOD desc', limit: '1' });
    const out = r.records[0] ? normalize(dsKey, r.records[0]) : null;
    memo.set(key, out); cacheSet(key, out);
    return out;
  }

  // חיפוש מסלול לפי מספר בכל המאגרים (או במאגר המועדף בלבד)
  async function lookup(fundId, datasets) {
    const keys = datasets && datasets.length ? datasets : Object.keys(G().datasets);
    const found = [];
    for (const k of keys) {
      const f = await fetchFund(k, fundId);
      if (f) found.push(f);
    }
    return found;
  }

  // חיפוש טקסט חופשי (שם קופה / גוף) בתקופת הדיווח האחרונה
  async function search(text, datasets) {
    const keys = datasets && datasets.length ? datasets : Object.keys(G().datasets);
    const all = [];
    for (const k of keys) {
      const period = await getLatestPeriod(k);
      const asNum = Number(text);
      const params = { resource_id: G().datasets[k].id, filters: { REPORT_PERIOD: period }, limit: '40' };
      if (Number.isInteger(asNum) && asNum > 0) params.filters.FUND_ID = asNum; else params.q = text;
      const r = await call(params);
      for (const rec of r.records) all.push(normalize(k, rec));
    }
    return all;
  }

  // דמיון שמות - לזיהוי התאמה מפוקפקת בין שם מסלול בקובץ לשם במאגר הרשמי
  function nameSimilarity(a, b) {
    if (!a || !b) return null;
    const norm = (s) => s.replace(/["'׳״\-\(\)\.,]/g, ' ').replace(/\s+/g, ' ').trim()
      .split(' ').filter((w) => w.length > 1 && !['בעמ', 'בע', 'מ', 'קרן', 'קופת', 'גמל', 'מסלול', 'של', 'ו'].includes(w));
    const A = new Set(norm(a)), B = new Set(norm(b));
    if (!A.size || !B.size) return null;
    let inter = 0; A.forEach((w) => { if (B.has(w)) inter++; });
    return inter / Math.min(A.size, B.size);
  }

  function typeFromClassification(dsKey, classification) {
    if (dsKey === 'pensia') return 'pension';
    if (dsKey === 'bituach') return null; // ביטוח מנהלים / פוליסת חיסכון - לא ניתן להכריע מהסיווג בלבד
    for (const rule of MP.config.govClassificationToType) if (rule.match.test(classification || '')) return rule.type;
    return null;
  }

  MP.gov = { fetchFund, lookup, search, getLatestPeriod, nameSimilarity, typeFromClassification, normalize };
})();
