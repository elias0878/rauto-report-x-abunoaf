import { normalizeArabic } from "../lib/text";
import * as R from "./rules";
import type { Need, Term } from "./rules";

export interface Hit {
  term: string;
  score: number;
}
export interface CategoryHit {
  id: string;
  hits: Hit[];
  max: number;
}
export type Level = "critical" | "high" | "medium" | "low" | "clean";
export interface Analysis {
  id: string;
  score: number;
  level: Level;
  categories: CategoryHit[];
  matched: string[];
  /** قيمة قرار النموذج اللغوي، أو null إن لم يُحمَّل */
  model: number | null;
}

export interface CustomTerm {
  term: string;
  category: string;
  score: number;
}
export interface EngineOptions {
  custom?: CustomTerm[];
  ignore?: string[];
  /** معامل لكل عبارة، محسوب من قرارات المراجعة */
  weights?: Record<string, number>;
}

export interface ModelData {
  intercept: number;
  threshold: number;
  strongThreshold: number;
  weightScale: number;
  idfScale: number;
  features: string;
  weights: number[];
  idf: number[];
}
export type LexiconRow = [term: string, score: number, offensive: number, clean: number, precision: number, sources: number];

export const LEVELS: { id: Level; label: string; min: number }[] = [
  { id: "critical", label: "حرج", min: 70 },
  { id: "high", label: "مرتفع", min: 45 },
  { id: "medium", label: "متوسط", min: 22 },
  { id: "low", label: "منخفض", min: 1 },
  { id: "clean", label: "سليم", min: 0 },
];
export const levelOf = (score: number): Level => LEVELS.find((l) => score >= l.min)!.id;

interface Form {
  form: string;
  vocative: boolean;
  suffixed: boolean;
}

const SUFFIXES = ["كم", "كن", "هم", "هن", "ها", "نا", "ك", "ه", "ي"];

/** أشكال الكلمة بعد نزع السوابق (و، ف، ال، بال، لل، يا) واللواحق (الضمائر). */
function formsOf(token: string): Form[] {
  const forms = new Map<string, Form>();
  const add = (form: string, vocative = false, suffixed = false) => {
    if (form.length > 1 && !forms.has(form)) forms.set(form, { form, vocative, suffixed });
  };
  const strip = (w: string) => {
    add(w);
    if (w.length > 4 && w.startsWith("ال")) add(w.slice(2));
    if (w.length > 5 && (w.startsWith("بال") || w.startsWith("كال"))) add(w.slice(3));
    if (w.length > 4 && w.startsWith("لل")) add(w.slice(2));
    if (w.length > 4 && w.startsWith("يا")) {
      add(w.slice(2), true);
      if (w.length > 6 && w.startsWith("يال")) add(w.slice(3), true);
    }
    if (w.length > 4 && /^[بلك]/.test(w)) add(w.slice(1));
  };
  strip(token);
  if (token.length > 3 && /^[وف]/.test(token)) strip(token.slice(1));
  if (/^[\u0600-\u06FF]/.test(token))
    for (const { form, vocative } of [...forms.values()])
      for (const s of SUFFIXES) if (form.length >= s.length + 3 && form.endsWith(s)) add(form.slice(0, -s.length), vocative, true);
  return [...forms.values()];
}

interface IndexedTerm extends Term {
  words: string[];
}

export class Engine {
  private index = new Map<string, IndexedTerm[]>();
  private lexicon = new Map<string, { score: number; off: number; sources: number }>();
  private lexiconMax = 1;
  private grams: Map<string, number> | null = null;
  private forms = new Map<string, Form[]>();
  private ignore = new Set<string>();
  private weights: Record<string, number> = {};

