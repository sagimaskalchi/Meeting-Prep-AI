#!/usr/bin/env python3
"""
בניית דוח פגישה ללקוח מקובץ נתונים.

  python3 report/build.py real/<client>/data.json real/<client>/report.html
  python3 report/build.py report/sample-data.json /tmp/sample.html     # בדיקה עם נתונים מומצאים

משתמש ב:
  report/template.html  – התבנית (6 לשוניות, בונה מצב מוצע, עוגות, ייצוא לאקסל ו-PDF)
  report/catalog.json   – כל הגופים והמסלולים (python3 -I tools/gov.py catalog)
  report/logo.png       – הלוגו (אופציונלי; לא נכנס ל-git)
אחר כך, אם יש Playwright: node report/bake.js <report.html>  – שומר את הדף מרונדר (נתונים מוצגים גם בתצוגה מקדימה).
"""
import sys, os, json, base64
here = os.path.dirname(os.path.abspath(__file__))
def main():
    if len(sys.argv) < 3:
        print(__doc__); sys.exit(1)
    data = json.load(open(sys.argv[1], encoding='utf-8'))
    t = open(os.path.join(here, 'template.html'), encoding='utf-8').read()
    cat_p = os.path.join(here, 'catalog.json')
    cat = open(cat_p, encoding='utf-8').read() if os.path.exists(cat_p) else '[]'
    if cat == '[]':
        print('אזהרה: report/catalog.json חסר – הריצו: python3 -I tools/gov.py catalog')
    logo = ''
    for name, mime in (('logo.png', 'image/png'), ('logo.jpg', 'image/jpeg')):
        p = os.path.join(here, name)
        if os.path.exists(p):
            logo = 'data:%s;base64,%s' % (mime, base64.b64encode(open(p, 'rb').read()).decode()); break
    js = json.dumps(data, ensure_ascii=False).replace('</', '<\\/')
    title = data.get('title') or ('%s – תמונת מצב' % data['client']['name'])
    t = t.replace('__TITLE__', title).replace('__DATA__', js).replace('__CATALOG__', cat).replace('__LOGO__', logo)
    open(sys.argv[2], 'w', encoding='utf-8').write(t)
    print('נבנה:', sys.argv[2], '(%d KB)' % (len(t.encode()) // 1024))
if __name__ == '__main__':
    main()
