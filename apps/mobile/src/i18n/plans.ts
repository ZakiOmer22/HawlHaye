import { usePrefs } from "../prefs";
import type { Language } from "./types";

/** Texts of the Plan & usage tab. Kept in one file so they can be translated without touching the main dictionaries. */
const en = {
  title: "Plan & usage",
  yourPlan: "Your plan",
  current: "Current plan",
  paidUntil: "Paid until {date}",
  notBilled: "Not billed",
  usage: "What you are using",
  users: "Users",
  offices: "Offices",
  storage: "Storage",
  subOrgs: "Sub-organisations",
  unlimited: "Unlimited",
  nearLimit: "{what} is almost full ({pct}%). Upgrade before it blocks new work.",
  atLimit: "{what} is full. New items of this kind are blocked until you upgrade.",
  storageFull: "Storage is full. New uploads are blocked until you upgrade or add storage.",
  compare: "Compare plans",
  perMonth: "/month",
  free: "Free",
  tag_FREE: "Try the system",
  tag_STARTER: "One department or a small team",
  tag_BUSINESS: "A full faculty or company, with sub-organisations",
  tag_ENTERPRISE: "A whole university or group, no limits",
  upgradeHint:
    "To upgrade, pick a plan in Billing below. The new limits apply straight after payment.",
  upgradeAdmin: "Only an administrator can change the plan.",
  needMore: "Need more storage without changing plan? Ask us to add storage to your account.",
  subOrgsTitle: "Sub-organisations",
  loading: "Loading…",
  loadError: "Could not load your plan.",
  usersN: "{n} users",
  officesN: "{n} offices",
  storageN: "{n} storage",
  subOrgsN: "{n} sub-organisations",
  suspended: "Suspended",
  active: "Active",
};
type K = keyof typeof en;

const so: Record<K, string> = {
  title: "Qorshaha iyo isticmaalka",
  yourPlan: "Qorshahaaga",
  current: "Qorshaha hadda",
  paidUntil: "La bixiyay ilaa {date}",
  notBilled: "Lacag lagama qaado",
  usage: "Waxa aad isticmaalayso",
  users: "Isticmaalayaal",
  offices: "Xafiisyo",
  storage: "Kaydka",
  subOrgs: "Hay'ado hoose",
  unlimited: "Aan xad lahayn",
  nearLimit: "{what} waa ku dhowaad buuxaa ({pct}%). Kor u qaad ka hor inta aysan shaqada joojin.",
  atLimit: "{what} waa buuxaa. Wax cusub oo noocan ah waa la xannibay ilaa aad kor u qaado.",
  storageFull:
    "Kaydku waa buuxaa. Soo gelinta faylasha waa la xannibay ilaa aad kor u qaado ama kayd ku dartid.",
  compare: "Barbar dhig qorshayaasha",
  perMonth: "/bishii",
  free: "Bilaash",
  tag_FREE: "Tijaabi nidaamka",
  tag_STARTER: "Waax ama koox yar",
  tag_BUSINESS: "Kulliyad buuxda ama shirkad, leh hay'ado hoose",
  tag_ENTERPRISE: "Jaamacad ama koox dhan, xad la'aan",
  upgradeHint:
    "Si aad kor ugu qaado, dooro qorshe 'Lacag bixinta' ku hoose. Xadka cusub wuxuu bilaabmaa isla marka la bixiyo.",
  upgradeAdmin: "Maamulaha keliya ayaa beddeli kara qorshaha.",
  needMore:
    "Ma u baahan tahay kayd dheeraad ah adigoon qorshaha beddelin? Nala soo xiriir si kayd loogu daro akoonkaaga.",
  subOrgsTitle: "Hay'ado hoose",
  loading: "Waa la rarayaa…",
  loadError: "Qorshahaaga lama soo qaadi karo.",
  usersN: "{n} isticmaale",
  officesN: "{n} xafiis",
  storageN: "{n} kayd",
  subOrgsN: "{n} hay'ad hoose",
  suspended: "La hakiyay",
  active: "Shaqaynaya",
};

const ar: Record<K, string> = {
  title: "الخطة والاستخدام",
  yourPlan: "خطتك",
  current: "الخطة الحالية",
  paidUntil: "مدفوعة حتى {date}",
  notBilled: "بدون فوترة",
  usage: "ما تستخدمه الآن",
  users: "المستخدمون",
  offices: "المكاتب",
  storage: "التخزين",
  subOrgs: "المؤسسات الفرعية",
  unlimited: "غير محدود",
  nearLimit: "{what} شبه ممتلئ ({pct}%). قم بالترقية قبل أن يتوقف العمل.",
  atLimit: "{what} ممتلئ. تم إيقاف إضافة عناصر جديدة من هذا النوع حتى تقوم بالترقية.",
  storageFull: "التخزين ممتلئ. تم إيقاف الرفع حتى تقوم بالترقية أو إضافة مساحة.",
  compare: "قارن الخطط",
  perMonth: "/شهريًا",
  free: "مجانًا",
  tag_FREE: "جرّب النظام",
  tag_STARTER: "قسم واحد أو فريق صغير",
  tag_BUSINESS: "كلية كاملة أو شركة مع مؤسسات فرعية",
  tag_ENTERPRISE: "جامعة أو مجموعة كاملة بلا حدود",
  upgradeHint: "للترقية اختر خطة في قسم الفوترة أدناه. تُطبَّق الحدود الجديدة فور الدفع.",
  upgradeAdmin: "المسؤول فقط يمكنه تغيير الخطة.",
  needMore: "تحتاج مساحة أكبر دون تغيير الخطة؟ اطلب منا إضافة مساحة إلى حسابك.",
  subOrgsTitle: "المؤسسات الفرعية",
  loading: "جارٍ التحميل…",
  loadError: "تعذّر تحميل خطتك.",
  usersN: "{n} مستخدم",
  officesN: "{n} مكتب",
  storageN: "{n} تخزين",
  subOrgsN: "{n} مؤسسة فرعية",
  suspended: "موقوفة",
  active: "نشطة",
};

const DICT: Record<Language, Record<K, string>> = { en, so, ar };

export function usePlanText() {
  const { language } = usePrefs();
  return (key: K, vars?: Record<string, string | number>) => {
    let s = DICT[language]?.[key] ?? en[key];
    for (const [k, v] of Object.entries(vars ?? {})) s = s.replace(`{${k}}`, String(v));
    return s;
  };
}
