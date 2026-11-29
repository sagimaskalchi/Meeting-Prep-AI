"""יוצר קבצי מסלקה סינתטיים (פרטים בדויים) במבנה זהה לקבצים אמיתיים: python3 make_fixtures.py"""
def acc(num, plan, status, tracks, itrot, fees, monthly, kupa=None):
    t = ''.join(f"""
              <PerutMasluleiHashkaa><KOD-SUG-MASLUL>1</KOD-SUG-MASLUL><KOD-SUG-HAFRASHA>{h}</KOD-SUG-HAFRASHA><SCHUM-TZVIRA-BAMASLUL>{amt}</SCHUM-TZVIRA-BAMASLUL><SHEM-MASLUL-HASHKAA>{name}</SHEM-MASLUL-HASHKAA><SHEUR-DMEI-NIHUL-HAFKADA>0.00</SHEUR-DMEI-NIHUL-HAFKADA><KOD-MASLUL-HASHKAA>{code}</KOD-MASLUL-HASHKAA></PerutMasluleiHashkaa>""" for h, amt, name, code in tracks)
    y = ''.join(f"<PerutYitrot><KOD-SUG-ITRA>{k}</KOD-SUG-ITRA><KOD-SUG-HAFRASHA>{h}</KOD-SUG-HAFRASHA><TOTAL-CHISACHON-MTZBR>{a}</TOTAL-CHISACHON-MTZBR><TOTAL-ERKEI-PIDION>{a}</TOTAL-ERKEI-PIDION></PerutYitrot>" for k, h, a in itrot)
    d = ''.join(f"<PerutMivneDmeiNihul><SUG-HOTZAA>{k}</SUG-HOTZAA><SHEUR-DMEI-NIHUL>{r}</SHEUR-DMEI-NIHUL></PerutMivneDmeiNihul>" for k, r in fees)
    kp = f"<YitraLefiGilPrisha><GIL-PRISHA>{kupa[0]}</GIL-PRISHA><ACHUZ-TSUA-BATACHAZIT>4.00</ACHUZ-TSUA-BATACHAZIT><Kupot><Kupa><SUG-KUPA>1</SUG-KUPA><KITZVAT-HODSHIT-TZFUYA>{kupa[1]}</KITZVAT-HODSHIT-TZFUYA></Kupa></Kupot></YitraLefiGilPrisha>" if kupa else ''
    return f"""
        <HeshbonotOPolisot><HeshbonOPolisa>
          <MISPAR-POLISA-O-HESHBON>{num}</MISPAR-POLISA-O-HESHBON><SHEM-TOCHNIT>{plan}</SHEM-TOCHNIT>
          <TAARICH-NECHONUT>20261031</TAARICH-NECHONUT><TAARICH-HITZTARFUT-RISHON>20100301</TAARICH-HITZTARFUT-RISHON>
          <STATUS-POLISA-O-CHESHBON>{status}</STATUS-POLISA-O-CHESHBON>{kp}
          <Tsua><SHEUR-TSUA-NETO>5.10</SHEUR-TSUA-NETO></Tsua>
          <PirteiTaktziv>{t}
            <PerutHotzaot><HotzaotBafoalLehodeshDivoach><SHEUR-DMEI-NIHUL-TZVIRA>{monthly}</SHEUR-DMEI-NIHUL-TZVIRA></HotzaotBafoalLehodeshDivoach><MivneDmeiNihul>{d}</MivneDmeiNihul></PerutHotzaot>
            <BlockItrot><Yitrot><TAARICH-ERECH-TZVIROT>20261031</TAARICH-ERECH-TZVIROT>{y}</Yitrot></BlockItrot>
          </PirteiTaktziv>
          <Kisuim><ZihuiKisui><MISPAR-POLISA-O-HESHBON-NEGDI>{num}</MISPAR-POLISA-O-HESHBON-NEGDI><PirteiMevutach><MISPAR-ZIHUY-LAKOACH>0000000000000000</MISPAR-ZIHUY-LAKOACH></PirteiMevutach></ZihuiKisui></Kisuim>
        </HeshbonOPolisa></HeshbonotOPolisot>"""

