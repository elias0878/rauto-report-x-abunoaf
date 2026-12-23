import type { Post } from "./types";

const FORMS = "https://help.x.com/en/forms/";
const SAFETY = "safety-and-sensitive-content/";
export const REPORT_POLICY = "https://help.x.com/en/rules-and-policies/authenticity";

export interface Variant {
  id: string;
  label: string;
  path: string;
}
export interface ReportCategory {
  id: string;
  title: string;
  desc: string;
  /** posts: نموذج بروابط منشورات · account: بلاغ عن حساب · inapp: من داخل X فقط */
  mode: "posts" | "account" | "inapp";
  path: string;
  variants?: Variant[];
  /** أقصى عدد روابط يقبله النموذج في كل بلاغ، و0 تعني كل الروابط في بلاغ واحد */
  limit: number;
  limitFixed?: boolean;
  policyEn: string;
  warning?: string;
  /** النموذج يطلب توقيعاً بالاسم الكامل */
  signature?: boolean;
  /** سؤال «نوع المحتوى»: [النص في النموذج، ترجمته] */
  kinds?: [string, string][];
  /** إقرارات إلزامية في النموذج، يوافق عليها المستخدم هنا أولاً (المعرّفات في CONSENTS داخل fill.js) */
  consents?: { id: string; text: string }[];
  hold?: boolean;
}

const targets = (form: string): Variant[] => [
  { id: "other", label: "يستهدف شخصاً آخر أو مجموعة", path: `${SAFETY}${form}/somebody-else` },
  { id: "me", label: "يستهدفني أنا", path: `${SAFETY}${form}/me` },
];

