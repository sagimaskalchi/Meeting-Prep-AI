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
      idNumber: ['MISPAR-ZIHUY-LAKOACH', 'MISPAR-ZIHUY'],
      firstName: ['SHEM-PRATI'],
      lastName: ['SHEM-MISHPACHA'],
      birthDate: ['TAARICH-LEDA']
    },
    account: {
      number: ['MISPAR-POLISA-O-HESHBON'],
      planName: ['SHEM-TOCHNIT'],
      status: ['STATUS-POLISA-O-CHESHBON'],
      joinDate: ['TAARICH-HITZTARFUT-MUTZAR', 'TAARICH-HITZTARFUT-RISHON'],
      valueDate: ['TAARICH-ERECH-TZVIROT', 'TAARICH-NECHONUT'],
      totalBalance: ['TOTAL-CHISACHON-MTZBR', 'TOTAL-CHISACHON-MITZTABER'],
      feeOnBalance: ['SHEUR-DMEI-NIHUL-TZVIRA', 'SHIUR-DMEI-NIHUL-TZVIRA', 'SHEUR-DMEI-NIHUL-MITZVIRA'],
      feeOnDeposit: ['SHEUR-DMEI-NIHUL-HAFKADA', 'SHIUR-DMEI-NIHUL-HAFKADA', 'SHEUR-DMEI-NIHUL-MEHAFKADA'],
      monthlyDeposit: ['SCHUM-HAFKADA-CHODSHI', 'SACH-HAFKADA-CHODSHIT', 'TOTAL-HAFKADA-CHODSHIT']
    },
    track: {
      code: ['KOD-MASLUL-HASHKAA'],
      name: ['SHEM-MASLUL-HASHKAA'],
      balance: ['SCHUM-TZVIRA-BAMASLUL', 'SACH-TZVIRA-BAMASLUL']
    }
  },

  // סוגי מוצר שהמערכת מכירה (התווית מוצגת ללקוח)
  productTypes: {
    pension:   { label: 'קרן פנסיה',          dataset: 'pensia' },
    gemel:     { label: 'קופת גמל',           dataset: 'gemel' },
    hishtalmut:{ label: 'קרן השתלמות',        dataset: 'gemel' },
    gemelInvest:{ label: 'גמל להשקעה',        dataset: 'gemel' },
    managers:  { label: 'ביטוח מנהלים',       dataset: 'bituach' },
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
