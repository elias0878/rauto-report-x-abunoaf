// محرّك نموذج البلاغ في help.x.com: يجد الحقول، ويعبّئها، ويرسل، ويقرأ النتيجة.
// تستخدمه الإضافة كاملاً، ويستخدم سكربت الـConsole التعبئة منه فقط.
function xrdEngine() {
  const PANEL = "xrd-panel";
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const clean = (s) => (s || "").replace(/[‘’]/g, "'").replace(/\s+/g, " ").trim().toLowerCase();
  // يُخفي X الصفحة كلها (visibility) إلى أن يجهز كودها، وما يُكتب قبل ذلك يُمسح
  const shown = (el) => el.getClientRects().length > 0 && getComputedStyle(el).visibility !== "hidden";
  const byIds = (ids) => (ids || "").split(/\s+/).filter(Boolean).map((id) => document.getElementById(id)?.textContent).join(" ");
  const nameOf = (el) => (el.name || el.id || "").split("@").pop();
  const labelOf = (el) => clean([...(el.labels ?? [])].map((l) => l.textContent).join(" ") || byIds(el.getAttribute("aria-labelledby")) || el.getAttribute("aria-label") || el.closest?.("label")?.textContent || el.placeholder);

  const ROLES = {
    links: { tag: "TEXTAREA", name: /media-?id|reported[-_]?content|reported[-_]?url|infringing/i, text: /content that might be violating|one url per line|links? to (the )?(posts?|content)|url\(s\) to the infringing|infringing material/ },
    user: { tag: "INPUT", name: /reported_?(screen|user)/i, text: /account you are reporting|username of the (reported|violating)|reported account/ },
    details: { tag: "TEXTAREA", name: /description|details/i, text: /more details|what's happening|additional (details|information)|describe infringement|description of the infringement/ },
    signature: { tag: "INPUT", name: /signature|^name$/i, text: /^signature|your full name/ },
  };
  // إقرارات لا تُحدَّد إلا إذا وافق عليها المستخدم في الأداة. أي إقرار آخر يُترك له
  const CONSENTS = {
    accurate: /i confirm that the information provided in this form is accurate|good faith belief that the information and allegations i provided are accurate|above information is true and accurate/,
    authorized: /private personal information of myself or someone i am authorized to represent/,
    nonconsent: /intimate visual depiction\(s\) identified above were published without/,
  };
  const SENT = /thank you|we've received your (report|request)|your (report|request) (has been|was) (received|submitted)/;
  const REFUSED = /something went wrong|couldn't send|your session expired|your x sign-in changed|too many (requests|attempts)|unable to (submit|process)/;

  const form = () => [...document.querySelectorAll("form")].filter((f) => f.querySelector("textarea, input[type=email], [name*='@']") && shown(f)).sort((a, b) => b.elements.length - a.elements.length)[0];
  const root = () => form() ?? document.querySelector("main") ?? document.body;
  const controls = () => [...root().querySelectorAll("input, textarea")].filter((el) => !el.disabled && el.getAttribute("aria-hidden") !== "true" && !el.closest(`#${PANEL}`) && shown(el));
  const texts = () => controls().filter((el) => el.tagName === "TEXTAREA" || ["text", "url", ""].includes((el.getAttribute("type") || "").toLowerCase()));

  function find(role) {
    const { tag, name, text } = ROLES[role];
    const list = texts().filter((el) => el.tagName === tag);
    return list.find((el) => name.test(nameOf(el))) ?? list.find((el) => text.test(`${labelOf(el)} ${clean(byIds(el.getAttribute("aria-describedby")))}`));
  }
  const email = () => {
    // يعطّل X الخانة أثناء إرسال الرمز، فلا نستبعد المعطّل
    const el = [...root().querySelectorAll("input[type=email]")].find(shown);
    if (!el) return null;
    const buttons = [...root().querySelectorAll("button")].filter(shown);
    return {
      el,
      send: buttons.find((b) => /^(re)?send code$/i.test(b.textContent.trim())),
      code: controls().find((e) => e.autocomplete === "one-time-code"),
      verify: buttons.find((b) => /^verify$/i.test(b.textContent.trim())),
      verified: /email address verified/i.test(root().textContent),
    };
  };
  const ready = () => !!(find("links") || find("user"));

  function setText(el, value) {
    const proto = el.tagName === "TEXTAREA" ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
    Object.getOwnPropertyDescriptor(proto, "value").set.call(el, value);
    el.dispatchEvent(new Event("input", { bubbles: true }));
    el.dispatchEvent(new Event("change", { bubbles: true }));
  }
  const on = (el) => el.getAttribute("aria-checked") === "true";

  // مطابقة قيمة خيار مع نص ظاهر: تام، ثم بادئة/احتواء، ثم اشتمال كل كلمات القيمة
  const normVal = (v) => clean(v).replace(/[\s.:,;-]+$/u, "").trim();
  function valScore(want, text) {
    const a = normVal(want), b = normVal(text);
    if (!a || !b) return -1;
    if (a === b) return 100;
    if (b.startsWith(a) || a.startsWith(b)) return 80;
    if (b.includes(a)) return 70;
    const words = a.split(" ").filter((w) => w.length > 1);
    const set = new Set(b.split(" "));
    return words.length > 1 && words.every((w) => set.has(w)) ? 60 : -1;
  }
  const bestOf = (want, els, textOf) => {
    let best = null, score = -1;
    for (const el of els) { const sc = valScore(want, textOf(el)); if (sc > score) { score = sc; best = el; } }
    return score >= 60 ? { el: best, score } : null;
  };
  // أنماط حقول الخيارات بحسب مفاتيح job.options
  const FIELDS = {
    contentType: /content type being reported|content_type/i,
    country: /violates the laws in|countries__c|country/i,
    reason: /legal reason|reported_reason__c(?!_subcategory)/i,
    subcategory: /subcategory|reported_reason_subcategory/i,
    kind: /includes \(select one\)|sharing private content|select one/i,
    workType: /type of copyrighted work/i,
  };
  const groupLabel = (g) => clean(byIds(g.getAttribute("aria-labelledby")) || g.getAttribute("aria-label") || g.querySelector(":scope > label, :scope legend")?.textContent || g.closest("div")?.querySelector(":scope > label")?.textContent || [...g.querySelectorAll("input")].map((i) => nameOf(i)).join(" "));
  const comboHidden = (b) => b.closest("div")?.querySelector("input[name*='@'], input[type=hidden]");

  /** يعيد ok إذا تحدد الخيار، وfail إذا وجد الحقل ولم يتحدد، وabsent إذا لم يظهر الحقل بعد */
  function pickRadio(value, fieldRe) {
    let present = false;
    for (const g of root().querySelectorAll("[role=radiogroup]")) {
      if (!shown(g)) continue;
      const gl = `${groupLabel(g)} ${[...g.querySelectorAll("input")].map((i) => nameOf(i)).join(" ")}`;
      if (fieldRe && !fieldRe.test(gl)) continue;
      present = true;
      const hit = bestOf(value, [...g.querySelectorAll("[role=radio]")], (r) => labelOf(r) || (r.closest("label")?.textContent ?? ""));
      if (hit) { if (on(hit.el)) return { r: "ok", c: false }; (hit.el.closest("label") ?? hit.el).click(); return { r: "ok", c: true }; }
    }
    const natives = [...root().querySelectorAll("input[type=radio]")].filter((i) => shown(i) && i.getAttribute("aria-hidden") !== "true");
    for (const input of natives) {
      const gl = `${clean(input.labels?.[0]?.textContent || input.closest("label")?.textContent || "")} ${nameOf(input)}`;
      if (fieldRe && !fieldRe.test(gl)) continue;
      present = true;
      if (valScore(value, gl) >= 60) return input.checked ? { r: "ok", c: false } : (input.click(), { r: "ok", c: true });
    }
    return { r: present ? "fail" : "absent", c: false };
  }
  function pickSelect(value, fieldRe) {
    let present = false;
    for (const sel of root().querySelectorAll("select")) {
      if (!shown(sel)) continue;
      const gl = `${labelOf(sel)} ${nameOf(sel)}`;
      if (fieldRe && !fieldRe.test(gl)) continue;
      present = true;
      const hit = bestOf(value, [...sel.options], (o) => `${o.text} ${o.value}`);
      if (hit) {
        const c = sel.selectedIndex !== hit.el.index;
        if (c) { sel.selectedIndex = hit.el.index; sel.dispatchEvent(new Event("input", { bubbles: true })); sel.dispatchEvent(new Event("change", { bubbles: true })); }
        return { r: "ok", c };
      }
    }
    return { r: present ? "fail" : "absent", c: false };
  }
  const comboDone = new Set();
  async function pickCombo(value, fieldRe, key) {
    let present = false;
    for (const b of [...root().querySelectorAll("[role=combobox]")].filter(shown)) {
      const hidden = comboHidden(b);
      const gl = `${labelOf(b)} ${nameOf(b)} ${nameOf(hidden || b)}`;
      if (fieldRe && !fieldRe.test(gl)) continue;
      present = true;
      if (valScore(value, b.textContent) >= 60 || valScore(value, hidden?.value) >= 60) return { r: "ok", c: false };
      if (comboDone.has(`${key}:${value}`)) return { r: "ok", c: false };
      b.click();
      let hit = null;
      for (let i = 0; i < 16 && !hit; i++) {
        await sleep(150);
        const opts = [...document.querySelectorAll("[role=option], [role=listbox] > *, [data-slot=option]")].filter((o) => shown(o) && !o.closest(`#${PANEL}`));
        hit = bestOf(value, opts, (o) => o.textContent);
      }
      if (!hit) { b.click(); return { r: "fail", c: true }; }
      (hit.el.closest("label, button, li, div") ?? hit.el).click();
      await sleep(300);
      if (valScore(value, b.textContent) >= 60 || valScore(value, comboHidden(b)?.value) >= 60 || (comboHidden(b)?.value ?? "")) { comboDone.add(`${key}:${value}`); return { r: "ok", c: true }; }
    }
    return { r: present ? "fail" : "absent", c: false };
  }
  /** يحدد خياراً واحداً بأي عنصر يعرضه النموذج: راديو ثم قائمة أصلية ثم منسدلة */
  async function pickOption(key, value) {
    const fieldRe = FIELDS[key];
    const r = pickRadio(value, fieldRe);
    if (r.r === "ok") return r;
    const s2 = pickSelect(value, fieldRe);
    if (s2.r === "ok") return s2;
    const c = await pickCombo(value, fieldRe, key);
    if (c.r === "ok" || c.r === "fail") return c;
    return r.r === "fail" ? { r: "fail", c: r.c } : c;
  }

  /** مرور واحد على الحقول. يعيد {changed, missing}. مع keep لا يلمس ما فيه نص، فلا يضيع تعديل المستخدم. */
  async function pass(job, keep) {
    let changed = false;
    const missing = [];
    const values = { links: job.links.join("\n"), user: `@${job.username}`, details: job.details, signature: job.name };
    for (const role of Object.keys(values)) {
      const el = values[role] && find(role);
      if (!el || el.readOnly || el.value === values[role] || (keep && el.value.trim())) continue;
      setText(el, values[role]);
      changed = true;
    }
    const opts = { ...(job.options ?? {}), ...(job.kind ? { kind: job.kind } : {}) };
    for (const [keyOption, value] of Object.entries(opts)) {
      if (!value) continue;
      const r = await pickOption(keyOption, value);
      if (r.c) changed = true;
      if (r.r === "fail") missing.push(`${keyOption}: ${value}`);
    }
    for (const el of root().querySelectorAll("[role=checkbox]"))
      if (!on(el) && (job.consents ?? []).some((id) => CONSENTS[id]?.test(labelOf(el)))) {
        el.click();
        changed = true;
      }
    return { changed, missing };
  }
  /** يكرر التعبئة حتى تثبت القيم نحو ثانية، لأن X قد يمسحها وهو يجهّز الصفحة أو يُظهر حقولاً جديدة. */
  async function fill(job, keep = false) {
    let missing = [];
    for (let calm = 0, i = 0; calm < 4 && i < 60; i++) {
      const r = await pass(job, keep);
      missing = r.missing;
      calm = r.changed ? 0 : calm + 1;
      await sleep(250);
    }
    const box = find("links");
    return { links: !!box?.value.trim(), linksCount: box ? box.value.split("\n").filter((x) => x.trim()).length : 0, user: !!find("user")?.value.trim(), details: !job.details || !!find("details")?.value.trim(), missingOptions: missing };
  }

  /** الحقول التي رفضها X، مع سبب الرفض كما كتبه. */
  function problems() {
    return [...root().querySelectorAll("[aria-invalid=true]")].filter(shown).map((el) => {
      const near = byIds(el.getAttribute("aria-describedby")) || el.closest("div:has([role=alert])")?.querySelector("[role=alert]")?.textContent;
      return { el, label: (el.labels?.[0]?.textContent || byIds(el.getAttribute("aria-labelledby")) || nameOf(el)).trim().slice(0, 90), message: (near || "").trim().slice(0, 140) };
    });
  }

  // إذا لم يستلم كود X الإرسال فالصفحة لم تجهز. نمنع المتصفح من إرسال النموذج بنفسه ونعيد المحاولة
  let early = false;
  let watching = false;
  addEventListener("submit", (e) => {
    if (!watching || e.defaultPrevented) return;
    e.preventDefault();
    early = true;
  });

  /** يضغط زر الإرسال وينتظر النتيجة: sent أو invalid أو refused أو early أو unknown. */
  async function submit(onSlow) {
    const button = () => [...root().querySelectorAll("button[type=submit]")].find(shown);
    if (!button()) return { state: "invalid", errors: [] };
    const said = [];
    const observer = new MutationObserver((list) => {
      for (const m of list)
        for (const n of m.type === "characterData" ? [m.target] : m.addedNodes)
          if (!(n.nodeType === 1 ? n : n.parentElement)?.closest(`#${PANEL}, script, style`)) said.push((n.innerText ?? n.textContent ?? "").trim());
    });
    observer.observe(document.documentElement, { childList: true, subtree: true, characterData: true });
    const path = location.pathname;
    const mark = () => (find("links") ?? find("user"))?.value;
    const before = mark();
    early = false;
    watching = true;
    button().click();
    let empty = 0;
    try {
      for (const t0 = Date.now(); Date.now() - t0 < 90000; ) {
        await sleep(200);
        if (early) return { state: "early" };
        const heard = said.map(clean).join("\n");
        if (SENT.test(heard)) return { state: "sent" };
        if (location.pathname !== path) return /thank|success|confirm|received|submitted/i.test(location.pathname) ? { state: "sent" } : { state: "moved" };
        const refused = said.find((s) => REFUSED.test(clean(s)));
        if (refused) return { state: "refused", message: refused.replace(/\s*\n\s*/g, " · ").slice(0, 200) };
        const busy = button()?.getAttribute("aria-busy") === "true";
        const errors = problems();
        if (errors.length && !busy && Date.now() - t0 > 1200) return { state: "invalid", errors };
        // بعد النجاح يفرغ النموذج
        empty = before && mark() === "" && !busy && !errors.length ? empty + 1 : 0;
        if (empty >= 6) return { state: "sent" };
        if (Date.now() - t0 > 8000) onSlow?.();
      }
      return { state: "unknown" };
    } finally {
      watching = false;
      observer.disconnect();
    }
  }
  const thanked = () => SENT.test(clean(document.querySelector("main")?.textContent ?? document.body.textContent)) && !find("links")?.value;

  // قد يحذف X اللوحة وهو يجهّز الصفحة، فنعيدها
  let current = null;
  setInterval(() => current && !current.isConnected && document.documentElement.append(current), 400);

  /** لوحة الحالة أسفل الصفحة. buttons: [[النص، الدالة، أساسي؟]] */
  function panel({ title, text, tone = "info", lines = [], buttons = [] }) {
    const make = (tag, css, content) => {
      const n = document.createElement(tag);
      n.style.cssText = css;
      if (content) n.textContent = content;
      return n;
    };
    const color = { info: "#7dd3fc", good: "#4ade80", warn: "#fbbf24", bad: "#fca5a5" }[tone];
    const box = make("div", "position:fixed;bottom:12px;right:12px;left:auto;z-index:2147483647;width:340px;max-width:calc(100vw - 24px);max-height:45vh;overflow:auto;box-sizing:border-box;background:#0f172a;color:#e2e8f0;border:1px solid #334155;border-radius:14px;padding:14px;box-shadow:0 16px 48px rgba(0,0,0,.45);font:14px/1.7 system-ui,sans-serif;direction:rtl;text-align:right");
    box.id = PANEL;
    box.setAttribute("role", "status");
    if (title) box.append(make("div", "font-weight:700", title));
    box.append(make("div", `color:${color};margin-top:4px`, text));
    for (const l of lines) box.append(make("div", "color:#cbd5e1;font-size:12px;margin-top:4px;overflow-wrap:anywhere", l));
    if (buttons.length) {
      const row = make("div", "display:flex;flex-wrap:wrap;gap:8px;margin-top:10px");
      for (const [label, run, main] of buttons) {
        const b = make("button", `border:0;border-radius:8px;padding:8px 14px;cursor:pointer;font:700 13px system-ui,sans-serif;color:#fff;background:${main ? "#0284c7" : "#334155"}`, label);
        b.type = "button";
        b.onclick = run;
        row.append(b);
      }
      box.append(row);
    }
    current?.remove();
    document.documentElement.append((current = box));
  }
  const close = () => {
    current?.remove();
    current = null;
  };

  return { sleep, clean, ready, find, email, fill, setText, submit, problems, thanked, panel, close };
}
