// ينفّذ طابور البلاغات في تبويب واحد: يعبّئ، ويرسل، ويسجّل النتيجة، وينتقل إلى التالي.
// كل بلاغ محفوظ في مفتاح مستقل (job:<id>)، فلا تتعارض كتابة الأداة مع كتابة هذا التبويب.
const X = xrdEngine();
const GAP = 6;
const OPEN = ["wait", "sending", "ask"];

// الأداة تفتح النموذج بعلامة ‎#xrd‎، فلا يعمل الطابور إلا في التبويب الذي فتحته
let me = sessionStorage.getItem("xrd-tab");
const claimed = location.hash.startsWith("#xrd");
if (claimed && !me) sessionStorage.setItem("xrd-tab", (me = crypto.randomUUID()));
const tally = JSON.parse(sessionStorage.getItem("xrd-tally") ?? '{"sent":0,"skipped":0}');
const count = (k) => {
  tally[k]++;
  sessionStorage.setItem("xrd-tally", JSON.stringify(tally));
};

let used = false; // أُرسل من هذه الصفحة أو تُخطّي فيها بلاغ، فيلزم تحميلها من جديد
let returned = false; // عُرضت لوحة الانتهاء مرة، فلا تتكرر كل دورة
const closeTab = () => { try { api.runtime.sendMessage({ type: "close" }); } catch {} };
let paused = false;
let title = "";
const forever = () => new Promise(() => {});
const pathOf = (url) => new URL(url).pathname.replace(/\/$/, "");
const here = () => location.pathname.replace(/\/$/, "");

const jobs = async () => Object.entries(await store.get(null)).filter(([k]) => k.startsWith("job:")).map(([, j]) => j).sort((a, b) => a.n - b.n);
const read = async (id) => (await store.get(`job:${id}`))[`job:${id}`];
async function save(job, patch) {
  if (!(await read(job.id))) return false; // أُلغي من الأداة
  await store.set({ [`job:${job.id}`]: Object.assign(job, { error: "", at: Date.now(), by: me }, patch) });
  return true;
}
const mine = async () => (await store.get("runner")).runner === me;

const stop = ["إيقاف مؤقت", () => { paused = true; X.panel({ title, text: "أوقفت الإرسال. لن يُرسل شيء حتى تستأنف.", tone: "warn", buttons: [["استئناف", () => { paused = false; say("أتابع…"); }, true]] }); }];
const say = (text, extra = {}) => paused || X.panel({ title, text, buttons: [stop], ...extra });
const gate = async () => { while (paused) await X.sleep(200); };

/** يسأل المستخدم وينتظر جوابه من اللوحة، أو تغيّر حالة البلاغ من الأداة أو من تبويب آخر. */
async function ask(job, text, options, lines = []) {
  await save(job, { state: "ask", error: [text, ...lines].join(" ") });
  let answer;
  X.panel({ title, text, lines, tone: "warn", buttons: options.map(([label, value], i) => [label, () => (answer = value), i === 0]) });
  while (!answer) {
    await X.sleep(300);
    const now = await read(job.id);
    if (!now) return "gone";
    if (now.state !== "ask") return now.state === "sent" ? "sent-elsewhere" : "changed";
  }
  return answer;
}
const SKIP = ["تخطَّ هذا البلاغ", "skip"];

async function finish(job, state, error = "") {
  used = true;
  await save(job, { state, error });
  count(state === "sent" ? "sent" : "skipped");
}

/** يقسم بلاغاً أرسله المستخدم بعدد كبير إلى دفعات بحد النموذج المعلن، ويضعها في الطابور خلف الدفعة الحالية */
async function splitJob(job, cap) {
  const links = [...job.links];
  const ids = Array.isArray(job.tweetIds) && job.tweetIds.length === links.length ? [...job.tweetIds] : links.map(() => "");
  if (!cap || links.length <= cap) return false;
  const chunks = [];
  for (let i = 0; i < links.length; i += cap) chunks.push([links.slice(i, i + cap), ids.slice(i, i + cap)]);
  await save(job, { links: chunks[0][0], tweetIds: chunks[0][1], state: "wait", error: "" });
  const extra = {};
  for (let k = 1; k < chunks.length; k++) {
    const id = crypto.randomUUID();
    extra[`job:${id}`] = { ...job, id, n: job.n + k / 1000, links: chunks[k][0], tweetIds: chunks[k][1], state: "wait", error: "", at: Date.now(), title: `${job.title} · دفعة ${k + 1}/${chunks.length}` };
  }
  if (Object.keys(extra).length) await store.set(extra);
  return true;
}

