import { useId } from "react";
import { Icon } from "./Icon.tsx";
import type { IconName } from "./icons.ts";

export type Option = { id: string; label: string; icon: IconName };

// Choose one of a few (R8), icons only. Real radio buttons under the icons: the browser gives them one Tab stop and the arrow keys.
export function Segmented({ label, options, value, onChange }: { label: string; options: Option[]; value: string | null; onChange: (id: string) => void }) {
  const name = useId();
  return (
    <div className="ui-segmented" role="radiogroup" aria-label={label}>
      {options.map(({ id, label: text, icon }) => (
        <span key={id}>
          <input type="radio" name={name} value={id} checked={value === id} aria-label={text} data-tip={text} onChange={() => onChange(id)} />
          <Icon name={icon} />
        </span>
      ))}
    </div>
  );
}
