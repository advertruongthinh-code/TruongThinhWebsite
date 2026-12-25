import { ICONS, type IconName } from "./icons.ts";

// An icon never speaks for itself: the control around it carries the name (R7). CSS sizes it: 16px, or 20px in a strip or a tab.
export const Icon = ({ name, className = "" }: { name: IconName; className?: string }) => (
  <svg className={`ui-icon ${className}`.trim()} viewBox="0 0 24 24" aria-hidden="true"><path d={ICONS[name]} /></svg>
);
