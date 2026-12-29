import type { Post } from "./types";

const FORMS = "https://help.x.com/en/forms/";
const SAFETY = "safety-and-sensitive-content/";
export const REPORT_POLICY = "https://help.x.com/en/rules-and-policies/authenticity";
/** أقصى تغريدات يمكن وضعها في «بلاغ» واحد بمعنى الأداة، تُرسل في نموذج واحد كما حددها المستخدم */
export const MAX_PER_REPORT = 1000;
export const DEFAULT_PER_REPORT = 5;

export interface Variant {
  id: string;
  label: string;
  path: string;
}
/** قائمة خيارات يملؤها المستخدم هنا ويحدّدها المحرك في النموذج. القيمة هي النص الإنجليزي كما يظهر في help.x.com */
export interface ReportSelect {
  id: string;
  label: string;
  options: [string, string][];
  required?: boolean;
}
export interface ReportCategory {
  id: string;
  title: string;
  desc: string;
  /** posts: نموذج بروابط منشورات · account: بلاغ عن حساب · inapp: من داخل X فقط */
  mode: "posts" | "account" | "inapp";
  path: string;
  variants?: Variant[];
  /** أقصى عدد روابط يقبله نموذج X في إرسال واحد، و0 تعني بلا حد معروف */
  limit: number;
  policyEn: string;
  warning?: string;
  /** النموذج الأوروبي DSA */
  eu?: boolean;
  /** النموذج يطلب توقيعاً بالاسم الكامل */
  signature?: boolean;
  /** سؤال «نوع المحتوى»: [النص في النموذج، ترجمته] */
  kinds?: [string, string][];
  /** قوائم خيارات أخرى في النموذج (دول وأسباب قانونية ونوع عمل...) */
  selects?: ReportSelect[];
  /** تصنيفات فرعية تظهر بعد اختيار سبب DSA، مفاتيحها نص السبب كما في النموذج */
  subcategories?: Record<string, string[]>;
  /** إقرارات إلزامية في النموذج، يوافق عليها المستخدم هنا أولاً (المعرّفات في CONSENTS داخل fill.js) */
  consents?: { id: string; text: string }[];
  hold?: boolean;
}

const targets = (form: string): Variant[] => [
  { id: "other", label: "يستهدف شخصاً آخر أو مجموعة", path: `${SAFETY}${form}/somebody-else` },
  { id: "me", label: "يستهدفني أنا", path: `${SAFETY}${form}/me` },
];

