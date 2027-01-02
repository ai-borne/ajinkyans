type Props = { label: string; on: boolean; disabled: boolean; onChange: (on: boolean) => void; describedBy?: string };

/** One setting that is on or off: its words and its switch, the whole row to tap. */
export function SwitchRow({ label, on, disabled, onChange, describedBy }: Props) {
  return (
    <label className="flex min-h-touch w-full cursor-pointer items-center justify-between gap-grid-2 text-base text-text has-[:disabled]:cursor-default">
      {label}
      <input
        type="checkbox"
        role="switch"
        checked={on}
        disabled={disabled}
        aria-describedby={describedBy}
        onChange={(event) => onChange(event.target.checked)}
        className="peer sr-only"
      />
      <span
        aria-hidden="true"
        className="flex h-7 w-12 shrink-0 items-center rounded-full border border-border bg-surface-raised p-0.5 before:size-5 before:rounded-full before:bg-text-muted before:transition-transform motion-reduce:before:transition-none peer-checked:border-action peer-checked:bg-action peer-checked:before:translate-x-5 peer-checked:before:bg-on-action peer-focus-visible:ring-2 peer-focus-visible:ring-focus peer-focus-visible:ring-offset-2 peer-focus-visible:ring-offset-surface"
      />
    </label>
  );
}
