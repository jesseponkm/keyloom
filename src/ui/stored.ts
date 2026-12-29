import { signal } from "@preact/signals";

/** A string signal that is remembered between visits. */
export function stored(key: string, initial: string) {
  let start = initial;
  try {
    start = localStorage.getItem(key) ?? initial;
  } catch {
    // Storage blocked: fall back to the default.
  }
  const s = signal(start);
  s.subscribe((v) => {
    try {
      localStorage.setItem(key, v);
    } catch {
      // Same.
    }
  });
  return s;
}