/** دول الاتحاد الأوروبي كما في نموذج DSA، مع خيار «في الاتحاد الأوروبي» العام */
export const EU_COUNTRIES: [string, string][] = [
  ["Austria", "النمسا"], ["Belgium", "بلجيكا"], ["Bulgaria", "بلغاريا"], ["Cyprus", "قبرص"],
  ["Czech Republic", "التشيك"], ["Germany", "ألمانيا"], ["Denmark", "الدنمارك"], ["Estonia", "إستونيا"],
  ["Spain", "إسبانيا"], ["Finland", "فنلندا"], ["France", "فرنسا"], ["Greece", "اليونان"],
  ["Croatia", "كرواتيا"], ["Hungary", "المجر"], ["Ireland", "أيرلندا"], ["Italy", "إيطاليا"],
  ["Lithuania", "ليتوانيا"], ["Luxembourg", "لوكسمبورغ"], ["Latvia", "لاتفيا"], ["Malta", "مالطا"],
  ["Netherlands", "هولندا"], ["Poland", "بولندا"], ["Portugal", "البرتغال"], ["Romania", "رومانيا"],
  ["Sweden", "السويد"], ["Slovenia", "سلوفينيا"], ["Slovakia", "سلوفاكيا"], ["In the EU", "في دول الاتحاد الأوروبي عموماً"],
];
/** الأسباب القانونية في نموذج DSA الخمسة عشر */
export const DSA_REASONS: [string, string][] = [
  ["Animal welfare", "رفاهية الحيوان"], ["Consumer information infringements", "انتهاكات معلومات المستهلك"],
  ["Cyber violence", "عنف إلكتروني"], ["Data protection & privacy violations", "حماية البيانات والخصوصية"],
  ["Illegal or harmful speech", "خطاب غير قانوني أو ضار"], ["Negative effects on civic discourse or elections", "آثار سلبية على الخطاب المدني أو الانتخابات"],
  ["Non-consensual behavior", "سلوك دون رضا"], ["Pornography or sexualized content", "إباحية أو محتوى جنسي"],
  ["Protection of minors", "حماية القاصرين"], ["Risk for public security", "خطر على الأمن العام"],
  ["Scams and fraud", "احتيال ونصب"], ["Scope of platform service", "نطاق خدمة المنصة"],
  ["Self-harm", "إيذاء النفس"], ["Unsafe and illegal products", "منتجات غير آمنة وغير قانونية"],
  ["Violence", "عنف"],
];
const DSA_SUBCATEGORIES: Record<string, string[]> = {
  "Animal welfare": ["Animal harm", "Unlawful sale of animals", "Other"],
  "Consumer information infringements": ["Hidden advertisement or commercial communication", "Insufficient information on traders", "Misleading information about goods and services", "Misleading information about the consumer’s rights", "Non-compliance with pricing regulations", "Other"],
  "Cyber violence": ["Cyber bullying and intimidation", "Cyber harassment", "Cyber incitement to hatred or violence", "Cyber stalking", "Cyber bullying and intimidation against girls", "Cyber harassment against women", "Cyber stalking against women", "Gendered disinformation", "Other"],
  "Data protection & privacy violations": ["Biometric data breach", "Data falsification", "Missing processing ground for data", "Right to be forgotten", "Other"],
  "Illegal or harmful speech": ["Defamation", "Discrimination", "Illegal incitement to violence and hatred (hate speech)", "Illegal incitement to violence and hatred against women", "Other"],
  "Negative effects on civic discourse or elections": ["Misinformation, disinformation, foreign information manipulation and interference", "Violation of EU law relevant to civic discourse or elections", "Violation of national law relevant to civic discourse or elections", "Other"],
  "Non-consensual behavior": ["Non-consensual (intimate) material sharing", "Non-consensual sharing of material containing deepfake or similar technology", "Non-consensual (intimate) material sharing against women", "Non-consensual sharing of material containing deepfake or similar technology against women", "Other"],
  "Pornography or sexualized content": ["Adult sexual material", "Adult nudity", "Other"],
  "Protection of minors": ["Age-specific restrictions concerning minors", "Child sexual abuse material", "Child sexual abuse material containing deepfake or similar technology", "Grooming/sexual enticement of minors", "Unsafe challenges", "Other"],
  "Risk for public security": ["Illegal organizations", "Risk for environmental damage", "Risk for public health", "Terrorist content", "Other"],
  "Scams and fraud": ["Impersonation or account hijacking", "Inauthentic accounts", "Inauthentic listings", "Inauthentic user reviews", "Phishing", "Pyramid schemes", "Other"],
  "Scope of platform service": ["Age-specific restrictions", "Geographical requirements", "Goods/services not permitted to be offered", "Language requirements", "Other"],
  "Self-harm": ["Content promoting eating disorders", "Self-mutilation", "Suicide", "Other"],
  "Unsafe and illegal products": ["Prohibited or restricted products", "Unsafe or non-compliant products", "Other"],
  Violence: ["Coordinated harm", "General calls or incitement to violence and/or hatred", "Human exploitation", "Human trafficking", "Trafficking in women and girls", "Other"],
};

