import type { ReactNode } from "react";
import { Icon } from "./Icon.tsx";
import { Help } from "./Tooltip.tsx";

type FoldProps = { title: string; /** A word or a number beside the title. */ count?: string | number; /** data-field: how a problem finds it. */ name?: string; open?: boolean; help?: string; error?: string; /** Buttons of its line, which stay while it is closed. */ actions?: ReactNode; children: ReactNode };

/** A part of a panel that opens and closes by its title. What the browser finds in a closed one, it opens. */
export const Fold = ({ title, count, name, open = true, help, error, actions, children }: FoldProps) => (
  <section className="fold" data-field={name}>
    {/* Before the title for the keys, and at the right end of its line for the eye: a button inside a summary is no button to a screen reader. */}
    {(help || actions) && <div className="fold__side">{help && <Help about={title.toLowerCase()}>{help}</Help>}{actions}</div>}
    <details open={open}>
      <summary><Icon name="chevron-down" /><h3>{title}</h3>{count !== undefined && <span className="count">{count}</span>}</summary>
      <div className="fold__body">
        {children}
        {error && <p className="field__error">{error}</p>}
      </div>
    </details>
  </section>
);
