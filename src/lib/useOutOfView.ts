import { useEffect, useState, type RefObject } from "react";

/** صحيح بعد ما يخرج العنصر كله من أعلى الشاشة */
export function useOutOfView(ref: RefObject<HTMLElement | null>): boolean {
  const [away, setAway] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver(([e]) => setAway(!e.isIntersecting && e.boundingClientRect.height > 0));
    io.observe(el);
    return () => io.disconnect();
  }, [ref]);
  return away;
}
