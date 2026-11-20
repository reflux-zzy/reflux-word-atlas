import { useEffect, type RefObject } from "react";

export const REVEAL_KEYS = "· / `";

export function useRevealShortcut(
  scope: RefObject<HTMLElement | null>,
  toggle: () => void,
  typingInput?: RefObject<HTMLInputElement | null>,
) {
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.repeat || event.isComposing || event.ctrlKey || event.metaKey || event.altKey) return;
      if (event.code !== "Backquote" && event.key !== "`" && event.key !== "·") return;
      const region = scope.current;
      if (!region) return;

      const modal = Array.from(document.querySelectorAll('[role="dialog"][aria-modal="true"]')).at(-1);
      if (modal && !modal.contains(region)) return;
      if (event.target instanceof HTMLElement && event.target !== typingInput?.current &&
          event.target.closest('input, textarea, select, [contenteditable]:not([contenteditable="false"])')) return;

      event.preventDefault();
      toggle();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [scope, toggle, typingInput]);
}