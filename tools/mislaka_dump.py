#!/usr/bin/env python3
"""
קריאת קבצי מסלקה פנסיונית והדפסת תקציר לעבודה על דוח פגישה.

שימוש:
    python3 -I tools/mislaka_dump.py real/<client>/            # תיקייה עם ה-XML (וה-XLS/PDF אם יש)
    python3 -I tools/mislaka_dump.py real/<client>/ --json out.json

מה מודפס לכל מוצר:
  - יצרן, סוג מוצר (SUG-MUTZAR), מספר, סטטוס, תאריך הצטרפות
  - יתרות: סכום כל בלוקי Yitrot של התאריך האחרון (כמה בלוקים באותו תאריך – מסוכמים)
    בפירוק לפי KOD-SUG-ITRA (1 הוני, 2 קצבתי, 3 קצבתי – אומת מול דוחות המס) ו-KOD-SUG-HAFRASHA
    (1 פיצויים, 2 תגמולי עובד, 3 תגמולי מעסיק, 4 עצמאי, 8/9 השתלמות עובד/מעסיק, 10 – לבירור)
  - דמי ניהול מההסכם (MivneDmeiNihul: SUG-HOTZAA 1 מצבירה, 2 מהפקדה) ובפועל (חודשי × 12)
  - מסלולי השקעה (6 הספרות האחרונות של KOD-MASLUL-HASHKAA = מספר המסלול במשרד האוצר)
  - מקדם מובטח (MEKADEM-MOVTACH-LEPRISHA), קצבה צפויה (KITZVAT-HODSHIT-TZFUYA), גיל פרישה
  - כיסויים: SCHUM-BITUACH, פרמיה בפועל, תחזית פרמיות (PREMIA-ZFOYA), תוספות לתעריף
הקובץ קורא רק מהדיסק המקומי ולא שולח דבר לשום מקום.
"""
import sys, os, re, glob, json

def read(path):
    raw = open(path, 'rb').read()
    for enc in ('utf-8', 'windows-1255'):
        try:
            return raw.decode(enc)
        except UnicodeDecodeError:
            pass
    return raw.decode('windows-1255', errors='replace')

def tag(blk, name, all_=False):
    v = re.findall(r'<%s>([^<]*)</%s>' % (name, name), blk)
    v = [x.strip() for x in v]
    return v if all_ else (v[0] if v else None)

def f(x):
    try:
        return float(x)
    except (TypeError, ValueError):
        return None

ITRA = {'1': 'הוני', '2': 'קצבתי', '3': 'קצבתי (קוד 3)'}
HAFRASHA = {'1': 'פיצויים', '2': 'תגמולי עובד', '3': 'תגמולי מעסיק', '4': 'עצמאי',
            '8': 'השתלמות עובד', '9': 'השתלמות מעסיק', '10': 'רכיב 10 – לבירור'}
MUTZAR = {'1': 'ביטוח מנהלים / משולב חיסכון', '2': 'קרן פנסיה', '3': 'קופת גמל', '4': 'קרן השתלמות',
          '5': 'פוליסת חיסכון טהור', '6': 'ביטוח סיכון', '7': 'ביטוח סיכון'}

