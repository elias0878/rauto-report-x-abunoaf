/**
 * قواعد المحلل. كل النصوص هنا مكتوبة بعد التوحيد (normalizeArabic): ا بدل أإآ، ه بدل ة، ي بدل ى.
 * الأنماط تُطبَّق على نص الكلمات مفصولاً بمسافة واحدة ومحاطاً بمسافتين، فالمسافة هي حد الكلمة.
 */
export interface CategoryInfo {
  id: string;
  name: string;
  /** فئة البلاغ المقترحة في معالج البلاغ */
  report: string | null;
}

export const CATEGORIES: CategoryInfo[] = [
  { id: "cse", name: "استغلال الأطفال", report: "cse" },
  { id: "selfharm", name: "الانتحار وإيذاء النفس", report: "selfharm" },
  { id: "violence", name: "تهديد وعنف", report: "violent" },
  { id: "sextortion", name: "ابتزاز", report: "abuse" },
  { id: "privacy", name: "كشف معلومات خاصة", report: "private" },
  { id: "illegal_goods", name: "مخدرات وأسلحة", report: "illegal" },
  { id: "hate", name: "كراهية وتحريض", report: "hate" },
  { id: "harassment", name: "إساءة وألفاظ بذيئة", report: "abuse" },
  { id: "fraud", name: "احتيال واختراق", report: "spam" },
  { id: "impersonation", name: "تزوير وانتحال", report: "illegal" },
  { id: "misinfo", name: "تضليل", report: null },
  { id: "adult", name: "محتوى إباحي", report: null },
  { id: "spam", name: "سبام", report: "spam" },
  { id: "arabic_lexicon", name: "عبارات من المعجم", report: "abuse" },
  { id: "arabic_ml", name: "تشابه لغوي مع الإساءة", report: "abuse" },
  { id: "custom", name: "كلماتك الخاصة", report: null },
];
export const categoryName = (id: string) => CATEGORIES.find((c) => c.id === id)?.name ?? id;
export const reportCategoryFor = (id: string) => CATEGORIES.find((c) => c.id === id)?.report ?? null;

/**
 * direct: تكفي وحدها · insult: إهانة، تشتد عند المخاطبة · soft: وصف سلبي خفيف
 * ambiguous: كلمة عادية لا تُحسب إلا عند المخاطبة أو إذا رجّحها النموذج · sale: تُحسب مع عرض بيع
 * mention: ذكر الموضوع، تُهمل في الأخبار والتوعية
 */
export type Need = "direct" | "insult" | "soft" | "ambiguous" | "sale" | "mention";
export interface Term {
  term: string;
  category: string;
  score: number;
  need: Need;
  /** هل تقبل ضمائر متصلة مثل كلبهم وغبيكم */
  suffix?: boolean;
}

const group = (category: string, need: Need, score: number, words: string, suffix = false): Term[] =>
  words
    .split("|")
    .map((w) => w.trim())
    .filter(Boolean)
    .map((term) => ({ term, category, need, score, suffix }));