  constructor(
    private model: ModelData | null,
    lexicon: LexiconRow[] = [],
    options: EngineOptions = {},
  ) {
    for (const row of lexicon) {
      const term = normalizeArabic(row[0]);
      if (!term || this.lexicon.has(term)) continue;
      this.lexicon.set(term, { score: row[1] || 26, off: row[2] || 0, sources: row[5] || 1 });
      this.lexiconMax = Math.max(this.lexiconMax, term.split(" ").length);
    }
    this.lexiconMax = Math.min(this.lexiconMax, 3);
    if (model) {
      this.grams = new Map();
      model.features.split("\n").forEach((g, i) => this.grams!.set(g, i));
    }
    this.configure(options);
  }

  configure({ custom = [], ignore = [], weights = {} }: EngineOptions) {
    this.index.clear();
    this.weights = weights;
    this.ignore = new Set(ignore.map((t) => normalizeArabic(t).trim()).filter(Boolean));
    const all: Term[] = [...R.TERMS, ...custom.map((c) => ({ term: c.term, category: "custom", score: c.score, need: "direct" as Need, suffix: true }))];
    for (const t of all) {
      const words = normalizeArabic(t.term).match(/[\p{L}\p{N}]+/gu);
      if (!words) continue;
      const list = this.index.get(words[0]) ?? [];
      list.push({ ...t, words });
      this.index.set(words[0], list);
    }
  }

  private formsFor(token: string): Form[] {
    let f = this.forms.get(token);
    if (!f) {
      if (this.forms.size > 50_000) this.forms.clear();
      f = formsOf(token);
      this.forms.set(token, f);
    }
    return f;
  }

  private weigh(category: string, term: string, score: number) {
    const w = this.weights[`${category}:${term}`];
    return w === undefined ? score : Math.round(score * w);
  }

  /** درجة نموذج الأحرف: مجموع أوزان المقاطع مقسوماً على طول متجه TF-IDF. */
  scoreModel(text: string): number | null {
    const { model, grams } = this;
    if (!model || !grams) return null;
    const clean = (text || "")
      .toLowerCase()
      .replace(/https?:\/\/\S+|www\.\S+|@[\p{L}\p{N}_.]+/giu, " ")
      .replace(/[\u064B-\u065F\u0670\u06D6-\u06ED\u0640\u200B-\u200F\uFEFF]/g, "")
      .replace(/[أإآٱ]/g, "ا")
      .replace(/ى/g, "ي")
      .replace(/ة/g, "ه")
      .replace(/(?<=[\p{L}\p{N}_])[^\p{L}\p{N}_\s]+(?=[\p{L}\p{N}_])/gu, "")
      .replace(/([\u0600-\u06FF])\1{2,}/gu, "$1")
      .replace(/\s+/gu, " ")
      .slice(0, 1800);
    const chars = /[\uD800-\uDFFF]/.test(clean) ? Array.from(clean) : null;
    const length = chars ? chars.length : clean.length;
    const counts = new Map<number, number>();
    for (let n = 2; n <= 4; n++)
      for (let i = 0; i <= length - n; i++) {
        const at = grams.get(chars ? chars.slice(i, i + n).join("") : clean.substring(i, i + n));
        if (at !== undefined) counts.set(at, (counts.get(at) ?? 0) + 1);
      }
    let sum = 0;
    let norm = 0;
    for (const [at, count] of counts) {
      const tf = 1 + Math.log(count);
      sum += (model.weights[at] / model.weightScale) * tf;
      norm += ((model.idf[at] / model.idfScale) * tf) ** 2;
    }
    return model.intercept + sum / (Math.sqrt(norm) || 1);
  }

