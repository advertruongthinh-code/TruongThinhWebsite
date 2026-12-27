import { useEffect, useRef } from "react";
import { useOnScreen } from "../dock/controller.ts";

/** Runs `run` each time the panel comes into sight. Every panel is mounted from the start (Panel.tsx), so one that reads the server waits for this. */
export function useShown(id: string, run: () => void) {
  const latest = useRef(run);
  useEffect(() => { latest.current = run; });
  const shown = useOnScreen(id);
  useEffect(() => { if (shown) latest.current(); }, [shown]);
}
