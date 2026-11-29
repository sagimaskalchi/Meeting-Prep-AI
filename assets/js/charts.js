/*
 * רכיבי ויזואליזציה ב-HTML פשוט (ללא ספריות): פסים אופקיים, פס מוערם, מדי חשיפה.
 * צבע צמוד לישות (סוג מוצר / גוף מנהל) ולא לדירוג, כך שאותו גוף נשאר באותו צבע בכל המסכים.
 * מעבר עכבר מציג ערך מדויק (data-tip).
 */
(function () {
  const esc = (s) => String(s === null || s === undefined ? '' : s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const ils = (n) => (n === null || n === undefined || !Number.isFinite(n) ? '—' : '₪' + Math.round(n).toLocaleString('he-IL'));
  const pct = (n, d = 1) => (n === null || n === undefined || !Number.isFinite(n) ? '—' : n.toFixed(d) + '%');

  const SLOTS = ['var(--s1)', 'var(--s2)', 'var(--s3)', 'var(--s4)', 'var(--s5)', 'var(--s6)', 'var(--s7)', 'var(--s8)'];
  const TYPE_COLOR = {
    'קרן פנסיה': SLOTS[0], 'קופת גמל': SLOTS[1], 'קרן השתלמות': SLOTS[2], 'גמל להשקעה': SLOTS[3],
    'ביטוח מנהלים': SLOTS[4], 'פוליסת חיסכון': SLOTS[5], 'פוליסת חיסכון טהור': SLOTS[6], 'אחר': 'var(--neutral)', 'לא ידוע': 'var(--neutral)'
  };
  const entityColors = new Map();
  function colorForEntity(key) {
    if (!key || key === 'לא ידוע') return 'var(--neutral)';
    if (key === 'אחר') return 'var(--neutral)';
    if (!entityColors.has(key)) entityColors.set(key, entityColors.size < SLOTS.length ? SLOTS[entityColors.size] : 'var(--neutral)');
    return entityColors.get(key);
  }
  function registerEntities(keys) { keys.forEach((k) => colorForEntity(k)); }

  // מעל 8 ישויות - מקפלים ל"אחר" כדי לא להמציא צבעים
  function foldOther(items, max = 7) {
    if (items.length <= max + 1) return items;
    const head = items.slice(0, max);
    const rest = items.slice(max);
    const v = rest.reduce((s, x) => s + x.value, 0);
    const sh = rest.reduce((s, x) => s + x.share, 0);
    return head.concat([{ key: 'אחר', value: v, share: sh, folded: rest.map((r) => r.key) }]);
  }

  function barList(items, { colorFn, max } = {}) {
    if (!items.length) return '<div class="muted small">אין נתונים</div>';
    const top = max || Math.max(...items.map((i) => i.value)) || 1;
    return '<div class="bars">' + items.map((i) => {
      const w = Math.max(0, (i.value / top) * 100);
      const tip = `${i.key}: ${ils(i.value)} (${pct(i.share * 100)})${i.folded ? ' · כולל: ' + i.folded.join(', ') : ''}`;
      return `<div class="bar-row" data-tip="${esc(tip)}">
        <div>${esc(i.key)}</div>
        <div class="bar-track"><div class="bar-fill" style="width:${w}%;background:${colorFn ? colorFn(i.key) : 'var(--s1)'}"></div></div>
        <div class="bar-val"><span class="num">${ils(i.value)}</span><span class="muted num">${pct(i.share * 100, 0)}</span></div>
      </div>`;
    }).join('') + '</div>';
  }

  function stackBar(segments) {
    const total = segments.reduce((s, x) => s + (x.value || 0), 0);
    if (!total) return '<div class="muted small">אין נתונים</div>';
    const body = segments.filter((s) => s.value > 0).map((s) =>
      `<div style="flex:${s.value} 1 0;background:${s.color}" data-tip="${esc(`${s.label}: ${ils(s.value)} (${pct(s.value / total * 100)})`)}"></div>`).join('');
    const legend = segments.map((s) => `<span><i style="background:${s.color}"></i>${esc(s.label)} · <b class="num">${pct(s.value / total * 100, 0)}</b> <span class="num">${ils(s.value)}</span></span>`).join('');
    return `<div class="stack" role="img" aria-label="${esc(segments.map((s) => s.label + ' ' + pct(s.value / total * 100)).join(', '))}">${body}</div><div class="legend">${legend}</div>`;
  }

  function coverageNote(c) {
    if (c === null || c === undefined) return '';
    if (c >= 0.995) return '<div class="coverage">מבוסס על 100% מהצבירה</div>';
    return `<div class="coverage low">⚠ מבוסס על ${pct(c * 100, 0)} מהצבירה בלבד - לחלק מהמסלולים אין נתון רשמי או צבירה</div>`;
  }

  // מד חשיפה יחיד (תמונת מצב)
  function meter(label, e) {
    const v = e.value;
    const w = v === null ? 0 : Math.min(100, Math.max(0, v));
    return `<div class="meter" data-tip="${esc(`${label}: ${pct(v)} · משוקלל לפי צבירה`)}">
      <div class="meter-head"><span>${esc(label)}</span><b class="num">${pct(v)}</b></div>
      <div class="meter-scale"><div class="bar-fill" style="width:${w}%;background:var(--s1)"></div></div>
      ${coverageNote(e.coverage)}
    </div>`;
  }

  // מד השוואה: קיים מול מוצע
  function meterPair(label, cur, prop, opts = {}) {
    const unit = opts.unit || '%';
    const f = unit === '%' ? (x) => pct(x) : ils;
    const top = opts.top || (unit === '%' ? 100 : Math.max(cur.value || 0, prop.value || 0) || 1);
    const row = (name, e, color) => {
      const w = e.value === null ? 0 : Math.min(100, Math.max(0, e.value / top * 100));
      return `<div class="pair-row" data-tip="${esc(`${label} · ${name}: ${f(e.value)}`)}"><span class="muted">${name}</span>
        <div class="meter-scale"><div class="bar-fill" style="width:${w}%;background:${color}"></div></div><b class="num">${f(e.value)}</b></div>`;
    };
    let delta = '';
    if (cur.value !== null && prop.value !== null) {
      const d = prop.value - cur.value;
      delta = `<span class="muted small num">${d >= 0 ? '+' : ''}${unit === '%' ? d.toFixed(1) + ' נק׳' : ils(d)}</span>`;
    }
    const lowCov = Math.min(cur.coverage ?? 1, prop.coverage ?? 1);
    return `<div class="meter"><div class="meter-head"><span>${esc(label)}</span>${delta}</div>
      ${row('קיים', cur, 'var(--cur, #8a929c)')}${row('מוצע', prop, 'var(--s1)')}
      ${lowCov < 0.995 ? coverageNote(lowCov) : ''}</div>`;
  }

  // ---- tooltip ----
  document.addEventListener('mousemove', (ev) => {
    const tt = document.getElementById('tooltip');
    if (!tt) return;
    const t = ev.target.closest && ev.target.closest('[data-tip]');
    if (!t) { tt.style.opacity = 0; return; }
    tt.textContent = t.getAttribute('data-tip');
    tt.style.opacity = 1;
    const x = Math.min(window.innerWidth - tt.offsetWidth - 10, ev.clientX + 14);
    tt.style.left = Math.max(10, x) + 'px';
    tt.style.top = (ev.clientY + 16) + 'px';
  });

  MP.charts = { barList, stackBar, meter, meterPair, colorForEntity, registerEntities, foldOther, TYPE_COLOR, esc, ils, pct, coverageNote };
})();