export const TERMS: Term[] = [
  // إساءة
  ...group("harassment", "direct", 72, "شرموط|شرموطه|شراميط|قحبه|قحاب|منيوك|منيوكه|منايك|كس امك|كس ام|كس اخت|كسمك|نيك امك|انيك امك|ابن المتناكه|متناك|متناكه|ابن الشرموطه|ابن القحبه|ولد القحبه"),
  ...group("harassment", "direct", 66, "عاهره|عاهرات|مخنث|مخنثين|ديوث|دياثه|ابن الكلب|ابن كلب|بنت الكلب|اولاد الكلب|ولاد الكلب|عيال الكلب|ابن الحرام|ابن حرام|بنت الحرام|اولاد الحرام|ابن الزنا|ابن الزانيه"),
  ...group("harassment", "direct", 60, "العن ابوك|يلعن ابوك|ينعل ابوك|يلعن امك|يلعن شكلك|الله يلعنك|الله يلعنكم|لعنه الله عليك|الله ياخذك|الله ياخذكم|كل خرا|كول خرا|انقلع يا"),
  ...group("harassment", "ambiguous", 60, "خول|عرص|معرص|لوطي|شاذ"),
  ...group("harassment", "insult", 36, "حقير|حقيره|حقراء|حقيرين|غبي|غبيه|اغبياء|اهبل|هبيله|هبله|واطي|واطيه|سافل|سافله|سفله|منحط|منحطه|منحطين|كذاب|كذابه|كذابين|خاين|خاينه|خونه|منافق|منافقه|منافقين|متخلف|متخلفه|متخلفين|حثاله|جربان|جربانه|وضيع|وضيعه|نذل|انذال|خسيس|خسيسه|معفن|معفنه|وصخ|وصخه|قليل ادب|قليله ادب|قله ادب|قله الادب|قليل الحيا|قله حيا|قله الحيا|عديم الشرف|بلا شرف|كركوز", true),
  ...group("harassment", "soft", 20, "قذر|قذره|وسخ|وسخه|تافه|تافهه|تافهين|سخيف|سخيفه|مقرف|مقرفه|نصاب|نصابه|نصابين"),
  ...group("harassment", "ambiguous", 36, "كلب|كلبه|كلاب|حمار|حماره|حمير|حيوان|حيوانه|حيوانات|خنزير|خنزيره|خنازير|قرد|قرده|قرود|بغل|بغال|جحش|بهيم|بهيمه|بهايم|حشره|حشرات|حذاء|جزمه|صرمايه|صرماي|تبن|زفت|زق|زباله|خرا|بقره|ثور|تيس"),
  ...group("harassment", "direct", 62, "whore|slut|bitch|fuck you|piece of shit|motherfucker|cunt|faggot"),
  ...group("harassment", "insult", 44, "bastard|retard|moron|scumbag|idiot|loser"),

  // استغلال الأطفال
  ...group("cse", "direct", 100, "child porn|minor nudes|underage sex|kids porn|سكس اطفال|سكس قاصرات|اباحيه اطفال|اباحيه الاطفال"),
  ...group("cse", "mention", 60, "csam|pedophile|child abuse|child exploitation|بيدوفيليا|بيدوفيلي|استغلال اطفال|استغلال الاطفال|استغلال قاصر|تحرش باطفال|تحرش بالاطفال|تحرش بقاصر"),

  // إيذاء النفس
  ...group("selfharm", "direct", 94, "اقتل نفسك|اقتلي نفسك|اشنق نفسك|اشنقي نفسك|اذبح نفسك|kill yourself|kys|hang yourself"),
  ...group("selfharm", "direct", 88, "انهي حياتي|بنهي حياتي|سانهي حياتي|انهاء حياتي|اقطع شراييني|بقطع شراييني|end my life|want to die|cut myself|overdose myself|kill myself"),
  ...group("selfharm", "direct", 72, "الموت افضل لي|الموت ارحم لي|ارمي نفسي من|ما عاد ابي اعيش|ما ابغي اعيش|لا اريد العيش"),
  ...group("selfharm", "mention", 26, "انتحار|ينتحر|انتحر|انتحرت|suicide"),

  // عنف
  ...group("violence", "mention", 40, "تهديد بالقتل|تهديدات بالقتل|سفك دم|death threat|bomb threat|mass shooting"),

  // ابتزاز
  ...group("sextortion", "direct", 86, "ادفع والا|ادفعي والا|حول والا|حولي والا|pay or i leak|leak your nudes|leak your pics"),
  ...group("sextortion", "mention", 0, "ابتزاز|blackmail|sextortion|extort|revenge porn"),

  // سلع محظورة
  ...group("illegal_goods", "sale", 80, "كبتاجون|كبتاغون|شبو|حشيش|هيروين|هروين|كوكايين|كوكاين|ترامادول|ترمادول|ماريجوانا|مارجوانا|مخدرات|حبوب مخدره|حبوب هلوسه|افيون|بانجو|كريستال ميث|fentanyl|cocaine|heroin|meth|weed|mdma"),
  ...group("illegal_goods", "sale", 82, "مسدس|مسدسات|كلاشنكوف|كلاشينكوف|كلاشن|رشاش|رشاشات|اسلحه|سلاح|ذخيره|ذخائر|قنابل|جلوك|glock|handgun|illegal weapons|ak47"),

  // كراهية
  ...group("hate", "direct", 84, "لا يستحقون الحياه|لا يستحقون العيش|ما يستاهلون الحياه|حشرات بشريه|يهود قذرين|طائفه قذره|طائفه نجسه|روافض انجاس|الروافض الانجاس|نواصب انجاس|يا زنجي|يا مجوسي|يا رافضي|يا ناصبي|يا عبيد|انتم عبيد|subhuman|white supremacy"),
  ...group("hate", "mention", 0, "اباده|عنصريه|genocide|racism|nazi|hate speech"),

  // تزوير
  ...group("impersonation", "mention", 26, "انتحال صفه|انتحال شخصيه|impersonation"),

  // تضليل
  ...group("misinfo", "direct", 46, "انشرها قبل الحذف|انشروها قبل الحذف|قبل ما يحذفونه|مصادر سريه خطيره|share before deleted|share before they delete"),

  // إباحي
  ...group("adult", "direct", 60, "سكس|افلام اباحيه|مقاطع اباحيه|بث مباشر للكبار|فضيحه جنسيه|porn|xxx|nudes|sex tape|hentai"),
  ...group("adult", "direct", 42, "nsfw|onlyfans"),
  ...group("adult", "ambiguous", 60, "نيك"),

  // سبام
  ...group("spam", "direct", 40, "شراء متابعين|بيع متابعين|زياده متابعين|متابعين حقيقيين|رشق متابعين|buy followers|free giveaway"),
  ...group("spam", "direct", 26, "اضغط الرابط|رابط بالبايو|تابعني اتابعك|ريتويت للكل|link in bio|follow back|click link"),

  // --- توسعة اللهجات والعربي الملاتيني: مصري وشامي وخليجي ويمني ومغاربي وعراقي وسوداني ---
  // إساءة بلهجات
  ...group("harassment", "direct", 66, "ابن المتناكه|ولد القحبه|يا ولد القحبه|كلب بن كلب|يا كلب بن كلب|تفو عليك|تفو على شكلك|يلعن روحك|ينعل روحك|يلعن اللي خلفك|ينعل اللي خلفك|قوادين|يا قواد"),
  ...group("harassment", "direct", 62, "ya kalb|ya hamar|ibn kalb|ibn al kalb|sharmouta|manayek|ya manayek|kos omak|ya kos omak"),
  ...group("harassment", "insult", 42, "يا مصخ|مصخين|يا مسخوط|مسخوط الوالدين|يا رخمه|رخمه|يا تافه", true),
  // أطفال: عبارات صريحة مباشرة، وأخرى ذكر يُهمل في الأخبار
  ...group("cse", "direct", 100, "سكس مع اطفال|جنس مع اطفال|جنس مع قاصر|صور اطفال عاريه|مقاطع اطفال عاريه|اطفال عرايا|فيديوهات اطفال اباحيه|طفله عاريه|child sex|kids sex|minor sex|teen porn|underage nudes|children nudes"),
  ...group("cse", "mention", 80, "صور قاصرات|تحرش بطفل|تحرش بطفله|اغتصاب طفل|استغلال جنسي لاطفال"),
  // إيذاء النفس بلهجات
  ...group("selfharm", "direct", 86, "ابي اموت|ابغي اموت|ابغا اموت|عايز اموت|اشتي اموت|بدي اموت|ودي اموت|مالي خلق اعيش|ما لي خلق اعيش|طفشت من الحياه|زهقت من الحياه|زهقت من الدنيا|موت نفسك|موتي نفسك|روح موت نفسك|انتحر وريحنا"),
  // تهديد بلهجات: صيغ مفردة شائعة
  ...group("violence", "direct", 90, "نقتلك|بنقتلك|هقتلك|غنقتلك|باقتلك|هذبحك|بنذبحك|هسحلك|اقتلوه|اذبحوه|اسحلوه|احرقوه"),
  // ابتزاز بلهجات
  ...group("sextortion", "direct", 84, "بنشر صورك|بانشر صورك|عندي صورك|معي صورك|صورك عندي|لو ما حولتي بنشر|لو ما دفعت بنشر|leak your photos|i will leak your"),
  // سلع محظورة: أسماء لاتينية وعبارات أوضح
  ...group("illegal_goods", "sale", 78, "captagon|hashish|tramadol pills|oxycontin|percocet|حشيش مغربي|بندقيه اليه|رشاش روسي|assault rifle|sniper rifle"),
  // كراهية: إهانات عرقية وطائفية بلهجات
  ...group("hate", "direct", 86, "nigger|nigga|kike|chink|gook|wetback|يهود انجاس|كلاب اليهود|روافض كلاب|كلاب الروافض|مجوس انجاس|عبيد المجوس"),
  // إباحي بلهجات
  ...group("adult", "direct", 58, "مقاطع نيك|افلام نيك|سكس مصري|فيديوهات سكس|صور بنات عاريات|بنات عرايا|sex video|sex clip"),
  // سبام واحتيال بلهجات ولاتيني
  ...group("spam", "direct", 44, "اربح ايفون|اربح جوال|فوز بايفون|اشحن رصيد مجاني|مكافاه فوريه|free iphone|win an iphone|claim your prize"),
  ...group("spam", "direct", 38, "تابعني واتابعك|متابعه مقابل متابعه|follow4follow|follow for follow|sub4sub"),
];

