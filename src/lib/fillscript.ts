import fill from "../fill/fill.js?raw";

/** سكربت يُلصق في Console داخل صفحة النموذج. يعبّئ فقط، والإرسال الآلي للإضافة وحدها. */
export const fillScript = (data: { username: string; links: string[]; details: string; kind?: string; options?: Record<string, string> }) =>
  `(async () => {
if (!/(^|\\.)(x|twitter)\\.com$/i.test(location.hostname)) return alert("شغّل هذا السكربت داخل صفحة نموذج البلاغ على help.x.com");
${fill}
const X = xrdEngine();
if (!X.ready()) return alert("أكمل الأسئلة الأولى حتى تظهر الحقول، ثم شغّل السكربت مجدداً.");
const done = await X.fill(${JSON.stringify(data)});
const missing = [["الروابط", done.links], ["اسم الحساب", done.user], ["الوصف", done.details]].filter((r) => !r[1]).map((r) => r[0]);
X.panel({ title: "نتيجة التعبئة", tone: missing.length ? "warn" : "good", text: missing.length ? "لم أجد: " + missing.join("، ") : "عُبّئت الحقول. راجعها ثم أرسل.", buttons: [["إغلاق", X.close]] });
})();`;
