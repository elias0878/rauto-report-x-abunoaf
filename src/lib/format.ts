const number = new Intl.NumberFormat("ar-u-nu-latn", { notation: "compact", maximumFractionDigits: 1 });
const dateTime = new Intl.DateTimeFormat("ar-u-nu-latn-ca-gregory", { dateStyle: "medium", timeStyle: "short" });
const monthYear = new Intl.DateTimeFormat("ar-u-nu-latn-ca-gregory", { month: "long", year: "numeric" });

export const formatCount = (n: number | null | undefined) => (n == null ? "—" : number.format(n));
export const formatDate = (t: number) => (t ? dateTime.format(t) : "—");
export const formatMonth = (t: number) => (t ? monthYear.format(t) : "—");
export const isoDate = (t: number) => (t ? new Date(t).toISOString() : "");
export const fileStamp = () => new Date().toISOString().slice(0, 16).replace(/[:T]/g, "-");
export const newId = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
export const errorText = (e: unknown) => (e instanceof Error && e.message ? e.message : "حدث خطأ غير متوقع.");