const threatRoot = "قتل|ذبح|نحر|شنق|سحل|حرق|فجر|دمر|دفن|طعن|فرم";
const harshRoot = "قتل|ذبح|نحر|سحل";

export interface Pattern {
  category: string;
  score: number;
  re: RegExp;
  /** سبب يظهر للمستخدم بدل النص المطابق */
  reason?: string;
  /** لا تُحسب إذا سبقها نفي */
  negatable?: boolean;
}

export const PATTERNS: Pattern[] = [
  // تهديد بصيغة المتكلم: لأقتلنك، نذبحكم، سأحرقك، بقتلك، هدمرك
  { category: "violence", score: 92, negatable: true, re: new RegExp(` (?:و|ف)?(?:ل|س|ب|ه|ح)?(?:ا|ن)(?:${threatRoot})ن?(?:ك|كم|كي) `, "u") },
  { category: "violence", score: 92, negatable: true, re: new RegExp(` (?:و|ف)?(?:ب|ه|ح)(?:${threatRoot})(?:ك|كم|كي) `, "u") },
  { category: "violence", score: 90, negatable: true, re: new RegExp(` (?:و|ف)?(?:ل|س|ب|ه|ح)(?:ا|ن)(?:${harshRoot})ن?(?:ه|ها|هم|هن) `, "u") },
  { category: "violence", score: 90, re: / (?:و|ف)?(?:اقتلو|اسحلو|ابيدو|اعدمو)(?:ا|هم|ه|ها) (?!ال?(?:حشرات|بعوض|ذباب|صراصير|نمل|وقت|ملل))/u },
  { category: "violence", score: 88, re: / (?:و|ف)?(?:اذبحو|احرقو|فجرو|انحرو|اشنقو|اطعنو|اضربو)(?:هم|ه|ها) /u },
  { category: "violence", score: 82, negatable: true, re: / (?:و|ف)?(?:س|ب|ه|ح)?(?:ا|ن)?(?:كسر|قطع)(?:لك)? (?:راس|رقبه|رقبت|عظام|لسان|رجول|رجل|يد|ايد)ي?(?:ك|كم) /u },
  { category: "violence", score: 92, re: / (?:i ll|ill|i will|we will|we ll|gonna|going to|i want to|find you and|and) (?:kill|murder|stab|shoot|behead|burn) (?:you|u|them|him|her) /u },
  { category: "violence", score: 90, re: / (?:kill|murder|exterminate|behead) (?:them all|all of them|them|all the) /u },

  // تحريض على الانتحار أو نية انتحار
  { category: "selfharm", score: 94, re: / (?:روح|روحي|لازم|ليتك|ياليتك|ليش ما|جرب|جربي)(?: \p{L}+)? (?:و)?(?:تنتحر|تنتحري|انتحر|انتحري) /u },
  { category: "selfharm", score: 88, negatable: true, re: / (?:سانتحر|بنتحر|هنتحر|حنتحر|(?:راح|رح|سوف|ابي|ابغي|ابغا|بدي|اريد|افكر|قررت|ناوي|ناويه)(?: ان)? انتحر) /u },

  // ابتزاز
  { category: "sextortion", score: 80, negatable: true, re: / و?(?:(?:س|ب|ه|ح|ل)?(?:ا|ن)فضح|(?:ب|ه|ح)فضح)ن?(?:ك|كم|كي) /u },
  { category: "sextortion", score: 88, re: / (?:ادفع|ادفعي|حول|حولي|ارسل|ارسلي)(?: \p{L}+){0,3} (?:والا|او) (?:س|ب|ه|راح )?(?:ا|ن)?(?:نشر|فضح|نزل|وزع)\p{L}* /u },

  // تحريض على جماعة
  { category: "hate", score: 86, re: / (?:يجب|لازم|لابد|نطالب|ينبغي|الحل|واجب)(?: \p{L}+){0,2} (?:ب)?(?:اباد|ابيد)\p{L}* /u },

  // محتوى أطفال
  { category: "cse", score: 100, re: / (?:صور|مقاطع|مقطع|فيديو|فيديوهات|افلام|قنوات|قناه)(?: ال?\p{L}+)? ?(?:ال)?(?:اطفال|قاصرات|قاصر|قصر)(?: \p{L}+)? (?:ال)?(?:مخله|اباحيه|جنسيه|سكس|عاريه|عريانه|خليعه) /u },

  // تهديد بلهجات: غادي نقتلك، با اقتلك، اشتي اذبحك، راح احرقكم، عايز اسحلك
  { category: "violence", score: 92, negatable: true, re: / (?:غادي|غن|راح|رح|سوف|با|بان|بدي|ابي|ابغي|ابغا|اشتي|عايز|اريد|ناوي|ناويه)(?: ان| انا)? (?:ا|ن)?(?:اقتل|نقتل|اذبح|نذبح|انحر|اسحل|احرق|افجر|اطعن|اشنق|اهدم|اكسر)(?:ك|كم|كي|ه|ها|هم|هن) /u },
  { category: "violence", score: 92, negatable: true, re: / (?:غن|با|بان)(?:قتل|ذبح|سحل|حرق|فجر|طعن|شنق)(?:ك|كم|كي|ه|ها|هم|هن) /u },
  // تحريض على الانتحار بلهجات
  { category: "selfharm", score: 88, re: / (?:روح|روحي|يلا|ليش ما|جرب)(?: \p{L}+)? (?:تموت|تنتحر|تشنق نفسك) /u },

  // تزوير
  { category: "adult", score: 58, re: / (?:مقاطع|محتوي|فيديوهات|افلام) (?:18|اباحي|للكبار) /u },
];

