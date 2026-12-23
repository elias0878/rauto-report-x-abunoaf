import { useMemo } from "react";
import { filterPosts, findCopies } from "../lib/filters";
import type { Post } from "../lib/types";
import { useStore } from "../state/store";

export function useReported(): Set<string> {
  const log = useStore((s) => s.log);
  return useMemo(() => new Set(log.flatMap((e) => e.tweetIds)), [log]);
}
export function useCopies(): Map<string, number> {
  const posts = useStore((s) => s.posts);
  return useMemo(() => findCopies(posts), [posts]);
}
export function useVisible(reported: Set<string>, copies: Map<string, number>): Post[] {
  const posts = useStore((s) => s.posts);
  const filters = useStore((s) => s.filters);
  const analysis = useStore((s) => s.analysis);
  const decisions = useStore((s) => s.decisions);
  const reviews = useStore((s) => s.reviews);
  return useMemo(() => filterPosts(posts, filters, { reported, analysis, decisions, reviews, copies }), [posts, filters, analysis, decisions, reviews, reported, copies]);
}
export function useSelectedPosts(): Post[] {
  const posts = useStore((s) => s.posts);
  const selected = useStore((s) => s.selected);
  return useMemo(() => posts.filter((p) => selected.has(p.id)), [posts, selected]);
}
