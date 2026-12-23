import type { Post } from "../../src/lib/types";

export const post = (over: Partial<Post> = {}): Post => ({
  id: "1",
  url: "https://x.com/a/status/1",
  text: "نص",
  createdAt: 1000,
  author: { handle: "a", name: "A", avatar: "" },
  likes: 0,
  reposts: 0,
  replies: 0,
  quotes: 0,
  views: null,
  lang: "ar",
  sensitive: false,
  media: [],
  replyTo: null,
  quote: null,
  repostedBy: null,
  owner: null,
  ...over,
});