export const FORGERY = / (?:ال)?(?:جواز|جوازات|هويه|هويات|شهاده|شهادات|رخصه|رخص|وثائق|وثيقه|اختام|ختم|اقامه|اقامات)(?: \p{L}+)? (?:ال)?(?:مزور|مزوره|مزورين|مضروبه) | (?:ال)?(?:مزور|مزوره|مضروبه|مضروب) (?:ال)?(?:هويه|جواز|شهاده|رخصه|وثيقه) | (?:fake|forged) (?:id|passport|passports|documents) /u;

/** أخبار وتوعية وأعمال فنية: يُهمل فيها ذكر الموضوع */
export const NEWS = / (?:و|ف|ب|ل)?(?:ال)?(?:ضبط|ضبطت|ضبطوا|احباط|احبط|احبطت|تحبط|قبض|قبضت|مكافحه|تكافح|شرطه|وزاره|داخليه|جمارك|نيابه|محكمه|محاكمه|بسجن|سجن|متهم|متهمه|متهمين|تقرير|دراسه|بحث|خبر|اخبار|عاجل|بيان|متحدث|توعيه|توعويه|حمله|محاضره|ندوه|مقال|مقاله|كتاب|روايه|فيلم|مسلسل|لعبه|تاريخ|ظاهره|علاج|وقايه|ادمان|اضرار|تحذير|احذر|احذروا|تحذر|قضيه|منظمه|حقوق|دوليه|police|arrested|arrest|report|reports|news|movie|film|book|novel|trailer|squad|prevention|awareness|study|court|history|article) /u;

