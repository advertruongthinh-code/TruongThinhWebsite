import { useEffect } from "react";
import { store, useApp } from "./store.ts";

export function Toast() {
  const { toast } = useApp();
  useEffect(() => {
    if (!toast.shown) return;
    const timer = setTimeout(() => store.set({ toast: { ...toast, shown: false } }), 4000);
    return () => clearTimeout(timer);
  }, [toast]);
  return <p className="toast" id="toast" role="status" aria-live="polite" hidden={!toast.shown}><span key={toast.turn}>{toast.text}</span></p>;
}