export const REPORT_CATEGORIES: ReportCategory[] = [
  { id: "abuse", title: "إساءة وتحرش", desc: "تنمر، مضايقة متكررة، استهداف أشخاص أو تحريض على استهدافهم", mode: "posts", path: `${SAFETY}abuse`, variants: targets("abuse"), limit: 5, policyEn: "Abuse and Harassment" },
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
  { id: "selfharm", title: "إيذاء النفس", desc: "منشورات تشير إلى نية انتحار أو تشجع على إيذاء النفس", mode: "posts", path: `${SAFETY}self-harm`, limit: 5, policyEn: "Suicide and Self-Harm", warning: "إن كان هناك خطر وشيك على حياة شخص فاتصل بالطوارئ المحلية فوراً." },
  { id: "cse", title: "استغلال الأطفال", desc: "أي محتوى يستغل القاصرين جنسياً — أولوية قصوى", mode: "posts", path: `${SAFETY}cse`, limit: 300, policyEn: "Child Safety", warning: "لا تحمّل المحتوى ولا تصوّره ولا تعيد مشاركته. أرسل الروابط فقط، وأبلغ أيضاً report.cybertip.org أو الشرطة." },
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
    id: "dsa",
    title: "محتوى غير قانوني في أوروبا (DSA)",
    desc: "بلاغ قانوني أوروبي ضد محتوى يُعتقد أنه مخالف لقوانين دولة في الاتحاد الأوروبي",
    mode: "posts",
    path: "dsa/report?content_type=post",
    limit: 5,
    eu: true,
    selects: [
      { id: "country", label: "الدولة التي يخالف المحتوى قوانينها", options: EU_COUNTRIES, required: true },
      { id: "reason", label: "السبب القانوني للبلاغ", options: DSA_REASONS, required: true },
    ],
    subcategories: DSA_SUBCATEGORIES,
    policyEn: "Digital Services Act",
    warning: "نموذج DSA مخصص للمحتوى الذي تعتقد أنه غير قانوني داخل الاتحاد الأوروبي، ويطلب الدولة والسبب القانوني. التفاصيل في هذه الأداة محدودة بـ 240 حرفاً لأن X لا يقبل في خانة التفاصيل أكثر من ذلك غالباً.",
  },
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
    policyEn: "Misleading and Deceptive Identities",
  },
  { id: "underage", title: "مستخدم قاصر", desc: "حساب يبدو أن صاحبه دون السن المسموح", mode: "account", path: `${SAFETY}underage-user`, limit: 1, policyEn: "Underage Users" },
  { id: "spam", title: "سبام وتلاعب", desc: "منشورات مزعجة أو احتيالية أو حسابات آلية — تُبلّغ من داخل X", mode: "inapp", path: "authenticity/spam", limit: 1, policyEn: "Platform Manipulation and Spam" },
  {
    id: "copyright",
    title: "حقوق النشر (DMCA)",
    desc: "لصاحب الحق أو وكيله فقط: محتواك منشور دون إذن",
    mode: "posts",
    path: "ipi/dmca",
    variants: [
      { id: "owner", label: "أنا صاحب الحق", path: "ipi/dmca/copyright-owner" },
      { id: "rep", label: "أنا ممثل مفوّض عن صاحب الحق", path: "ipi/dmca/authorized-rep" },
      { id: "none", label: "غير ذلك", path: "ipi/dmca/none" },
    ],
    limit: 5,
    signature: true,
    selects: [
      {
        id: "workType",
        label: "نوع العمل الأصلي",
        options: [
          ["Text", "نصي"], ["Image/Photograph", "صورة/فوتوغراف"], ["Audio Recording", "تسجيل صوتي"],
          ["Video/Audiovisual Recording", "فيديو/سمعي بصري"], ["Other", "غير ذلك"],
        ],
      },
    ],
    hold: true,
    policyEn: "Copyright",
    warning: "بلاغ DMCA إقرار قانوني، وقد تُرسل بياناتك إلى صاحب الحساب المُبلَّغ عنه.",
  },
];
export const reportCategory = (id: string) => REPORT_CATEGORIES.find((c) => c.id === id);
export const formUrl = (c: ReportCategory, variant: string) => FORMS + (c.variants?.find((v) => v.id === variant)?.path ?? c.path);

/** يضبط عدد تغريدات البلاغ ضمن 1..1000 */
export const clampPerReport = (n: number) => Math.min(MAX_PER_REPORT, Math.max(1, Math.floor(n) || DEFAULT_PER_REPORT));
/** عدد روابط الإرسال الواحد كما حدده المستخدم يدوياً بالضبط (1..1000)، حتى لو تجاوز حد النموذج المعلن (c.limit):
 * عندها تملأ الإضافة خانة الروابط بالعدد كله في نموذج واحد دون تقسيم، وإن قصّ X الخانة أو رفض العدد تتوقف ولا ترسل ناقصاً. */
export const submitSize = (_c: ReportCategory, perReport: number) => clampPerReport(perReport);

export function batches<T>(items: T[], size: number): T[][] {
  if (size <= 0) return items.length ? [items] : [];
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}

/** أقصى طول لنص التفاصيل الذي نرسله: X لا يقبل في خانة التفاصيل أكثر من ~200–240 حرفاً غالباً */
export const REPORT_TEXT_MAX = 240;

