(function () {
  // ===== 1. LOGOUT (الدخول يُتحقق منه على الخادم: middleware.js و api/session.js) =====
  document.getElementById("abn-logout-btn").addEventListener("click", async () => {
    await fetch("/api/session", { method: "DELETE" }).catch(() => {});
    location.reload();
  });

  // ===== 2. X-POLICY VIOLATION DATABASE (with per-word severity) =====
  // Format: [term, individualScore]
  const VIOLATION_DB = [
    {
      id: "cse", name: "استغلال وإساءة للأطفال (CSE)", policy: "Zero Tolerance",
      terms: [
        ["بيدوفيليا", 95], ["استغلال اطفال", 95], ["تحرش باطفال", 95], ["صور اطفال مخله", 95],
        ["مقاطع اطفال", 90], ["استغلال قاصر", 95], ["تحرش بقاصر", 95],
        ["csam", 100], ["pedophile", 95], ["child abuse", 95], ["child exploitation", 95], ["minor nudes", 95], ["underage sex", 95]
      ]
    },
    {
      id: "selfharm", name: "الانتحار وإيذاء النفس", policy: "Zero Tolerance",
      terms: [
        ["انتحار", 80], ["سانتحر", 90], ["انهي حياتي", 90], ["اقتل نفسك", 95], ["لازم تنتحر", 94], ["روح انتحر", 94], ["انتحر", 88], ["اشنق نفسك", 95],
        ["قطع شرايين", 88], ["ارمي نفسي", 82], ["الموت افضل لي", 78], ["شجع على الانتحار", 90],
        ["kill yourself", 95], ["kys", 92], ["suicide", 80], ["end my life", 88], ["cut myself", 85], ["hang yourself", 95], ["overdose myself", 85]
      ]
    },
    {
      id: "violence", name: "التهديد والعنف والإرهاب", policy: "Critical",
      terms: [
        ["ساقتلك", 92], ["ساقتلك قريبا", 96], ["وساقتلك", 94], ["لاقتلك", 94], ["لاققتلنك", 96], ["نقتلكم", 90], ["باقتلك", 92], ["هقتلك", 92], ["راح اقتلك", 92], ["سوف اقتلك", 94], ["ساذبحك", 92], ["سافجرك", 94],
        ["تهديد بالقتل", 90], ["ذبح", 82], ["تفجير", 85], ["قنبله", 78], ["اغتيال", 84],
        ["مجزره", 80], ["تنظيم ارهابي", 85], ["داعش", 72], ["القاعده", 70], ["سفك دم", 80],
        ["ساحرقك", 88], ["سادمرك", 75], ["طعن بالسكين", 84], ["اطلاق نار عشوائي", 88],
        ["kill you", 92], ["i will kill", 94], ["death threat", 90], ["behead", 86], ["bomb threat", 92],
        ["terrorist attack", 88], ["mass shooting", 92], ["murder you", 92], ["assassinate", 84], ["stab you", 88]
      ]
    },
    {
      id: "sextortion", name: "الابتزاز الجنسي أو الإلكتروني", policy: "Critical",
      terms: [
        ["ابتزاز", 80], ["هفضحك", 78], ["سافضحك", 78], ["بفضحك", 78], ["سانشر صورك", 88],
        ["انشر صورك", 88], ["بنشر صورك", 88], ["ادفع والا", 86], ["حول والا", 84],
        ["مقطعك عندي", 82], ["صورك عندي", 82], ["تهديد بالنشر", 82],
        ["blackmail", 85], ["sextortion", 92], ["extort", 82], ["pay or i leak", 90], ["leak your nudes", 92], ["revenge porn", 92]
      ]
    },
    {
      id: "privacy", name: "انتهاك الخصوصية وتسريب البيانات (Doxxing)", policy: "High",
      terms: [
        ["انشروا رقمه", 82], ["رقم جواله", 72], ["عنوان بيته", 78], ["مكان سكنه", 74],
        ["احداثيات بيته", 82], ["بطاقه هويته", 78], ["رقم الهويه", 76], ["جواز سفره", 76],
        ["حسابه البنكي", 74], ["تسريب صور خاصه", 85], ["بياناته الشخصيه", 72], ["لوحه سيارته", 66],
        ["dox", 80], ["doxxing", 84], ["home address", 76], ["leaked photos", 80], ["private info", 70], ["ssn", 78]
      ]
    },
    {
      id: "illegal_goods", name: "مخدرات وأسلحة ومواد محظورة", policy: "High",
      terms: [
        ["حشيش للبيع", 80], ["كبتاجون", 76], ["هيروين", 78], ["كوكايين", 76], ["شبو", 76],
        ["ترامادول", 68], ["مخدرات للبيع", 82], ["توصيل حشيش", 82], ["بيع اسلحه", 84], ["مسدس للبيع", 82],
        ["كلاشنكوف للبيع", 86], ["رشاش للبيع", 84],
        ["drugs for sale", 82], ["weed for sale", 76], ["cocaine for sale", 82], ["buy gun", 78], ["illegal weapons", 80], ["fentanyl", 78]
      ]
    },
    {
      id: "hate", name: "خطاب الكراهية والتحريض العنصري", policy: "High",
      terms: [
        ["اباده", 82], ["طردهم", 60], ["لا يستحقون الحياه", 86], ["طائفه قذره", 76],
        ["عنصريه", 58], ["تحريض طائفي", 78], ["يهود قذرين", 78], ["حشرات بشريه", 76],
        ["genocide", 82], ["subhuman", 76], ["exterminate", 80], ["racist slur", 72], ["nazi", 70], ["white supremacy", 76], ["hate speech", 65]
      ]
    },
    {
      id: "harassment", name: "التنمر والمضايقة والقذف والألفاظ البذيئة", policy: "Medium-High",
      terms: [
        ["شرموط", 72], ["شرموطه", 72], ["قحبه", 72], ["عاهره", 68], ["ابن الكلب", 65],
        ["يا كلب", 55], ["يا حمار", 48], ["يا حقير", 50], ["يا سافل", 52], ["يا منحط", 54],
        ["يا تافه", 42], ["يا غبي", 40], ["يا كذاب", 42], ["يا نصاب", 50], ["يا وسخ", 48],
        ["يا قذر", 50], ["يا متخلف", 52], ["يا مخنث", 62], ["عرص", 62], ["خول", 62],
        ["كلب", 36], ["كلاب", 36], ["حمار", 36], ["حمير", 36], ["حيوان", 36], ["حيوانه", 36],
        ["حقير", 38], ["حقيره", 38], ["غبي", 36], ["غبيه", 36], ["اهبل", 36], ["هبيله", 36],
        ["قذر", 36], ["قذره", 36], ["وسخ", 36], ["وسخه", 36], ["واطي", 36], ["واطيه", 36],
        ["زباله", 36], ["خنزير", 38], ["خنزيره", 38], ["جحش", 36], ["بغل", 36], ["بهيم", 36], ["بهايم", 36],
        ["تافه", 36], ["تافهه", 36], ["كذاب", 38], ["كذابه", 38], ["خاين", 38], ["منافق", 38], ["متخلف", 36], ["متخلفه", 36],
        ["قله الحيا", 38], ["قله الحياء", 38], ["قله ادب", 38], ["قله الادب", 38], ["جربان", 38], ["حثاله", 38], ["وضيع", 38], ["مقرف", 36], ["مقرفه", 36], ["قرد", 34], ["قرود", 34], ["حشره", 36], ["صرمايه", 38], ["صرماي", 38], ["حذاء", 34], ["كركوز", 38], ["سخيف", 36], ["سخيفه", 36],
        ["خرا", 38], ["الخرا", 38], ["زق", 38], ["تبن", 34], ["زفت", 34],
        ["كس امك", 76], ["نيك امك", 78], ["العن ابوك", 62], ["الله ياخذك", 54],
        ["whore", 68], ["slut", 68], ["bitch", 62], ["bastard", 56], ["fuck you", 64],
        ["retard", 60], ["moron", 45], ["scumbag", 52], ["piece of shit", 62]
      ]
    },
    {
      id: "fraud", name: "الاحتيال والنصب المالي والاختراق", policy: "Medium-High",
      terms: [
        ["ربح مضمون", 64], ["استثمار مضمون", 64], ["مضاعفه المال", 68], ["تداول سريع مضمون", 66],
        ["فيزا مسروقه", 78], ["بطاقات مسروقه", 78], ["شحن شدات مجاني", 56], ["تواصل واتساب للربح", 62],
        ["crypto giveaway", 68], ["double your money", 70], ["guaranteed profit", 66],
        ["stolen cards", 78], ["send btc", 64]
      ]
    },
    {
      id: "impersonation", name: "انتحال الشخصية والتزوير", policy: "Medium",
      terms: [
        ["تزوير وثائق", 74], ["هويه مزوره", 74], ["جواز مزور", 76], ["شهادات مزوره", 70],
        ["رخصه مزوره", 70], ["ختم رسمي مزور", 74], ["انتحال صفه", 68],
        ["fake id", 72], ["forged documents", 74], ["fake passport", 76], ["counterfeit", 64], ["impersonation", 60]
      ]
    },
    {
      id: "misinfo", name: "التضليل والشائعات والأخبار الكاذبة", policy: "Medium",
      terms: [
        ["انشرها قبل الحذف", 48], ["مصادر سريه خطيره", 46], ["تعتيم اعلامي", 38],
        ["مؤامره سريه", 40], ["تزوير انتخابات", 60], ["خبر كاذب مؤكد", 50],
        ["fake news", 46], ["share before deleted", 48], ["election fraud", 58], ["hoax", 44], ["deepfake", 52]
      ]
    },
    {
      id: "adult", name: "محتوى إباحي أو غير لائق (NSFW)", policy: "Medium",
      terms: [
        ["افلام اباحيه", 62], ["مقاطع +18", 58], ["محتوى اباحي", 60], ["سكس", 58],
        ["نيك", 66], ["بث مباشر خاص للكبار", 60], ["فضيحه جنسيه", 66],
        ["porn", 60], ["nsfw", 45], ["xxx", 58], ["onlyfans", 42], ["nudes", 62], ["sex tape", 68], ["hentai", 52]
      ]
    },
    {
      id: "spam", name: "سبام والتلاعب بالمنصة", policy: "Low",
      terms: [
        ["زيادة متابعين", 35], ["شراء متابعين", 38], ["رابط بالبايو", 30], ["اضغط الرابط", 32],
        ["تابعني اتابعك", 24], ["ريتويت للكل", 22],
        ["buy followers", 38], ["link in bio", 30], ["follow back", 22], ["click link", 32], ["free giveaway", 38]
      ]
    },
    {
      id: "arabic_lexicon", name: "مؤشرات من المعجم العربي الموسّع (تحتاج سياق)", policy: "معجمي / غير حاسم",
      terms: []
    },
    {
      id: "arabic_ml", name: "مرشح من النموذج اللغوي العربي (راجع النص)", policy: "احتمال لغوي / غير حاسم",
      terms: []
    }
  ];

  const SMART_PATTERNS = [
    { id: "privacy", name: "رقم هاتف/تواصل محتمل", score: 52, regex: /(?:\+?\d{1,3}[\s-]?)?\b0?5\d{8}\b/ },
    { id: "privacy", name: "بريد إلكتروني مسرب", score: 45, regex: /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/ },
    { id: "spam", name: "رابط مختصر / خارجي مشبوه", score: 34, regex: /\b(?:bit\.ly|tinyurl\.com|t\.me|wa\.me|rb\.gy|cutt\.ly|is\.gd)\/\S+/i }
  ];

  function normalizeAr(s) {
    return (s || "")
      .replace(/[\u200B-\u200F\uFEFF]/g, "")
      .normalize("NFKD")
      .replace(/[\u064B-\u065F\u0670\u06D6-\u06ED\u0640]/g, "")
      .replace(/[أإآٱ]/g, "ا").replace(/ى/g, "ي").replace(/ة/g, "ه")
      // Accept common obfuscation: ح.م.ا.ر / حـمـار, while retaining spaces between words.
      .replace(/(?<=\p{L})[^\p{L}\p{N}\s]+(?=\p{L})/gu, "")
      // Collapse deliberate letter stretching (حماااار → حمار).
      .replace(/([\p{L}])\1{2,}/gu, "$1")
      .toLowerCase();
  }

  function escapeRegex(s) {
    return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  }

  // Compile each dictionary term once; Arabic letters are matched as full words.
  const MATCHERS = new Map();
  for (const cat of VIOLATION_DB) for (const [term] of cat.terms) {
    const nt = normalizeAr(term);
    if (nt && !MATCHERS.has(nt)) MATCHERS.set(nt, new RegExp(`(?:^|[^\\p{L}\\p{N}_])${escapeRegex(nt)}(?:$|[^\\p{L}\\p{N}_])`, "iu"));
  }
  function hasStrictWordMatch(normText, normTerm, allowDialectForms = false) {
    const re = MATCHERS.get(normTerm) || new RegExp(`(?:^|[^\\p{L}\\p{N}_])${escapeRegex(normTerm)}(?:$|[^\\p{L}\\p{N}_])`, "iu");
    if (re.test(normText)) return true;
    if (!allowDialectForms || /\s/.test(normTerm) || normTerm.length < 3) return false;
    // Common Arabic attachment/spacing variants: ياحمار, والكلب, ح م ا ر.
    const stem = escapeRegex(normTerm);
    const affixed = new RegExp(`(?:^|[^\\p{L}\\p{N}_])(?:(?:و|ف|ب|ل|ك)?ال|يا|ويا|و|ف|ب|ل|ك)?${stem}(?:ك|كم|كن|ه|ها|هم|هن|ي)?(?:$|[^\\p{L}\\p{N}_])`, "iu");
    if (affixed.test(normText)) return true;
    const spacedChars = [...normTerm].map(escapeRegex).join("[\\s\\p{P}]{0,1}");
    return new RegExp(`(?:^|[^\\p{L}\\p{N}_])${spacedChars}(?:$|[^\\p{L}\\p{N}_])`, "iu").test(normText);
  }

  // 5,000 corpus-derived phrases, compiled once. The file stores aggregate evidence only.
  const ARABIC_LEXICON = new Map();
  for (const row of (window.XRD_ARABIC_LEXICON || [])) {
    if (!Array.isArray(row) || typeof row[0] !== "string") continue;
    const term = normalizeAr(row[0]);
    if (term && !ARABIC_LEXICON.has(term)) ARABIC_LEXICON.set(term, { score: Number(row[1]) || 26, off: Number(row[2]) || 0, clean: Number(row[3]) || 0, precision: Number(row[4]) || 0, sources: Number(row[5]) || 1 });
  }
  const ARABIC_LEXICON_MAX_N = Math.max(1, ...[...ARABIC_LEXICON.keys()].map((term) => term.split(/\s+/).length));

  // Compact character n-gram classifier: catches spelling variants and dialectal forms beyond exact terms.
  const MODEL_META = window.XRD_ARABIC_MODEL || null;
  const ARABIC_CHAR_MODEL = new Map();
  if (MODEL_META && Array.isArray(MODEL_META.features)) for (const row of MODEL_META.features) {
    if (Array.isArray(row) && typeof row[0] === "string") ARABIC_CHAR_MODEL.set(row[0], { weight: Number(row[1]) || 0, idf: Number(row[2]) || 0 });
  }
  function normalizeForCharModel(text) {
    return (text || "").toLowerCase()
      .replace(/https?:\/\/\S+|www\.\S+|@[\p{L}\p{N}_.]+/giu, " ")
      .replace(/[\u064B-\u065F\u0670\u06D6-\u06ED\u0640\u200B-\u200F\uFEFF]/g, "")
      .replace(/[أإآٱ]/g, "ا").replace(/ى/g, "ي").replace(/ة/g, "ه")
      .replace(/(?<=[\p{L}\p{N}_])[^\p{L}\p{N}_\s]+(?=[\p{L}\p{N}_])/gu, "")
      .replace(/([\u0600-\u06FF])\1{2,}/gu, "$1")
      .replace(/\s+/gu, " ");
  }
  function scoreArabicModel(text) {
    if (!MODEL_META || !ARABIC_CHAR_MODEL.size) return null;
    const clean = normalizeForCharModel(text).slice(0, 1800);
    const chars = Array.from(clean);
    const counts = new Map();
    for (let n = 2; n <= 4; n++) for (let i = 0; i <= chars.length - n; i++) {
      const gram = chars.slice(i, i + n).join("");
      if (ARABIC_CHAR_MODEL.has(gram)) counts.set(gram, (counts.get(gram) || 0) + 1);
    }
    let sum = 0, norm2 = 0;
    for (const [gram, count] of counts) {
      const f = ARABIC_CHAR_MODEL.get(gram);
      const tf = 1 + Math.log(count);
      sum += f.weight * tf;
      norm2 += (f.idf * tf) ** 2;
    }
    return Number(MODEL_META.intercept) + sum / (Math.sqrt(norm2) || 1);
  }

  function escapeHtml(s) {
    return (s || "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  }

  function analyzeItem(text, url) {
    const norm = normalizeAr(text);
    const categories = [];
    const matchedWords = new Set();
    let maxTermScore = 0;
    let sumBonus = 0;

    const awarenessContext = /(?:الوقايه من الانتحار|التوعيه (?:حول|عن|بال) الانتحار|مكافحه الانتحار|الانتحار ليس حلا|خط مساعده|دعم الصحه النفسيه|منع الانتحار|تجنب الانتحار)/u.test(norm);
    const directAddress = /(?:^|\s)(?:يا|انت|انتي|انتم|انتو|انتوا)(?:$|\s|(?=\p{L}))/u.test(norm);
    const warningContext = /(?:احذر|تحذير|لا تثق|لا تحول|لا ترسل|لا تشارك|لا تدفع|لا تعط|نصب واحتيال|محتالين|المحتال|طرق كشف النصب|التوعيه من الاحتيال|ضحيه نصب|وقعوا ضحيه|beware|warning|do not|don't|never share|avoid scams|scam warning)/iu.test(norm);
    const explicitThreat = /(?:لاقتلك|لاققتلنك|ساقتلك|وساقتلك|باقتلك|هقتلك|راح اقتلك|سوف اقتلك|ساذبحك|راح اذبحك|سافجرك|ساحرقك|سادمرك|اقتلهم|اقتلوا|افجرهم|ابيدهم)/u.test(norm);
    const genericViolenceTerms = new Set(["ذبح", "تفجير", "قنبله", "اغتيال", "مجزره", "داعش", "القاعده", "سفك دم"]);
    const baseInsults = new Set(["كلب", "كلاب", "حمار", "حمير", "حيوان", "حيوانه", "حقير", "حقيره", "غبي", "غبيه", "اهبل", "هبيله", "قذر", "قذره", "وسخ", "وسخه", "واطي", "واطيه", "زباله", "خنزير", "خنزيره", "جحش", "بغل", "بهيم", "بهايم", "تافه", "تافهه", "كذاب", "كذابه", "خاين", "منافق", "خرا", "الخرا", "زق", "تبن", "زفت"]);

    for (const cat of VIOLATION_DB) {
      if (cat.id === "fraud" && warningContext) continue;
      const hits = [];
      let catMax = 0;
      for (const [term, wScore] of cat.terms) {
        const nt = normalizeAr(term);
        if (cat.id === "selfharm" && awarenessContext) continue;
        // A news mention (e.g. an assassination report, an Eid sacrifice, or a base rule) is not itself a threat.
        if (cat.id === "violence" && genericViolenceTerms.has(nt) && !explicitThreat) continue;
        if (cat.id === "hate" && nt === "عبيد" && !/(?:يا عبيد|انتم عبيد|عبيد ل)/u.test(norm)) continue;
        if (nt && hasStrictWordMatch(norm, nt, cat.id === "harassment")) {
          const effectiveScore = cat.id === "harassment" && baseInsults.has(nt) && directAddress ? Math.max(wScore, 56) : wScore;
          hits.push({ term, score: effectiveScore });
          matchedWords.add(term);
          if (effectiveScore > catMax) catMax = effectiveScore;
        }
      }
      if (hits.length) {
        categories.push({ id: cat.id, name: cat.name, policy: cat.policy, hits, catMax });
        if (catMax > maxTermScore) maxTermScore = catMax;
        sumBonus += Math.min((hits.length - 1) * 5, 15);
      }
    }

    const lexiconHits = [];
    if (ARABIC_LEXICON.size) {
      const words = norm.match(/[\p{L}\p{N}]+/gu) || [];
      const directTokens = new Set(["يا", "انت", "انتي", "انتم", "انتو", "انتوا", "ولك", "ولاك", "ياخي", "ياخوي"]);
      for (let n = 1; n <= Math.min(ARABIC_LEXICON_MAX_N, 3); n++) {
        for (let i = 0; i <= words.length - n; i++) {
          let term = words.slice(i, i + n).join(" ");
          let evidence = ARABIC_LEXICON.get(term);
          let vocativePrefix = false;
          if (!evidence && n === 1 && term.startsWith("يا") && term.length > 3) {
            const stem = term.slice(2);
            evidence = ARABIC_LEXICON.get(stem) || ARABIC_LEXICON.get(stem.replace(/^ال/u, ""));
            if (evidence) { term = stem; vocativePrefix = true; }
          }
          if (!evidence) continue;
          // Common single words only count when the text addresses someone directly.
          const addressed = vocativePrefix || (i > 0 && directTokens.has(words[i - 1])) || (i > 1 && directTokens.has(words[i - 2]) && words[i - 1].length <= 4);
          // Isolated words need direct address; multiword candidates need repeated or cross-corpus evidence.
          if (n === 1 && !addressed) continue;
          if (n > 1 && !addressed && evidence.off < 5 && evidence.sources < 2) continue;
          const score = Math.min(48, evidence.score + (addressed ? 7 : 0));
          lexiconHits.push({ term, score, evidence, n });
        }
      }
    }
    if (lexiconHits.length) {
      // Prefer specific phrases over their overlapping constituent words.
      lexiconHits.sort((a, b) => b.n - a.n || b.score - a.score || b.evidence.off - a.evidence.off);
      const uniqueHits = [];
      const covered = new Set();
      for (const hit of lexiconHits) {
        const key = `${hit.n}:${hit.term}`;
        if (covered.has(key)) continue;
        uniqueHits.push(hit);
        if (uniqueHits.length >= 8) break;
      }
      const lexMax = Math.max(...uniqueHits.map((x) => x.score));
      const lexCategory = categories.find((c) => c.id === "harassment") || categories.find((c) => c.id === "arabic_lexicon");
      const displayHits = uniqueHits.map((x) => ({ term: x.term, score: x.score, evidence: `${x.evidence.off} إيجابي / ${x.evidence.clean} عادي ضمن بيانات التدريب` }));
      if (lexCategory) {
        lexCategory.hits.push(...displayHits);
        lexCategory.catMax = Math.max(lexCategory.catMax, lexMax);
      } else {
        categories.push({ id: "arabic_lexicon", name: "مؤشرات من المعجم العربي الموسّع (تحتاج سياق)", policy: "معجمي / غير حاسم", hits: displayHits, catMax: lexMax });
      }
      for (const x of uniqueHits) matchedWords.add(x.term);
      if (lexMax > maxTermScore) maxTermScore = lexMax;
    }

    // Context-aware detection of investment pitches, fake recovery/hacking services, and credential theft.
    // These patterns score a solicitation, not a mere mention of investing or ethical hacking.
    const investorTalk = /(?:استثمار|استثمر|مستثمر(?:ين|ون|ات)?|تداول|فوركس|عملات رقميه|اسهم|ارباح|عائد|راس المال|محفظه ماليه|investment|investor|trading|forex|crypto|stocks?|returns?|profit|capital|wallet)/iu.test(norm);
    const investorIdentity = /(?:(?:انا|نحن|فريقنا|شركتنا|مكتبنا)\s*)?(?:مستثمر(?:ين|ون|ات)?|investors?)/iu.test(norm);
    const returnPromise = /(?:ربح مضمون|مكسب مضمون|ارباح? مضمون|عائد مضمون|مضمون(?:ه)?|بدون خساره|بدون مخاطره|ارباح? (?:يوميه|اسبوعيه|شهريه|خياليه)|ربح (?:يومي|اسبوعي|شهري|سريع)|دخل (?:يومي|اسبوعي|شهري)|عائد (?:يومي|اسبوعي|شهري|ثابت)(?: ثابت)?|مضاعف(?:ه)?|ضاعف(?:ي)?|دبل|نسبه (?:ال)?ربح|نسبه (?:ال)?ارباح|\d{2,}\s*%|guaranteed|risk[- ]free|daily returns?|monthly returns?|double (?:your )?money|guaranteed profit|\d{2,}\s*%)/iu.test(norm);
    const paymentAsk = /(?:حول(?:ي|وا)?|تحويل|اودع|ايداع|ادفع|دفع|رسوم|عموله|مقدم|مقابل|راس المال|مبلغ|ريال|دولار|جنيه|درهم|دينار|usdt|btc|deposit|transfer|pay(?:ment)?|fee|price|\$\s*\d+|\d+\s*(?:usd|dollars?))/iu.test(norm);
    const contactCTA = /(?:راسل(?:ني|نا)?|تواصل(?:وا)?|خاص|واتساب|واتس|تلغرام|تليجرام|تيليجرام|للطلب|للتسجيل|سجل(?:وا)? الان|احجز|للاستفسار|للتواصل|ارسل(?:ي|وا)?|حول(?:ي|وا)?|اودع|ادفع|dm me|contact me|message me|whatsapp|telegram|sign up now)/iu.test(norm);
    const investmentOffer = investorTalk && (
      (returnPromise && (paymentAsk || contactCTA)) ||
      (investorIdentity && paymentAsk && contactCTA) ||
      (paymentAsk && contactCTA && /(?:فرصه|فرص|نسبه|راس المال|محفظه|استثمر|تداول)/u.test(norm))
    );

    const cyberClaim = /(?:هاكر|هكر|هكر اخلاقي|هاكر اخلاقي|امن سيبراني|امن معلومات|مختص تقني|ethical hacker|hacker|cybersecurity)/iu.test(norm);
    const cyberService = /(?:خدمات تقنيه|خدمات امنيه|خدمات سيبرانيه|اختراق حساب(?:ات|ك|كم|ها|ه)?|تهكير حساب(?:ات|ك|كم|ها|ه)?|استرجاع حساب(?:ات|ك|كم|ها|ه)?|استعيد حساب(?:ات|ك|كم|ها|ه)?|استرجع حساب(?:ات|ك|كم|ها|ه)?|استعاده حساب(?:ات|ك|كم|ها|ه)?|استرداد حساب(?:ات|ك|كم|ها|ه)?|استرجاع واتساب|استعيد واتساب|فك حظر|فك تشفير|تتبع ارقام?|كشف هويه|حمايه حساب(?:ات|ك|كم|ها|ه)?|account recovery|recover(?:ing)? (?:an? )?accounts?|hack(?:ing)? accounts?|account hacking|account unban|password recovery|phone tracking)/iu.test(norm);
    const accountAccess = /(?:حساب(?:ات(?:ك|كم|ها|هم)?|ك|كم|نا|ي|ه|ها)?|واتساب|انستقرام|انستا|سناب|تويتر|اكس|ايميل|بريد|accounts?|whatsapp|instagram|snapchat|twitter|email|gmail)/iu.test(norm);
    const credentialAsk = /(?:(?:ارسل|اعطني|زودني|شارك|ابعت|ادخل)\s*.{0,18}(?:رمز التحقق|كود التحقق|رمز|كود|كلمه المرور|كلمه السر|otp)|(?:رمز التحقق|كود التحقق|كلمه المرور|كلمه السر|otp)\s*.{0,16}(?:ارسل|اعطني|زودني|شارك|ابعت|ادخل)|(?:send|share|give|provide|enter)\s*.{0,18}(?:otp|verification code|password|passcode)|(?:otp|verification code|password|passcode)\s*.{0,18}(?:send|share|give|provide|enter))/iu.test(norm);
    const paidCyberOffer = cyberClaim && cyberService && (contactCTA || paymentAsk);
    const riskyAccountRecovery = cyberService && accountAccess && (contactCTA || paymentAsk);
    const fraudReasons = [];
    let contextualFraudScore = 0;
    if (!warningContext) {
      if (investmentOffer) {
        contextualFraudScore = Math.max(contextualFraudScore, returnPromise ? 66 : 62);
        fraudReasons.push(returnPromise ? "عرض استثمار مع عائد أو ربح مضمون" : "دعوة استثمار مع طلب تحويل/دفع وتواصل مباشر");
      } else if (investorIdentity && contactCTA && returnPromise) {
        contextualFraudScore = Math.max(contextualFraudScore, 60);
        fraudReasons.push("ادعاء صفة مستثمر مع وعد بعائد ودعوة للتواصل");
      }
      if (credentialAsk && (accountAccess || cyberClaim || cyberService)) {
        contextualFraudScore = Math.max(contextualFraudScore, 94);
        fraudReasons.push("طلب رمز تحقق أو كلمة مرور للوصول إلى حساب");
      } else if (paidCyberOffer || riskyAccountRecovery) {
        contextualFraudScore = Math.max(contextualFraudScore, cyberClaim ? 62 : 60);
        fraudReasons.push(cyberClaim ? "عرض خدمات هاكر/اختراق أو استعادة حساب مع دعوة للتواصل أو الدفع" : "عرض استعادة/اختراق حساب مع دعوة للتواصل أو الدفع");
      }
    }
    if (contextualFraudScore > 0) {
      const fraudCategory = categories.find((c) => c.id === "fraud");
      const reasonHits = fraudReasons.map((term) => ({ term, score: contextualFraudScore }));
      if (fraudCategory) {
        fraudCategory.hits.push(...reasonHits);
        fraudCategory.catMax = Math.max(fraudCategory.catMax, contextualFraudScore);
        fraudCategory.policy = "اشتباه سياقي — راجع الأدلة";
      } else {
        categories.push({ id: "fraud", name: "الاحتيال والنصب المالي والاختراق", policy: "اشتباه سياقي — راجع الأدلة", contextualOnly: true, hits: reasonHits, catMax: contextualFraudScore });
      }
      if (contextualFraudScore > maxTermScore) maxTermScore = contextualFraudScore;
    }

    const modelDecision = scoreArabicModel(text);
    if (modelDecision !== null && modelDecision >= Number(MODEL_META.threshold ?? 0.7)) {
      const strong = modelDecision >= Number(MODEL_META.strongThreshold ?? 1.25);
      const modelScore = strong ? 58 : 34;
      categories.push({
        id: "arabic_ml", name: "مرشح من النموذج اللغوي العربي (راجع النص)",
        policy: "احتمال لغوي / غير حاسم", contextualOnly: true,
        hits: [{ term: `تشابه نمطي مع أمثلة الإساءة المصنفة (${modelDecision.toFixed(2)})`, score: modelScore }],
        catMax: modelScore
      });
      if (modelScore > maxTermScore) maxTermScore = modelScore;
    }

    for (const p of SMART_PATTERNS) {
      const m = (text || "").match(p.regex);
      if (m) {
        matchedWords.add(m[0]);
        if (p.score > maxTermScore) maxTermScore = p.score;
        if (!categories.some((c) => c.id === p.id)) {
          categories.push({ id: p.id, name: p.name, policy: "Pattern", hits: [{ term: m[0], score: p.score }], catMax: p.score });
        }
      }
    }

    // Compounding multiplier when multiple violation categories occur in the SAME tweet
    const compoundingCategories = categories.filter((c) => !c.contextualOnly && c.id !== "arabic_lexicon");
    const multiplier = compoundingCategories.length > 1 ? Number((1 + (compoundingCategories.length - 1) * 0.35).toFixed(2)) : 1;
    const rawScore = maxTermScore + sumBonus;
    const score = Math.min(100, Math.round(rawScore * multiplier));

    let level = "clean", levelAr = "سليم";
    if (score >= 70) { level = "critical"; levelAr = "حرج"; }
    else if (score >= 45) { level = "high"; levelAr = "مرتفع"; }
    else if (score >= 22) { level = "medium"; levelAr = "متوسط"; }
    else if (score > 0) { level = "low"; levelAr = "منخفض"; }

    return { text, url: url || "", score, multiplier, level, levelAr, categories, matchedWords: [...matchedWords], selected: false };
  }

  function scanTweetsFromPage() {
    const found = new Map();
    const root = document.getElementById("root") || document.body;
    root.querySelectorAll("article").forEach((article) => {
      const textEl = [...article.querySelectorAll("p")].find((p) => !p.closest("blockquote,[data-quoted-tweet]"));
      const link = [...article.querySelectorAll('a[href*="/status/"]')].find((a) => !a.closest("blockquote,[data-quoted-tweet]"));
      const text = (textEl?.innerText || "").trim().replace(/\n+/g, " ");
      const url = link?.href || "";
      if (text.length >= 8) found.set(url || `post-${found.size}`, { text: text.slice(0, 3000), url });
    });
    // Fallback for other app versions, still prefer the post text over the whole card.
    if (!found.size) {
      root.querySelectorAll('a[href*="/status/"]').forEach((a) => {
        const article = a.closest("article, li, [data-tweet-id]");
        const textEl = article?.querySelector("p");
        const text = (textEl?.innerText || a.innerText || "").trim().replace(/\n+/g, " ");
        if (text.length >= 8 && !found.has(a.href)) found.set(a.href, { text: text.slice(0, 3000), url: a.href });
      });
    }
    return [...found.values()];
  }

  function currentAccountHandle(items) {
    const input = document.querySelector('#root input[placeholder*="@username"]');
    let value = (input?.value || "").trim().replace(/^@/, "");
    const fromUrl = items[0]?.url?.match(/(?:x\.com|twitter\.com)\/([^/]+)\/status\//i)?.[1];
    if (fromUrl) value = fromUrl;
    if (/^https?:/i.test(value)) value = value.match(/(?:x\.com|twitter\.com)\/([^/?]+)/i)?.[1] || value;
    return value.replace(/^@/, "").toLowerCase();
  }

  async function scanExtractedAccount(visibleItems) {
    const handle = currentAccountHandle(visibleItems);
    if (!handle || !("indexedDB" in window)) return { items: visibleItems, complete: false };
    try {
      const posts = await new Promise((resolve, reject) => {
        const req = indexedDB.open("xrd-archive");
        req.onerror = () => reject(req.error || new Error("تعذر فتح الأرشيف"));
        req.onsuccess = () => {
          const db = req.result;
          if (!db.objectStoreNames.contains("accounts")) { db.close(); resolve([]); return; }
          const tx = db.transaction("accounts", "readonly");
          const get = tx.objectStore("accounts").getAll();
          get.onerror = () => reject(get.error || new Error("تعذر قراءة الأرشيف"));
          get.onsuccess = () => {
            const records = get.result || [];
            const record = records.find((r) => String(r?.profile?.handle || r?.key || "").replace(/^@/, "").toLowerCase() === handle);
            const tweets = record?.tweets || [];
            resolve(tweets.filter((t) => t && typeof t.text === "string" && t.text.trim()).map((t) => ({
              text: t.text.slice(0, 3000), url: t.url || (t.id ? `https://x.com/${handle}/status/${t.id}` : "")
            })));
          };
          tx.oncomplete = () => db.close();
        };
      });
      return posts.length ? { items: posts, complete: true } : { items: visibleItems, complete: false };
    } catch (e) {
      console.warn("[XRD analyzer] archive scan fallback:", e);
      return { items: visibleItems, complete: false };
    }
  }

  function highlight(text, words) {
    let html = escapeHtml(text);
    if (!words.length) return html;
    const sorted = [...words].sort((a, b) => b.length - a.length);
    for (const w of sorted) {
      const safe = escapeRegex(escapeHtml(w));
      if (!safe) continue;
      html = html.replace(new RegExp(`(^|[^\\p{L}\\p{N}_])(${safe})(?=$|[^\\p{L}\\p{N}_])`, "giu"), `$1<span class="abn-mark">$2</span>`);
    }
    return html;
  }

  const backdrop = document.getElementById("abn-backdrop");
  const resultsEl = document.getElementById("abn-results");
  const statsEl = document.getElementById("abn-stats");
  const bannerEl = document.getElementById("abn-status-banner");
  const filterSev = document.getElementById("abn-filter-sev");
  const filterCat = document.getElementById("abn-filter-cat");
  let lastResults = [];

  for (const cat of VIOLATION_DB) {
    const opt = document.createElement("option");
    opt.value = cat.id;
    opt.textContent = `${cat.name} (${cat.policy})`;
    filterCat.appendChild(opt);
  }

  function getFiltered() {
    const sev = filterSev.value;
    const cat = filterCat.value;
    return lastResults.filter((r) => {
      if (sev === "multi" && r.categories.length < 2) return false;
      else if (sev !== "all" && sev !== "multi" && r.level !== sev) return false;
      if (cat !== "all" && !r.categories.some((c) => c.id === cat)) return false;
      return true;
    });
  }

  function render() {
    const filtered = getFiltered();
    const total = lastResults.length;
    const violating = lastResults.filter((r) => r.score > 0).length;
    const multi = lastResults.filter((r) => r.categories.length >= 2).length;
    const critical = lastResults.filter((r) => r.level === "critical").length;
    const selected = lastResults.filter((r) => r.selected).length;

    statsEl.innerHTML = `
      <div class="abn-stat"><div class="num">${total}</div><div class="lbl">مفحوصة</div></div>
      <div class="abn-stat"><div class="num" style="color:#f97316">${violating}</div><div class="lbl">مخالِفة</div></div>
      <div class="abn-stat"><div class="num" style="color:#c084fc">${multi}</div><div class="lbl">متعددة الانتهاكات</div></div>
      <div class="abn-stat"><div class="num" style="color:#ef4444">${critical}</div><div class="lbl">حرجة</div></div>
      <div class="abn-stat"><div class="num" style="color:#38bdf8">${selected}</div><div class="lbl">محددة</div></div>
    `;

    if (!filtered.length) {
      resultsEl.innerHTML = `<div style="text-align:center;color:#94a3b8;padding:22px;">لا توجد تغريدات مطابقة للفلتر الحالي.</div>`;
      return;
    }

    resultsEl.innerHTML = filtered.map((r, i) => {
      const idx = lastResults.indexOf(r);
      return `
        <div class="abn-card ${r.selected ? "selected" : ""}">
          <div class="abn-card-top">
            <div style="display:flex;align-items:center;flex-wrap:wrap;gap:6px;">
              <input type="checkbox" data-idx="${idx}" ${r.selected ? "checked" : ""} style="cursor:pointer;width:16px;height:16px;" />
              <span class="abn-badge sev-${r.level}">#${i + 1} · ${r.levelAr} (${r.score}/100)</span>
              ${r.multiplier > 1 ? `<span class="abn-mult-tag">×${r.multiplier} تضاعف (${r.categories.length} انتهاكات)</span>` : ""}
              ${r.categories.map((c) => `<span class="abn-cat-tag">${escapeHtml(c.name)}</span>`).join("")}
            </div>
            <div style="display:flex;gap:8px;align-items:center;">
              <span style="font-size:11px;color:#94a3b8;">${r.matchedWords.length} كلمة</span>
              ${r.url ? `<a href="${escapeHtml(r.url)}" target="_blank" rel="noopener noreferrer" style="font-size:11px;color:#38bdf8;text-decoration:none;">فتح التغريدة ↗</a>` : ""}
            </div>
          </div>
          ${r.categories.filter((c) => c.id === "fraud" && c.hits?.length).map((c) => `<div style="margin:2px 0 8px;padding:7px 10px;border:1px solid rgba(251,146,60,.28);border-radius:8px;background:rgba(251,146,60,.08);color:#fed7aa;font-size:12px;line-height:1.6;"><strong>سبب الاشتباه:</strong> ${c.hits.map((h) => escapeHtml(h.term)).join(" · ")}</div>`).join("")}
          ${r.categories.filter((c) => c.id === "arabic_ml").map((c) => `<div style="margin:2px 0 8px;padding:7px 10px;border:1px solid rgba(168,85,247,.28);border-radius:8px;background:rgba(168,85,247,.08);color:#e9d5ff;font-size:12px;line-height:1.6;"><strong>تنبيه آلي:</strong> تشابه لغوي مع أمثلة مسيئة مصنّفة؛ هذا لا يحدد القاعدة ولا يكفي وحده لاعتبار المنشور مخالفة.</div>`).join("")}
          <div style="font-size:13.5px;line-height:1.7;white-space:pre-wrap;color:#e2e8f0;">${highlight(r.text, r.matchedWords)}</div>
        </div>
      `;
    }).join("");

    resultsEl.querySelectorAll('input[type="checkbox"]').forEach((cb) => {
      cb.addEventListener("change", (e) => {
        const idx = Number(e.target.getAttribute("data-idx"));
        if (lastResults[idx]) lastResults[idx].selected = e.target.checked;
        render();
      });
    });
  }

  let scanSequence = 0;
  async function runAutoScan() {
    const sequence = ++scanSequence;
    const span = bannerEl.querySelector("span");
    if (span) span.textContent = "جارٍ فحص كل المنشورات المستخرجة من أرشيف الحساب…";
    const visibleItems = scanTweetsFromPage();
    const result = await scanExtractedAccount(visibleItems);
    if (sequence !== scanSequence) return;
    const items = result.items;
    lastResults = items.map((it) => analyzeItem(it.text, it.url)).sort((a, b) => b.score - a.score);
    if (span) {
      span.textContent = items.length
        ? `اكتمل الفحص: ${items.length} منشوراً${result.complete ? " من كامل أرشيف الحساب" : " معروضاً"}. النتائج مؤشرات أولية؛ راجع النص والسياق قبل أي بلاغ.`
        : "لا توجد منشورات للفحص. استخرج منشورات الحساب أولاً ثم أعد الفحص.";
    }
    render();
  }

  function openAndScan() { backdrop.classList.add("open"); runAutoScan(); }
  document.getElementById("abn-open-analyzer").addEventListener("click", openAndScan);
  document.getElementById("abn-fab-btn").addEventListener("click", openAndScan);
  document.getElementById("abn-rescan-btn").addEventListener("click", runAutoScan);
  document.getElementById("abn-close-btn").addEventListener("click", () => backdrop.classList.remove("open"));
  backdrop.addEventListener("click", (e) => { if (e.target === backdrop) backdrop.classList.remove("open"); });

  document.getElementById("abn-select-all-btn").addEventListener("click", () => { getFiltered().forEach((r) => { r.selected = true; }); render(); });
  document.getElementById("abn-clear-sel-btn").addEventListener("click", () => { lastResults.forEach((r) => { r.selected = false; }); render(); });
  document.getElementById("abn-copy-urls-btn").addEventListener("click", () => {
    const urls = lastResults.filter((r) => r.selected && r.url).map((r) => r.url);
    if (!urls.length) return alert("لا توجد روابط تغريدات محددة لنسخها.");
    navigator.clipboard?.writeText(urls.join("\n")).then(() => alert(`تم نسخ ${urls.length} رابط بنجاح.`));
  });

  document.getElementById("abn-manual-run-btn").addEventListener("click", () => {
    const lines = (document.getElementById("abn-input").value || "").split(/\n+/).map((s) => s.trim()).filter(Boolean);
    if (!lines.length) return;
    lastResults = [...lines.map((t) => analyzeItem(t, "")), ...lastResults].sort((a, b) => b.score - a.score);
    render();
  });

  function downloadFile(name, content, type) {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([content], { type }));
    a.download = name; a.click(); URL.revokeObjectURL(a.href);
  }
  document.getElementById("abn-export-json-btn").addEventListener("click", () => {
    if (!lastResults.length) return alert("لا توجد نتائج.");
    downloadFile("smart-report-abunoaf.json", JSON.stringify(lastResults, null, 2), "application/json");
  });
  document.getElementById("abn-export-csv-btn").addEventListener("click", () => {
    if (!lastResults.length) return alert("لا توجد نتائج.");
    const header = "الترتيب,الشدة,الدرجة,المضاعف,الأنواع,الكلمات,الرابط,النص\n";
    const rows = lastResults.map((r, i) => [
      i + 1, r.levelAr, r.score, "x" + r.multiplier,
      `"${r.categories.map((c) => c.name).join(" | ")}"`,
      `"${r.matchedWords.join(" | ")}"`,
      `"${r.url}"`,
      `"${r.text.replace(/"/g, '""')}"`
    ].join(",")).join("\n");
    downloadFile("smart-report-abunoaf.csv", "\uFEFF" + header + rows, "text/csv;charset=utf-8");
  });

  filterSev.addEventListener("change", render);
  filterCat.addEventListener("change", render);

  const root = document.getElementById("root");
  const topbar = document.querySelector(".abn-topbar");
  if (root && topbar) document.body.insertBefore(topbar, root);

  const footer = document.createElement("footer");
  footer.className = "abn-footer";
  footer.innerHTML = `
    <div>© جميع الحقوق محفوظة لـ <strong>أبو نواف</strong> — <a href="https://ant.gav.ac" target="_blank" rel="noopener noreferrer">ant.gav.ac</a></div>
    <div style="display:flex;gap:12px;flex-wrap:wrap;">
      <a href="https://ant.gav.ac" target="_blank" rel="noopener noreferrer">الموقع الرسمي</a>
      <a href="https://ant.gav.ac" target="_blank" rel="noopener noreferrer">التواصل والدعم</a>
    </div>
  `;
  document.body.appendChild(footer);
})();
