"""اختبار المتصفح الكامل على النسخة المبنية.
التشغيل: npm run build && python3 tests/e2e/run.py   (يحتاج: pip install playwright && playwright install chromium)
مصادر X وfxtwitter وبوابة الذكاء كلها وهمية، فلا يُرسل أي طلب خارجي.
"""
import json, os, re, subprocess, sys, tempfile, time, traceback, urllib.parse, urllib.request, zipfile
from pathlib import Path
from playwright.sync_api import sync_playwright, expect

ROOT = Path(__file__).resolve().parents[2]
PORT = 4173
URL = f"http://localhost:{PORT}"
SHOTS = Path(os.environ.get("SHOTS", tempfile.mkdtemp()))
BASE = 2 * 10**18
BAD = {3: "يا كلب يا حقير انت وامك", 7: "بقتلك يا كلب والله لأذبحك", 12: "يا حمار يا غبي يا تافه", 21: "يا كلب يا حقير انت وامك"}
state = {"pages": 3, "gone": set(), "new": 0, "fx": "ok", "flaky": 0}
CORS = {"access-control-allow-origin": "*"}
# مهام الخادم تجلب من الخادم المحلي مباشرة (لا اعتراض متصفح)، فتُزامَن حالته مع حالة الاعتراض هنا
def fxctl(**kw):
    try: urllib.request.urlopen(f"http://localhost:4174/__fxctl?{urllib.parse.urlencode(kw)}", timeout=5).read()
    except Exception: pass


def raw(i, h="alpha", **k):
    d = dict(type="status", id=str(BASE - i), text=BAD.get(i, f"صباح الخير هذا منشور عادي رقم {i}"), created_timestamp=1790000000 - i * 600,
             author=dict(screen_name=h, name=f"حساب {h}", avatar_url=""), likes=i, reposts=7, replies=2, quotes=0, views=900 + i, lang="ar",
             possibly_sensitive=False, media={})
    d.update(k)
    return d


def fx(route):
    u = route.request.url
    ok = lambda body, status=200: route.fulfill(status=status, json=body, headers=CORS)
    if state["fx"] == "down":
        return ok({"code": 500}, 503)
    if "/search" in u:
        return ok({"code": 503}, 503)
    if m := re.search(r"/conversation/(\d+)", u):
        return ok({"replies": [raw(9000 + j, f"rep{j}", text=f"رد مسيء {j} يا كلب") for j in range(3)], "cursor": None})
    if m := re.search(r"/status/(\d+)", u):
        i = BASE - int(m[1])
        if m[1] == "20":
            return ok({"status": raw(0, "jack", id="20")})
        return ok({"status": None, "code": 404}, 404) if i in state["gone"] else ok({"status": raw(i, f"user{i % 3}")})
    if m := re.search(r"/profile/(\w+)/(statuses|media)", u):
        if m[1] in ("locked", "ghost"):
            return ok({"code": 404}, 404)
        state["flaky"] += m[1] == "flaky"
        if m[1] == "flaky" and state["flaky"] % 2:
            return ok({"code": 404, "results": []}, 404)
        if m[2] == "media":
            return ok({"results": [raw(5, m[1], media={"all": [{"type": "photo", "url": "https://pbs.twimg.com/a.jpg?name=orig"}]})] if m[1] == "alpha" else [], "cursor": None})
        page = int((re.search(r"cursor=(\d+)", u) or [0, "0"])[1])
        shift = 5000 if m[1] == "beta" else 0
        rows = [raw(i + shift, m[1]) for i in range(page * 100, page * 100 + 100) if i not in state["gone"]]
        if page == 0:
            rows = [raw(-1 - j, m[1], text=f"جديد {j}") for j in range(state["new"])] + rows
        return ok({"results": rows, "cursor": {"bottom": str(page + 1) if page + 1 < state["pages"] else None}})
    m = re.search(r"/(\w+)$", u)
    if m[1] in ("ghost", "flaky"):
        return ok({"code": 404}, 404)
    return ok({"code": 200, "user": dict(screen_name=m[1], name=f"حساب {m[1]}", description="نبذة", followers=1500, following=3, statuses=9000, joined="2020-01-01", protected=m[1] == "locked")})


def vx(route):
    i = BASE - int(route.request.url.rsplit("/", 1)[1])
    if i in state["gone"]:
        return route.fulfill(status=200, content_type="text/html", body="<html>", headers=CORS)
    route.fulfill(json=dict(tweetID=str(BASE - i), user_screen_name="alpha", text="x", date_epoch=1), headers=CORS)


results = []


def test(name):
    def wrap(f):
        results.append((name, f))
        return f
    return wrap


def login(pg):
    pg.goto(URL)
    pg.fill("#email", "test@example.com")
    pg.fill("#pass", "pass-123")
    pg.click("#btn")
    expect(pg.get_by_role("heading", name="مكتب بلاغات X")).to_be_visible()


def tab(pg, name):
    pg.get_by_role("navigation").get_by_role("button", name=name).click()


def extract(pg, handle, depth="موسّع"):
    tab(pg, "المنشورات")
    pg.get_by_role("button", name="حساب", exact=True).click()
    pg.get_by_role("button", name=depth, exact=False).first.click()
    pg.get_by_label("اسم المستخدم أو رابط الحساب").fill(handle)
    pg.get_by_role("button", name="استخراج المنشورات").click()
    expect(pg.get_by_role("button", name="إيقاف")).to_have_count(0, timeout=25000)


def notice(pg):
    return pg.locator("section[aria-label='استخراج المنشورات']").locator("[role=status],[role=alert]").first


def analyzed(pg):
    expect(pg.get_by_role("progressbar", name="تحليل المنشورات")).to_have_count(0, timeout=20000)
    expect(pg.locator("[data-post] .tag.font-bold").first).to_be_visible(timeout=20000)