def producer(pid, pname, sug, cid, first, body):
    return f"""
  <YeshutYatzran><KOD-MEZAHE-YATZRAN>{pid}</KOD-MEZAHE-YATZRAN><SHEM-YATZRAN>{pname}</SHEM-YATZRAN>
    <Mutzarim><Mutzar>
      <NetuneiMutzar><SUG-MUTZAR>{sug}</SUG-MUTZAR>
        <YeshutLakoach><SUG-MEZAHE-LAKOACH>1</SUG-MEZAHE-LAKOACH><MISPAR-ZIHUY-LAKOACH>{cid}</MISPAR-ZIHUY-LAKOACH><SHEM-PRATI>{first}</SHEM-PRATI><SHEM-MISHPACHA>בדיקה</SHEM-MISHPACHA><TAARICH-LEYDA>19750101</TAARICH-LEYDA></YeshutLakoach>
      </NetuneiMutzar>{body}
    </Mutzar></Mutzarim>
  </YeshutYatzran>"""

def wrap(body):
    return f"""<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<!-- קובץ סינתטי לבדיקות בלבד. כל הפרטים בדויים. המבנה זהה לקבצי מסלקה אמיתיים. -->
<Mimshak><KoteretKovetz><SUG-MIMSHAK>2</SUG-MIMSHAK><MISPAR-GIRSAT-XML>009</MISPAR-GIRSAT-XML><TAARICH-BITZUA>20261111190328</TAARICH-BITZUA></KoteretKovetz>{body}
</Mimshak>
"""

MEITAV = '512065202000000000000000001589'
ALT = '513173393000000000010920009951'
PHX = '520023185104300000077710000471'
CLAL = '520024647000000000000000000004'

a = wrap(
  producer('512065202', 'מיטב גמל ופנסיה בע"מ', '2', '000000018', 'דנה',
    acc('P-1001', 'מיטב פנסיה מקיפה', '1',
        [(2, 210000, 'מיטב פנסיה מקיפה עוקב מדדי מניות', MEITAV), (3, 210000, 'מיטב פנסיה מקיפה עוקב מדדי מניות', MEITAV)],
        [(2, 2, 210000), (2, 3, 210000)], [(1, '0.22'), (2, '1.50')], '0.0183', kupa=('67.00', '5200.00'))) +
  producer('513173393', 'אלטשולר שחם גמל ופנסיה בע"מ', '3', '000000018', 'דנה',
    acc('G-2002', 'אלטשולר שחם גמל', '2',
        [(2, 75000, '512 אלטשולר שחם גמל לבני 50 עד 60', ALT), (3, 75000, '512 אלטשולר שחם גמל לבני 50 עד 60', ALT), (3, 30000, 'מסלול שלא קיים במאגר', '513173393000000000000000999999')],
        [(3, 2, 75000), (3, 3, 105000), (1, 2, '0.00')], [(1, '0.65'), (2, '0.00')], '0.0542')))

b = wrap(
  producer('520023185', 'הפניקס חברה לביטוח בע"מ', '5', '0000000000000026', 'יואב',
    acc('H-3003', 'מסלול לעצמאים', '2',
        [(1, 100000, 'הפניקס לבני 50 ומטה', PHX), (2, 105000, 'הפניקס לבני 50 ומטה', PHX)],
        [(1, 1, 100000), (2, 2, 110000)], [(1, '0.7000'), (2, '0.0000')], '0.0700', kupa=('67.00', '650.00'))) +
  producer('520024647', 'כלל חברה לביטוח בע"מ', '5', '0000000000000018', 'דנה',
    acc('C-4004', 'פרופיל הדור החדש', '2',
        [(2, 20000, 'אשראי ואג"ח', CLAL)], [(2, 2, 20000)], [(1, '2.0000')], '0.1700')))

open('SYNTHETIC_client_A_KGM.xml', 'w', encoding='utf-8').write(a)
open('SYNTHETIC_family_ING.xml', 'w', encoding='utf-8').write(b)
print('ok')
