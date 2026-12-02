/* ממשק המשתמש: קליטה, השלמות, תמונת מצב, הצעה, השוואה, מקורות. */
(function () {
  const S = MP.state, M = MP.model, Ch = MP.charts;
  const { esc, ils, pct } = Ch;
  const $ = (s, r = document) => r.querySelector(s);
  const scope = { current: '', compare: '' };

  // ---------- כלים ----------
  const SRC_LABEL = { file: 'קובץ', gov: 'רשמי', user: 'ידני', calc: 'חישוב', rule: 'כלל' };
  function badge(src, path) {
    if (!src) return '';
    return `<span class="src ${src}" data-tip="${esc((SRC_LABEL[src] || src) + (path ? ' · ' + path : ''))}">${SRC_LABEL[src] || src}</span>`;
  }
  function fv(fieldObj, fmt) {
    if (!fieldObj || fieldObj.v === null || fieldObj.v === undefined) return '<span class="missing" data-tip="חסר - ראה שאלות להשלמה">חסר</span>';
    return `<span class="num">${fmt ? fmt(fieldObj.v) : esc(fieldObj.v)}</span>${badge(fieldObj.src, fieldObj.path)}`;
  }
  const fee = (n) => (n === null || n === undefined ? '—' : Number(n).toFixed(2) + '%');
  function toast(msg) { const t = $('#toast'); t.textContent = msg; t.style.opacity = 1; clearTimeout(t._h); t._h = setTimeout(() => (t.style.opacity = 0), 3200); }
  function download(name, blob) { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000); }
  const today = () => new Date().toLocaleDateString('he-IL');
  const payoutLabel = (k) => ({ capital: 'הוני', annuity: 'קצבתי', mixed: 'משולב' }[k] || 'לא ידוע');

  // ---------- טאבים ----------
  document.querySelectorAll('.tabs button').forEach((b) => b.addEventListener('click', () => showTab(b.dataset.tab)));
  function showTab(name) {
    document.querySelectorAll('.tabs button').forEach((x) => x.classList.toggle('active', x.dataset.tab === name));
    document.querySelectorAll('.tab').forEach((x) => x.classList.toggle('active', x.id === 'tab-' + name));
    renderAll();
  }

  // ---------- קליטת קבצים ----------
  const drop = $('#drop');
  $('#fileInput').addEventListener('change', (e) => handleFiles(e.target.files));
  ['dragenter', 'dragover'].forEach((ev) => drop.addEventListener(ev, (e) => { e.preventDefault(); drop.classList.add('over'); }));
  ['dragleave', 'drop'].forEach((ev) => drop.addEventListener(ev, (e) => { e.preventDefault(); drop.classList.remove('over'); }));
  drop.addEventListener('drop', (e) => handleFiles(e.dataTransfer.files));

  async function handleFiles(files) {
    if (!files || !files.length) return;
    try {
      const results = await MP.parser.parseFiles([...files]);
      M.addParseResults(results);
      renderAll();
      await linkGov();
    } catch (e) { console.error(e); toast('שגיאה בקריאת הקבצים: ' + e.message); }
    $('#fileInput').value = '';
  }

  async function linkGov() {
    const st = $('#govStatus');
    st.textContent = 'מקשר מסלולים לנתונים הרשמיים (גמל-נט / פנסיה-נט / ביטוח-נט)…';
    try {
      await M.matchTracks((i, n) => { st.textContent = `מקשר מסלולים לנתונים הרשמיים… ${i}/${n}`; });
      const n = Object.keys(S.gov).length;
      st.textContent = `✓ נטענו נתונים רשמיים ל-${n} מסלולים (data.gov.il · רשות שוק ההון).`;
    } catch (e) {
      st.textContent = '⚠ לא ניתן היה להתחבר למאגר הרשמי: ' + e.message + '. הנתונים מהקבצים זמינים; חשיפות ותשואות יוצגו כחסרות.';
    }
    renderAll();
  }

  // ---------- רינדור כללי ----------
  function renderAll() {
    $('#caseName').value = S.caseName || '';
    $('#welcome').classList.toggle('hidden', S.products.length > 0);
    renderFiles(); renderMembers(); renderQuestions();
    renderScopes();
    const active = document.querySelector('.tab.active').id;
    if (active === 'tab-current') $('#currentView').innerHTML = currentHtml(scope.current);
    if (active === 'tab-proposal') renderProposal();
    if (active === 'tab-compare') $('#compareView').innerHTML = compareHtml(scope.compare);
    if (active === 'tab-sources') renderSources();
  }

  function renderFiles() {
    $('#fileList').innerHTML = S.files.map((f) => {
      const bad = f.issues.filter((i) => i.level === 'error');
      return `<div class="file-row"><span>${bad.length ? '⚠' : '✓'} ${esc(f.fileName)}</span>
        <span class="muted">${f.productCount} מוצרים${f.header && f.header.fileDate ? ' · נכון ל-' + esc(f.header.fileDate) : ''}</span></div>
        ${bad.map((b) => `<div class="q error"><span class="ico">!</span><div>${esc(b.msg)}</div><div class="ctl">${S.docs[f.fileName] ? `<button class="btn small" data-act="structure" data-file="${esc(f.fileName)}">ייצוא מבנה בלבד</button>` : ''}</div></div>`).join('')}`;
    }).join('');
  }

  const RELATIONS = ['לקוח', 'בן/בת זוג', 'ילד/ה', 'הורה', 'אחר'];
  function renderMembers() {
    const ids = Object.keys(S.members);
    if (!ids.length) { $('#members').innerHTML = '<div class="muted small">טרם נטענו קבצים.</div>'; return; }
    $('#members').innerHTML = ids.map((id) => {
      const m = S.members[id];
      const n = S.products.filter((p) => M.memberOf(p) === id).length;
      return `<div class="member-row">
        <input value="${esc(m.name || '')}" placeholder="שם לתצוגה" data-act="memberName" data-id="${esc(id)}">
        <select data-act="memberRel" data-id="${esc(id)}">${['', ...RELATIONS].map((r) => `<option ${r === m.relation ? 'selected' : ''} value="${r}">${r || 'תפקיד…'}</option>`).join('')}</select>
        <span class="muted small">ת"ז ${esc(M.maskId(id))} · ${n} מוצרים</span></div>`;
    }).join('') + `<button class="btn small" data-act="addMember">+ בן משפחה ידני</button>`;
  }

  // ---------- שאלות ----------
  function renderQuestions() {
    const all = M.questions();
    const showNotes = $('#showNotes').checked;
    const asks = all.filter((q) => q.level === 'ask').length;
    $('#qCount').textContent = asks || '';
    const list = all.filter((q) => showNotes || q.kind !== 'note');
    if (!S.products.length) { $('#questions').innerHTML = '<div class="muted small">טרם נטענו קבצים.</div>'; return; }
    if (!list.length) { $('#questions').innerHTML = '<div class="empty-ok">✓ אין שאלות פתוחות - כל הנתונים מבוססים על מקור</div>'; return; }
    const ico = { ask: '?', warn: '!', error: '!', optional: '·', info: 'i' };
    $('#questions').innerHTML = list.map((q, i) => `<div class="q ${q.level === 'ask' ? '' : q.level}">
      <span class="ico">${ico[q.level] || '?'}</span>
      <div><div class="tag">${esc(q.tag)}</div>${esc(q.msg)}</div>
      <div class="ctl">${questionCtl(q, i)}</div></div>`).join('');
  }

  function questionCtl(q, i) {
    const d = `data-uid="${esc(q.uid)}" data-i="${i}"`;
    switch (q.kind) {
      case 'number': return `<input type="number" step="any" id="qn${i}"> <button class="btn small primary" data-act="setNum" data-field="${q.field}" ${d}>שמור</button>`;
      case 'type': return `<select id="qt${i}">${Object.entries(MP.config.productTypes).map(([k, v]) => `<option value="${k}">${v.label}</option>`).join('')}</select>
        ${S.products.find((p) => p.uid === q.uid).typeCode ? `<label class="small"><input type="checkbox" id="qr${i}"> לזכור לכל מוצר עם קוד ${esc(S.products.find((p) => p.uid === q.uid).typeCode.v)}</label>` : ''}
        <button class="btn small primary" data-act="setType" ${d}>שמור</button>`;
      case 'payout': return `<select id="qp${i}" data-act="payoutSel" data-i="${i}"><option value="capital">הוני</option><option value="annuity">קצבתי</option><option value="mixed">משולב</option></select>
        <input type="number" step="any" id="qc${i}" placeholder="סכום הוני ₪" style="display:none">
        <button class="btn small primary" data-act="setPayout" ${d}>שמור</button>`;
      case 'itraCode': return `<select id="qk${i}"><option value="capital">הוני</option><option value="annuity">קצבתי</option></select>
        <button class="btn small primary" data-act="setItra" data-code="${esc(q.code)}" ${d}>שמור לקוד ${esc(q.code)}</button>`;
      case 'member': return `<select id="qm${i}">${Object.keys(S.members).map((id) => `<option value="${esc(id)}">${esc(M.memberLabel(id))}</option>`).join('')}</select>
        <button class="btn small primary" data-act="setMember" ${d}>שייך</button>`;
      case 'confirmTrack': return `<button class="btn small primary" data-act="confirmTrack" data-idx="${q.idx}" ${d}>מאשר</button><button class="btn small" data-act="linkTrack" data-idx="${q.idx}" ${d}>לא נכון - חיפוש</button>`;
      case 'chooseTrack': return q.options.map((k) => `<button class="btn small" data-act="chooseTrack" data-key="${esc(k)}" data-idx="${q.idx}" ${d}>${esc(S.gov[k].datasetLabel)}: ${esc(S.gov[k].name)}</button>`).join('');
      case 'linkTrack': return `<button class="btn small primary" data-act="linkTrack" data-idx="${q.idx}" ${d}>חיפוש וקישור</button>`;
      case 'linkProduct': return `<button class="btn small primary" data-act="linkProduct" ${d}>חיפוש וקישור</button>`;
      case 'proposal': return `<button class="btn small" data-act="goProposal">להצעה</button>`;
      default: return '';
    }
  }

  // ---------- טווח תצוגה (משפחה / בן משפחה) ----------
  function renderScopes() {
    document.querySelectorAll('[data-scope-for]').forEach((el) => {
      const k = el.dataset.scopeFor;
      const ids = Object.keys(S.members);
      const opts = [['', ids.length > 1 ? 'כל המשפחה' : 'כל התיק'], ...ids.map((id) => [id, M.memberLabel(id)])];
      el.innerHTML = opts.map(([id, l]) => `<button class="chip ${scope[k] === id ? 'active' : ''}" data-act="scope" data-for="${k}" data-id="${esc(id)}">${esc(l)}</button>`).join('');
    });
  }

  // ---------- תמונת מצב ----------
  function kpi(label, value, sub) { return `<div class="card kpi"><div class="label">${label}</div><div class="value num">${value}</div>${sub ? `<div class="sub">${sub}</div>` : ''}</div>`; }

  function currentHtml(member) {
    if (!S.products.length) return '<div class="card muted">טרם נטענו קבצים. התחילו בלשונית "קבצים והשלמות".</div>';
    const pos = M.currentPositions();
    const a = M.aggregate(pos, member);
    Ch.registerEntities([...a.byProducer.map((x) => x.key), ...M.aggregate(M.proposedPositions(), member).byProducer.map((x) => x.key)]);
    const asks = M.questions().filter((q) => q.level === 'ask').length;
    const prods = pos.filter((x) => !member || x.member === member);
    return `
      ${asks ? `<div class="q warn"><span class="ico">!</span><div>יש ${asks} שאלות פתוחות. סכומים וחשיפות יוצגו חלקית עד להשלמה.</div><div class="ctl"><button class="btn small no-print" data-act="goIntake">להשלמה</button></div></div>` : ''}
      <div class="grid kpis">
        ${kpi('סך הצבירה', ils(a.total), a.missingBalance ? `<span class="missing">${a.missingBalance} מוצרים ללא צבירה</span>` : `${a.count} מוצרים`)}
        ${kpi('הוני', ils(a.capital), a.total ? pct(a.capital / a.total * 100, 0) + ' מהצבירה' : '')}
        ${kpi('קצבתי', ils(a.annuity), a.total ? pct(a.annuity / a.total * 100, 0) + ' מהצבירה' : '')}
        ${a.unknownPayout ? kpi('לא מסווג הוני/קצבתי', ils(a.unknownPayout), '<span class="missing">דורש השלמה</span>') : ''}
        ${a.monthlyPension !== null ? kpi('קצבה חודשית צפויה בפרישה', ils(a.monthlyPension), 'תחזית היצרנים מקובצי המסלקה' + projNote(prods)) : ''}
        ${kpi('דמי ניהול ממוצעים מצבירה', fee(a.avgFeeBalance), a.feeCoverage < 0.995 ? `על ${pct(a.feeCoverage * 100, 0)} מהצבירה` : 'משוקלל לפי צבירה')}
        ${kpi('עלות דמי ניהול שנתית', ils(a.annualBalanceFeeCost + a.annualDepositFeeCost), `מצבירה ${ils(a.annualBalanceFeeCost)} · מהפקדות ${ils(a.annualDepositFeeCost)}${a.depositFeeMissing ? ' (חלקי)' : ''}`)}
      </div>
      <div class="grid two">
        <div class="card"><h3>פילוח לפי סוג מוצר</h3>${Ch.barList(a.byType, { colorFn: (k) => Ch.TYPE_COLOR[k] || 'var(--neutral)' })}</div>
        <div class="card"><h3>פיזור בין גופים מנהלים</h3>${Ch.barList(Ch.foldOther(a.byProducer), { colorFn: Ch.colorForEntity })}</div>
        <div class="card"><h3>הוני מול קצבתי</h3>${Ch.stackBar([
          { label: 'הוני', value: a.capital, color: 'var(--s1)' },
          { label: 'קצבתי', value: a.annuity, color: 'var(--s2)' },
          { label: 'לא מסווג', value: a.unknownPayout, color: 'var(--neutral)' }])}</div>
        <div class="card"><h3>חשיפות התיק</h3>
          ${Ch.meter('חשיפה למניות', a.expo.stockPct)}${Ch.meter('חשיפה לחו"ל', a.expo.foreignPct)}${Ch.meter('חשיפה למט"ח', a.expo.fxPct)}
          <div class="disclaimer">ממוצע משוקלל לפי צבירה, מנתוני המסלולים בגמל-נט / פנסיה-נט / ביטוח-נט (חשיפה כאחוז מנכסי המסלול).</div></div>
        ${!member && Object.keys(S.members).length > 1 ? `<div class="card"><h3>לפי בן משפחה</h3>${Ch.barList(a.byMember, { colorFn: () => 'var(--s3)' })}</div>` : ''}
      </div>
      <div class="card"><h3>פירוט המוצרים</h3>${productsTable(prods)}
        <div class="disclaimer">תוויות מקור: <span class="src file">קובץ</span> מקובץ המסלקה · <span class="src gov">רשמי</span> רשות שוק ההון · <span class="src user">ידני</span> הוזן על ידך · <span class="src calc">חישוב</span> מנתוני הקובץ · <span class="src rule">כלל</span> לפי סוג המוצר. תשואות עבר אינן מבטיחות תשואות בעתיד.</div></div>`;
  }

  function projNote(prods) {
    const rs = [...new Set(prods.map((x) => x.projection && x.projection.assumedReturn).filter((v) => v !== null && v !== undefined))];
    const ages = [...new Set(prods.map((x) => x.projection && x.projection.age).filter(Boolean))];
    const ageTxt = ages.length === 1 ? ` · גיל ${ages[0]}` : (ages.length > 1 ? ` · גיל פרישה שונה בין היצרנים (${Math.min(...ages)}–${Math.max(...ages)})` : '');
    return ageTxt + (rs.length === 1 ? ` · תשואה מונחת ${rs[0]}%` : (rs.length > 1 ? ' · הנחות תשואה שונות' : ''));
  }

  function productsTable(prods) {
    const rows = prods.map((x) => {
      const p = S.products.find((q) => q.uid === x.uid);
      const t = M.productType(p);
      const po = x.payout;
      const govMain = x.tracks.length === 1 ? x.tracks[0].gov : null;
      const g = (k, f) => (govMain && govMain[k] !== null && govMain[k] !== undefined ? `<span class="num">${f(govMain[k])}</span>` : (x.tracks.length > 1 ? '<span class="muted">לפי מסלול</span>' : '<span class="missing">חסר</span>'));
      const main = `<tr>
        <td>${esc(M.memberLabel(x.member))}</td>
        <td>${t ? esc(M.typeLabel(t.v)) + badge(t.src, t.path) : '<span class="missing">חסר</span>'}</td>
        <td>${fv(M.eff(p, 'producerName'))}</td>
        <td>${fv(p.accountNumber)}${x.status ? `<div class="muted small">${esc(x.status)}</div>` : ''}</td>
        <td>${x.tracks.length === 1 ? esc(x.tracks[0].name || '') + (x.tracks[0].gov ? badge('gov', `${x.tracks[0].gov.datasetLabel} · מסלול ${x.tracks[0].gov.fundId}`) : '') : (x.tracks.length ? `${x.tracks.length} מסלולים` : '<span class="missing">חסר</span>')}</td>
        <td class="n">${fv(M.eff(p, 'balance'), ils)}</td>
        <td class="n">${fv(M.eff(p, 'feeBalance'), fee)}</td>
        <td class="n">${fv(M.eff(p, 'feeDeposit'), fee)}</td>
        <td>${po ? payoutLabel(po.kind) + badge(po.src, po.path) : '<span class="missing">חסר</span>'}</td>
        <td class="n">${g('stockPct', pct)}</td><td class="n">${g('foreignPct', pct)}</td><td class="n">${g('fxPct', pct)}</td>
        <td class="n">${g('avg5', pct)}</td>
        <td class="n">${govMain ? esc(govMain.periodLabel) : ''}</td></tr>`;
      const subs = x.tracks.length > 1 ? x.tracks.map((tr) => `<tr class="sub"><td></td><td colspan="3">↳ מסלול ${esc(tr.code || '')}</td>
        <td>${esc(tr.name || '')}${tr.gov ? badge('gov', tr.gov.datasetLabel) : ' <span class="missing">ללא נתון רשמי</span>'}</td>
        <td class="n">${ils(tr.balance)}</td><td></td><td></td><td></td>
        <td class="n">${tr.gov ? pct(tr.gov.stockPct) : '—'}</td><td class="n">${tr.gov ? pct(tr.gov.foreignPct) : '—'}</td><td class="n">${tr.gov ? pct(tr.gov.fxPct) : '—'}</td>
        <td class="n">${tr.gov ? pct(tr.gov.avg5) : '—'}</td><td class="n">${tr.gov ? esc(tr.gov.periodLabel) : ''}</td></tr>`).join('') : '';
      return main + subs;
    }).join('');
    return `<div class="table-wrap"><table><thead><tr><th>בן משפחה</th><th>סוג</th><th>גוף מנהל</th><th>חשבון</th><th>מסלול</th><th class="n">צבירה</th><th class="n">ד"נ צבירה</th><th class="n">ד"נ הפקדה</th><th>הוני/קצבתי</th><th class="n">מניות</th><th class="n">חו"ל</th><th class="n">מט"ח</th><th class="n">תשואה שנתית 5ש׳</th><th class="n">נתון רשמי</th></tr></thead><tbody>${rows}</tbody></table></div>`;
  }

  // ---------- הצעה ----------
  function renderProposal() {
    if (!S.products.length) { $('#proposalList').innerHTML = '<div class="muted">טרם נטענו קבצים.</div>'; return; }
    const cur = M.currentPositions();
    const html = cur.map((x) => {
      const pr = S.proposal[x.uid] || { action: 'keep' };
      const g = pr.target ? S.gov[pr.target] : null;
      const curTrack = x.tracks.map((t) => t.name).filter(Boolean).join(' · ') || '—';
      return `<div class="prop">
        <div class="prop-head"><div><b>${esc(M.memberLabel(x.member))} · ${esc(M.typeLabel(x.type))} · ${esc(x.producerFull || '')}</b>
          <div class="muted small">חשבון ${esc(x.account || '')} · ${esc(curTrack)} · ${ils(x.balance)} · ד"נ צבירה ${fee(x.feeBalance)} · ד"נ הפקדה ${fee(x.feeDeposit)}</div></div>
          <select data-act="propAction" data-uid="${esc(x.uid)}">
            ${[['keep', 'ללא שינוי'], ['changeTrack', 'החלפת מסלול באותו גוף'], ['move', 'ניוד לגוף אחר']].map(([v, l]) => `<option value="${v}" ${pr.action === v ? 'selected' : ''}>${l}</option>`).join('')}
          </select></div>
        ${pr.action && pr.action !== 'keep' ? `<div class="prop-grid">
          <div><div class="small muted">מסלול יעד</div>${g ? `<div class="target">${esc(g.name)} <span class="muted">(${esc(g.datasetLabel)} · ${g.fundId} · ${esc(g.managingCorp || '')})</span></div>` : '<div class="target missing">לא נבחר</div>'}
            <button class="btn small" data-act="propTarget" data-uid="${esc(x.uid)}">${g ? 'החלפה' : 'בחירה מהמאגר הרשמי'}</button></div>
          <label>ד"נ מצבירה מוצע (%)<input type="number" step="0.01" value="${pr.feeBalance ?? ''}" data-act="propFee" data-k="feeBalance" data-uid="${esc(x.uid)}" placeholder="${pr.action === 'move' ? 'חובה' : 'ללא שינוי'}"></label>
          <label>ד"נ מהפקדה מוצע (%)<input type="number" step="0.01" value="${pr.feeDeposit ?? ''}" data-act="propFee" data-k="feeDeposit" data-uid="${esc(x.uid)}" placeholder="${pr.action === 'move' ? 'חובה' : 'ללא שינוי'}"></label>
          <label>הערה ללקוח<input value="${esc(pr.note || '')}" data-act="propNote" data-uid="${esc(x.uid)}"></label>
        </div>` : ''}</div>`;
    }).join('');
    const added = S.added.map((a) => {
      const g = a.target ? S.gov[a.target] : null;
      return `<div class="prop"><div class="prop-head"><b>מוצר חדש</b><button class="btn small ghost" data-act="addRemove" data-id="${a.id}">הסרה</button></div>
        <div class="prop-grid">
          <label>בן משפחה<select data-act="addField" data-k="member" data-id="${a.id}"><option value="">—</option>${Object.keys(S.members).map((id) => `<option value="${esc(id)}" ${a.member === id ? 'selected' : ''}>${esc(M.memberLabel(id))}</option>`).join('')}</select></label>
          <div><div class="small muted">מסלול</div>${g ? `<div class="target">${esc(g.name)} <span class="muted">(${esc(g.datasetLabel)} · ${g.fundId})</span></div>` : '<div class="target missing">לא נבחר</div>'}<button class="btn small" data-act="addTarget" data-id="${a.id}">בחירה מהמאגר הרשמי</button></div>
          <label>סוג<select data-act="addField" data-k="type" data-id="${a.id}"><option value="">לפי המסלול</option>${Object.entries(MP.config.productTypes).map(([k, v]) => `<option value="${k}" ${a.type === k ? 'selected' : ''}>${v.label}</option>`).join('')}</select></label>
          <label>הוני/קצבתי<select data-act="addField" data-k="payout" data-id="${a.id}"><option value="">—</option><option value="capital" ${a.payout === 'capital' ? 'selected' : ''}>הוני</option><option value="annuity" ${a.payout === 'annuity' ? 'selected' : ''}>קצבתי</option></select></label>
          <label>סכום הפקדה חד-פעמית (₪)<input type="number" value="${a.amount ?? ''}" data-act="addField" data-k="amount" data-id="${a.id}"></label>
          <label>הפקדה חודשית (₪)<input type="number" value="${a.monthlyDeposit ?? ''}" data-act="addField" data-k="monthlyDeposit" data-id="${a.id}"></label>
          <label>ד"נ מצבירה (%)<input type="number" step="0.01" value="${a.feeBalance ?? ''}" data-act="addField" data-k="feeBalance" data-id="${a.id}"></label>
          <label>ד"נ מהפקדה (%)<input type="number" step="0.01" value="${a.feeDeposit ?? ''}" data-act="addField" data-k="feeDeposit" data-id="${a.id}"></label>
          <label>הערה<input value="${esc(a.note || '')}" data-act="addField" data-k="note" data-id="${a.id}"></label>
        </div></div>`;
    }).join('');
    $('#proposalList').innerHTML = html + added;
  }

  // ---------- השוואה ----------
  function compareHtml(member) {
    if (!S.products.length) return '<div class="card muted">טרם נטענו קבצים.</div>';
    const cur = M.aggregate(M.currentPositions(), member);
    const pro = M.aggregate(M.proposedPositions(), member);
    Ch.registerEntities([...cur.byProducer.map((x) => x.key), ...pro.byProducer.map((x) => x.key)]);
    const costC = cur.annualBalanceFeeCost + cur.annualDepositFeeCost;
    const costP = pro.annualBalanceFeeCost + pro.annualDepositFeeCost;
    const saving = costC - costP;
    const changes = M.proposedPositions().filter((x) => x.action !== 'keep' && (!member || x.member === member));
    const curMap = new Map(M.currentPositions().map((x) => [x.uid, x]));
    const stackOf = (a) => Ch.stackBar(Ch.foldOther(a.byProducer).map((x) => ({ label: x.key, value: x.value, color: Ch.colorForEntity(x.key) })));
    const payStack = (a) => Ch.stackBar([{ label: 'הוני', value: a.capital, color: 'var(--s1)' }, { label: 'קצבתי', value: a.annuity, color: 'var(--s2)' }, { label: 'לא מסווג', value: a.unknownPayout, color: 'var(--neutral)' }]);
    const retTop = Math.max(5, ...['avg3', 'avg5'].flatMap((k) => [Math.abs(cur.expo[k].value || 0), Math.abs(pro.expo[k].value || 0)]));
    const incomplete = pro.costCoverage < 0.995 || cur.costCoverage < 0.995;
    return `
      ${!changes.length ? '<div class="q"><span class="ico">i</span><div>עדיין לא הוזנה הצעה. בלשונית "ההצעה שלי" מגדירים שינויים לכל מוצר.</div><div class="ctl"><button class="btn small no-print" data-act="goProposal">להצעה</button></div></div>' : ''}
      <div class="grid kpis">
        ${kpi('סך הצבירה', ils(pro.total), pro.total !== cur.total ? `קיים ${ils(cur.total)}` : 'ללא שינוי')}
        ${kpi('עלות דמי ניהול שנתית · קיים', ils(costC), '')}
        ${kpi('עלות דמי ניהול שנתית · מוצע', ils(costP), incomplete ? '<span class="missing">חלקי - חסרים דמי ניהול</span>' : '')}
        ${kpi('חיסכון שנתי בדמי ניהול', `<span class="${saving >= 0 ? 'delta-good' : 'delta-bad'}">${ils(saving)}</span>`, 'לפי הצבירה וההפקדות הנוכחיות, ללא הנחת תשואה')}
        ${kpi('דמי ניהול ממוצעים מצבירה · מוצע', fee(pro.avgFeeBalance), `קיים ${fee(cur.avgFeeBalance)}`)}
      </div>
      <div class="grid two">
        <div class="card"><h3>חשיפות: קיים מול מוצע</h3>
          ${Ch.meterPair('חשיפה למניות', cur.expo.stockPct, pro.expo.stockPct)}
          ${Ch.meterPair('חשיפה לחו"ל', cur.expo.foreignPct, pro.expo.foreignPct)}
          ${Ch.meterPair('חשיפה למט"ח', cur.expo.fxPct, pro.expo.fxPct)}
          <div class="legend"><span><i style="background:#8a929c"></i>קיים</span><span><i style="background:var(--s1)"></i>מוצע</span></div></div>
        <div class="card"><h3>תשואה שנתית ממוצעת בעבר (משוקללת)</h3>
          ${Ch.meterPair('3 שנים אחרונות', cur.expo.avg3, pro.expo.avg3, { top: retTop })}
          ${Ch.meterPair('5 שנים אחרונות', cur.expo.avg5, pro.expo.avg5, { top: retTop })}
          <div class="disclaimer">מקור: גמל-נט / פנסיה-נט / ביטוח-נט. תשואות עבר אינן מבטיחות תשואות בעתיד, ואינן מביאות בחשבון את דמי הניהול האישיים של הלקוח.</div></div>
        <div class="card"><h3>פיזור בין גופים · קיים</h3>${stackOf(cur)}</div>
        <div class="card"><h3>פיזור בין גופים · מוצע</h3>${stackOf(pro)}</div>
        <div class="card"><h3>הוני / קצבתי · קיים</h3>${payStack(cur)}</div>
        <div class="card"><h3>הוני / קצבתי · מוצע</h3>${payStack(pro)}</div>
      </div>
      <div class="card"><h3>השינויים המוצעים</h3>${changes.length ? `<div class="table-wrap"><table><thead><tr><th>בן משפחה</th><th>פעולה</th><th>קיים</th><th>מוצע</th><th class="n">צבירה</th><th class="n">ד"נ צבירה</th><th class="n">ד"נ הפקדה</th><th class="n">חשיפה למניות</th><th class="n">חיסכון שנתי</th><th>הערה</th></tr></thead><tbody>
        ${changes.map((x) => {
          const c = curMap.get(x.uid);
          const one = (pos) => { const a = M.aggregate([pos]); return a; };
          const ac = c ? one(c) : null, ap = one(x);
          const costCur = ac ? ac.annualBalanceFeeCost + ac.annualDepositFeeCost : 0;
          const costPro = ap.annualBalanceFeeCost + ap.annualDepositFeeCost;
          const act = { changeTrack: 'החלפת מסלול', move: 'ניוד', new: 'מוצר חדש' }[x.action];
          return `<tr><td>${esc(M.memberLabel(x.member))}</td><td>${act}</td>
            <td>${c ? esc(c.producer || '') + ' · ' + esc(c.tracks.map((t) => t.name).join(', ')) : '—'}</td>
            <td>${esc(x.producer || '')} · ${x.tracks.length ? esc(x.tracks[0].name) : '<span class="missing">לא נבחר</span>'}</td>
            <td class="n">${ils(x.balance)}</td>
            <td class="n">${c ? fee(c.feeBalance) + ' → ' : ''}${x.feeBalance === null ? '<span class="missing">חסר</span>' : fee(x.feeBalance)}</td>
            <td class="n">${c ? fee(c.feeDeposit) + ' → ' : ''}${x.feeDeposit === null ? '<span class="missing">חסר</span>' : fee(x.feeDeposit)}</td>
            <td class="n">${ac ? pct(ac.expo.stockPct.value) + ' → ' : ''}${pct(ap.expo.stockPct.value)}</td>
            <td class="n">${x.action === 'new' ? '—' : ils(costCur - costPro)}</td><td>${esc(x.note || '')}</td></tr>`;
        }).join('')}</tbody></table></div>` : '<div class="muted small">אין שינויים.</div>'}</div>`;
  }

  // ---------- מקורות ----------
  function renderSources() {
    const govRows = Object.values(S.gov).map((g) => `<tr><td>${esc(g.datasetLabel)}</td><td class="n">${g.fundId}</td><td>${esc(g.name)}</td><td>${esc(g.managingCorp || '')}</td><td>${esc(g.classification || '')}</td><td class="n">${esc(g.periodLabel)}</td>
      <td class="n">${pct(g.stockPct)}</td><td class="n">${pct(g.foreignPct)}</td><td class="n">${pct(g.fxPct)}</td><td class="n">${fee(g.avgFeeBalance)}</td><td class="n">${pct(g.avg5)}</td><td class="n">${g.sharpe ?? '—'}</td></tr>`).join('');
    const raw = S.products.map((p) => `<details class="card"><summary><b>${esc(M.memberLabel(M.memberOf(p)))}</b> · ${esc((M.eff(p, 'producerName') || {}).v || '')} · ${esc((p.accountNumber || {}).v || '')} <span class="muted small">(${esc(p.sourceFile)})</span></summary>
      <div class="table-wrap"><table><thead><tr><th>תגית</th><th>תחת</th><th>ערך</th></tr></thead><tbody>${(p.raw || []).map((r) => `<tr><td>${esc(r.tag)}</td><td class="muted">${esc(r.parent)}</td><td>${esc(r.v)}</td></tr>`).join('')}</tbody></table></div></details>`).join('');
    $('#sourcesView').innerHTML = `
      <div class="card"><h3>מקורות הנתונים</h3>
        <ul class="small">
          <li><b>קבצי המסלקה הפנסיונית</b> - צבירות, מסלולים, דמי ניהול אישיים, פרטי לקוח. נקראים במחשב בלבד.</li>
          <li><b>גמל-נט, פנסיה-נט, ביטוח-נט</b> של רשות שוק ההון (משרד האוצר), דרך פורטל הנתונים הממשלתי data.gov.il - חשיפות, תשואות, דמי ניהול ממוצעים. נשלחים רק מספרי מסלולים.</li>
          <li><b>הזנה ידנית</b> - כל ערך שהזנת מסומן "ידני".</li>
        </ul></div>
      <div class="card"><h3>קבצים שנטענו</h3><div class="table-wrap"><table><thead><tr><th>קובץ</th><th>קידוד</th><th>תאריך</th><th>מוצרים</th><th>הערות</th><th></th></tr></thead><tbody>
        ${S.files.map((f) => `<tr><td>${esc(f.fileName)}</td><td>${esc(f.encoding || '')}</td><td>${esc((f.header && f.header.fileDate) || '')}</td><td class="n">${f.productCount}</td><td>${f.issues.map((i) => esc(i.msg)).join('<br>')}</td>
          <td>${S.docs[f.fileName] ? `<button class="btn small" data-act="structure" data-file="${esc(f.fileName)}">ייצוא מבנה בלבד</button>` : ''}</td></tr>`).join('')}</tbody></table></div>
        <div class="disclaimer">"ייצוא מבנה בלבד" יוצר קובץ עם שמות השדות בלבד - כל ערך אישי (שם, ת"ז, סכומים, תאריכים) מוחלף ב-9/X/א. אפשר לשלוח אותו כדי להתאים את המערכת למבנה הקבצים בלי לחשוף מידע.</div></div>
      <div class="card"><h3>נתונים רשמיים שנמשכו</h3><div class="table-wrap"><table><thead><tr><th>מאגר</th><th class="n">מסלול</th><th>שם</th><th>גוף מנהל</th><th>סיווג</th><th class="n">חודש</th><th class="n">מניות</th><th class="n">חו"ל</th><th class="n">מט"ח</th><th class="n">ד"נ ממוצע</th><th class="n">תשואה 5ש׳</th><th class="n">שארפ</th></tr></thead><tbody>${govRows}</tbody></table></div></div>
      <div class="card"><h3>הגדרות שנלמדו מתשובותיך</h3>
        <p class="muted small">משמעות קודים שאינם מאומתים, שקבעת בתשובה לשאלות. נשמר בדפדפן במחשב זה (ללא פרטים אישיים) ומשמש לכל התיקים.</p>
        ${learnedTable()}</div>
      <h3>נתונים גולמיים מהקבצים</h3>${raw}`;
  }
  function learnedTable() {
    const rows = [];
    const read = (k) => { try { return JSON.parse(localStorage.getItem('mp.' + k) || '{}'); } catch (e) { return {}; } };
    Object.entries(read('itraCodeMap')).forEach(([c, v]) => rows.push(['itraCodeMap', c, `קוד סוג יתרה (KOD-SUG-ITRA) ${c}`, v === 'capital' ? 'הוני' : 'קצבתי']));
    Object.entries(read('typeCodeMap')).forEach(([c, v]) => rows.push(['typeCodeMap', c, `קוד סוג מוצר (SUG-MUTZAR) ${c}`, M.typeLabel(v)]));
    if (!rows.length) return '<div class="muted small">אין.</div>';
    return `<table><tbody>${rows.map(([m, c, l, v]) => `<tr><td>${esc(l)}</td><td>${esc(v)}</td><td><button class="btn small" data-act="forget" data-map="${m}" data-code="${esc(c)}">מחיקה</button></td></tr>`).join('')}</tbody></table>`;
  }

  // ---------- חיפוש במאגר הרשמי ----------
  let onPick = null;
  function openSearch(title, ds, text, cb) {
    onPick = cb;
    $('#searchTitle').textContent = title;
    $('#searchDs').value = ds || '';
    $('#searchText').value = text || '';
    $('#searchResults').innerHTML = '';
    $('#searchDlg').showModal();
    if (text) runSearch();
  }
  async function runSearch() {
    const t = $('#searchText').value.trim();
    if (!t) return;
    const ds = $('#searchDs').value;
    $('#searchResults').innerHTML = '<div class="muted">מחפש…</div>';
    try {
      const res = await MP.gov.search(t, ds ? [ds] : null);
      res.forEach((g) => { S.gov[M.govKey(g)] = S.gov[M.govKey(g)] || g; });
      $('#searchResults').innerHTML = res.length ? `<table><thead><tr><th>מאגר</th><th class="n">מסלול</th><th>שם</th><th>גוף מנהל</th><th>סיווג</th><th class="n">מניות</th><th class="n">חו"ל</th><th class="n">ד"נ ממוצע</th><th class="n">תשואה 5ש׳</th><th class="n">חודש</th></tr></thead><tbody>
        ${res.map((g) => `<tr data-act="pick" data-key="${esc(M.govKey(g))}"><td>${esc(g.datasetLabel)}</td><td class="n">${g.fundId}</td><td>${esc(g.name)}</td><td>${esc(g.managingCorp || '')}</td><td>${esc(g.classification || '')}</td><td class="n">${pct(g.stockPct)}</td><td class="n">${pct(g.foreignPct)}</td><td class="n">${fee(g.avgFeeBalance)}</td><td class="n">${pct(g.avg5)}</td><td class="n">${esc(g.periodLabel)}</td></tr>`).join('')}</tbody></table>`
        : '<div class="muted">לא נמצאו תוצאות בתקופת הדיווח האחרונה.</div>';
    } catch (e) { $('#searchResults').innerHTML = `<div class="missing">${esc(e.message)}</div>`; }
  }
  $('#searchGo').addEventListener('click', runSearch);
  $('#searchText').addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); runSearch(); } });

  // ---------- אירועים ----------
  document.addEventListener('click', async (e) => {
    const el = e.target.closest('[data-act]');
    if (!el) return;
    const act = el.dataset.act, uid = el.dataset.uid, i = el.dataset.i;
    const p = uid ? S.products.find((x) => x.uid === uid) : null;
    switch (act) {
      case 'setNum': {
        const v = $('#qn' + i).value;
        if (v === '' || !Number.isFinite(Number(v))) return toast('נא להזין מספר');
        M.setOverride(uid, el.dataset.field, Number(v)); break;
      }
      case 'setType': {
        const v = $('#qt' + i).value;
        const remember = $('#qr' + i);
        if (remember && remember.checked && p.typeCode) M.setTypeCode(p.typeCode.v, v);
        else M.setOverride(uid, 'type', v);
        break;
      }
      case 'setPayout': {
        const v = $('#qp' + i).value;
        M.setOverride(uid, 'payout', v);
        if (v === 'mixed') {
          const c = $('#qc' + i).value;
          if (c === '') return toast('נא להזין את הסכום ההוני');
          M.setOverride(uid, 'capitalAmount', Number(c));
        }
        break;
      }
      case 'setItra': M.setItraCode(el.dataset.code, $('#qk' + i).value); toast(`נשמר: קוד יתרה ${el.dataset.code} = ${$('#qk' + i).value === 'capital' ? 'הוני' : 'קצבתי'} (ניתן לשנות בלשונית מקורות)`); break;
      case 'forget': { try { const m = JSON.parse(localStorage.getItem('mp.' + el.dataset.map) || '{}'); delete m[el.dataset.code]; localStorage.setItem('mp.' + el.dataset.map, JSON.stringify(m)); } catch (err) { /* ignore */ } break; }
      case 'setMember': M.setOverride(uid, 'member', $('#qm' + i).value); break;
      case 'confirmTrack': S.trackMatch[uid][el.dataset.idx].confirmed = true; break;
      case 'chooseTrack': Object.assign(S.trackMatch[uid][el.dataset.idx], { chosen: el.dataset.key, confirmed: true, status: 'manual' }); break;
      case 'linkTrack': {
        const t = p.tracks[el.dataset.idx];
        openSearch('קישור מסלול: ' + ((t.name && t.name.v) || ''), '', (t.name && t.name.v) || '', (key) => {
          S.trackMatch[uid] = S.trackMatch[uid] || [];
          S.trackMatch[uid][el.dataset.idx] = { status: 'manual', candidates: [key], chosen: key, confirmed: true };
        });
        return;
      }
      case 'linkProduct': openSearch('קישור מסלול למוצר', '', ((M.eff(p, 'producerName') || {}).v || '').split(' ')[0], (key) => M.setOverride(uid, 'manualTrack', key)); return;
      case 'pick': { $('#searchDlg').close(); if (onPick) onPick(el.dataset.key); onPick = null; break; }
      case 'scope': scope[el.dataset.for] = el.dataset.id; break;
      case 'goIntake': showTab('intake'); return;
      case 'goProposal': showTab('proposal'); return;
      case 'addMember': {
        const id = 'manual-' + (Object.keys(S.members).length + 1);
        S.members[id] = { id, name: 'בן משפחה ' + (Object.keys(S.members).length + 1), relation: '' }; break;
      }
      case 'propTarget': {
        const x = M.currentPositions().find((q) => q.uid === uid);
        const ds = x.type && MP.config.productTypes[x.type] ? MP.config.productTypes[x.type].dataset : '';
        openSearch('בחירת מסלול יעד', ds, (S.proposal[uid] || {}).action === 'changeTrack' ? (x.producer || '') : '', (key) => { S.proposal[uid].target = key; });
        return;
      }
      case 'btnAddProduct': break;
      case 'addRemove': S.added = S.added.filter((a) => a.id !== el.dataset.id); break;
      case 'addTarget': {
        const a = S.added.find((q) => q.id === el.dataset.id);
        openSearch('בחירת מסלול למוצר החדש', '', '', (key) => { a.target = key; });
        return;
      }
      case 'structure': {
        const doc = S.docs[el.dataset.file];
        if (!doc) return toast('יש לטעון את הקובץ מחדש כדי לייצא מבנה');
        download(el.dataset.file.replace(/[^\w.\-]+/g, '_').replace(/\.xml$/i, '') + '_structure_only.xml', new Blob([MP.parser.structureOnly(doc)], { type: 'application/xml' }));
        return;
      }
      default: return;
    }
    renderAll();
  });

  document.addEventListener('change', (e) => {
    const el = e.target.closest('[data-act]');
    if (!el) return;
    const act = el.dataset.act, uid = el.dataset.uid;
    if (act === 'memberName') S.members[el.dataset.id].name = el.value.trim() || null;
    else if (act === 'memberRel') S.members[el.dataset.id].relation = el.value;
    else if (act === 'payoutSel') { $('#qc' + el.dataset.i).style.display = el.value === 'mixed' ? '' : 'none'; return; }
    else if (act === 'propAction') { S.proposal[uid] = Object.assign(S.proposal[uid] || {}, { action: el.value }); }
    else if (act === 'propFee') { S.proposal[uid] = S.proposal[uid] || { action: 'keep' }; S.proposal[uid][el.dataset.k] = el.value === '' ? null : Number(el.value); }
    else if (act === 'propNote') { S.proposal[uid] = S.proposal[uid] || { action: 'keep' }; S.proposal[uid].note = el.value; return; }
    else if (act === 'addField') {
      const a = S.added.find((q) => q.id === el.dataset.id);
      a[el.dataset.k] = el.value;
      if (['note'].includes(el.dataset.k)) return;
    } else return;
    renderAll();
  });

  $('#showNotes').addEventListener('change', renderQuestions);
  $('#caseName').addEventListener('input', (e) => { S.caseName = e.target.value; });
  $('#btnAddProduct').addEventListener('click', () => {
    S.added.push({ id: 'new-' + Date.now(), member: Object.keys(S.members)[0] || '', type: '', amount: '', monthlyDeposit: '', feeBalance: '', feeDeposit: '', payout: '', target: null, note: '' });
    renderProposal();
  });

  // ---------- שמירה / פתיחה ----------
  $('#btnSaveCase').addEventListener('click', () => {
    download(`${(S.caseName || 'תיק').replace(/[\\/:*?"<>|]/g, '_')}_${new Date().toISOString().slice(0, 10)}.json`, new Blob([M.serialize()], { type: 'application/json' }));
    toast('התיק נשמר במחשב. הקובץ כולל פרטים אישיים - יש לשמור אותו במקום מאובטח.');
  });
  $('#btnOpenCase').addEventListener('click', () => $('#caseInput').click());
  $('#caseInput').addEventListener('change', async (e) => {
    const f = e.target.files[0]; if (!f) return;
    try { M.load(await f.text()); renderAll(); toast('התיק נטען'); } catch (err) { toast(err.message); }
    e.target.value = '';
  });

  // ---------- ייצוא ----------
  $('#btnExcel').addEventListener('click', async () => {
    if (!S.products.length) return toast('אין נתונים לייצוא');
    try { await MP.exporter.excel(); } catch (e) { console.error(e); toast('שגיאה ביצוא: ' + e.message); }
  });
  $('#btnPdf').addEventListener('click', () => {
    if (!S.products.length) return toast('אין נתונים להפקה');
    $('#printView').innerHTML = `
      <div class="print-head"><div><h2>${esc(S.caseName || 'תמונת מצב פנסיונית')}</h2><div class="muted small">הוכן ב-${today()} · מקורות: קבצי המסלקה הפנסיונית, גמל-נט / פנסיה-נט / ביטוח-נט (רשות שוק ההון)</div></div></div>
      <h2>תמונת מצב קיימת</h2>${currentHtml('')}
      ${M.proposedPositions().some((x) => x.action !== 'keep') ? `<div class="page-break"></div><h2>קיים מול מוצע</h2>${compareHtml('')}` : ''}`;
    setTimeout(() => window.print(), 50);
  });

  MP.ui = { renderAll, showTab };
  renderAll();
})();