@test("الدخول: يرفض كلمة خاطئة ويقبل الصحيحة ويحفظ الرابط")
def t_login(pg):
    r = pg.goto(f"{URL}/?add=https://x.com/a/status/{BASE - 3}")
    assert "app.js" not in pg.content() and pg.locator("#email").count()
    pg.fill("#email", "test@example.com"); pg.fill("#pass", "bad"); pg.click("#btn")
    expect(pg.locator("#err")).to_contain_text("غير صحيحة")
    # بيانات من الإصدار القديم قبل أول فتح
    pg.evaluate("""async (base) => {
      localStorage.setItem('xrd.reportLog.v1', JSON.stringify([{id:'old1', date: Date.now()-864e5, categoryId:'abuse', handle:'legacy', tweetIds:['11','12'], links:['https://x.com/legacy/status/11'], method:'form'}]));
      localStorage.setItem('xrd.blur.v1', 'false');
      const db = await new Promise(r => { const q = indexedDB.open('xrd-archive', 1); q.onupgradeneeded = () => q.result.createObjectStore('accounts', {keyPath:'key'}); q.onsuccess = () => r(q.result); });
      await new Promise(r => { const t = db.transaction('accounts','readwrite'); const p = (id) => ({id, url:'https://x.com/legacy/status/'+id, text:'قديم '+id, createdAt:1.6e12, author:{handle:'legacy',name:'قديم',avatar:''}, likes:1,reposts:0,replies:0,quotes:0,views:null,lang:'ar',sensitive:false,media:[],replyTo:null,quote:null,repostedBy:null,owner:'legacy'}); t.objectStore('accounts').put({key:'legacy', savedAt:5, profile:{handle:'legacy',name:'قديم',avatar:'',banner:'',bio:'',followers:1,following:1,statuses:3,joined:0,protected:false,verified:false}, tweets:[p('11'),p('12'),p('13')]}); t.oncomplete = r; });
      db.close();
    }""", str(BASE))
    pg.fill("#pass", "pass-123"); pg.click("#btn")
    expect(pg.locator(f"[data-post='{BASE - 3}']")).to_be_visible(timeout=10000)


@test("بيانات الإصدار القديم انتقلت: الأرشيف والسجل")
def t_legacy(pg):
    tab(pg, "السجل")
    row = pg.locator("[data-archive=legacy]")
    expect(row).to_contain_text("3 منشور")
    expect(pg.get_by_text("نموذج · 1 رابط")).to_be_visible()
    row.get_by_role("button", name="فتح").click()
    expect(pg.get_by_test_id("count")).to_contain_text("3 نتيجة من 3")
    expect(pg.get_by_text("سبق الإبلاغ").first).to_be_visible()


@test("استخراج حساب: صفحات ووسائط وتحليل")
def t_extract(pg):
    extract(pg, "https://x.com/alpha")
    expect(notice(pg)).to_contain_text("استُخرج 300 منشوراً")
    expect(pg.get_by_test_id("count")).to_contain_text("300 نتيجة من 300")
    analyzed(pg)
    expect(pg.get_by_test_id("suspects")).to_contain_text("4 منشور مشتبه به", timeout=10000)
    assert pg.locator("[data-post]").count() < 40, "القائمة غير افتراضية"


@test("القائمة الافتراضية: تصل إلى آخر منشور بلا فراغ")
def t_scroll(pg):
    pg.evaluate("window.scrollTo(0, document.body.scrollHeight)")
    pg.wait_for_timeout(400)
    pg.evaluate("window.scrollTo(0, document.body.scrollHeight)")
    expect(pg.locator(f"[data-post='{BASE - 299}']")).to_be_in_viewport(timeout=5000)
    boxes = pg.evaluate("[...document.querySelectorAll('[data-post]')].map(e=>e.getBoundingClientRect()).sort((a,b)=>a.top-b.top).map(r=>[r.top,r.bottom])")
    assert all(b[0] >= a[1] - 1 for a, b in zip(boxes, boxes[1:])), f"بطاقات متداخلة {boxes}"
    pg.evaluate("window.scrollTo(0, 0)")


@test("التحديث لا يحذف الأرشيف، ويكشف المحذوف، ويضيف الجديد")
def t_again(pg):
    state.update(pages=1, gone={50, 60}, new=5); fxctl(pages=1, gone="50,60", new=5)
    extract(pg, "alpha", "سريع")
    expect(notice(pg)).to_contain_text("أُضيف 5 منشور جديد")
    expect(notice(pg)).to_contain_text("الأرشيف الآن 305")
    expect(notice(pg)).to_contain_text("2 منشور لم يعد متاحاً")
    pg.get_by_role("button", name="2 لم يعد متاحاً").click()
    expect(pg.get_by_test_id("count")).to_contain_text("2 نتيجة من 305")
    expect(pg.locator(f"[data-post='{BASE - 50}']")).to_contain_text("لم يعد متاحاً")
    pg.get_by_role("button", name="مسح (1)").click()
    state.update(gone=set(), new=0, pages=3); fxctl(pages=3, gone="", new=0)


@test("انقطاع المصدر لا يعلّم المنشورات محذوفة ولا يفقد شيئاً")
def t_down(pg):
    state["fx"] = "down"; fxctl(down=1)
    extract(pg, "alpha", "سريع")
    expect(notice(pg)).to_contain_text("متوقف مؤقتاً", timeout=15000)
    expect(pg.get_by_test_id("count")).to_contain_text("من 305")
    pg.get_by_role("button", name="فحص المحذوف").click()
    expect(notice(pg)).to_contain_text("غير مستقرين", timeout=20000)
    expect(pg.get_by_role("button", name="2 لم يعد متاحاً")).to_be_visible()
    state["fx"] = "ok"; fxctl(down=0)