/** فقرات خاصة بكل فئة تشرح وجه المخالفة باختصار، لتبقى الرسالة كلها ضمن حد X. تُراجَع دائماً قبل الإرسال، ويمكن تعديلها. */
const SPECIFIC: Record<string, [string, string]> = {
  abuse: [
    "تُظهر المنشورات نمطاً متكرراً من الاستهداف والإهانة أو التحريض على استهداف أشخاص، ما يرهب المستهدفين ويسكتهم.",
    "The linked posts repeatedly target, insult or incite against people, intimidating victims into silence.",
  ],
  hate: [
    "المحتوى يهاجم أشخاصاً بسبب العرق أو الدين أو الجنس أو الإعاقة بعبارات تحقيرية أو تحريضية ضد جماعة كاملة.",
    "The content attacks people over race, religion, sex or disability, demeaning or inciting against a whole group.",
  ],
  violent: [
    "المنشورات تتضمن تهديدات بالإيذاء الجسدي أو تحريضاً على العنف أو تمجيده، ما يعرّض المستهدفين لخطر حقيقي.",
    "The posts contain threats of physical harm, incitement to violence or its glorification, endangering those targeted.",
  ],
  private: [
    "المنشورات تنشر معلومات خاصة دون إذن أصحابها، ونوعها موضح في اختيار النوع. نشرها يعرّضهم للمضايقة وسرقة الهوية.",
    "The posts publish private information without consent; type is selected. Victims face harassment and identity theft.",
  ],
  selfharm: [
    "المنشورات تشجع على إيذاء النفس أو الانتحار أو تعبر عن نية واضحة لإيذائه، وهو محتوى قد يدفع الضعفاء لتقليده.",
    "The posts encourage self-harm/suicide or show clear intent to self-harm, risking imitation by vulnerable people.",
  ],
  cse: [
    "المنشورات تشير إلى استغلال جنسي للأطفال أو تعريض قاصرين لمحتوى جنسي، وهو جريمة جسيمة. أرسل الروابط فقط دون تحميل المحتوى.",
    "The posts point to child sexual exploitation or exposing minors to sexual content — a grave crime. Links only; please remove at once.",
  ],
  takeitdown: [
    "الوسائط الحميمة نُشرت أو يُهدَّد بنشرها دون رضا صاحبها، وأعتقد بحسن نية أنه نشر غير مصرح به يسبب أذى نفسياً جسيماً.",
    "Intimate media was shared or threatened without consent; I believe in good faith this is unauthorized and gravely harmful.",
  ],
  illegal: [
    "المنشورات تعرض أو تسهّل بيع سلع وخدمات محظورة أو منظمة دون ترخيص، سواء ممنوعات أو أسلحة، مما يعرّض المشترين للخطر.",
    "The posts offer or facilitate prohibited or regulated goods/services without a licence, endangering buyers and the public.",
  ],
  impersonation: [
    "الحساب ينتحل هوية شخص أو جهة لا يملكها ويقدّم نفسه كصاحبها، مما يضلل الجمهور ويعرّضه للاحتيال أو الإساءة.",
    "The account impersonates a person or organisation it does not own, misleading the public and enabling fraud or abuse.",
  ],
  underage: [
    "يبدو أن مشغّل الحساب دون الحد الأدنى لسن المنصة، وبقاؤه يعرّض قاصراً صغيراً لمخاطر تواصل غير آمن ومحتوى غير مناسب.",
    "The operator appears below the platform's minimum age; a young minor here risks unsafe contact and unsuitable content.",
  ],
  spam: [
    "الحساب أو المنشورات تنشر محتوى مزعجاً أو احتيالياً أو آلياً واسع النطاق يضر بثقة مستخدمي المنصة.",
    "The account or linked posts spread spammy, deceptive or automated content at scale, harming user trust.",
  ],
  copyright: [
    "أنا صاحب الحق في العمل الأصلي الموصوف في هذا النموذج أو وكيله المفوض، والمنشورات تنسخه دون إذني. أطلب إزالته وفق DMCA.",
    "I am the rights owner (or authorized agent) of the work described here; the linked posts copy it without permission. Remove under DMCA.",
  ],
  dsa: [
    "أبلغ عن محتوى أعتقد أنه غير قانوني في الاتحاد الأوروبي كما هو محدد بخيارات هذا النموذج، وأطلب فحصه وإزالته وإشعاري بالنتيجة.",
    "I report content I believe is illegal in the EU, as specified by this form's selections; please examine and remove it, and notify me.",
  ],
};

export interface TemplateOpts {
  count?: number;
  when?: string;
  kind?: string;
  reason?: string;
  country?: string;
  sub?: string;
}

