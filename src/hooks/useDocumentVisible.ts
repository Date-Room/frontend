import { useEffect, useState } from "react";

function visibleNow(): boolean {
  return typeof document === "undefined" || document.visibilityState === "visible";
}

/** `document.visibilityState === "visible"`, kept current on `visibilitychange`. */
export function useDocumentVisible(): boolean {
  const [visible, setVisible] = useState(visibleNow);
  useEffect(() => {
    const onChange = () => setVisible(visibleNow());
    onChange();
    document.addEventListener("visibilitychange", onChange);
    return () => document.removeEventListener("visibilitychange", onChange);
  }, []);
  return visible;
}