@test("القائمة والحساب يعودان بعد إعادة تحميل الصفحة")
def t_reload(pg):
    pg.reload()
    expect(pg.get_by_test_id("count")).to_contain_text("305 نتيجة من 305")
    expect(pg.get_by_role("heading", name="حساب alpha")).to_be_visible()
    analyzed(pg)


@test("أخطاء الحسابات: غير موجود ومحمي واسم غير صالح")
def t_errors(pg):
    extract(pg, "ghost"); expect(notice(pg)).to_contain_text("لا يرى الحساب @ghost"); expect(pg.get_by_role("heading", name="ghost")).to_have_count(0)
    extract(pg, "locked"); expect(notice(pg)).to_contain_text("محمي")
    pg.get_by_label("اسم المستخدم أو رابط الحساب").fill("اسم خاطئ"); pg.get_by_role("button", name="استخراج المنشورات").click()
    expect(pg.get_by_text("اسم المستخدم غير صالح")).to_be_visible()
    extract(pg, "alpha", "سريع"); analyzed(pg)


@test("مصدر متقلب: الملف الشخصي 404 والصفحات تفشل مرة ثم تعمل، فيكتمل الاستخراج")
def t_flaky(pg):
    extract(pg, "flaky")
    expect(notice(pg)).to_contain_text("استُخرج 300 منشوراً"); expect(pg.get_by_role("heading", name="حساب flaky")).to_be_visible()
    extract(pg, "alpha", "سريع"); analyzed(pg)


@test("الفلاتر: بحث وكلمات وترتيب ومستوى")
def t_filters(pg):
    q = pg.get_by_label("بحث في النص والروابط")
    q.fill("بقتلك"); expect(pg.get_by_test_id("count")).to_contain_text("1 نتيجة"); q.fill("")
    k = pg.get_by_label("كلمات للرصد")
    k.fill("حمار، بقتلك"); expect(pg.get_by_test_id("count")).to_contain_text("2 نتيجة"); expect(pg.locator("mark").first).to_be_visible(); k.fill("")
    pg.get_by_role("button", name="المشتبه بها").click(); expect(pg.get_by_test_id("count")).to_contain_text("4 نتيجة")
    pg.get_by_label("ترتيب حسب").select_option("score")
    scores = [int(x) for x in pg.locator("[data-post] .tag.font-bold .tabular-nums").all_inner_texts()]
    assert scores == sorted(scores, reverse=True) and len(scores) == 4, scores
    pg.locator("[data-post] .tag.font-bold").first.click(); expect(pg.locator("[data-post] ul").first).to_be_visible()
    pg.get_by_role("button", name="فلاتر متقدمة").click(); pg.get_by_role("combobox", name="الوسائط").select_option("photo")
    expect(pg.get_by_text("لا توجد منشورات تطابق")).to_be_visible()
    pg.get_by_role("button", name=re.compile("^مسح")).click()
    pg.screenshot(path=SHOTS / "posts.png")


@test("المراجعة السريعة بلوحة المفاتيح مع التراجع")
def t_review(pg):
    pg.get_by_role("button", name="راجعها واحداً واحداً").click()
    pos = pg.get_by_test_id("review-pos")
    expect(pos).to_have_text("1 / 4")
    pg.screenshot(path=SHOTS / "review.png")
    pg.keyboard.press("m"); expect(pos).to_have_text("2 / 4")
    pg.keyboard.press("n"); expect(pos).to_have_text("3 / 4")
    pg.keyboard.press("z"); expect(pos).to_have_text("2 / 4")
    pg.keyboard.press("m"); pg.keyboard.press("s"); pg.keyboard.press("m")
    expect(pg.get_by_text("انتهت المراجعة")).to_be_visible()
    expect(pg.get_by_text("قررت أن 3 منها مخالف")).to_be_visible()
    pg.get_by_role("button", name="جهّز البلاغ (3)").click()
    expect(pg.get_by_text("3 منشور محدد من 1 حساب")).to_be_visible()


@test("البلاغ: الفئة المقترحة والتأكيد والقالب والنسخ والسجل والتراجع")
def t_report(pg):
    pg.get_by_role("button", name=re.compile("^إساءة وتحرش")).first.click()
    # التوزيع التلقائي: منشورا الإساءة في بلاغهما ومنشور العنف في بلاغه
    expect(pg.locator("[data-batch='1']")).to_contain_text("2 رابط")
    expect(pg.locator("[data-batch='1']")).to_contain_text("إساءة وتحرش")
    expect(pg.locator("[data-batch='2']")).to_contain_text("1 رابط")
    expect(pg.locator("[data-batch='2']")).to_contain_text("تهديد وعنف")
    # تغيير يدوي: إطفاء التوزيع ثم ضم الكل في الفئة المختارة
    if (c := pg.get_by_text("توزيع تلقائي على الفئات")).count(): c.click()
    if (c := pg.get_by_text("ضمّن الكل في هذا البلاغ")).count(): c.click()
    batch = pg.locator("[data-batch='1']")
    expect(batch).to_contain_text("3 رابط")
    send = batch.get_by_role("button", name="تم الإرسال")
    expect(send).to_be_disabled()
    pg.get_by_role("button", name="وصف قوي جاهز").click()
    expect(pg.locator("#details")).to_have_value(re.compile("يخالف سياسة"))
    pg.get_by_label(re.compile("راجعت هذه المنشورات")).check()
    expect(send).to_be_enabled()
    batch.get_by_role("button", name="الوصف").click()
    assert "@alpha" in pg.evaluate("navigator.clipboard.readText()")  # الوصف الجاهز كامل وقابل للنسخ
    pg.locator("#details").fill("إساءات متكررة")
    batch.get_by_role("button", name="الوصف").click()
    assert pg.evaluate("navigator.clipboard.readText()") == "إساءات متكررة"
    batch.get_by_role("button", name="نسخ الروابط").click()
    links = pg.evaluate("navigator.clipboard.readText()").split("\n")
    assert len(links) == 3 and all(re.fullmatch(r"https://x\.com/alpha/status/\d+", x) for x in links), links
    batch.get_by_role("button", name="سكربت التعبئة").click()
    assert "xrdEngine" in pg.evaluate("navigator.clipboard.readText()")
    pg.screenshot(path=SHOTS / "report.png", full_page=True)
    send.click(); expect(batch).to_contain_text("أُرسلت")
    batch.get_by_role("button", name="تراجع").click(); expect(send).to_be_visible()
    pg.get_by_role("button", name=re.compile("^خطاب الكراهية")).click()
    pg.get_by_label("تغريدات في البلاغ الواحد").fill("2"); expect(pg.locator("[data-batch]")).to_have_count(2)
    pg.get_by_label(re.compile("راجعت هذه المنشورات")).check()
    batch.get_by_role("button", name="تم الإرسال").click()
    expect(pg.locator("[data-batch]")).to_have_count(2)
    tab(pg, "السجل"); expect(pg.get_by_text("نموذج · 2 رابط")).to_be_visible()
    tab(pg, "البلاغ"); expect(pg.get_by_text("استُبعد 2 منشور سبق")).to_be_visible(); expect(pg.locator("[data-batch]")).to_have_count(1)


