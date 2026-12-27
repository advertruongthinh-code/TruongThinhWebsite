import { useEffect, useRef, type ComponentProps } from "react";

// The end of a list that has more pages: the next one loads when this comes into sight.
export function More({ load, ...rest }: Omit<ComponentProps<"li">, "ref"> & { load: () => void }) {
  const node = useRef<HTMLLIElement>(null);
  useEffect(() => {
    const observer = new IntersectionObserver((entries) => { if (entries.some((entry) => entry.isIntersecting)) load(); });
    observer.observe(node.current!);
    return () => observer.disconnect();
  }, []);
  return <li className="rows__more" {...rest} ref={node}>Đang tải thêm</li>;
}
