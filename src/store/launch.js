// Downloads (App Store, from store-status) and registered pilots (Downwind, admin-pilots) side by side.
// Pure helpers, tested in tests/store-launch.test.mjs.

// One row per day, newest first: downloads (Apple's day, null = report not there yet) and new pilots (Swiss day).
export function launchRows(downloads, pilots, n = 14) {
  const map = new Map();
  const row = (day) => map.get(day) ?? map.set(day, { day, downloads: undefined, pilots: undefined }).get(day);
  for (const d of downloads?.days ?? []) row(d.day).downloads = d.downloads;
  for (const d of pilots?.days ?? []) row(d.day).pilots = d.new;
  return [...map.values()].sort((a, b) => b.day.localeCompare(a.day)).slice(0, n);
}

// The newest day whose report is there: { day, downloads } or null.
export function lastDownloadDay(downloads) {
  const days = (downloads?.days ?? []).filter((d) => d.downloads != null);
  return days.length ? days[days.length - 1] : null;
}

// What the downloads part of the card says when there are no numbers (null when there are).
export function downloadsState(storeValue, bundleId) {
  if (!storeValue) return { tone: "muted", text: "Fragt Apple …" };
  const app = storeValue.apps?.[bundleId];
  if (!storeValue.configured?.asc) return { tone: "setup", text: "App Store Connect noch nicht verbunden." };
  if (!storeValue.configured?.sales) return { tone: "setup", text: "Noch nicht verbunden: Es fehlt die Vendor-Nummer." };
  if (app?.downloads_error) return { tone: "error", text: app.downloads_error };
  // Apple refused every report as «no report yet» (sales.ts): a short German note instead of Apple's English
  if (app?.downloads?.note) return { tone: app.downloads.note.tone === "error" ? "error" : "muted", text: String(app.downloads.note.text) };
  if (!app?.downloads) return { tone: "error", text: (app?.errors ?? [])[0] ?? "Keine Download-Zahlen erhalten." };
  return null;
}