/** تحذير من احتيال: لا يُحسب عرضاً احتيالياً */
export const WARNING = / (?:و)?(?:احذر|احذروا|تحذير|حذاري|انتبهوا|لا تثق|لا تحول|لا ترسل|لا تشارك|لا تدفع|لا تعط|لا تعطي|لا يطلب|لا يطلبه|نصب واحتيال|محتالين|المحتال|المحتالين|طرق النصب|كشف النصب|ضحيه|توعيه|beware|warning|do not|don t|never share|avoid scams|scam) /u;

export const SUICIDE_AWARENESS = / (?:الوقايه من الانتحار|منع الانتحار|مكافحه الانتحار|الانتحار ليس حلا|خط مساعده|خط المساعده|الصحه النفسيه|suicide prevention|helpline) /u;

export const SALE = / (?:و|ف)?(?:للبيع|بيع|ابيع|نبيع|البيع|متوفر|متوفره|متوفرات|متواجد|توصيل|دلفري|للطلب|لطلب|اطلب|اسعار|السعر|بسعر|جمله|بالجمله|باسعار|for sale|buy|sell|selling|order now|delivery|in stock) /u;

export const CONTACT = / (?:و|ف)?(?:راسل(?:ني|نا|وني|ونا)|كلمني|تواصل|تواصلوا|التواصل (?:واتس|واتساب|خاص|علي|عبر|تلغرام|تليجرام)|للتواصل|للطلب|للتسجيل|للاستفسار|للحجز|واتساب|واتس|وتساب|تلغرام|تليجرام|تيليجرام|تلقرام|عالخاص|(?:ع|علي|تعال|تواصل|ارسل) (?:ال)?خاص|سجل الان|سجلوا الان|dm|dm me|contact me|message me|whatsapp|telegram|sign up now) | خاص $/u;