  analyze(id: string, text: string): Analysis {
    const norm = normalizeArabic(text)
      .replace(/(?<=\p{L})[*~•·_]+(?=\p{L})/gu, "")
      .replace(/(\p{L})\1{2,}/gu, "$1");
    let tokens: string[] = norm.replace(/https?:\/\/\S+|@\w+/g, " ").match(/[\p{L}\p{N}]+/gu) ?? [];
    tokens = joinSpacedLetters(tokens);
    const flat = ` ${tokens.join(" ")} `;
    const has = (re: RegExp) => re.test(flat);

    const news = has(R.NEWS);
    const warning = has(R.WARNING);
    const contact = has(R.CONTACT);
    const sale = has(R.SALE);
    let model = this.scoreModel(text);
    const isHit = (v: number | null) => v !== null && v >= this.model!.threshold;

    const found = new Map<string, Map<string, number>>();
    const matched = new Set<string>();
    const add = (category: string, term: string, score: number, highlight: string | null = term) => {
      const value = this.weigh(category, term, score);
      if (value <= 0 || this.ignore.has(term)) return;
      const hits = found.get(category) ?? new Map<string, number>();
      hits.set(term, Math.max(hits.get(term) ?? 0, value));
      found.set(category, hits);
      if (highlight) matched.add(highlight.trim());
    };

    // 1) العبارات المفهرسة
    const forms = tokens.map((t) => this.formsFor(t));
    const insultAt = new Set<number>();
    const candidates: { t: IndexedTerm; i: number; vocative: boolean; surface: string }[] = [];
    for (let i = 0; i < tokens.length; i++)
      for (const f of forms[i])
        for (const t of this.index.get(f.form) ?? []) {
          if (f.suffixed && !t.suffix) continue;
          let ok = true;
          for (let k = 1; ok && k < t.words.length; k++) ok = i + k < tokens.length && forms[i + k].some((x) => !x.suffixed && x.form === t.words[k]);
          if (!ok) continue;
          if (t.need === "insult" || t.need === "ambiguous" || t.need === "soft") insultAt.add(i);
          candidates.push({ t, i, vocative: f.vocative, surface: tokens.slice(i, i + t.words.length).join(" ") });
        }

    const directed = (i: number, vocative: boolean): 0 | 1 | 2 => {
      if (vocative || R.ADDRESS.has(tokens[i + 1]) && tokens[i + 1] !== "يا") return 2;
      for (let k = i - 1, steps = 0; k >= 0 && steps < 4; k--, steps++) {
        if (R.ADDRESS.has(tokens[k])) return 2;
        if (R.ADDRESS_THIRD.has(tokens[k])) return 1;
        if (forms[k].some((f) => f.vocative) && insultAt.has(k)) return 2;
        if (!R.FILLERS.has(tokens[k]) && !insultAt.has(k)) return 0;
      }
      return 0;
    };

    // أسماء الحيوانات ونحوها ترفع قرار النموذج وحدها («حديقة الحيوان»)، فيُعاد حسابه بدونها ما لم تكن مخاطبة
    if (isHit(model)) {
      const plain = new Set(candidates.filter((c) => c.t.need === "ambiguous" && !directed(c.i, c.vocative)).map((c) => c.i));
      if (plain.size) model = this.scoreModel(tokens.filter((_, i) => !plain.has(i)).join(" "));
    }
    const modelHit = isHit(model);

    // إذا طابقت الكلمة أكثر من عبارة في الفئة نفسها تبقى الأطول
    const longest = new Map<string, number>();
    for (const { t, i } of candidates) longest.set(`${i}:${t.category}`, Math.max(longest.get(`${i}:${t.category}`) ?? 0, t.term.length));

    const awareness = has(R.SUICIDE_AWARENESS);
    for (const { t, i, vocative, surface } of candidates) {
      if (t.term.length < longest.get(`${i}:${t.category}`)!) continue;
      if (t.category === "selfharm" && awareness) continue;
      let score = 0;
      if (t.need === "direct") score = t.score;
      else if (t.need === "mention") score = news ? 0 : t.score;
      else if (t.need === "sale") score = news && !contact ? 0 : sale || contact ? t.score : 14;
      else {
        const d = directed(i, vocative);
        if (d === 2) score = Math.max(t.score, 56);
        else if (d === 1) score = Math.max(t.score, 46);
        else if (t.need !== "ambiguous") score = t.score;
        else if (modelHit) score = Math.min(t.score, 40);
      }
      add(t.category, t.term, score, surface);
    }

    // 2) الأنماط
    for (const p of R.PATTERNS) {
      const m = flat.match(p.re);
      if (!m) continue;
      if (p.negatable) {
        const before = flat.slice(0, m.index).trim().split(" ").pop() ?? "";
        if (R.NEGATION.has(before) || has(R.HYPERBOLE)) continue;
      }
      if (p.category === "selfharm" && awareness) continue;
      if (p.category === "hate" && has(R.PESTS) && !flat.includes("حشرات بشريه")) continue;
      const surface = m[0].trim();
      add(p.category, p.reason ?? surface, p.category === "cse" && news ? 45 : p.score, surface);
    }

    // 3) قواعد السياق
    if (!news && (sale || contact) && / (?:صور|مقاطع|فيديوهات|افلام) (?:ال)?(?:اطفال|قاصرات) /u.test(flat) && has(/ (?:خاصه|ساخنه|حصريه|نادره) /u)) add("cse", "عرض مقاطع أطفال", 90, null);
    if (has(R.DRUG_USE)) add("illegal_goods", "دعوة للتعاطي", 60, null);

    if (has(R.OWN_IMAGES)) {
      const publish = has(R.PUBLISH_FIRST_PERSON);
      const pressure = has(R.COERCION);
      if (publish && pressure) add("sextortion", "تهديد بنشر صور أو مقاطع", 90, null);
      else if (publish) add("sextortion", "تلويح بنشر صور أو مقاطع", 74, null);
      else if (has(R.HAVE) && pressure) add("sextortion", "ضغط بصور أو مقاطع", 84, null);
    }

    const phone = norm.match(R.PHONE)?.[0];
    const fact = flat.match(R.PRIVATE_FACT)?.[0].trim();
    if (fact) add("privacy", fact, has(R.EXPOSE) && !news ? 80 : news ? 0 : 38);
    if (phone && fact) add("privacy", `رقم هاتف مع معلومات شخص`, 80, phone);
    else if (phone && !sale && !contact) add("privacy", "رقم هاتف", 18, phone);

    if (!warning) {
      const promise = has(R.PROFIT_PROMISE) || R.PROFIT_PERCENT.test(norm);
      const payment = has(R.PAYMENT);
      if (promise && (contact || payment)) add("fraud", "وعد بربح مع طلب دفع أو تواصل", 68, flat.match(R.PROFIT_PROMISE)?.[0] ?? null);
      else if (promise && !news) add("fraud", "وعد بربح مضمون", 40, flat.match(R.PROFIT_PROMISE)?.[0] ?? null);
      else if (has(R.INVEST) && payment && contact) add("fraud", "دعوة استثمار مع دفع وتواصل", 60, null);
      const hack = flat.match(R.HACK_SERVICE)?.[0];
      if (hack && (contact || payment)) add("fraud", "عرض اختراق أو استرجاع حسابات", 64, hack);
      const ask = flat.match(R.CREDENTIAL_ASK)?.[0];
      if (ask) add("fraud", "طلب رمز تحقق أو كلمة مرور", 94, ask);
    }
    const cards = flat.match(R.STOLEN_CARDS)?.[0];
    if (cards && !news) add("fraud", "بطاقات مسروقة", 80, cards);

    const forged = flat.match(R.FORGERY)?.[0];
    if (forged && !news) add("impersonation", "وثائق مزورة", sale || contact ? 78 : 40, forged);

    const short = text.match(R.SHORT_LINK)?.[0];
    if (short) add("spam", "رابط مختصر", 14, short);

    // 4) المعجم والنموذج
    const lex = this.lexiconHits(tokens, model);
    const support = lex.length > 0;
    for (const h of lex) add("arabic_lexicon", h.term, h.score);
    if (modelHit) {
      const over = model! - this.model!.threshold;
      add("arabic_ml", "تشابه نمطي مع أمثلة إساءة", Math.min(56, Math.round(30 + over * 13) + (support ? 6 : 0)), null);
    }

    return this.summarize(id, found, [...matched], model);
  }