@test("البلاغ من داخل X منشوراً منشوراً بالاختصارات")
def t_inapp(pg):
    pg.get_by_role("button", name=re.compile("من داخل X \\(منشوراً")).click()
    pg.get_by_label(re.compile("راجعت هذه المنشورات")).check()
    with pg.context.expect_page() as info: pg.keyboard.press("o")
    info.value.close()
    pg.keyboard.press("d"); expect(pg.get_by_text("انتهت القائمة")).to_be_visible()
    pg.get_by_role("button", name="السابق").click(); pg.keyboard.press("s"); expect(pg.get_by_text("أُبلغ: 0 · تُخطي: 1")).to_be_visible()


@test("بلاغ عن حساب كامل باسم مكتوب يدوياً")
def t_account_report(pg):
    pg.get_by_role("button", name=re.compile("^انتحال شخصية")).click()
    pg.get_by_label("أو أدخل اسم الحساب يدوياً").fill("https://x.com/fake_one")
    expect(pg.locator("[data-batch='1']")).to_contain_text("https://x.com/fake_one", use_inner_text=False)


@test("القضايا: إنشاء وإضافة من حساب آخر وملاحظات وبلاغ وحذف")
def t_cases(pg):
    tab(pg, "المنشورات")
    pg.get_by_role("button", name="إلغاء التحديد").click()
    pg.locator("[data-post] input[type=checkbox]").nth(0).check(); pg.locator("[data-post] input[type=checkbox]").nth(1).check()
    pg.get_by_role("button", name="قضية", exact=True).click()
    pg.get_by_label("اسم قضية جديدة").fill("حملة أ"); pg.get_by_role("button", name="إنشاء").click()
    extract(pg, "beta", "سريع"); analyzed(pg)
    pg.locator("[data-post] input[type=checkbox]").nth(0).check()
    pg.get_by_role("button", name="قضية", exact=True).click(); pg.get_by_role("button", name=re.compile("^حملة أ")).click()
    tab(pg, "القضايا")
    card = pg.locator("article").filter(has_text="حملة أ")
    expect(card).to_contain_text("3 منشور · 2 حساب")
    card.get_by_role("textbox").fill("ملاحظة مهمة"); tab(pg, "السجل"); pg.reload(); tab(pg, "القضايا")
    expect(card.get_by_role("textbox")).to_have_value("ملاحظة مهمة")
    pg.screenshot(path=SHOTS / "cases.png")
    card.get_by_role("button", name="جهّز البلاغ").click()
    expect(pg.get_by_text(re.compile(r"\d منشور محدد من \d حساب"))).to_be_visible()
    assert pg.evaluate("location.hash") == "#report"
    tab(pg, "القضايا"); card.get_by_role("button", name="حذف").click(); pg.get_by_role("dialog").get_by_role("button", name="حذف القضية").click()
    expect(card).to_have_count(0)


@test("لصق الروابط والردود ومنشورات أصحابها والتصدير")
def t_links(pg):
    tab(pg, "المنشورات"); pg.get_by_role("button", name="تفريغ القائمة").click()
    pg.get_by_role("button", name="لصق روابط").click()
    state["gone"] = {130}; fxctl(gone="130")
    pg.get_by_label("روابط المنشورات").fill("\n".join(f"https://x.com/u/status/{BASE - i}" for i in range(131)))
    pg.get_by_role("button", name="جلب 131 منشور").click()
    expect(notice(pg)).to_contain_text("أُضيف 130 منشوراً", timeout=20000); expect(notice(pg)).to_contain_text("تعذّر جلب 1"); state["gone"] = set(); fxctl(gone="")
    analyzed(pg)
    pg.locator("[data-post]").first.get_by_role("button", name="الردود").click()
    pg.get_by_role("button", name="أضف الكل (3)").click(); expect(pg.get_by_test_id("selected")).to_contain_text("3 محدد")
    pg.get_by_role("button", name="منشورات أصحابها (3)").click(); expect(notice(pg)).to_contain_text("من 3 حساب", timeout=20000)
    pg.get_by_role("button", name="تصدير").click()
    with pg.expect_download() as d: pg.get_by_role("listitem").filter(has_text="JSON").get_by_role("button", name="تنزيل").click()
    file = d.value.path(); assert len(json.loads(Path(file).read_text())["tweets"]) == 3
    pg.keyboard.press("Escape")
    pg.locator("input[type=file]").first.set_input_files(files=[{"name": "a.json", "mimeType": "application/json", "buffer": Path(file).read_bytes()}])
    expect(pg.get_by_test_id("count")).to_contain_text("3 نتيجة من 3")