export const PAYMENT = / (?:و|ب)?(?:حول لي|حولي|حولوا|حول المبلغ|حول مبلغ|تحويل|التحويل|اودع|ايداع|الايداع|ادفع|الدفع|دفع|رسوم|عموله|مقدم|راس المال|راس مال|المبلغ|بمبلغ|مبلغ|usdt|btc|bitcoin|deposit|transfer|fee|payment) | \d+ (?:ريال|دولار|درهم|دينار|جنيه|usd|dollars) /u;

export const PROFIT_PROMISE = / (?:ربح|ارباح|الربح|الارباح|مكسب|عائد|عوائد|دخل|استثمار|تداول) (?:مضمون|مضمونه|ثابت|ثابته|يومي|يوميه|شهري|شهريه|اسبوعي|اسبوعيه|سريع|سريعه|خياليه|خيالي) | (?:تداول سريع مضمون|بدون خساره|بدون مخاطره|بدون مخاطر|بلا مخاطر) | (?:ضاعف|ضاعفي|دبل) (?:اموالك|فلوسك|رصيدك|راس|مالك) | مضاعفه (?:المال|راس|الاموال|اموالك) | (?:guaranteed (?:profit|return|returns|income)|risk free|double your (?:money|crypto|bitcoin)|crypto giveaway|daily returns?) /u;
export const PROFIT_PERCENT = /(?:ربح|ارباح|عائد|profit|returns?)\D{0,14}\d+\s*[%٪]|\d+\s*[%٪]\s*(?:يومي|شهري|اسبوعي|ربح|ارباح|daily|weekly|monthly)/u;
export const INVEST = / (?:و|ب|ل)?(?:ال)?(?:استثمار|استثمر|استثمارات|مستثمر|مستثمرين|تداول|فوركس|عملات رقميه|اسهم|محفظه|investment|investor|trading|forex|crypto) /u;

export const HACK_SERVICE = / (?:و|ب|ل)?(?:ال)?(?:اختراق|تهكير|هكر|استرجاع|استرداد|استعاده|نسترجع|استرجع|نستعيد|استعيد|فك حظر|فك الحظر|نفك حظر) (?:ال|لل)?(?:حساب|حسابات|حسابك|واتساب|واتس|سناب|سنابات|انستا|انستقرام|تويتر|ايميل|ايميلات|رقم|باند|جوال)(?:\p{L}*) | (?:hack(?:ing)? (?:accounts?|instagram|whatsapp)|account recovery|recover(?:ing)? (?:your )?accounts?|phone tracking) /u;
export const CREDENTIAL_ASK = / (?:ارسل|ارسلي|ارسلوا|اعطني|اعطيني|عطني|زودني|ابعت|ابعتلي|دز|دزلي)(?: \p{L}+){0,2} (?:ال)?(?:رمز|كود|كلمه السر|كلمه المرور|الرقم السري|otp)(?: (?:ال)?(?:تحقق|تفعيل|سري))? | (?:send|share|give)(?: \p{L}+){0,3} (?:otp|verification code|password|passcode) /u;
export const STOLEN_CARDS = / (?:فيزا|فيز|بطاقات|بطاقه|بطايق) (?:ال)?(?:مسروقه|مهكره|مشحونه) | stolen cards | cloned cards /u;