async function emailStep(job) {
  // إذا كنت مسجّلاً في X يضع بريدك بنفسه، ولا يطلب رمزاً
  for (let i = 0; i < 10 && X.email() && !X.email().el.value; i++) await X.sleep(250);
  let mail = X.email();
  if (!mail) return "ok";
  if (!mail.el.value && job.email) X.setText(mail.el, job.email);
  while (!X.email()?.el.value.includes("@")) {
    const a = await ask(job, "اكتب بريدك في خانة البريد، ثم تابع.", [["متابعة", "go"], SKIP]);
    if (a !== "go") return a;
  }
  await X.sleep(300);
  mail = X.email();
  if (!mail.send || mail.verified || mail.el.readOnly) return "ok";
  mail.send.click();
  await save(job, { state: "ask", error: "ينتظر رمز التحقق من البريد" });
  X.panel({ title, tone: "warn", text: `أرسل X رمزاً إلى ${mail.el.value}. اكتبه في خانة Verification code وسأكمل وحدي.`, lines: ["لتجنب الرمز في كل بلاغ: سجّل الدخول إلى X بحساب بريده مؤكد."], buttons: [stop] });
  mail.el.scrollIntoView({ block: "center" });
  for (let tried = ""; ; ) {
    await X.sleep(300);
    mail = X.email();
    if (mail?.verified) return "ok";
    if (!(await read(job.id))) return "gone";
    if (!mail) continue;
    const code = mail.code?.value.trim() ?? "";
    if (/^\d{6}$/.test(code) && code !== tried && mail.verify && !mail.verify.disabled) {
      tried = code;
      mail.verify.click();
    }
  }
}

async function work(job) {
  if (job.state === "sending") {
    // انقطع الإرسال قبل قراءة النتيجة: إما انتقلت الصفحة إلى الشكر، أو لا نعلم
    if (here() !== job.path || X.thanked()) return finish(job, "sent");
    for (let i = 0; job.by !== me && i < 90; i++) {
      say("تبويب آخر يرسل هذا البلاغ الآن. أنتظر نتيجته…");
      await X.sleep(1000);
      if ((await read(job.id))?.state !== "sending") return;
    }
    const a = await ask(job, "انقطع الإرسال ولم أعرف النتيجة. هل ظهرت رسالة شكر من X أو وصلك بريد منه؟", [["نعم، وصل", "sent"], ["لا، أعد الإرسال", "retry"], SKIP]);
    if (a === "sent" || a === "skip") return finish(job, a === "sent" ? "sent" : "skipped", a === "skip" ? "تخطيته" : "");
    if (a !== "retry") return;
  }

  const moved = `xrd-moved:${job.id}`;
  if (used || (here() !== pathOf(job.url) && !sessionStorage.getItem(moved))) {
    sessionStorage.setItem(moved, "1");
    say("أفتح النموذج…");
    if (here() === pathOf(job.url)) location.reload();
    else location.assign(job.url);
    return forever();
  }

  say("أنتظر ظهور النموذج…");
  for (let i = 0; !X.ready(); i++) {
    if (i === 24) X.panel({ title, tone: "warn", text: "لم تظهر الحقول بعد. إن ظهر تحقق أمان أو طلب تسجيل دخول أو سؤال في أول الصفحة فأجب عنه، وسأكمل وحدي.", buttons: [stop, [SKIP[0], () => (i = -1e9)]] });
    if (i < -1e8) return finish(job, "skipped", "لم يظهر النموذج");
    await X.sleep(250);
    if (i % 8 === 0 && !(await read(job.id))) return;
  }

  for (let round = 0, soft = 0; ; round++) {
    say("أعبّئ الحقول…");
    const done = await X.fill(job, round > 0 && soft === 0);
    let a = await emailStep(job);
    if (a === "ok" && job.mode === "posts" && !done.links) a = await ask(job, "لم أجد خانة الروابط. ألصقها بنفسك ثم تابع.", [["متابعة", "go"], SKIP], job.links);
    if (a === "ok" && done.missingOptions?.length && !job.hold) a = await ask(job, "لم أستطع تحديد بعض خيارات النموذج. حدّدها في الصفحة ثم تابع الإرسال.", [["متابعة الإرسال", "go"], SKIP], done.missingOptions.map((m) => `• ${m}`));
    if (a === "ok" && job.hold) a = await ask(job, "عُبّئت الحقول. هذا البلاغ إقرار قانوني، فراجعه وأرسله بنفسك ثم أكّد هنا.", [["أرسلته", "sent"], SKIP], (done.missingOptions ?? []).map((m) => `لم يُحدَّد: ${m}`));
    if (a === "sent") return finish(job, "sent");
    if (a === "skip") return finish(job, "skipped", "تخطيته");
    if (a === "gone" || a === "changed" || a === "sent-elsewhere") return void (used = true);

    await gate();
    if (!(await mine())) return;
    if (!(await save(job, { state: "sending", path: here() }))) return void (used = true);
    say("أرسل البلاغ…", { buttons: [] });
    let slow = false;
    const result = await X.submit(() => {
      if (!slow) X.panel({ title, tone: "warn", text: "ما زلت أنتظر X. إن ظهر تحقق أمان داخل النموذج فأكمله، وسأتابع." });
      slow = true;
    });
    if (result.state === "sent") return finish(job, "sent");
    if (result.state === "moved") {
      // نقلنا X إلى صفحة أخرى (دخول أو رئيسية) قبل رؤية نتيجة: نرجع إلى نموذج هذا البلاغ نفسه
      const key = `xrd-moved-try:${job.id}`;
      const tries = +(sessionStorage.getItem(key) || 0);
      if (tries < 2) {
        sessionStorage.setItem(key, String(tries + 1));
        await save(job, { state: "wait" });
        say("نقلتني الصفحة بعيداً عن النموذج. أعود إلى نموذج هذا البلاغ…");
        location.assign(job.url);
        return forever();
      }
      const m = await ask(job, "نقل X الصفحة بعيداً عن النموذج ولم تصل رسالة نتيجة. ماذا حدث؟", [["نعم، وصل البلاغ", "sent"], ["أعد من النموذج", "retry"], SKIP]);
      if (m === "sent") return finish(job, "sent");
      if (m === "skip") return finish(job, "skipped", "تخطيته");
      if (m === "retry") { await save(job, { state: "wait" }); location.assign(job.url); return forever(); }
      return void (used = true);
    }
    if (result.state === "early" && soft < 20) {
      soft++;
      await save(job, { state: "wait" });
      await X.sleep(700);
      continue;
    }
    soft = 0;
    let next;
    const cap = job.limit && job.limit > 0 ? job.limit : 5;
    const canSplit = job.mode === "posts" && job.links.length > cap;
    const splitOpt = [`قسّم إلى دفعات من ${cap} روابط وأعد الإرسال`, "split"];
    if (result.state === "invalid") {
      if (round === 0) {
        await save(job, { state: "wait" });
        continue;
      }
      result.errors[0]?.el.scrollIntoView({ block: "center" });
      next = await ask(job, "يحتاج X إلى إجابات منك. أكملها في الصفحة ثم اضغط متابعة.", canSplit ? [splitOpt, ["متابعة الإرسال", "go"], SKIP] : [["متابعة الإرسال", "go"], SKIP], result.errors.map((e) => `• ${e.label}${e.message ? `: ${e.message}` : ""}`));
    } else if (result.state === "refused") next = await ask(job, "رفض X الإرسال. توقفت حتى لا أكرر الطلب.", canSplit ? [splitOpt, ["أعد المحاولة", "go"], SKIP] : [["أعد المحاولة", "go"], SKIP], [result.message]);
    else next = await ask(job, "لم تصل نتيجة من X. هل ظهرت رسالة شكر؟", [["نعم، وصل", "sent"], ["لا، أعد الإرسال", "go"], SKIP]);
    if (next === "split") { await splitJob(job, cap); return void (used = true); }
    if (next === "sent") return finish(job, "sent");
    if (next === "skip") return finish(job, "skipped", result.message || "تخطيته");
    if (next !== "go") return void (used = true);
  }
}

