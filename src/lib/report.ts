import type { Post } from "./types";

const FORMS = "https://help.x.com/en/forms/";
const SAFETY = "safety-and-sensitive-content/";
export const REPORT_POLICY = "https://help.x.com/en/rules-and-policies/authenticity";
/** أقصى تغريدات يمكن وضعها في «بلاغ» واحد بمعنى الأداة؛ نموذج X نفسه له حد أصغر لكل إرسال (انظر limit) فتُقسَّم الزيادة وتُرسل بالتتابع */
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
    warning: "نموذج DSA مخصص للمحتوى الذي تعتقد أنه غير قانوني داخل الاتحاد الأوروبي، ويطلب الدولة والسبب القانوني. التفاصيل فيه محدودة بـ 1000 حرف.",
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
 * عندها تملأ الإضافة خانة الروابط بالعدد كله في نموذج واحد، وإن رفض X العدد تعرض الإضافة تقسيمه إلى دفعات بحد النموذج. */
export const submitSize = (_c: ReportCategory, perReport: number) => clampPerReport(perReport);

export function batches<T>(items: T[], size: number): T[][] {
  if (size <= 0) return items.length ? [items] : [];
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}

/** فقرات خاصة بكل فئة تشرح وجه المخالفة والضرر والطلب. تُراجَع دائماً قبل الإرسال، ويمكن تعديلها. */
const SPECIFIC: Record<string, [string, string]> = {
  abuse: [
    "تُظهر المنشورات المرفقة نمطاً متكرراً من الاستهداف والإهانة والمضايقة لشخص أو أكثر أو تحريضاً على استهدافهم، وهو ما تخالف سياسة الإساءة والتحرش. الضرر هنا ليس منشوراً واحداً، بل استمرار هذا السلوك علناً بما يرهب المستهدفين ويسكتهم ويشجع آخرين على تقليده.",
    "The linked posts show a repeated pattern of targeting, insulting and harassing one or more people, or inciting others to target them, in violation of the Abuse and Harassment policy. The harm is not a single post but the public continuation of this behaviour, which intimidates and silences the people targeted and encourages others to copy it.",
  ],
  hate: [
    "المحتوى المرفق يهاجم أشخاصاً بسبب سمات محمية كالعرق أو الدين أو الأصل أو الجنس أو الإعاقة، ويتضمن عبارات تحقيرية أو تحريضية ضد جماعة كاملة. الخطاب الذي يصف جماعة بأنها دونية أو يستحق أفرادها الإقصاء أو الأذى ينتهك سياسة خطاب الكراهية ويعرّض أشخاصاً حقيقيين للخطر.",
    "The linked content attacks people because of protected characteristics such as race, religion, origin, sex or disability, and includes demeaning or inciting language against an entire group. Speech that portrays a group as inferior or claims its members deserve exclusion or harm violates the Hateful Conduct policy and puts real people at risk.",
  ],
  violent: [
    "تتضمن المنشورات المرفقة تهديدات صريحة بإيذاء جسدي أو تحريضاً على العنف أو تمجيداً له ضد أشخاص محددين أو جماعات. التهديدات العلنية بالعنف تخلق خطراً حقيقياً على سلامة المستهدفين وترهبهم، لذلك أطلب مراجعة عاجلة واتخاذ إجراء فوري قبل أن يتحول التهديد إلى فعل.",
    "The linked posts contain explicit threats of physical harm, incitement to violence, or glorification of violence against specific people or groups. Public threats of violence create a real risk to the safety of those targeted and intimidate them, so I ask for urgent review and immediate action before a threat turns into action.",
  ],
  private: [
    "المنشورات المرفقة تنشر معلومات خاصة عن أشخاص دون إذنهم، ونوع المعلومات كما هو موضح في اختيار «النوع» بهذا البلاغ. نشر البيانات الشخصية يعرّض أصحابها للمضايقة وسرقة الهوية وأذى جسدي أحياناً، وأطلب إزالة المعلومات والمنشورات المخالفة ومنع إعادة نشرها.",
    "The linked posts publish people's private information without their consent; the type of information is as selected in this report. Publishing personal data exposes the people concerned to harassment, identity theft and sometimes physical harm. I ask that the information and the violating posts be removed and re-uploads prevented.",
  ],
  selfharm: [
    "المنشورات المرفقة تشجع على إيذاء النفس أو الانتحار أو تصفهما بأنهما حل مقبول، أو تعبر عن نية واضحة لإيذاء النفس. المحتوى الذي يشجع على إيذاء النفس قد يدفع أشخاصاً ضعفاء إلى تقليده، وأطلب إزالته ومراجعة الحساب منعاً لانتشار هذا الضرر.",
    "The linked posts encourage self-harm or suicide, present them as an acceptable solution, or express a clear intent to self-harm. Content that encourages self-harm can push vulnerable people to imitate it. I ask that it be removed and the account reviewed to stop this harm spreading.",
  ],
  cse: [
    "تشير المنشورات المرفقة إلى محتوى يستغل الأطفال جنسياً أو يعرض قاصرين لمحتوى جنسي، وهو ممنوع منعاً باتاً ويشكل ضرراً جسيماً وإجراماً. أطلب الإزالة الفورية وحفظ الأدلة وإحالة الأمر إلى الجهات المختصة بحماية الأطفال. أرسل الروابط فقط للمراجعة، دون تحميل المحتوى أو إعادة مشاركته.",
    "The linked posts point to content that sexually exploits children or exposes minors to sexual content, which is strictly prohibited and a grave harm and crime. I ask for immediate removal, preservation of evidence, and referral to the competent child-protection authorities. I am sending links only for review, without downloading or resharing the content.",
  ],
  takeitdown: [
    "الوسائط الحميمة في المنشورات المرفقة نُشرت أو جارٍ التهديد بنشرها دون رضا صاحبها، وأنا أعتقد بحسن نية أن هذا النشر غير مصرح به. الوسائط الحميمة المنشورة دون رضا تنتهك خصوصية الضحية وكرامتها وتسبب أذى نفسياً جسيماً، وأطلب إزالتها ومنع إعادة رفعها.",
    "The intimate media in the linked posts was published, or is being threatened with publication, without the subject's consent, and I believe in good faith that this disclosure is unauthorised. Non-consensual intimate media violates the victim's privacy and dignity and causes severe psychological harm. I ask that it be removed and re-uploads prevented.",
  ],
  illegal: [
    "المنشورات المرفقة تعرض أو تسهّل شراء أو بيع سلع أو خدمات محظورة أو منظمة دون ترخيص، سواء كانت ممنوعات أو أسلحة أو خدمات احتيالية. هذا النشاط التجاري العلني يعرّض المشترين للخطر ويخالف سياسة السلع والخدمات غير القانونية، وأطلب إزالة المنشورات ومراجعة الحساب.",
    "The linked posts offer or facilitate buying or selling prohibited or regulated goods or services without authorisation, whether drugs, weapons or fraudulent services. This open commercial activity endangers buyers and violates the policy on illegal or regulated goods and services. I ask that the posts be removed and the account reviewed.",
  ],
  impersonation: [
    "الحساب المُبلَّغ عنه ينتحل هوية شخص أو جهة لا يملكها، ويقدم نفسه على أنه صاحبها بما يضلل الجمهور ويعرض صاحبي الهوية الحقيقيين والمتابعين لخطر الاحتيال أو الإساءة. أطلب تعليق الحساب المنتحل وحماية الهوية الأصلية.",
    "The reported account impersonates a person or organisation it does not own and presents itself as the real owner, misleading the public and exposing both the genuine owner and followers to fraud or abuse. I ask that the impersonating account be suspended and the real identity protected.",
  ],
  underage: [
    "يبدو من محتوى الحساب وسياقه أن مشغّله دون الحد الأدنى لسن استخدام المنصة. بقاء حسابات القاصرين الصغار على المنصة يعرّضهم لمخاطر تواصل غير آمن ومحتوى غير مناسب، وأطلب مراجعة الحساب واتخاذ الإجراء المناسب لحماية القاصر.",
    "From the account's content and context, its operator appears to be below the minimum age for using the platform. Young minors remaining on the platform exposes them to unsafe contact and inappropriate content. I ask that the account be reviewed and appropriate action taken to protect the minor.",
  ],
  spam: [
    "الحساب أو المنشورات المرفقة تنشئ محتوى مزعجاً أو احتيالياً أو آلياً على نطاق واسع، بما يشمل الرسائل أو الروابط المضللة. هذا السلوك يضر بثقة مستخدمي المنصة ويخالف سياسة التلاعب والسبام.",
    "The account or linked posts create spammy, deceptive or automated content at scale, including misleading messages and links. This behaviour harms trust in the platform and violates the Platform Manipulation and Spam policy.",
  ],
  copyright: [
    "أنا صاحب الحق في العمل الأصلي الموصوف في هذا النموذج أو وكيله المفوض. المنشورات المرفقة تنسخ عملي وتنشره دون إذني ودون أي ترخيص مني أو أساس أراه مشروعاً. أطلب إزالة المواد المخالفة ومعالجة هذا الإشعار وفق قانون DMCA، وإشعاري بالنتيجة.",
    "I am the copyright owner of the original work described in this form, or its authorised agent. The linked posts copy and publish my work without my permission and without any licence or lawful basis I can see. I ask that the infringing material be removed and this notice handled under the DMCA, and that I be notified of the outcome.",
  ],
  dsa: [
    "أقدم هذا البلاغ بشأن محتوى يُعتقد أنه غير قانوني داخل الاتحاد الأوروبي، وفق الخيارات المحددة في هذا النموذج من دولة وسبب قانوني وتصنيف فرعي. تُظهر المنشورات المرفقة المخالفة موثقة بالروابط المباشرة، وأطلب فحصها وفحص الحساب واتخاذ الإجراءات المناسبة بما في ذلك إزالة المحتوى غير القانوني وإبلاغي بالنتيجة.",
    "I am submitting this notice about content I believe is illegal within the EU, as specified by the country, legal reason and subcategory selected in this form. The linked posts document the violation directly. I ask that they and the account be examined, appropriate action taken including removal of the illegal content, and that I be notified of the outcome.",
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
  if (lang === "en") {
    const bits = [`I am reporting content posted by @${handle} that I believe violates X's ${c.policyEn} policy.`];
    if (o.count && o.count > 1) bits.push(`This report covers ${o.count} linked posts from the same account, which together show a clear pattern rather than an isolated incident.`);
    else if (o.count === 1) bits.push("The linked post is documented by its direct URL in this report.");
    if (o.when) bits.push(`The posts are dated: ${o.when}.`);
    if (c.id === "dsa") {
      if (o.country) bits.push(`Country where the content is believed illegal: ${o.country}.`);
      if (o.reason) bits.push(`Legal reason: ${o.reason}${o.sub ? ` — subcategory: ${o.sub}` : ""}.`);
    }
    if (o.kind) bits.push(`Type of information: ${o.kind}.`);
    if (body) bits.push(body);
    bits.push("Please review the linked posts and the account, take appropriate action under the policy, and let me know the outcome. Thank you.");
    return bits.join("\n\n");
  }
  const bits = [`أبلّغ عن محتوى نشره الحساب @${handle} أرى أنه يخالف سياسة «${c.title}» في X.`];
  if (o.count && o.count > 1) bits.push(`يشمل هذا البلاغ ${o.count} منشوراً مرتبطاً من الحساب نفسه، وهي مجتمعة تُظهر نمطاً واضحاً لا حادثة معزولة.`);
  else if (o.count === 1) bits.push("المنشور المرتبط موثّق برابطه المباشر في هذا البلاغ.");
  if (o.when) bits.push(`تواريخ المنشورات: ${o.when}.`);
  if (c.id === "dsa") {
    if (o.country) bits.push(`الدولة التي يُعتقد أن المحتوى غير قانوني فيها: ${o.country}.`);
    if (o.reason) bits.push(`السبب القانوني: ${o.reason}${o.sub ? ` — التصنيف الفرعي: ${o.sub}` : ""}.`);
  }
  if (o.kind) bits.push(`نوع المعلومات: ${o.kind}.`);
  if (body) bits.push(body);
  bits.push("أرجو مراجعة المنشورات المرتبطة والحساب، واتخاذ الإجراء المناسب وفق السياسة، وإشعاري بالنتيجة. شكراً لكم.");
  return bits.join("\n\n");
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