def parse_file(path):
    t = read(path)
    out = []
    for prod in re.findall(r'<YeshutYatzran>.*?</YeshutYatzran>', t, re.S):
        producer = tag(prod, 'SHEM-YATZRAN')
        for m in re.findall(r'<Mutzar>.*?</Mutzar>', prod, re.S):
            sug = tag(m, 'SUG-MUTZAR')
            client = {'id': tag(m, 'MISPAR-ZIHUY-LAKOACH'), 'birth': tag(m, 'TAARICH-LEYDA'),
                      'first': tag(m, 'SHEM-PRATI'), 'last': tag(m, 'SHEM-MISHPACHA'), 'sex': tag(m, 'MIN')}
            for acc in re.findall(r'<HeshbonOPolisa>.*?</HeshbonOPolisa>', m, re.S):
                a = {'file': os.path.basename(path), 'producer': producer, 'sugMutzar': sug,
                     'sugLabel': MUTZAR.get(sug, '?'), 'client': client,
                     'number': tag(acc, 'MISPAR-POLISA-O-HESHBON'), 'plan': tag(acc, 'SHEM-TOCHNIT'),
                     'status': tag(acc, 'STATUS-POLISA-O-CHESHBON'), 'joined': tag(acc, 'TAARICH-HITZTARFUT-MUTZAR'),
                     'retAge': tag(acc, 'GIL-PRISHA'), 'guaranteedCoef': f(tag(acc, 'MEKADEM-MOVTACH-LEPRISHA')),
                     'expectedPension': [f(x) for x in tag(acc, 'KITZVAT-HODSHIT-TZFUYA', True)]}
                # יתרות – כל הבלוקים של התאריך האחרון
                blocks = [(tag(y, 'TAARICH-ERECH-TZVIROT') or '', y) for y in re.findall(r'<Yitrot>.*?</Yitrot>', acc, re.S)]
                if blocks:
                    last = max(d for d, _ in blocks)
                    rows = []
                    for d, y in blocks:
                        if d != last:
                            continue
                        for r in re.findall(r'<PerutYitrot>.*?</PerutYitrot>', y, re.S):
                            rows.append({'itra': tag(r, 'KOD-SUG-ITRA'), 'hafrasha': tag(r, 'KOD-SUG-HAFRASHA'),
                                         'amount': f(tag(r, 'TOTAL-CHISACHON-MTZBR')) or 0})
                    a['balanceDate'] = last
                    a['balanceBlocks'] = sum(1 for d, _ in blocks if d == last)
                    a['balance'] = round(sum(r['amount'] for r in rows), 2)
                    by = {}
                    for r in rows:
                        k = '%s/%s' % (ITRA.get(r['itra'], 'קוד ' + str(r['itra'])), HAFRASHA.get(r['hafrasha'], 'הפרשה ' + str(r['hafrasha'])))
                        by[k] = round(by.get(k, 0) + r['amount'], 2)
                    a['components'] = by
                # דמי ניהול
                fees = []
                for p in re.findall(r'<PerutMivneDmeiNihul>.*?</PerutMivneDmeiNihul>', acc, re.S):
                    fees.append({'kind': {'1': 'מצבירה', '2': 'מהפקדה'}.get(tag(p, 'SUG-HOTZAA'), tag(p, 'SUG-HOTZAA')),
                                 'rate': f(tag(p, 'SHEUR-DMEI-NIHUL'))})
                a['fees'] = fees
                mon = f(tag(acc, 'SHEUR-DMEI-NIHUL-TZVIRA'))
                if mon is not None:
                    a['actualFeeAnnual'] = round(mon * 12, 3)
                # מסלולים
                tr = {}
                for p in re.findall(r'<PerutMasluleiHashkaa>.*?</PerutMasluleiHashkaa>', acc, re.S):
                    code = tag(p, 'KOD-MASLUL-HASHKAA') or ''
                    fid = str(int(code[-6:])) if code[-6:].isdigit() else code
                    e = tr.setdefault(fid, {'fundId': fid, 'name': tag(p, 'SHEM-MASLUL-HASHKAA'), 'balance': 0})
                    e['balance'] = round(e['balance'] + (f(tag(p, 'SCHUM-TZVIRA-BAMASLUL')) or 0), 2)
                a['tracks'] = list(tr.values())
                # כיסויים ופרמיות
                a['insured'] = [f(x) for x in tag(acc, 'SCHUM-BITUACH', True)]
                a['premiumActual'] = [f(x) for x in tag(acc, 'DMEI-BITUAH-LETASHLUM-BAPOAL', True)]
                a['premiumLoading'] = tag(acc, 'SHEUR-TOSEFET', True)
                fc = re.findall(r'<TCHILAT-TKUFA>(\d+)</TCHILAT-TKUFA>\s*<TOM-TKUFA>(\d+)</TOM-TKUFA>\s*<PREMIA-ZFOYA>([\d.]+)', acc)
                if fc:
                    a['premiumForecast'] = [{'from': x, 'to': y, 'annual': float(z)} for x, y, z in fc]
                a['occupation'] = tag(acc, 'KOD-MIKTZOA')
                a['coverEnd'] = tag(acc, 'TAARICH-TOM-KISUY')
                out.append(a)
    return out

