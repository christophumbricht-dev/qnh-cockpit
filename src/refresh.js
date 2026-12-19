// Egress (19.12.2026: Supabase free plan at 95 % of its 5 GB egress, 83 % of it PostgREST; one studio load is about
// 4 MB, one social load about 1.5 MB). A realtime change reloads at most once per wait, and never while the page is
// hidden (another tab, the phone locked, the app in the background): then exactly once when it is shown again.
const pending = new Set();
if (typeof document !== "undefined") {
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) return;
    for (const fn of [...pending]) { pending.delete(fn); fn(); }
  });
}

// → a function to call on every change; fn runs once, `wait` ms after the first change of a burst
export function quietReload(fn, wait = 2000) {
  let timer = null;
  const run = () => {
    timer = null;
    if (typeof document !== "undefined" && document.hidden) { pending.add(fn); return; }
    fn();
  };
  return () => { if (!timer) timer = setTimeout(run, wait); };
}

// window focus: reload everything only after this long away (realtime keeps the data current meanwhile)
export const FOCUS_RELOAD_MS = 15 * 60_000;