@test("الرأي الذكي: يتجاوز نموذجاً معطلاً ويعرض النتيجة ويحفظها")
def t_ai(pg):
    analyzed(pg)
    pg.get_by_role("button", name=re.compile("^تحديد النتائج")).click(); pg.get_by_role("button", name="رأي ذكي").click()
    expect(notice(pg)).to_contain_text("راجع النموذج 3 منشوراً، ورأى أن 3 منها مخالف", timeout=15000)
    expect(pg.get_by_text("رأي النموذج: مخالف").first).to_be_visible()
    pg.reload(); expect(pg.get_by_text("رأي النموذج: مخالف").first).to_be_visible()


@test("ربط X API: موافقة وبحث وبقاء بعد التحميل وتجديد وإزالة يدوية فقط")
def t_x(pg):
    tab(pg, "المنشورات"); pg.get_by_role("button", name="بحث بالنص").click()
    pg.get_by_label("كلمات أو عبارة").fill("كلمة"); pg.get_by_role("button", name="بحث داخل الأداة").click()
    expect(notice(pg)).to_contain_text("البحث المجاني متوقف")
    tab(pg, "الإعدادات")
    expect(pg.get_by_text(f"{URL}/api/x/callback")).to_be_visible()
    pg.get_by_label("Client ID").fill("mock-client-1"); pg.locator("form").filter(has=pg.get_by_label("Client ID")).get_by_role("button", name="حفظ").click()
    with pg.expect_popup() as pop: pg.get_by_role("button", name="ربط حساب X").click()
    pg.wait_for_timeout(1500)
    expect(pg.get_by_text("أكمل الموافقة في نافذة X")).to_be_visible()
    # صفحة X تعزل نافذتها بـ COOP، فنضغط الموافقة من قائمة صفحات المتصفح
    popup = next((p for p in pg.context.pages if ":4174" in p.url), pop.value)
    popup.click("#ok")
    expect(pg.get_by_test_id("x-account")).to_contain_text("@mylinked", timeout=8000)
    pg.reload(); expect(pg.get_by_test_id("x-account")).to_contain_text("@mylinked")
    pg.screenshot(path=SHOTS / "settings.png", full_page=True)
    tab(pg, "المنشورات"); pg.get_by_role("button", name="بحث بالنص").click()
    pg.get_by_label("كلمات أو عبارة").fill("كلمة"); pg.get_by_role("button", name="بحث داخل الأداة").click()
    # الرمز الأول عمره دقيقة، فيجب أن يُجدَّد قبل البحث
    expect(pg.locator("[data-post='900']")).to_contain_text("[Bearer access-1]", timeout=10000)
    names = {c["name"]: c for c in pg.context.cookies(f"{URL}/api/x")}
    assert names["xrd_x"]["httpOnly"] and names["xrd_x"]["expires"] > time.time() + 390 * 864e2, names
    tab(pg, "الإعدادات"); pg.get_by_test_id("x-account").get_by_role("button", name="إزالة").click()
    pg.get_by_role("dialog").get_by_role("button", name="إلغاء").click(); expect(pg.get_by_test_id("x-account")).to_be_visible()
    pg.get_by_test_id("x-account").get_by_role("button", name="إزالة").click(); pg.get_by_role("dialog").get_by_role("button", name="إزالة الحساب").click()
    expect(pg.get_by_test_id("x-account")).to_have_count(0)


@test("حساب X في المتصفح: يُحفظ ويبقى ولا يُزال إلا يدوياً")
def t_browser_account(pg):
    pg.get_by_label("اسم حسابك في X").fill("@me_user"); pg.locator("form").filter(has=pg.get_by_label("اسم حسابك في X")).get_by_role("button", name="حفظ").click()
    pg.reload(); expect(pg.get_by_text("@me_user")).to_be_visible()
    pg.locator("section").filter(has=pg.get_by_role("heading", name="حساب X الذي تبلغ منه")).get_by_role("button", name="إزالة").click()
    pg.get_by_role("dialog").get_by_role("button", name="إزالة الحساب").click(); expect(pg.get_by_text("@me_user")).to_have_count(0)


@test("قواعد المحلل: كلمة مخصصة وتجاهل")
def t_rules(pg):
    pg.get_by_label("كلمات تريد رصدها دائماً").fill("منشور عادي"); pg.get_by_role("button", name="إضافة", exact=True).click()
    tab(pg, "المنشورات"); extract(pg, "alpha", "سريع")
    analyzed(pg); expect(pg.get_by_test_id("suspects")).to_contain_text(re.compile(r"^(29|30)\d منشور"), timeout=10000)
    tab(pg, "الإعدادات"); pg.get_by_role("button", name="حذف منشور عادي").click()
    pg.get_by_label("كلمات يتجاهلها المحلل").fill("حمار"); pg.get_by_role("button", name="تجاهل", exact=True).click()
    expect(pg.get_by_role("button", name="إلغاء تجاهل حمار")).to_be_visible(); pg.get_by_role("button", name="إلغاء تجاهل حمار").click()