def xls_summary(folder):
    try:
        import xlrd
    except ImportError:
        return 'xlrd לא מותקן (pip install xlrd) – מדלגים על קובץ הסיכום'
    lines = []
    for x in glob.glob(os.path.join(folder, '*.xls')):
        wb = xlrd.open_workbook(x)
        for sh in wb.sheets():
            lines.append('=== ' + sh.name)
            head = [str(c.value) for c in sh.row(0)] if sh.nrows else []
            for r in range(1, sh.nrows):
                lines.append(' -- ' + ' | '.join('%s=%s' % (head[i], c.value) for i, c in enumerate(sh.row(r)) if c.value not in ('', None, 0.0)))
    return '\n'.join(lines)

def main():
    if len(sys.argv) < 2:
        print(__doc__); sys.exit(1)
    folder = sys.argv[1]
    files = sorted(glob.glob(os.path.join(folder, '*.xml')) + glob.glob(os.path.join(folder, '*.XML')))
    if not files:
        print('לא נמצאו קבצי XML ב-' + folder + ' (אם יש ZIP – לחלץ קודם)'); sys.exit(1)
    allp = []
    for p in files:
        allp += parse_file(p)
    for a in allp:
        print('\n■ %s · %s (SUG-MUTZAR %s) · %s · סטטוס %s · הצטרפות %s' % (a['producer'], a['sugLabel'], a['sugMutzar'], a['number'], a['status'], a['joined']))
        if a.get('balance') is not None:
            print('  יתרה %s נכון ל-%s (%s בלוקים)' % ('{:,.2f}'.format(a['balance']), a['balanceDate'], a['balanceBlocks']))
            for k, v in a['components'].items():
                print('    %-40s %14s' % (k, '{:,.2f}'.format(v)))
        if a['fees']:
            print('  דמי ניהול בהסכם: ' + ', '.join('%s %s%%' % (x['kind'], x['rate']) for x in a['fees']) + (' · בפועל (חודשי×12) %s%%' % a['actualFeeAnnual'] if 'actualFeeAnnual' in a else ''))
        for t in a['tracks']:
            print('  מסלול %s %s · %s' % (t['fundId'], t['name'], '{:,.2f}'.format(t['balance'])))
        if a['guaranteedCoef']:
            print('  ★ מקדם מובטח: %s' % a['guaranteedCoef'])
        if any(a['expectedPension']):
            print('  קצבה צפויה בקובץ: %s · גיל פרישה %s' % (a['expectedPension'], a['retAge']))
        if any(x for x in a['insured'] if x):
            print('  סכומי ביטוח: %s · פרמיה בפועל: %s · תוספת לתעריף: %s · עיסוק: %s · עד %s' % (a['insured'], a['premiumActual'], a['premiumLoading'], a['occupation'], a['coverEnd']))
        if a.get('premiumForecast'):
            print('  תחזית פרמיות שנתית: ' + ', '.join('%s:%s' % (x['from'][:4], round(x['annual'])) for x in a['premiumForecast'][::4]))
    print('\n' + xls_summary(folder))
    if '--json' in sys.argv:
        out = sys.argv[sys.argv.index('--json') + 1]
        json.dump(allp, open(out, 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
        print('\nנשמר: ' + out)

if __name__ == '__main__':
    main()
