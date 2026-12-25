import type { ReactNode } from "react";
import { Icon } from "./Icon.tsx";
import type { IconName } from "./icons.ts";

// A label of a state (R8): always words; the icon tells the tones apart without colour (R2).
export const Badge = ({ tone, icon, children }: { tone?: "ok" | "warn" | "danger"; icon?: IconName; children: ReactNode }) => (
  <span className={tone ? `ui-badge ui-badge--${tone}` : "ui-badge"}>{icon && <Icon name={icon} />}{children}</span>
);
