const DIACRITICS = /[\u064B-\u065F\u0670\u06D6-\u06ED\u0640]/g;
const INVISIBLE = /[\u200B-\u200F\u202A-\u202E\u2066-\u2069\uFEFF]/g;

/** توحيد الكتابة العربية للمقارنة: بلا تشكيل ولا تطويل، والهمزات والتاء المربوطة بشكل واحد. */
export function normalizeArabic(text: string): string {
  return (text || "")
    .replace(INVISIBLE, "")
    .normalize("NFKC")
    .replace(DIACRITICS, "")
    .replace(/[أإآٱ]/g, "ا")
    .replace(/ى/g, "ي")
    .replace(/ة/g, "ه")
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x660))
    .toLowerCase();
}

export const splitKeywords = (value: string): string[] =>
  value
    .split(/[,،\n]+/)
    .map((s) => s.trim())
    .filter(Boolean);

const escapeRegex = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** تعبير يجد الكلمات في النص الأصلي رغم اختلاف التشكيل والهمزات والتاء المربوطة. */
export function highlightRegex(words: string[]): RegExp | null {
  const clean = [...new Set(words.map((w) => w.trim()).filter((w) => w.length > 1))].sort((a, b) => b.length - a.length);
  if (!clean.length) return null;
  const marks = "[\\u064B-\\u065F\\u0670\\u0640]*";
  const letter = (c: string) =>
    "اأإآٱ".includes(c) ? "[اأإآٱ]" : "يىئ".includes(c) ? "[يىئ]" : "هة".includes(c) ? "[هة]" : "وؤ".includes(c) ? "[وؤ]" : /\s/.test(c) ? "\\s+" : escapeRegex(c);
  return new RegExp(`(${clean.map((w) => Array.from(w).map(letter).join(marks)).join("|")})`, "giu");
}

/** بصمة نص لاكتشاف المنشورات المنسوخة بين الحسابات. */
export function fingerprint(text: string): string {
  return normalizeArabic(text)
    .replace(/https?:\/\/\S+|@\w+/g, " ")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}