@test("مهمة خادم تكمل بعد إغلاق الصفحة وتُستورد في متصفح جديد، وإعدادات الحساب مُزامَنة")
def t_server_background(pg):
    fxctl(delay=1200)
    try:
        ctx = pg.context.browser.new_context()
        p2 = ctx.new_page(); p2.route("**/api.fxtwitter.com/**", fx); p2.route("**/api.vxtwitter.com/**", vx)
        login(p2)
        tab(p2, "المنشورات")
        p2.get_by_role("button", name="حساب", exact=True).click()
        p2.get_by_role("button", name="سريع", exact=False).first.click()
        p2.get_by_label("اسم المستخدم أو رابط الحساب").fill("beta")
        p2.get_by_role("button", name="استخراج المنشورات").click()
        p2.wait_for_timeout(700)
        p2.close()
        time.sleep(8)
        ctx.close()
        # متصفح جديد تماماً: لا تخزين محلي ولا أرشيف، فلا يصل شيء إلا عبر الخادم
        ctx3 = pg.context.browser.new_context()
        p3 = ctx3.new_page(); p3.route("**/api.fxtwitter.com/**", fx); p3.route("**/api.vxtwitter.com/**", vx)
        login(p3)
        tab(p3, "السجل")
        expect(p3.locator("[data-archive=beta]")).to_contain_text("300 منشور", timeout=20000)
        p3.locator("[data-archive=beta]").get_by_role("button", name="فتح").click()
        expect(p3.get_by_test_id("count")).to_contain_text("من 300")
        p3.locator("[data-post] input[type=checkbox]").nth(0).check()
        tab(p3, "البلاغ")
        p3.get_by_role("button", name=re.compile("^إساءة وتحرش")).first.click()
        expect(p3.get_by_label("تغريدات في البلاغ الواحد")).to_have_value("2", timeout=10000)
        ctx3.close()
    finally:
        fxctl(delay=0)


@test("النسخة الاحتياطية تُنزَّل وتُستعاد في متصفح جديد")
def t_backup(pg):
    with pg.expect_download() as d: pg.get_by_role("button", name="تنزيل نسخة كاملة").click()
    data = Path(d.value.path()).read_bytes()
    ctx = pg.context.browser.new_context(); other = ctx.new_page(); other.route("**/api.fxtwitter.com/**", fx); login(other)
    tab(other, "الإعدادات"); other.get_by_test_id("restore").set_input_files(files=[{"name": "b.json", "mimeType": "application/json", "buffer": data}])
    expect(other.get_by_text("استُعيدت النسخة")).to_be_visible(timeout=10000)
    tab(other, "السجل"); expect(other.locator("[data-archive=alpha]")).to_contain_text("305 منشور"); expect(other.locator("[data-archive=legacy]")).to_be_visible(); expect(other.get_by_text("نموذج · 2 رابط")).to_be_visible()
    ctx.close()


@test("انتهاء جلسة الأداة يظهر برسالته ولا يمس البيانات")
def t_expired(pg):
    tab(pg, "المنشورات"); pg.context.clear_cookies(name="abn_session")
    pg.locator("[data-post] input[type=checkbox]").nth(0).check(); pg.get_by_role("button", name="رأي ذكي").click()
    expect(pg.get_by_role("button", name="سجّل الدخول من جديد")).to_be_visible(timeout=10000)
    pg.get_by_role("button", name="سجّل الدخول من جديد").click(); pg.fill("#email", "test@example.com"); pg.fill("#pass", "pass-123"); pg.click("#btn")
    expect(pg.get_by_test_id("count")).to_contain_text("من 305", timeout=10000)


@test("الجوال: لا تمرير أفقي في أي تبويب")
def t_mobile(pg):
    pg.set_viewport_size({"width": 360, "height": 740})
    for name in ["المنشورات", "المراجعة", "البلاغ", "القضايا", "السجل", "الإعدادات"]:
        tab(pg, name); pg.wait_for_timeout(250)
        w = pg.evaluate("document.documentElement.scrollWidth"); assert w <= 360, f"{name}: {w}"
        pg.wait_for_timeout(200); pg.screenshot(path=SHOTS / f"m-{['المنشورات', 'المراجعة', 'البلاغ', 'القضايا', 'السجل', 'الإعدادات'].index(name)}.png")
    pg.set_viewport_size({"width": 1280, "height": 900})


@test("الخروج من الأداة يعيد صفحة الدخول ويُبقي الأرشيف")
def t_logout(pg):
    tab(pg, "الإعدادات"); pg.get_by_role("button", name="تسجيل الخروج").click(); expect(pg.locator("#email")).to_be_visible()
    login(pg); tab(pg, "السجل"); expect(pg.locator("[data-archive=alpha]")).to_be_visible()


