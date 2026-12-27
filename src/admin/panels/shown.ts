import { useEffect, useRef, type RefObject } from "react";

/** Runs `run` each time the panel comes into sight. Every panel is mounted from the start (Panel.tsx), so one that reads the server waits for this. */
export function useShown(node: RefObject<HTMLElement | null>, run: () => void) {
  const latest = useRef(run);
  useEffect(() => { latest.current = run; });
  useEffect(() => {
    const observer = new IntersectionObserver((entries) => { if (entries.at(-1)!.isIntersecting) latest.current(); });
    observer.observe(node.current!);
    return () => observer.disconnect();
  }, []);
}