export const template = (c: ReportCategory, lang: "ar" | "en", handle: string, o: TemplateOpts = {}) => {
  const spec = SPECIFIC[c.id];
  const body = spec ? (lang === "en" ? spec[1] : spec[0]) : "";
  const en = lang === "en";
  const intro = en ? `I am reporting @${handle} for ${c.policyEn} violations.` : `أبلّغ عن @${handle} أرى أنه يخالف سياسة «${c.title}».`;
  const closing = en ? "Please remove the violating content and review the account." : "أرجو مراجعة المنشورات والحساب واتخاذ إجراء مناسب وإشعاري بالنتيجة.";
  const shortClosing = en ? "Please remove it and review the account." : "أرجو المراجعة والإزالة وإشعاري بالنتيجة.";
  const countBit =
    o.count && o.count > 1
      ? en
        ? `${o.count} linked posts are included.`
        : `يشمل البلاغ ${o.count} ${o.count === 2 ? "منشوران" : o.count <= 10 ? "منشورات" : "منشوراً"}.`
      : "";
  const whenBit = o.when ? (en ? `Dates: ${o.when}.` : `التواريخ: ${o.when}.`) : "";
  const kindBit = o.kind ? (en ? `Type of information: ${o.kind}.` : `نوع المعلومات: ${o.kind}.`) : "";
  const countryBit = c.id === "dsa" && o.country ? (en ? `Country: ${o.country}.` : `الدولة: ${o.country}.`) : "";
  const reasonBit = c.id === "dsa" && o.reason ? (en ? `Legal reason: ${o.reason}.` : `السبب القانوني: ${o.reason}.`) : "";
  const subBit = c.id === "dsa" && o.sub ? (en ? `Subcategory: ${o.sub}.` : `التصنيف الفرعي: ${o.sub}.`) : "";
  const pack = (bits: string[]) => bits.filter(Boolean).join("\n");
  // X لا يقبل في خانة التفاصيل أكثر من ~240 حرفاً، فنُسقط التفاصيل الثانوية بالتدريج
  // (التواريخ ثم التصنيف الفرعي ثم الدولة والعدد ثم النوع والسبب) ثم نختصر الختام،
  // وأخيراً نقطع المتن عند حد آمن — ليبقى النص الكامل دائماً ضمن الحد مهما طالت الخيارات.
  const stages: string[][] = [
    [countBit, whenBit, countryBit, reasonBit, subBit, kindBit],
    [countBit, "", countryBit, reasonBit, subBit, kindBit],
    [countBit, "", countryBit, reasonBit, "", kindBit],
    [countBit, "", "", reasonBit, "", kindBit],
    ["", "", "", reasonBit, "", kindBit],
    ["", "", "", "", "", kindBit],
    ["", "", "", "", "", ""],
  ];
  for (const ex of stages) {
    const t = pack([intro, ...ex, body, closing]);
    if (t.length <= REPORT_TEXT_MAX) return t;
  }
  for (const ex of stages) {
    const t = pack([intro, ...ex, body, shortClosing]);
    if (t.length <= REPORT_TEXT_MAX) return t;
  }
  const fixedLen = intro.length + 1 + shortClosing.length;
  const room = Math.max(0, REPORT_TEXT_MAX - fixedLen - 1);
  let cut = body.slice(0, room);
  const dot = cut.lastIndexOf(".");
  cut = (dot > room * 0.5 ? cut.slice(0, dot + 1) : cut.slice(0, Math.max(0, cut.lastIndexOf(" ")))).trimEnd();
  if (cut && !cut.endsWith(".")) cut += ".";
  return fitReportText(pack([intro, cut, shortClosing]));
};

/** يقتطع نصاً أطول من حد X عند أقرب حد كلمة حتى لا يُرسل مبتوراً في منتصف كلمة */
export const fitReportText = (text: string) => {
  if (text.length <= REPORT_TEXT_MAX) return text;
  const cut = text.slice(0, REPORT_TEXT_MAX);
  const sp = cut.lastIndexOf(" ");
  return (sp > REPORT_TEXT_MAX * 0.7 ? cut.slice(0, sp) : cut).trimEnd();
};

/** يحل محله اسم كل حساب عند الإبلاغ عن عدة حسابات بوصف واحد */
export const ACCOUNT_TOKEN = "{الحساب}";
export const hasPlaceholder = (text: string) => /\[([^\]]*)\]/.test(text);

export function groupByAuthor(posts: Post[]): [string, Post[]][] {
  const map = new Map<string, Post[]>();
  for (const p of posts) {
    const g = map.get(p.author.handle);
    if (g) g.push(p);
    else map.set(p.author.handle, [p]);
  }
  return [...map].sort((a, b) => b[1].length - a[1].length);
}
