import type { ComponentProps } from "react";
import { Icon } from "./Icon.tsx";
import type { IconName } from "./icons.ts";

export type ButtonProps = Omit<ComponentProps<"button">, "children" | "aria-label"> & {
  /** The name for screen readers, the text on the button, and its tooltip while that text is hidden. */
  label: string;
  /** The text on the button, where it is shorter than the name; the name holds it. */
  short?: string;
  kind?: "primary" | "secondary" | "ghost" | "danger";
  size?: "s" | "m" | "l";
  /** The command's shortcut as keymap.ts writes it ("Ctrl+S"); shown in the tooltip. */
  keys?: string;
  /** The command is running: the width stays, the icon spins, a press does nothing. */
  busy?: boolean;
  /** An arrow after the text: the button opens a menu. */
  caret?: boolean;
} & ({ icon: IconName; iconOnly?: boolean } | { icon?: undefined; iconOnly?: undefined });

export const ariaKeys = (keys?: string) => keys?.replace("Ctrl", "Control");

// The three forms, three sizes and four kinds of R6. The text of an icon-and-text button hides itself in a container under 96px (ui.css).
export function Button({ label, short = label, kind = "secondary", size = "m", keys, busy = false, caret = false, icon, iconOnly = false, className = "", onClick, ...rest }: ButtonProps) {
  const form = iconOnly ? "icon" : icon ? "both" : "text";
  return (
    <button
      type="button"
      aria-label={label}
      aria-keyshortcuts={ariaKeys(keys)}
      data-tip={label}
      data-tip-keys={keys}
      {...rest}
      className={`ui-btn ui-btn--${kind} ui-btn--${size} ui-btn--${form} ${className}`.trim()}
      // aria-disabled, not disabled: the button keeps the keyboard focus while its command runs.
      aria-busy={busy || undefined}
      aria-disabled={busy || rest["aria-disabled"] || undefined}
      onClick={busy ? (event) => event.preventDefault() : onClick}
    >
      {busy ? <Icon name="loader-circle" className="ui-spin" /> : icon && <Icon name={icon} />}
      {!iconOnly && <span className="ui-btn__label">{short}</span>}
      {caret && !iconOnly && <Icon name="chevron-down" />}
    </button>
  );
}