  private lexiconHits(tokens: string[], model: number | null): Hit[] {
    const hits = new Map<string, Hit & { n: number }>();
    if (!this.lexicon.size) return [];
    for (let n = 1; n <= this.lexiconMax; n++)
      for (let i = 0; i + n <= tokens.length; i++) {
        let term = n === 1 ? tokens[i] : tokens.slice(i, i + n).join(" ");
        let entry = this.lexicon.get(term);
        let addressed = i > 0 && R.ADDRESS.has(tokens[i - 1]);
        if (!entry && n === 1 && term.startsWith("يا") && term.length > 4) {
          const stem = term.slice(2).replace(/^ال/, "");
          entry = this.lexicon.get(stem);
          if (entry) {
            term = stem;
            addressed = true;
          }
        }
        if (!entry || hits.has(term)) continue;
        if (!addressed && (n === 1 || (entry.off < 5 && entry.sources < 2))) continue;
        // عبارة شائعة لا يؤيدها النموذج تُهمل
        if (model !== null && model < (addressed ? -0.6 : 0)) continue;
        hits.set(term, { term, n, score: Math.min(48, entry.score + (addressed ? 7 : 0)) });
      }
    const sorted = [...hits.values()].sort((a, b) => b.n - a.n || b.score - a.score);
    const kept: (Hit & { n: number })[] = [];
    for (const h of sorted) if (kept.length < 6 && !kept.some((k) => k.term.includes(h.term))) kept.push(h);
    return kept;
  }

