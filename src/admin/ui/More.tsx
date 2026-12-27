import { useEffect, useRef } from "react";

// The end of a list that has more pages: the next one loads when this comes into sight.
export function More({ load }: { load: () => void }) {
  const node = useRef<HTMLLIElement>(null);
  useEffect(() => {
    const observer = new IntersectionObserver((entries) => { if (entries.some((entry) => entry.isIntersecting)) load(); });
    observer.observe(node.current!);
    return () => observer.disconnect();
  }, []);
  return <li ref={node} className="rows__more">Đang tải thêm</li>;
}
