// ينتظر ظهور حقول النموذج (تظهر بعد الإجابة عن الأسئلة الأولى)، ثم يعبّئها مرة واحدة لكل دفعة.
const LIFETIME = 2 * 60 * 60 * 1000;
let filled = "";
let tried = "";
let timer;

const hasLinkField = () =>
  [...document.querySelectorAll("textarea, input[type=url], input[type=text]")].some(
    (el) => el.getClientRects().length && !el.disabled && /url|link|post|رابط|روابط/i.test([el.name, el.id, el.placeholder, el.getAttribute("aria-label"), ...[...(el.labels ?? [])].map((l) => l.textContent), el.closest("div,fieldset")?.textContent].join(" ")),
  );

// بصمة الحقول الظاهرة: لا نعيد المحاولة إلا إذا ظهر حقل جديد، فلا تتكرر التعبئة بسبب تغييراتنا نحن
const signature = () => [...document.querySelectorAll("textarea, input")].filter((el) => el.type !== "hidden" && el.getClientRects().length).length;

async function check() {
  const { batch } = await chrome.storage.local.get("batch");
  if (!batch || Date.now() - batch.at > LIFETIME || !/\/forms/.test(location.pathname)) return;
  const id = `${location.pathname}:${batch.at}`;
  if (filled === id || !hasLinkField()) return;
  const attempt = `${id}:${signature()}`;
  if (tried === attempt) return;
  tried = attempt;
  const { links } = await xrdFill({ ...batch, auto: true });
  if (links) filled = id;
}
const later = () => {
  clearTimeout(timer);
  timer = setTimeout(check, 400);
};
new MutationObserver((list) => {
  if (list.some((m) => !document.getElementById("xrd-panel")?.contains(m.target))) later();
}).observe(document.documentElement, { childList: true, subtree: true });
chrome.storage.onChanged.addListener((c) => c.batch && later());
later();