# يحاكي سلوك نموذج X الحقيقي: الصفحة مخفية حتى تجهز، وتمسح ما كُتب قبلها، وحقولها textarea وspan[role=checkbox]
FORM = """<!doctype html><title>form</title><body style="visibility:hidden"><main><h1>Staying safe on X</h1><form novalidate>
<label for=e>Your email address</label><input id=e type=email name="a@Form_Email__c">
<label for=u>Username of the account you are reporting</label><input id=u type=text name="b@Reported_Screen_Name__c">
<label for=l>Please share the content that might be violating our rules</label><textarea id=l name="c@media-id"></textarea>
<label for=d>Please provide more details about what\u2019s happening</label><textarea id=d name="d@DescriptionText"></textarea>
<label for=ctrybtn>This content violates the laws in</label>
<button type=button id=ctrybtn role=combobox aria-haspopup=listbox aria-expanded=false>Select a location</button>
<input type=hidden id=ctry name="x@DSA_Report_Countries__c" value="">
<div role=listbox id=ctrylist hidden><div role=option data-v="Austria">Austria</div><div role=option data-v="Germany">Germany</div><div role=option data-v="In the EU">In the EU</div></div>
<label for=rsnbtn>Legal reason for this report</label>
<button type=button id=rsnbtn role=combobox aria-haspopup=listbox aria-expanded=false>Select a value</button>
<input type=hidden id=rsn name="y@DSA_Report_reported_reason__c" value="">
<div role=listbox id=rsnlist hidden><div role=option data-v="Cyber violence">Cyber violence</div><div role=option data-v="Illegal or harmful speech">Illegal or harmful speech</div><div role=option data-v="Violence">Violence</div></div>
<div id=subwrap hidden><span id=subl>Subcategory</span><div role=radiogroup aria-labelledby=subl>
<label><span role=radio id=sub1 tabindex=0 aria-checked=false aria-labelledby=subt1></span><span id=subt1>Cyber harassment</span><input type=radio name="z@DSA_Report_reported_reason_subcategory__c" data-v="Cyber harassment" value="Cyber harassment" hidden></label>
<label><span role=radio id=sub2 tabindex=0 aria-checked=false aria-labelledby=subt2></span><span id=subt2>Other</span><input type=radio name="z@DSA_Report_reported_reason_subcategory__c" data-v="Other" value="Other" hidden></label>
</div></div>
<div><span role=checkbox tabindex=0 aria-checked=false aria-labelledby=k1 id=c1></span><span id=k1>It\u2019s okay to include the content being reported in updates</span></div>
<div><span role=checkbox tabindex=0 aria-checked=false aria-labelledby=k2 id=c2></span><span id=k2>By checking this box, I confirm that the information provided in this form is accurate.</span></div>
<button type=submit aria-busy=false>Submit</button></form><div id=out></div></main><script>
setTimeout(() => {
  const f = document.querySelector("form"), b = f.querySelector("button"), at = (x) => x.getAttribute("aria-checked") === "true";
  for (const x of f.elements) if (x.name) x.value = "";
  for (const c of f.querySelectorAll("[role=checkbox]")) c.onclick = () => c.setAttribute("aria-checked", !at(c));
  const wire = (btn, list, hid) => { btn.onclick = () => { list.hidden = !list.hidden; for (const o of list.querySelectorAll("[role=option]")) o.onclick = () => { hid.value = o.dataset.v; btn.textContent = o.dataset.v; list.hidden = true; if (hid === rsn) subwrap.hidden = false; }; } };
  wire(ctrybtn, ctrylist, ctry); wire(rsnbtn, rsnlist, rsn);
  for (const lb of subwrap.querySelectorAll("label")) lb.onclick = () => { for (const x of subwrap.querySelectorAll("[role=radio]")) x.setAttribute("aria-checked", "false"); lb.querySelector("[role=radio]").setAttribute("aria-checked", "true"); lb.querySelector("input").checked = true; };
  document.body.style.visibility = "visible";
  f.onsubmit = async (ev) => {
    ev.preventDefault();
    if (![e, u, l].every((x) => x.value) || !at(c2)) return c2.setAttribute("aria-invalid", "true");
    const sub = subwrap.querySelector("input:checked");
    if (!ctry.value || !rsn.value || !sub) { if (!ctry.value) ctrybtn.setAttribute("aria-invalid", "true"); if (!rsn.value) rsnbtn.setAttribute("aria-invalid", "true"); if (!sub) sub1.setAttribute("aria-invalid", "true"); return; }
    b.setAttribute("aria-busy", "true");
    const r = await fetch("/submit", { method: "POST", body: JSON.stringify({ email: e.value, user: u.value, links: l.value.split("\\n"), details: d.value, optional: at(c1), country: ctry.value, reason: rsn.value, sub: sub.dataset.v || sub.value }) });
    b.setAttribute("aria-busy", "false");
    out.textContent = r.ok ? "Thank you" : "Something went wrong";
    if (r.ok) f.reset();
  };
}, 1300);
</script>"""


