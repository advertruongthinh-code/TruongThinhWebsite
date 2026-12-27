import { useId, useState, type ComponentProps, type FormEvent } from "react";
import { Help } from "./Tooltip.tsx";

export type FieldProps = {
  label: string;
  /** data-field: how a problem finds its input. */
  name?: string;
  value: string;
  error?: string;
  /** Read the error out as soon as it shows: for an answer to a button, not for checks that run while typing. */
  alert?: boolean;
  /** Behind an icon beside the label. */
  help?: string;
  type?: "text" | "date" | "email";
  /** More than one line: a textarea of this height. */
  rows?: number;
  /** A choice: value and text of each option. */
  options?: [value: string, text: string][];
  onInput: (value: string) => void;
} & Pick<ComponentProps<"input">, "autoComplete" | "required" | "spellCheck">;

// One value with its label and, when something is wrong, the line that says so (cms-ui-system R8). The caller holds the value and has to
// pass back what onInput gave it: any other value moves the caret.
export function Field({ label, name, value, error, alert, help, type = "text", rows, options, onInput, ...attributes }: FieldProps) {
  const id = useId();
  // A value from elsewhere (undo, another tab) gets a new input: the browser's own Ctrl+Z would mix it with what was typed before.
  const [shown, setShown] = useState({ value, turn: 0 });
  if (value !== shown.value) setShown({ value, turn: shown.turn + 1 });
  const control = {
    ...attributes, id, value,
    "aria-invalid": error ? true : undefined,
    "aria-describedby": error && `${id}-error`,
    onInput: (event: FormEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => {
      const typed = event.currentTarget.value;
      setShown((now) => ({ ...now, value: typed }));
      onInput(typed);
    },
  };
  return (
    <div className={error ? "field field--error" : "field"} data-field={name}>
      <label htmlFor={id}>{label}</label>
      {help && <Help about={label}>{help}</Help>}
      {options ? <select key={shown.turn} {...control}>{options.map(([option, text]) => <option key={option} value={option}>{text}</option>)}</select>
        : rows ? <textarea key={shown.turn} {...control} rows={rows} />
          : <input key={shown.turn} {...control} type={type} />}
      {error && <small id={`${id}-error`} className="field__error" role={alert ? "alert" : undefined}>{error}</small>}
    </div>
  );
}
