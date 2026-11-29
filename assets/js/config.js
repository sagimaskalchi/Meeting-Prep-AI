/*
 * הגדרות המערכת: מקורות הנתונים הרשמיים ומיפוי שדות קבצי המסלקה.
 *
 * עיקרון: המערכת לעולם לא "מנחשת". אם שדה לא נמצא באחד מהשמות המוכרים
 * כאן - הוא מסומן כחסר ונשאלת שאלה למשתמש. אפשר להוסיף שמות תגיות חלופיים
 * לרשימות האלה בלי לשנות שום קוד אחר.
 */
window.MP = window.MP || {};

MP.config = {
  // ---- מקורות רשמיים: רשות שוק ההון, דרך פורטל הנתונים הממשלתי data.gov.il ----
  gov: {
    apiBase: 'https://data.gov.il/api/3/action/datastore_search',
    datasets: {
      gemel:   { id: 'a30dcbea-a1d2-482c-ae29-8f781f5025fb', label: 'גמל-נט',   url: 'https://gemelnet.cma.gov.il' },
      pensia:  { id: '6d47d6b5-cb08-488b-b333-f1e717b1e1bd', label: 'פנסיה-נט', url: 'https://pensyanet.cma.gov.il' },
      bituach: { id: 'c6c62cc7-fe02-4b18-8f3e-813abfbb4647', label: 'ביטוח-נט', url: 'https://employersinfocmp.cma.gov.il' }
    },
    // תוקף מטמון לנתוני קופות (ציבוריים) - שעות
    cacheHours: 24
  },

  // ---- מיפוי תגיות XML של ממשק המסלקה ----
  // לכל שדה לוגי: רשימת שמות תגיות אפשריים, לפי סדר עדיפות.
  xml: {
    // רמת "חשבון / פוליסה" - יחידת המוצר
    accountNode: ['HeshbonOPolisa'],
    // רמת המסלול בתוך החשבון
    trackNode: ['PerutMasluleiHashkaa'],
    // יצרן (גוף מנהל) - בדרך כלל אב קדמון של החשבון
    producerNode: ['YeshutYatzran'],
    productNode: ['Mutzar'],
    clientNode: ['YeshutLakoach'],
    header: {
      fileDate: ['TAARICH-BITZUA', 'TAARICH-IDKUN-NETUNIM'],
      senderName: ['SHEM-SHOLEACH']
    },
    producer: {
      id: ['KOD-MEZAHE-YATZRAN'],
      name: ['SHEM-YATZRAN']
    },
    product: {
      typeCode: ['SUG-MUTZAR']
    },
    client: {
      idNumber: ['MISPAR-ZIHUY-LAKOACH'],
      firstName: ['SHEM-PRATI'],
      lastName: ['SHEM-MISHPACHA'],
      birthDate: ['TAARICH-LEYDA', 'TAARICH-LEDA']
    },
    account: {
      number: ['MISPAR-POLISA-O-HESHBON'],
      planName: ['SHEM-TOCHNIT'],
      status: ['STATUS-POLISA-O-CHESHBON'],
      joinDate: ['TAARICH-HITZTARFUT-RISHON', 'TAARICH-HITZTARFUT-MUTZAR'],
      valueDate: ['TAARICH-NECHONUT', 'TAARICH-ERECH-TZVIROT'],
      ytdReturn: ['SHEUR-TSUA-NETO'],
      monthlyDeposit: ['SCHUM-HAFKADA-CHODSHI']
    },
    // יתרות: BlockItrot > Yitrot (לפי תאריך) > PerutYitrot (שורה לכל רכיב).
    // סך הצבירה = סכום TOTAL-CHISACHON-MTZBR בשורות של תאריך הערך האחרון.
    balances: {
      groupNode: ['Yitrot'],
      groupDate: ['TAARICH-ERECH-TZVIROT'],
      rowNode: ['PerutYitrot'],
      amount: ['TOTAL-CHISACHON-MTZBR'],
      kindCode: ['KOD-SUG-ITRA']
    },
    // KOD-SUG-ITRA -> הוני/קצבתי.
    // 1 ו-2 אומתו מול קובץ אמיתי: סכומי השורות זהים ל"הון צפוי"/"קצבה" בבלוק YitraLefiGilPrisha.
    // קודים אחרים (למשל 3) - לא ידועים: המערכת שואלת ושומרת את התשובה במחשב.
    balanceKindCodes: { '1': 'capital', '2': 'annuity' },
    // דמי ניהול: MivneDmeiNihul > PerutMivneDmeiNihul, SUG-HOTZAA: 1 = מצבירה, 2 = מהפקדה
    // (אומת מול דוח המסלקה). חשוב: SHEUR-DMEI-NIHUL-TZVIRA ב-HotzaotBafoalLehodeshDivoach
    // הוא שיעור חודשי בפועל - משמש רק לבקרה (×12), לא כשיעור השנתי.
    fees: {
      structureNode: ['PerutMivneDmeiNihul'],
      kind: ['SUG-HOTZAA'],
      rate: ['SHEUR-DMEI-NIHUL'],
      kindBalance: '1',
      kindDeposit: '2',
      trackBalance: ['SHEUR-DMEI-NIHUL-HISACHON'],
      trackDeposit: ['SHEUR-DMEI-NIHUL-HAFKADA'],
      monthlyActualNode: ['HotzaotBafoalLehodeshDivoach'],
      monthlyActualBalance: ['SHEUR-DMEI-NIHUL-TZVIRA']
    },
    // תחזית לגיל פרישה (לפי היצרן): Kupa עם SUG-KUPA=1 נושאת קצבה חודשית צפויה
    projection: {
      node: ['YitraLefiGilPrisha'],
      age: ['GIL-PRISHA'],
      kupaNode: ['Kupa'],
      kupaType: ['SUG-KUPA'],
      monthlyPension: ['KITZVAT-HODSHIT-TZFUYA'],
      assumedReturn: ['ACHUZ-TSUA-BATACHAZIT']
    },
    track: {
      code: ['KOD-MASLUL-HASHKAA'],
      name: ['SHEM-MASLUL-HASHKAA'],
      balance: ['SCHUM-TZVIRA-BAMASLUL']
    },
    // מספר המסלול במאגר הרשמי = 6 הספרות האחרונות של KOD-MASLUL-HASHKAA
    // (אומת: ...007210 -> גמל-נט 7210, ...000471 -> ביטוח-נט 471). מאומת תמיד גם לפי שם.
    fundIdDigits: 6
  },

  // קוד SUG-MUTZAR -> סוג מוצר, לפי שמות המוצרים בדוח המסלקה עצמו. קוד שלא כאן - נשאל.
  typeCodes: { '3': 'gemel', '5': 'pureSavings' },
  // STATUS-POLISA-O-CHESHBON - רק ערכים שאומתו מול דוח המסלקה
  statusCodes: { '2': 'לא פעיל' },

  // סוגי מוצר שהמערכת מכירה (התווית מוצגת ללקוח)
  productTypes: {
    pension:   { label: 'קרן פנסיה',          dataset: 'pensia' },
    gemel:     { label: 'קופת גמל',           dataset: 'gemel' },
    hishtalmut:{ label: 'קרן השתלמות',        dataset: 'gemel' },
    gemelInvest:{ label: 'גמל להשקעה',        dataset: 'gemel' },
    managers:  { label: 'ביטוח מנהלים',       dataset: 'bituach' },
    pureSavings:{ label: 'פוליסת חיסכון טהור', dataset: 'bituach' },
    savingsPolicy:{ label: 'פוליסת חיסכון',   dataset: 'bituach' },
    other:     { label: 'אחר',                dataset: null }
  },

  // סיווג סוג מוצר לפי FUND_CLASSIFICATION של המקור הרשמי (ראיה רשמית, לא ניחוש)
  govClassificationToType: [
    { match: /השתלמות/, type: 'hishtalmut' },
    { match: /גמל להשקעה/, type: 'gemelInvest' },
    { match: /תגמולים|פיצויים|מרכזית|חיסכון לכל ילד|ילד/, type: 'gemel' },
    { match: /קרנות חדשות|קרן חדשה|כללית|משלימה|מקיפה|ותיקות/, type: 'pension' }
  ],

  // הוני/קצבתי: ברירת מחדל רק כשהכלל חד-משמעי. בכל מקרה אחר - שאלה למשתמש.
  payoutDefaults: {
    pension: 'annuity',
    hishtalmut: 'capital',
    gemelInvest: 'capital'
    // gemel / managers / savingsPolicy - תלוי בתקופת ההפקדות: לא נקבע אוטומטית
  }
};