// تتوقف الصفحة إذا انطفأت شاشة الجوال، فنبقيها مضاءة ما دام في الطابور بلاغ
let lock;
async function awake(on) {
  try {
    if (!on) lock = void (await lock?.release());
    else if (!document.hidden && (!lock || lock.released)) lock = await navigator.wakeLock.request("screen");
  } catch {}
}

async function run() {
  if (claimed) await store.set({ runner: me });
  for (let idle = 0; ; ) {
    if (!(await mine())) return X.panel({ text: "انتقل الإرسال إلى تبويب آخر. يمكنك إغلاق هذا التبويب." });
    const open = (await jobs()).filter((j) => OPEN.includes(j.state));
    const done = tally.sent + tally.skipped;
    await awake(open.length > 0);
    if (!open.length) {
      // قد يُحمَّل النموذج قبل أن تصل البلاغات من الأداة، وقد تُضاف بلاغات بعد الانتهاء
      if (++idle === 8 && done && !returned) {
        returned = true;
        let back = false;
        const summary = `أُرسل ${tally.sent}${tally.skipped ? ` · تُخطي ${tally.skipped}` : ""}. النتائج في سجل الأداة.`;
        X.panel({
          title: "انتهى الطابور",
          tone: tally.skipped ? "warn" : "good",
          text: `${summary} سأغلق تبويب النموذج وأعود إلى الأداة بعد 5 ثوانٍ.`,
          buttons: [
            ["إغلاق والعودة الآن", () => { back = true; closeTab(); }, true],
            ["إبقَ هنا", () => { back = true; X.panel({ title: "انتهى الطابور", text: `${summary} بقيت في هذا التبويب؛ أغلقه متى شئت أو أضف بلاغات جديدة من الأداة.`, buttons: [["إغلاق والعودة", closeTab, true]] }); }],
          ],
        });
        setTimeout(() => { if (!back) closeTab(); }, 5000);
      }
      await X.sleep(500);
      continue;
    }
    idle = 0;
    returned = false;
    const job = open[0];
    title = `${done + 1} من ${done + open.length} · ${job.title}`;
    if (used) {
      for (let s = GAP; s > 0; s--) {
        await gate();
        say(`${tally.sent ? `أُرسل ${tally.sent}. ` : ""}البلاغ التالي بعد ${s} ث`, { tone: "good" });
        await X.sleep(1000);
      }
      await gate();
    }
    await work(job);
  }
}
if (me) run();