export const REPORT_CATEGORIES: ReportCategory[] = [
  { id: "abuse", title: "إساءة وتحرش", desc: "تنمر، مضايقة متكررة، استهداف أشخاص أو تحريض على استهدافهم", mode: "posts", path: `${SAFETY}abuse`, variants: targets("abuse"), limit: 5, limitFixed: true, policyEn: "Abuse and Harassment" },
  { id: "hate", title: "خطاب الكراهية", desc: "مهاجمة أشخاص بسبب العرق أو الدين أو الجنس أو الإعاقة ونحوها", mode: "posts", path: `${SAFETY}hateful-conduct`, variants: targets("hateful-conduct"), limit: 5, policyEn: "Hateful Conduct" },
  { id: "violent", title: "تهديد وعنف", desc: "تهديد بالإيذاء، تمني الأذى، تحريض على العنف أو تمجيده", mode: "posts", path: `${SAFETY}violent-threats`, variants: targets("violent-threats"), limit: 5, policyEn: "Violent Speech", warning: "إذا كان التهديد جدياً أو يعرّض أحداً للخطر فأبلغ الشرطة فوراً أيضاً." },
  {
    id: "private",
    title: "معلومات خاصة",
    desc: "نشر عنوان أو هاتف أو هوية أو صور خاصة دون إذن (Doxxing)",
    mode: "posts",
    path: `${SAFETY}private-information`,
    variants: [...targets("private-information"), { id: "rep", label: "أنا ممثل مفوّض عن المتضرر", path: `${SAFETY}private-information/auth-to-rep` }],
    limit: 5,
    signature: true,
    kinds: [
      ["Contact Information (such as personal email address or phone number)", "بيانات تواصل (بريد أو هاتف)"],
      ["Location Information (such as a home address)", "موقع (عنوان المنزل)"],
      ["Financial Information (such as credit card number)", "بيانات مالية (بطاقة ائتمان)"],
      ["Identification Information (such as a government-issued ID)", "وثيقة هوية"],
      ["Medical Information (such as medical records, Biometric scan)", "بيانات طبية"],
      ["A sexual, nude, or intimate photo/video of me or someone without permission", "صورة أو فيديو حميم دون إذن"],
      ["A photo/video of me that I do not want on the platform", "صورة أو فيديو لي لا أريد نشره"],
    ],
    consents: [{ id: "authorized", text: "البلاغ يخص معلومات شخصية لي، أو لشخص أنا مفوّض بتمثيله." }],
    policyEn: "Private Information",
  },
  { id: "selfharm", title: "إيذاء النفس", desc: "منشورات تشير إلى نية انتحار أو تشجع على إيذاء النفس", mode: "posts", path: `${SAFETY}self-harm`, limit: 5, limitFixed: true, policyEn: "Suicide and Self-Harm", warning: "إن كان هناك خطر وشيك على حياة شخص فاتصل بالطوارئ المحلية فوراً." },
  { id: "cse", title: "استغلال الأطفال", desc: "أي محتوى يستغل القاصرين جنسياً — أولوية قصوى", mode: "posts", path: `${SAFETY}cse`, limit: 0, limitFixed: true, policyEn: "Child Safety", warning: "لا تحمّل المحتوى ولا تصوّره ولا تعيد مشاركته. أرسل الروابط فقط، وأبلغ أيضاً report.cybertip.org أو الشرطة." },
  {
    id: "takeitdown",
    title: "صور حميمة دون رضا",
    desc: "نشر أو تهديد بنشر وسائط حميمة (نموذج Take It Down)",
    mode: "posts",
    path: `${SAFETY}take-it-down`,
    variants: [
      { id: "me", label: "المحتوى يخصني", path: `${SAFETY}take-it-down/me` },
      { id: "rep", label: "أنا ممثل مفوّض", path: `${SAFETY}take-it-down/authorized-rep` },
    ],
    limit: 5,
    signature: true,
    consents: [{ id: "nonconsent", text: "أعتقد بحسن نية أن هذه المواد الحميمة نُشرت دون موافقتي، أو دون موافقة من أنا مفوّض بتمثيله." }],
    policyEn: "Non-Consensual Intimate Content",
  },
  { id: "illegal", title: "نشاط غير قانوني", desc: "بيع ممنوعات أو أسلحة، احتيال، وغيرها من السلع والخدمات المنظمة", mode: "posts", path: `${SAFETY}illegal-regulated-behaviors`, limit: 5, policyEn: "Illegal or Regulated Goods and Services" },
  {
    id: "impersonation",
    title: "انتحال شخصية",
    desc: "حساب يتظاهر بأنه أنت أو جهة تمثلها أو شخص آخر",
    mode: "account",
    path: "authenticity/impersonation",
    variants: [
      { id: "me", label: "ينتحل شخصيتي", path: "authenticity/impersonation/me-or-someone-i-represent/i-am-being-impersonated" },
      { id: "rep", label: "ينتحل شخصاً أمثّله", path: "authenticity/impersonation/me-or-someone-i-represent/someone-i-represent" },
      { id: "org", label: "ينتحل شركتي أو علامتي", path: "authenticity/impersonation/my-company-brand-or-org" },
      { id: "other", label: "ينتحل شخصاً آخر", path: "authenticity/impersonation/someone-else" },
    ],
    limit: 1,
    limitFixed: true,
    policyEn: "Misleading and Deceptive Identities",
  },
  { id: "underage", title: "مستخدم قاصر", desc: "حساب يبدو أن صاحبه دون السن المسموح", mode: "account", path: `${SAFETY}underage-user`, limit: 1, limitFixed: true, policyEn: "Underage Users" },
  { id: "spam", title: "سبام وتلاعب", desc: "منشورات مزعجة أو احتيالية أو حسابات آلية — تُبلّغ من داخل X", mode: "inapp", path: "authenticity/spam", limit: 1, limitFixed: true, policyEn: "Platform Manipulation and Spam" },
  { id: "copyright", title: "حقوق النشر (DMCA)", desc: "لصاحب الحق أو وكيله فقط: محتواك منشور دون إذن", mode: "posts", path: "ipi/dmca", limit: 0, hold: true, policyEn: "Copyright", warning: "بلاغ DMCA إقرار قانوني، وقد تُرسل بياناتك إلى صاحب الحساب المُبلَّغ عنه." },
];
export const reportCategory = (id: string) => REPORT_CATEGORIES.find((c) => c.id === id);
export const formUrl = (c: ReportCategory, variant: string) => FORMS + (c.variants?.find((v) => v.id === variant)?.path ?? c.path);

export function batches<T>(items: T[], size: number): T[][] {
  if (size <= 0) return items.length ? [items] : [];
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}

export const template = (c: ReportCategory, lang: "ar" | "en", handle: string) =>
  lang === "en"
    ? `I am reporting content from @${handle} that I believe violates X's ${c.policyEn} policy.\n\nWhat is happening: [WRITE here what you saw, who is targeted, and since when]`
    : `أبلغ عن محتوى من الحساب @${handle} أرى أنه يخالف سياسة "${c.title}" في X.\n\nما الذي يحدث: [اكتب هنا ما رأيته، ومن المستهدف، ومنذ متى]`;
/** يحل محله اسم كل حساب عند الإبلاغ عن عدة حسابات بوصف واحد */
export const ACCOUNT_TOKEN = "{الحساب}";
export const hasPlaceholder = (text: string) => /\[[^\]]*(اكتب|WRITE)[^\]]*\]/i.test(text);

export function groupByAuthor(posts: Post[]): [string, Post[]][] {
  const map = new Map<string, Post[]>();
  for (const p of posts) {
    const g = map.get(p.author.handle);
    if (g) g.push(p);
    else map.set(p.author.handle, [p]);
  }
  return [...map].sort((a, b) => b[1].length - a[1].length);
}