def extension_test(p):
    folder = tempfile.mkdtemp()
    zipfile.ZipFile(ROOT / "dist/extension.zip").extractall(folder)
    got, broken = [], [True]

    def help_x(r):
        if r.request.url.endswith("/submit"):
            if broken and got: broken.pop(); return r.fulfill(status=500, body="")
            got.append(json.loads(r.request.post_data)); return r.fulfill(json={})
        r.fulfill(content_type="text/html; charset=utf-8", body=FORM)

    ctx = p.chromium.launch_persistent_context(tempfile.mkdtemp(), channel="chromium", headless=True, args=[f"--disable-extensions-except={folder}", f"--load-extension={folder}"], viewport={"width": 1280, "height": 900})
    ctx.set_default_timeout(8000)
    ctx.route("**/api.fxtwitter.com/**", fx)
    ctx.route("https://help.x.com/**", help_x)
    ctx.route("https://x.com/**", lambda r: r.fulfill(content_type="text/html", body='<a data-testid="AppTabBar_Profile_Link" href="/realme">p</a>'))
    pg = ctx.new_page(); login(pg)
    # السجل مُزامَن من حساب الأداة؛ نمسحه هنا فلا تُستبعد منشورات الاختبار بوصفها مُبلَّغاً عنها سابقاً
    tab(pg, "السجل")
    if pg.get_by_role("button", name="مسح السجل").count():
        pg.get_by_role("button", name="مسح السجل").first.click()
        pg.get_by_role("dialog").get_by_role("button", name="مسح السجل").click()
    tab(pg, "الإعدادات"); expect(pg.get_by_text("الإضافة متصلة")).to_be_visible(timeout=8000)
    x = ctx.new_page(); x.goto("https://x.com/home"); expect(pg.get_by_text("@realme")).to_be_visible(timeout=8000); x.close()
    pg.reload(); expect(pg.get_by_text("@realme")).to_be_visible()
    extract(pg, "alpha", "سريع"); analyzed(pg)
    pg.get_by_role("button", name=re.compile(r"^جهّز البلاغ \(")).click()
    pg.get_by_role("button", name=re.compile("محتوى غير قانوني في أوروبا")).first.click()
    # إطفاء التوزيع يدوياً لاختبار نموذج DSA في فئة واحدة كما هو مصمم
    if (c := pg.get_by_text("توزيع تلقائي على الفئات")).count(): c.click()
    pg.get_by_label("الدولة التي يخالف المحتوى قوانينها").select_option("Germany")
    pg.get_by_label("السبب القانوني للبلاغ").select_option("Cyber violence")
    # في هذا السياق المُزامَن بقي منشوران قويان فقط (بعض المشتبه بهم مُبلَّغ سابقاً أو بقرار «آمن»)، فنختار منشوراً لكل بلاغ
    pg.get_by_label("تغريدات في البلاغ الواحد").fill("1")
    # السجل مُزامَن من حساب الأداة، فالمُبلَّغ سابقاً مستبعد افتراضياً؛ نضمّنه كما في اختبار البلاغ الرئيسي
    if (c := pg.get_by_text("ضمّن الكل في هذا البلاغ")).count(): c.click()
    if (c := pg.get_by_text("تضمين ما سبق الإبلاغ عنه")).count(): c.click()
    expect(pg.locator("[data-batch]")).to_have_count(2, timeout=10000)
    links = [a.get_attribute("href") for a in pg.locator("[data-batch] details a").all()]
    send = pg.get_by_test_id("auto-send"); expect(send).to_be_disabled(); expect(pg.get_by_text("ينقص: تأكيد المراجعة")).to_be_visible()
    pg.locator("#details").fill("وصف تجريبي"); pg.get_by_label(re.compile("^بريدك")).fill("me@example.com"); pg.get_by_label(re.compile("راجعت هذه المنشورات")).check()
    pg.screenshot(path=SHOTS / "auto.png", full_page=True)
    with ctx.expect_page() as info: send.click()
    form = info.value; bar = form.locator("#xrd-panel")
    # تبويب تفتحه الإضافة قد يبدأ التحميل قبل أن يعترضه Playwright، فنعيد تحميله ليصل إلى النموذج الوهمي
    form.wait_for_load_state(); form.reload()
    expect(bar).to_contain_text("البلاغ التالي بعد", timeout=20000)
    expect(pg.locator("[data-batch='1']")).to_contain_text("أُرسلت"); expect(pg.locator("[data-batch='2']")).to_contain_text("في الانتظار")
    # الخادم يرفض الثاني: لا يتكرر وحده، ويظهر السبب في الأداة
    expect(bar).to_contain_text("رفض X الإرسال", timeout=25000); form.screenshot(path=SHOTS / "form.png"); form.wait_for_timeout(1500); assert len(got) == 1
    expect(pg.get_by_test_id("queue")).to_contain_text("Something went wrong")
    pg.screenshot(path=SHOTS / "queue.png", full_page=True)
    # الطابور يظهر أيضاً إذا فُتحت الأداة من جديد
    again = ctx.new_page(); again.goto(URL); tab(again, re.compile("^البلاغ")); expect(again.get_by_test_id("queue")).to_contain_text("Something went wrong"); again.close()
    bar.get_by_role("button", name="أعد المحاولة").click()
    expect(bar).to_contain_text("انتهى الطابور", timeout=25000); expect(bar).to_contain_text("أُرسل 2")
    assert [g["user"] for g in got] == ["@alpha"] * 2 and sum((g["links"] for g in got), []) == links, got
    assert all(g["email"] == "me@example.com" and g["details"] == "وصف تجريبي" and not g["optional"] for g in got), got
    assert all(g["country"] == "Germany" and g["reason"] == "Cyber violence" and g["sub"] == "Other" for g in got), got
    expect(pg.get_by_test_id("queue")).to_have_count(0); expect(pg.get_by_text("أُرسلت")).to_have_count(2)
    with form.expect_event("close"): bar.get_by_role("button", name="إغلاق والعودة").click()
    pg.reload(); tab(pg, "السجل"); expect(pg.get_by_text("سجل البلاغات")).to_be_visible(timeout=10000)
    for _ in range(50):  # منها بلاغا هذا الاختبار، وقد يبقى الأقدم المُزامَن
        if pg.get_by_text("نموذج · 1 رابط").count() >= 2: break
        pg.wait_for_timeout(200)
    assert pg.get_by_text("نموذج · 1 رابط").count() >= 2
    ctx.close()


def why(e):
    line = [f.lineno for f in traceback.extract_tb(e.__traceback__) if f.filename == __file__][-1]
    return f"  السطر {line}: {str(e).split('Aria snapshot')[0][:500]}"


def main():
    server = subprocess.Popen(["node", str(ROOT / "tests/e2e/server.mjs")], cwd=ROOT)
    failed = passed = 0
    try:
        for _ in range(50):
            try: urllib.request.urlopen(f"{URL}/login"); break
            except Exception: time.sleep(0.2)
        with sync_playwright() as p:
            b = p.chromium.launch()
            ctx = b.new_context(viewport={"width": 1280, "height": 900}, permissions=["clipboard-read", "clipboard-write"])
            ctx.set_default_timeout(8000)
            errors = []
            ctx.route("**/api.fxtwitter.com/**", fx); ctx.route("**/api.vxtwitter.com/**", vx)
            ctx.route(re.compile(r"^https://(x\.com|help\.x\.com|pbs\.twimg\.com|fonts\.)"), lambda r: r.fulfill(body=""))
            pg = ctx.new_page(); pg.on("pageerror", lambda e: errors.append(str(e)))
            for name, f in results:
                t = time.time()
                try:
                    f(pg); assert not errors, errors
                    passed += 1
                    print(f"✓ {name} ({time.time() - t:.1f}s)", flush=True)
                except Exception as e:
                    failed += 1; errors.clear(); pg.keyboard.press("Escape"); state.update(pages=3, gone=set(), new=0, fx="ok")
                    print(f"✗ {name}\n{why(e)}", flush=True)
                    pg.screenshot(path=SHOTS / f"fail-{failed}.png", full_page=True)
                    if f is t_login: break
            b.close()
            try: extension_test(p); passed += 1; print("✓ الإضافة: تتصل، وتعبّئ وترسل بلاغين متتابعين، وتتوقف عند الرفض، وتسجّل النتيجة")
            except Exception as e: failed += 1; print(f"✗ الإضافة\n{why(e)}")
    finally:
        server.terminate()
    print(f"\n{passed}/{len(results) + 1} نجح. الصور في {SHOTS}")
    sys.exit(1 if failed else 0)


main()
