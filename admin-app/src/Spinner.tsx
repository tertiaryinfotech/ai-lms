// Loading spinner: one shared look for every screen that waits on data. Announced to screen readers as a status.
export function Spinner({ label = "Loading…", inline = false }: { label?: string; inline?: boolean }) {
  return (
    <span className={inline ? "spinner-inline" : "spinner-block"} role="status" aria-live="polite">
      <span className="spinner" aria-hidden="true" />
      <span className="muted">{label}</span>
    </span>
  );
}
