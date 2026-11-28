import { useSyncExternalStore } from "react";

/** Subscribes to a CSS media query (e.g. "(min-width: 1024px)"). Re-renders only when the result flips. */
export function useMedia(query, serverValue = false) {
  return useSyncExternalStore(
    (cb) => {
      const mq = window.matchMedia(query);
      mq.addEventListener?.("change", cb);
      return () => mq.removeEventListener?.("change", cb);
    },
    () => window.matchMedia(query).matches,
    () => serverValue
  );
}
