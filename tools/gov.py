#!/usr/bin/env python3
"""
נתונים רשמיים ממשרד האוצר (data.gov.il): גמל-נט, פנסיה-נט, ביטוח-נט.
נשלחים רק מספרי מסלולים / מילות חיפוש – אף פעם לא נתוני לקוח.

  python3 -I tools/gov.py search gemel "מור"              # חיפוש מסלולים לפי שם
  python3 -I tools/gov.py get gemel:12533 pensia:9654 bituach:7012 --out report/out/gov.json
  python3 -I tools/gov.py catalog --out report/catalog.json  # כל הגופים הפתוחים וכל המסלולים (לבונה המצב המוצע)

החשיפות (מניות / חו"ל / מט"ח) מדווחות במיליוני ₪ – האחוז = ערך ÷ TOTAL_ASSETS × 100.
התשואות באתרי האוצר הן לפני דמי ניהול.
"""
import sys, json, re, urllib.request, urllib.parse

R = {'gemel': 'a30dcbea-a1d2-482c-ae29-8f781f5025fb', 'pensia': '6d47d6b5-cb08-488b-b333-f1e717b1e1bd',
     'bituach': 'c6c62cc7-fe02-4b18-8f3e-813abfbb4647'}
API = 'https://data.gov.il/api/3/action/datastore_search?'

def q(res, **kw):
    u = API + urllib.parse.urlencode(dict(resource_id=R[res], **kw))
    return json.load(urllib.request.urlopen(u, timeout=120))['result']

def latest_period(res):
    return q(res, sort='REPORT_PERIOD desc', limit=1)['records'][0]['REPORT_PERIOD']

def pct(r, k):
    ta = float(r.get('TOTAL_ASSETS') or 0)
    v = r.get(k)
    return round(float(v) / ta * 100, 1) if ta and v not in (None, '') else None

def norm(r):
    return dict(id=int(r['FUND_ID']), name=re.sub(r'\s+', ' ', r['FUND_NAME']).strip(), period=r['REPORT_PERIOD'],
                corp=r.get('MANAGING_CORPORATION') or r.get('PARENT_COMPANY_NAME'), cls=r['FUND_CLASSIFICATION'],
                stock=pct(r, 'STOCK_MARKET_EXPOSURE'), foreign=pct(r, 'FOREIGN_EXPOSURE'), fx=pct(r, 'FOREIGN_CURRENCY_EXPOSURE'),
                ytd=r.get('YEAR_TO_DATE_YIELD'), y3=r.get('AVG_ANNUAL_YIELD_TRAILING_3YRS'), y5=r.get('AVG_ANNUAL_YIELD_TRAILING_5YRS'),
                sharpe=r.get('SHARPE_RATIO'), fee=r.get('AVG_ANNUAL_MANAGEMENT_FEE'), aum=r.get('TOTAL_ASSETS'))

SHORT = ['הפניקס', 'הראל', 'מגדל', 'כלל', 'מנורה', 'מיטב', 'אלטשולר', 'אנליסט', 'מור', 'ילין', 'אינפיניטי', 'איילון', 'הכשרה', 'ישיר', 'סלייס', 'אקטיון']
FULL = {'מנורה': 'מנורה מבטחים', 'אלטשולר': 'אלטשולר שחם', 'ישיר': 'ביטוח ישיר'}

def short(n):
    for s in SHORT:
        if s in (n or ''):
            return FULL.get(s, s)
    return None  # קרנות סגורות / ענפיות – לא נכנסות לקטלוג

def main():
    a = sys.argv[1:]
    out = a[a.index('--out') + 1] if '--out' in a else None
    if not a:
        print(__doc__); return
    if a[0] == 'search':
        res, text = a[1], a[2]
        per = latest_period(res)
        for r in q(res, q=text, filters=json.dumps({'REPORT_PERIOD': per}), limit=200)['records']:
            n = norm(r)
            print(n['id'], n['name'], '|', n['cls'], '|', n['corp'], '| מניות', n['stock'], '| ד"נ', n['fee'])
    elif a[0] == 'get':
        res_out = {}
        for spec in [x for x in a[1:] if ':' in x]:
            res, fid = spec.split(':')
            rec = q(res, filters=json.dumps({'FUND_ID': int(fid)}), sort='REPORT_PERIOD desc', limit=1)['records']
            if not rec:
                print(spec, 'לא נמצא'); continue
            res_out[spec] = norm(rec[0]); print(spec, json.dumps(res_out[spec], ensure_ascii=False))
        if out:
            json.dump(res_out, open(out, 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
    elif a[0] == 'catalog':
        cat = []
        for res, cls, typ in [('pensia', 'קרנות חדשות', 'pen'), ('gemel', 'תגמולים ואישית לפיצויים', 'gem'),
                              ('bituach', 'פוליסות שהונפקו החל משנת 2004', 'pol'), ('gemel', 'קרנות השתלמות', 'hish'),
                              ('gemel', 'קופת גמל להשקעה', 'inv')]:
            per = latest_period(res)
            for r in q(res, filters=json.dumps({'REPORT_PERIOD': per, 'FUND_CLASSIFICATION': cls}), limit=1000)['records']:
                body = short(r.get('MANAGING_CORPORATION') or r.get('PARENT_COMPANY_NAME'))
                if not body:
                    continue
                n = norm(r)
                cat.append([typ, body, n['id'], n['name'], n['stock'], n['foreign'], n['fx']])
        print(len(cat), 'מסלולים')
        json.dump(cat, open(out or 'report/catalog.json', 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))

if __name__ == '__main__':
    main()
