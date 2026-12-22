export type Edition = "EDUCATION" | "BUSINESS";

/**
 * Business-edition vocabulary. The data model keeps its role names (DEAN, FACULTY_COORDINATOR...),
 * only what people read changes. Order matters: longer phrases first.
 */
const BUSINESS_TERMS: [RegExp, string][] = [
  [/Faculty Coordinators/g, "Department Managers"],
  [/Faculty Coordinator/g, "Department Manager"],
  [/faculty coordinators/g, "department managers"],
  [/faculty coordinator/g, "department manager"],
  [/Labs Coordinator/g, "Operations Manager"],
  [/labs coordinator/g, "operations manager"],
  [/Lab Technicians/g, "Team Members"],
  [/Lab Technician/g, "Team Member"],
  [/lab technicians/g, "team members"],
  [/lab technician/g, "team member"],
  [/Deputy Dean/g, "Deputy Director"],
  [/deputy dean/g, "deputy director"],
  [/\bDeans\b/g, "Directors"],
  [/\bDean\b/g, "Director"],
  [/\bdean\b/g, "director"],
  [/Faculties/g, "Departments"],
  [/faculties/g, "departments"],
  [/Faculty/g, "Department"],
  [/faculty/g, "department"],
  [/Laboratories/g, "Operations teams"],
  [/laboratories/g, "operations teams"],
  [/Laboratory/g, "Operations"],
  [/laboratory/g, "operations"],
  [/\bLabs\b/g, "Operations"],
  [/\blabs\b/g, "operations"],
  [/\bLab\b/g, "Operations"],
  [/\blab\b/g, "operations"],
  [/University/g, "Organisation"],
  [/university/g, "organisation"],
  [/Institutional/g, "Business"],
  [/institutional/g, "business"],
  [/Institution/g, "Organisation"],
  [/institution/g, "organisation"],
  [/CECIT/g, "your organisation"],
  [/\bAcademic\b/g, "Work"],
  [/Transforming Education/g, "Transforming Business"],
];

/** Somali business vocabulary (longest phrases first). */
const BUSINESS_TERMS_SO: [RegExp, string][] = [
  [/Beddelidda Waxbarashada/g, "Beddelidda Ganacsiga"],
  [/Isuduwaha Kuliyadda/g, "Maamulaha Waaxda"],
  [/Isuduwaha Shaybaadhka/g, "Maamulaha Hawlgallada"],
  [/Farsamayaqaan Shaybaadhka/g, "Xubin Kooxda"],
  [/Guddoomiyaha/g, "Agaasimaha"],
  [/Guddoomiye/g, "Agaasime"],
  [/Kuxigeenka/g, "Agaasime Ku-xigeenka"],
  [/Kuxigeen/g, "Agaasime Ku-xigeen"],
  [/kuliyadaha/g, "waaxyaha"],
  [/Kuliyadda/g, "Waaxda"],
  [/kuliyadda/g, "waaxda"],
  [/Kuliyad/g, "Waax"],
  [/kuliyad/g, "waax"],
  [/shaybaadhka/g, "hawlgallada"],
  [/Shaybaadhka/g, "Hawlgallada"],
  [/Shaybaadh/g, "Hawlgal"],
  [/shaybaadh/g, "hawlgal"],
  [/jaamacadda/g, "hay'adda"],
  [/Jaamacadda/g, "Hay'adda"],
  [/jaamacad/g, "hay'ad"],
  [/Jaamacad/g, "Hay'ad"],
  [/machadka/g, "hay'adda"],
  [/Machadka/g, "Hay'adda"],
  [/machad/g, "hay'ad"],
  [/Machad/g, "Hay'ad"],
  [/Waxbarashada/g, "Ganacsiga"],
  [/Tacliim/g, "Shaqo"],
];

/** Arabic business vocabulary (longest phrases first). */
const BUSINESS_TERMS_AR: [RegExp, string][] = [
  [/تحويل التعليم/g, "تحويل الأعمال"],
  [/الأكاديمي/g, "العمل"],
  [/نائب العميد/g, "نائب المدير"],
  [/منسق الكلية/g, "مدير القسم"],
  [/منسق المختبرات/g, "مدير العمليات"],
  [/فني المختبر/g, "عضو الفريق"],
  [/العميد/g, "المدير"],
  [/الكليات/g, "الأقسام"],
  [/الكلية/g, "القسم"],
  [/كلية/g, "قسم"],
  [/المختبرات/g, "العمليات"],
  [/المختبر/g, "العمليات"],
  [/مختبر/g, "عمليات"],
  [/الجامعة/g, "المنشأة"],
  [/جامعة/g, "منشأة"],
  [/التعليم/g, "الأعمال"],
  [/أكاديمي/g, "العمل"],
];

export function businessify(s: string): string {
  let out = s;
  for (const [re, to] of BUSINESS_TERMS) out = out.replace(re, to);
  return out;
}

/** The bare "Deputy" role key reads better in full. */
const EXACT: Record<string, string> = { Deputy: "Deputy Director" };

const EXACT_AR: Record<string, string> = { النائب: "نائب المدير" };
const EXACT_SO: Record<string, string> = {};

function apply(s: string, terms: [RegExp, string][]): string {
  let out = s;
  for (const [re, to] of terms) out = out.replace(re, to);
  return out;
}

/** Edition-aware wording. `lang` picks the vocabulary table; default English. */
export function termFor(
  edition: Edition | undefined,
  s: string,
  lang: "en" | "so" | "ar" = "en",
): string {
  if (edition !== "BUSINESS") return s;
  if (lang === "ar") return EXACT_AR[s] ?? apply(s, BUSINESS_TERMS_AR);
  if (lang === "so") return EXACT_SO[s] ?? apply(s, BUSINESS_TERMS_SO);
  return EXACT[s] ?? businessify(s);
}

const ROLES: Record<string, string> = {
  DEAN: "Dean",
  DEPUTY: "Deputy Dean",
  FACULTY_COORDINATOR: "Faculty Coordinator",
  LABS_COORDINATOR: "Labs Coordinator",
  ADMINISTRATOR: "Administrator",
  LAB_TECHNICIAN: "Lab Technician",
  OFFICE_ADMIN: "Office Admin",
};

export type RoleLabels = Partial<Record<string, string>>;
let overrides: RoleLabels = {};
/** Org-defined role names (set once per session from /auth/me). Display only. */
export function setRoleOverrides(o: RoleLabels | null | undefined): void {
  overrides = o ?? {};
}

/** Display name of a role: the org's own name if set, else the edition default. */
export function roleLabel(role: string, edition?: Edition): string {
  const custom = overrides[role]?.trim();
  return custom || termFor(edition, ROLES[role] ?? role);
}