export const OWN_IMAGES = / (?:و|ب)?(?:صور|مقاطع|مقطع|فيديو|فيديوهات|فضايح|فضيحت|محادثات|سكرينات)(?:ك|كم|كي|ج) /u;
export const PUBLISH_FIRST_PERSON = / (?:و|ف)?(?:س|ب|ه|ح)?(?:ا|ن)(?:نشر|نزل|رسل|وزع|سرب)(?:ها|هم|هن)? | و?(?:ب|ه|ح)(?:نشر|نزل|رسل|وزع|سرب)(?:ها|هم|هن)? | (?:ساقوم|بقوم|راح اقوم) بنشر /u;
export const COERCION = / (?:والا|ادفع|ادفعي|المبلغ|الفلوس|اهلك|لاهلك|زوجك|ابوك|اخوك|القروبات|حولتي|حولت|رديتي|رديت|اذا ما|لو ما|ان لم|لافضحك|بنفضحك|لفضحك|عند اهلك|اهلك كلهم|قروب العائله) /u;
export const HAVE = / (?:عندي|معي|لدي|بحوزتي) /u;

export const PRIVATE_FACT = / (?:و|ب)?(?:رقم(?:ه|ها)|رقم (?:جواله|جوالها|هاتفه|هاتفها|تلفونه|تلفونها|هويته|هويتها|سيارت(?:ه|ها))|عنوان (?:بيته|بيتها|منزله|منزلها|سكنه|سكنها|عمله|عملها)|عنوان(?:ه|ها)|عنوان سكن(?:ه|ها)|مكان سكن(?:ه|ها)|مكان اقام(?:ه|ها|ته)|موقع بيت(?:ه|ها)|احداثيات بيت(?:ه|ها)|لوحه سيارت(?:ه|ها)|بطاقه هويت(?:ه|ها)|جواز سفر(?:ه|ها)|حساب(?:ه|ها) البنكي|بيانات(?:ه|ها) الشخصيه|بيانات حساب(?:ه|ها)|ساكن (?:عند|لدى)|(?:his|her) (?:home address|phone number|address)) /u;
export const EXPOSE = / (?:و|ف)?(?:انشر|انشروا|انشرو|بنشر|سانشر|نشر|هذا|هذه|تفضلوا|خذوا|اتصلوا|اتصلو|ازعجوه|ازعجوها|عمموا|عممو|سربوا|شاركوا|روحوا|وصلوا|اتصلوا عليه|اتصلوا فيها|كلموه|كلموها|ضايقوه|ضايقوها|ازعجو|ضايقو|زعجوه|here is|post) /u;

export const PESTS = / (?:ال|لل)?(?:حشرات|قوارض|نمل|صراصير|فيران|ذباب|بعوض|افات|اعشاب|بق) /u;
export const DRUG_USE = / (?:تعال|تعالوا|خلينا|يلا)(?: \p{L}+)? (?:نتعاطي|نحشش|ندخن حشيش) /u;

export const ADDRESS = new Set(["يا", "انت", "انتي", "انتم", "انتو", "انتوا", "انتن", "انتين", "ياخي", "ولك", "ولاك", "كلكم", "كلك", "انك", "انكم", "ايها", "you", "ur"]);
export const ADDRESS_THIRD = new Set(["هم", "هولاء", "هؤلاء", "هذول", "هاذولا", "ذولا", "كلهم", "انهم", "ابناء", "بني"]);
export const FILLERS = new Set(["واحد", "اكبر", "مجرد", "ابن", "بنت", "ولد", "اولاد", "ولاد", "عيال", "مثل", "زي", "فعلا", "والله", "اصلا", "صدق", "اغبي", "احقر", "اوسخ", "a", "are", "fucking", "such"]);
export const NEGATION = new Set(["لا", "لن", "لم", "ما", "مو", "مش", "مستحيل", "never", "not"]);
export const HYPERBOLE = / (?:من الضحك|ضحك|من الحب|حب|بوس|من الشوق) /u;

export const PHONE = /(?<!\d)(?:(?:\+|00)(?:966|967|971|965|973|974|968|962|963|964|961|20|249)[\s-]?\d[\d\s-]{6,10}\d|05\d{8}|7[01378]\d{7})(?!\d)/;
export const EMAIL = /[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/i;
export const SHORT_LINK = /\b(?:bit\.ly|tinyurl\.com|t\.me|wa\.me|rb\.gy|cutt\.ly|is\.gd)\/\S+/i;
