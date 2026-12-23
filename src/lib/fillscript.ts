import fill from "../fill/fill.js?raw";

/** سكربت يُلصق في Console داخل صفحة النموذج. */
export const fillScript = (data: { username: string; links: string[]; details: string }) =>
  `(async () => {
if (!/(^|\\.)(x|twitter)\\.com$/i.test(location.hostname)) return alert("شغّل هذا السكربت داخل صفحة نموذج البلاغ على help.x.com");
${fill}
await xrdFill(${JSON.stringify(data)});
})();`;
