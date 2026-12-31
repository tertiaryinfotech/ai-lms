import { useEffect, useState } from "react";
import { onApiBusy } from "./api";
import { Spinner } from "./Spinner";

// One spinner for the whole admin: it shows only when a request has taken longer than a quarter of a second,
// so quick answers never flash it. Any screen that is still waiting on the server shows it.
const SHOW_AFTER_MS = 250;

export function ApiBusy() {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    let timer: number | undefined;
    const unsubscribe = onApiBusy((busy) => {
      window.clearTimeout(timer);
      if (busy) timer = window.setTimeout(() => setVisible(true), SHOW_AFTER_MS);
      else setVisible(false);
    });
    return () => {
      window.clearTimeout(timer);
      unsubscribe();
    };
  }, []);

  if (!visible) return null;
  return (
    <div className="api-busy">
      <Spinner inline label="Loading…" />
    </div>
  );
}
