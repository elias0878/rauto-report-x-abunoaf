// يعبّئ نموذج البلاغ على help.x.com ولا يضغط زر الإرسال أبداً.
// الملف نفسه تستخدمه الإضافة، ويُنسخ كسكربت لمن لا يريد تثبيتها.
async function xrdFill(DATA) {
  const PANEL_ID = "xrd-panel";
  document.getElementById(PANEL_ID)?.remove();
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const clean = (s) => (s || "").replace(/\s+/g, " ").trim().toLowerCase();
  const visible = (el) => el.getClientRects().length > 0 && getComputedStyle(el).visibility !== "hidden";
  const allControls = () =>
    [...document.querySelectorAll("input, textarea, select")].filter((el) => el.type !== "hidden" && visible(el));
  const isText = (el) =>
    !el.disabled && !el.readOnly &&
    (el.tagName === "TEXTAREA" || (el.tagName === "INPUT" && ["text", "url", ""].includes((el.getAttribute("type") || "").toLowerCase())));

  // النص المحيط بالحقل: ما يظهر بينه وبين الحقل السابق، ثم عنوانه وخصائصه
  function contextOf(el, all) {
    const range = document.createRange();
    const i = all.indexOf(el);
    if (i > 0) range.setStartAfter(all[i - 1]);
    else range.setStart(document.body, 0);
    range.setEndBefore(el);
    const parts = [range.toString().slice(-400)];
    if (el.labels) el.labels.forEach((l) => parts.push(l.textContent));
    const refs = ((el.getAttribute("aria-labelledby") || "") + " " + (el.getAttribute("aria-describedby") || "")).split(/\s+/);
    refs.filter(Boolean).forEach((id) => parts.push(document.getElementById(id)?.textContent));
    parts.push(el.getAttribute("aria-label"), el.getAttribute("placeholder"), el.getAttribute("name"), el.id);
    return clean(parts.filter(Boolean).join(" | "));
  }

  // المسافة بين أقرب تطابق ونهاية النص (الأقل أفضل)
  function distance(text, patterns) {
    let best = Infinity;
    for (const p of patterns) {
      const re = new RegExp(p.source, "g");
      let m;
      while ((m = re.exec(text))) best = Math.min(best, text.length - re.lastIndex);
    }
    return best;
  }

  const RULES = {
    username: [/account you are reporting/, /username of the (reported|violating)/, /reported account/, /reported_?(user|screen)/, /الحساب الذي (تبلغ|تقوم بالإبلاغ)/, /اسم مستخدم الحساب المبلغ/, /الحساب المبلّ?غ عنه/],
    links: [/url per line/, /one url/, /add links/, /add up to \d+ posts/, /content that might be violating/, /links? to (the )?(posts?|content)/, /رابط.{0,20}سطر/, /روابط/, /المحتوى الذي (قد )?(ينتهك|يخالف)/],
    details: [/more details/, /what.s happening/, /additional (details|information)/, /describe/, /description/, /المزيد من التفاصيل/, /تفاصيل/, /ما (الذي )?يحدث/],
  };

  function pick(candidates, all, rules) {
    let best = null, bestD = Infinity;
    for (const el of candidates) {
      const d = distance(contextOf(el, all), rules);
      if (d < bestD) { best = el; bestD = d; }
    }
    return best;
  }

  function setValue(el, value) {
    const proto = el.tagName === "TEXTAREA" ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
    const setter = Object.getOwnPropertyDescriptor(proto, "value").set;
    el.focus();
    setter.call(el, value);
    el.dispatchEvent(new Event("input", { bubbles: true }));
    el.dispatchEvent(new Event("change", { bubbles: true }));
    el.blur();
    el.style.outline = "3px solid #16a34a";
    return el.value === value;
  }

  const all = allControls();
  const fields = all.filter(isText);
  const textareas = fields.filter((e) => e.tagName === "TEXTAREA");
  const used = new Set();
  const results = [];

  const linksValue = DATA.links.join("\n");
  const linksBox = pick(textareas, all, RULES.links);
  if (linksBox) {
    used.add(linksBox);
    results.push({ label: "الروابط (" + DATA.links.length + ")", ok: setValue(linksBox, linksValue), value: linksValue });
  }

  const userBox = pick(fields.filter((e) => e.tagName === "INPUT"), all, RULES.username);
  if (userBox) used.add(userBox);
  results.push({ label: "اسم الحساب المُبلَّغ عنه", ok: userBox ? setValue(userBox, "@" + DATA.username) : false, value: "@" + DATA.username });

  if (!linksBox) {
    // نماذج تستخدم حقلاً منفصلاً لكل رابط
    const linkInputs = () =>
      allControls().filter((e) => e.tagName === "INPUT" && isText(e) && e !== userBox && (e.type === "url" || distance(contextOf(e, allControls()), [/url/, /link/, /post/, /رابط/]) < 80));
    let filled = 0;
    for (const link of DATA.links) {
      let target = linkInputs().find((e) => !e.value.trim());
      if (!target) {
        const add = [...document.querySelectorAll("button, [role=button], a")].find(
          (b) => b.getAttribute("type") !== "submit" && /^\+?\s*(add (another|link|url|post|more)|إضافة (رابط|آخر|المزيد)|أضف (رابط|آخر))/i.test((b.textContent || "").trim()),
        );
        if (!add) break;
        add.click();
        await sleep(200);
        target = linkInputs().find((e) => !e.value.trim());
      }
      if (!target) break;
      if (setValue(target, link)) filled++;
    }
    results.push({ label: "الروابط (" + filled + "/" + DATA.links.length + ")", ok: filled === DATA.links.length, value: linksValue });
  }

  if (DATA.details) {
    const box = pick(textareas.filter((e) => !used.has(e)), all, RULES.details);
    results.push({ label: "التفاصيل", ok: box ? setValue(box, DATA.details) : false, value: DATA.details });
  }

  // لوحة النتيجة
  const make = (tag, css, text) => {
    const n = document.createElement(tag);
    n.style.cssText = css;
    if (text) n.textContent = text;
    return n;
  };
  const panel = make("div", "position:fixed;bottom:16px;right:16px;z-index:2147483647;width:320px;max-width:calc(100vw - 32px);background:#0f172a;color:#e2e8f0;border-radius:14px;padding:16px;box-shadow:0 16px 48px rgba(0,0,0,.45);font:14px/1.7 system-ui,sans-serif;direction:rtl;text-align:right");
  panel.id = PANEL_ID;
  panel.appendChild(make("div", "font-weight:700;margin-bottom:8px", "نتيجة التعبئة"));
  for (const r of results) {
    const row = make("div", "display:flex;justify-content:space-between;align-items:center;gap:8px;margin:6px 0");
    row.appendChild(make("span", "color:" + (r.ok ? "#4ade80" : "#fbbf24"), (r.ok ? "✓ " : "✗ ") + r.label));
    const copy = make("button", "border:1px solid #334155;background:#1e293b;color:#e2e8f0;border-radius:8px;padding:2px 10px;cursor:pointer", "نسخ");
    copy.type = "button";
    copy.onclick = () => navigator.clipboard.writeText(r.value).then(() => (copy.textContent = "تم ✓"), () => prompt("انسخ النص:", r.value));
    row.appendChild(copy);
    panel.appendChild(row);
  }
  if (results.some((r) => !r.ok))
    panel.appendChild(make("div", "color:#94a3b8;font-size:12px;margin-top:6px", DATA.auto ? "الحقول التي لم تُعبّأ: أكمل الأسئلة الأولى وستُعبّأ عند ظهورها، أو انسخ والصق يدوياً." : "الحقول التي لم تُعبّأ: أكمل الخطوات الأولى في النموذج حتى تظهر ثم شغّل السكربت مجدداً، أو انسخ والصق يدوياً."));
  panel.appendChild(make("div", "color:#94a3b8;font-size:12px;margin-top:6px", "راجع البيانات، ثم اضغط إرسال بنفسك."));
  if (DATA.title) panel.insertBefore(make("div", "color:#94a3b8;font-size:12px;margin-bottom:4px", DATA.title), panel.children[1]);
  const close = make("button", "margin-top:10px;width:100%;border:0;background:#0284c7;color:#fff;border-radius:8px;padding:8px;cursor:pointer;font-weight:700", "إغلاق");
  close.type = "button";
  close.onclick = () => panel.remove();
  panel.appendChild(close);
  document.body.appendChild(panel);
  return { links: results.some((r) => r.label.startsWith("الروابط") && r.ok) };
}