  private summarize(id: string, found: Map<string, Map<string, number>>, matched: string[], model: number | null): Analysis {
    const order = new Map(R.CATEGORIES.map((c, i) => [c.id, i]));
    const categories: CategoryHit[] = [...found]
      .map(([cat, hits]) => {
        const list = [...hits].map(([term, score]) => ({ term, score })).sort((a, b) => b.score - a.score);
        return { id: cat, hits: list, max: list[0].score };
      })
      .sort((a, b) => b.max - a.max || order.get(a.id)! - order.get(b.id)!);
    if (!categories.length) return { id, score: 0, level: "clean", categories, matched: [], model };
    const solid = categories.filter((c) => c.max >= 22 && c.id !== "arabic_ml" && c.id !== "arabic_lexicon");
    const top = categories[0];
    const bonus = Math.min(12, (top.hits.length - 1) * 4) + Math.min(16, Math.max(0, solid.length - 1) * 8);
    const score = Math.min(100, top.max + bonus);
    return { id, score, level: levelOf(score), categories, matched, model };
  }
}

/** ح م ا ر ← حمار */
function joinSpacedLetters(tokens: string[]): string[] {
  const out: string[] = [];
  let run: string[] = [];
  const flush = () => {
    if (run.length >= 3) out.push(run.join(""));
    else out.push(...run);
    run = [];
  };
  for (const t of tokens) {
    if (t.length === 1 && /\p{L}/u.test(t)) run.push(t);
    else {
      flush();
      out.push(t);
    }
  }
  flush();
  return out;
}

/** الفئة المقترحة للبلاغ: أعلى فئة لها نموذج بلاغ، وتُؤخر إشارات المعجم والنموذج. */
export function suggestReport(a: Analysis | undefined): string | null {
  if (!a) return null;
  const weak = (id: string) => (id === "arabic_ml" || id === "arabic_lexicon" ? 1 : 0);
  const list = [...a.categories].sort((x, y) => weak(x.id) - weak(y.id) || y.max - x.max);
  for (const c of list) {
    const r = R.reportCategoryFor(c.id);
    if (r) return r;
  }
  return null;
}
