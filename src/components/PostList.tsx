import { useWindowVirtualizer } from "@tanstack/react-virtual";
import { useLayoutEffect, useRef, useState } from "react";
import type { Post } from "../lib/types";
import { PostCard } from "./PostCard";

interface Props {
  posts: Post[];
  reported: Set<string>;
  copies: Map<string, number>;
  keywords: string[];
  onToggle: (id: string) => void;
  onReplies: (p: Post) => void;
}
/** قائمة افتراضية: لا يوجد في الصفحة إلا المنشورات الظاهرة مهما كان العدد. */
export function PostList({ posts, reported, copies, keywords, onToggle, onReplies }: Props) {
  const ref = useRef<HTMLDivElement>(null);
  const [top, setTop] = useState(0);
  useLayoutEffect(() => {
    const measure = () => ref.current && setTop(Math.round(ref.current.getBoundingClientRect().top + scrollY));
    measure();
    // ما فوق القائمة يتغير ارتفاعه (الفلاتر، الإشعارات)، فيتغير موضعها
    const observer = new ResizeObserver(measure);
    observer.observe(document.body);
    return () => observer.disconnect();
  }, []);
  const v = useWindowVirtualizer({ count: posts.length, estimateSize: () => 230, overscan: 6, scrollMargin: top, gap: 12, getItemKey: (i) => posts[i].id });
  return (
    <div ref={ref} className="relative" style={{ height: v.getTotalSize() }}>
      {v.getVirtualItems().map((item) => {
        const p = posts[item.index];
        return (
          <div key={item.key} data-index={item.index} ref={v.measureElement} className="absolute inset-x-0 top-0" style={{ transform: `translateY(${item.start - top}px)` }}>
            <PostCard post={p} reported={reported.has(p.id)} copies={copies.get(p.id) ?? 0} keywords={keywords} onToggle={onToggle} onReplies={onReplies} />
          </div>
        );
      })}
    </div>
  );
}
