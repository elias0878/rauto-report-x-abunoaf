export interface Media {
  type: "photo" | "video" | "gif";
  url: string;
  thumb: string;
}

export interface Post {
  id: string;
  url: string;
  text: string;
  createdAt: number;
  author: { handle: string; name: string; avatar: string };
  likes: number;
  reposts: number;
  replies: number;
  quotes: number;
  views: number | null;
  lang: string;
  sensitive: boolean;
  media: Media[];
  replyTo: { handle: string; id: string } | null;
  quote: { url: string; handle: string; text: string } | null;
  repostedBy: string | null;
  /** صاحب الأرشيف (بأحرف صغيرة) عندما يأتي المنشور من استخراج حساب */
  owner: string | null;
  firstSeen?: number;
  lastSeen?: number;
  /** وقت ملاحظة اختفاء المنشور من المصدرين معاً */
  goneAt?: number | null;
}

export interface Profile {
  handle: string;
  name: string;
  avatar: string;
  banner: string;
  bio: string;
  followers: number;
  following: number;
  statuses: number;
  joined: number;
  protected: boolean;
  verified: boolean;
}

export type PostKind = "original" | "reply" | "quote" | "repost" | "context";

export interface LogEntry {
  id: string;
  date: number;
  categoryId: string;
  handle: string;
  tweetIds: string[];
  links: string[];
  method: "form" | "inapp";
}

/** بلاغ في طابور الإضافة. sent يُنقل إلى السجل ثم يُحذف من الطابور. */
export interface ReportJob {
  id: string;
  n: number;
  url: string;
  title: string;
  username: string;
  links: string[];
  details: string;
  email: string;
  name: string;
  kind: string;
  /** خيارات النموذج الواجب تحديدها: مفتاح الخيار (نوع المعلومة، دولة، سبب قانوني...) وقيمته كما تظهر في help.x.com */
  options?: Record<string, string>;
  consents: string[];
  mode: "posts" | "account";
  /** حد النموذج المعلن من الروابط، تستخدمه الإضافة لتقسيم البلاغ عند رفض X لعدد زائد */
  limit?: number;
  /** يعبّئ ولا يرسل: إقرار قانوني يرسله المستخدم بنفسه */
  hold: boolean;
  categoryId: string;
  tweetIds: string[];
  state: "wait" | "sending" | "ask" | "sent" | "skipped";
  error?: string;
  at: number;
}

export interface CaseFile {
  id: string;
  title: string;
  note: string;
  accounts: string[];
  posts: Post[];
  createdAt: number;
  updatedAt: number;
}

export type Verdict = "violation" | "safe" | "skip";

export interface Decision {
  id: string;
  verdict: Verdict;
  category: string | null;
  terms: string[];
  text: string;
  at: number;
}

export interface AiReview {
  id: string;
  verdict: "violation" | "safe" | "unsure";
  category: string | null;
  confidence: number;
  reason: string;
  model: string;
  at: number;
}

/** أين توقف الاستخراج في كل خط زمني، حتى يُستأنف لاحقاً */
export type Cursors = Partial<Record<Timeline, { cursor: string | null; done: boolean }>>;
export type Timeline = "replies" | "posts" | "media" | "xapi";

export interface ProfileRecord {
  key: string;
  profile: Profile;
  savedAt: number;
  cursors: Cursors;
  count: number;
}
