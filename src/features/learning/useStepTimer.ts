import { useEffect, useRef } from "react";

export function useStepTimer(initial = 0) {
  const t = useRef({ start: performance.now(), total: initial, paused: document.hidden });
  useEffect(() => {
    const change = () => {
      const clock = t.current;
      if (!clock.paused) clock.total += (performance.now() - clock.start) / 1000;
      clock.start = performance.now();
      clock.paused = document.hidden || !document.hasFocus();
    };
    document.addEventListener("visibilitychange", change);
    window.addEventListener("blur", change);
    window.addEventListener("focus", change);
    return () => {
      document.removeEventListener("visibilitychange", change);
      window.removeEventListener("blur", change);
      window.removeEventListener("focus", change);
    };
  }, []);
  return () => t.current.total + (t.current.paused ? 0 : (performance.now() - t.current.start) / 1000);
}
