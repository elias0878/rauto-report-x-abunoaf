// مخزن الإضافة. في Firefox قد تفشل العملية فشلاً عابراً عند فتح تبويب في اللحظة نفسها، فنعيدها بدل أن يضيع البلاغ.
const api = globalThis.browser ?? globalThis.chrome;
const retry = (name) => async (arg) => {
  for (let left = 8; ; left--) {
    try {
      return await api.storage.local[name](arg);
    } catch (e) {
      if (!left) throw e;
      await new Promise((r) => setTimeout(r, 150));
    }
  }
};
const store = { get: retry("get"), set: retry("set"), remove: retry("remove") };
