// Pure helpers for scripts/social.mjs (unit-tested in tests/social-import.test.mjs).
import { createHash } from "node:crypto";

// Width/height from a JPEG's SOF marker (no image library needed).
export function jpegSize(buf) {
  if (buf[0] !== 0xff || buf[1] !== 0xd8) return null;
  let i = 2;
  while (i + 9 < buf.length) {
    if (buf[i] !== 0xff) { i++; continue; }
    const marker = buf[i + 1];
    if (marker === 0xd8 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) { i += 2; continue; }
    const len = buf.readUInt16BE(i + 2);
    // SOF0..SOF15 except DHT (C4), JPG (C8), DAC (CC)
    if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) {
      return { height: buf.readUInt16BE(i + 5), width: buf.readUInt16BE(i + 7) };
    }
    i += 2 + len;
  }
  return null;
}

// Fingerprint of a package: post.json + all files it references, so a re-rendered image counts as a change.
export function packageHash(files) {
  const h = createHash("sha256");
  for (const [name, bytes] of [...files].sort(([a], [b]) => a.localeCompare(b))) h.update(name).update("\0").update(bytes).update("\0");
  return h.digest("hex").slice(0, 16);
}

export const EDITABLE = new Set(["draft", "failed"]);

// What to do with each package folder.
//   pkgs:    [{ folder, hash, account_id, caption, suggested_time }]
//   markers: { folder: { id, hash, updated_at } }   (pakete/.imported.json; updated_at = row after our write)
//   posts:   [{ id, status, account_id, caption, source, updated_at }]  (current rows in QNH Core)
export function plan(pkgs, markers, posts, now = new Date()) {
  const byId = new Map(posts.map((p) => [p.id, p]));
  const claimed = new Set(Object.values(markers).map((m) => m.id));
  return pkgs.map((pkg) => {
    const m = markers[pkg.folder];
    if (m) {
      const post = byId.get(m.id);
      if (!post) return { ...pkg, action: "deleted", note: "im Cockpit gelöscht – wird nicht neu angelegt" };
      if (m.hash === pkg.hash) return { ...pkg, action: "same", post };
      if (!EDITABLE.has(post.status)) return { ...pkg, action: "locked", post, note: "geändert, aber schon freigegeben/veröffentlicht – im Cockpit anpassen" };
      // Christoph edited the draft in the cockpit since the last import: his version wins
      if (m.updated_at && post.updated_at !== m.updated_at) return { ...pkg, action: "conflict", post, note: "Paket geändert, aber du hast den Entwurf im Cockpit bearbeitet – nicht überschrieben" };
      return { ...pkg, action: "update", post };
    }
    // imported by hand in the cockpit before this tool existed: same account + same text
    const twin = posts.find((p) => !claimed.has(p.id) && p.source === "package" && p.account_id === pkg.account_id && p.caption === pkg.caption);
    if (twin) return { ...pkg, action: "link", post: twin };
    if (pkg.suggested_time && new Date(pkg.suggested_time) < now) return { ...pkg, action: "past", note: "Zeitpunkt vorbei – nur mit Ordnername importieren" };
    return { ...pkg, action: "new" };
  });
}

// Platzhalter (26.10.2026): a planned post without its video yet holds its day in the cockpit calendar as a draft
// «PLATZHALTER · …» without media (it cannot be approved). When the real package of the same account and the same
// Swiss day is imported, the placeholder is cancelled.
import { PLACEHOLDER, isPlaceholder } from "../src/social/validate.js";
export { PLACEHOLDER, isPlaceholder };
const swissDay = (iso) => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Zurich" }).format(new Date(iso));
// the placeholder a newly imported post replaces: same account, same Swiss day, still a draft, and only the slot of
// the post itself (6.12.2026: with two reels a day, 13:00 and 18:00, an import cancelled both placeholders). The
// placeholder at the same time wins; otherwise the nearest one within 3 h, never one of another slot of the day.
export const PLACEHOLDER_SLOT_MS = 3 * 3600e3;
export const replacedPlaceholders = (posts, saved) => {
  if (!saved.scheduled_at) return [];
  const at = new Date(saved.scheduled_at).getTime();
  const near = posts.filter((p) => isPlaceholder(p) && p.status === "draft" && p.id !== saved.id && p.account_id === saved.account_id
    && p.scheduled_at && swissDay(p.scheduled_at) === swissDay(saved.scheduled_at) && Math.abs(new Date(p.scheduled_at).getTime() - at) <= PLACEHOLDER_SLOT_MS)
    .sort((a, b) => Math.abs(new Date(a.scheduled_at).getTime() - at) - Math.abs(new Date(b.scheduled_at).getTime() - at));
  return near.slice(0, 1);
};

// Hook tests (14.12.2026): one entry of social_posts.hook_variants from a package video and its upload
//   v: { label, hook_seconds, type, width?, height? }  prepared: prepareVideo() result  still: Storage path or null
export const hookVariant = (v, path, prepared = {}, still = null) => ({
  label: v.label, path, type: v.type || "video/mp4", hook_seconds: v.hook_seconds,
  width: v.width ?? prepared.width ?? null, height: v.height ?? prepared.height ?? null, duration: prepared.seconds ?? null,
  ...(still ? { still } : {}),
});

// every Storage file a draft names (media, their stills, cover, hook videos and their stills): removed after a re-import
export const oldFiles = (post) => [
  ...(post.media ?? []).flatMap((m) => [m.path, ...(m.still ? [m.still] : [])]),
  ...(post.cover_path ? [post.cover_path] : []),
  ...(post.hook_variants ?? []).flatMap((h) => [h.path, ...(h.still ? [h.still] : [])]),
].filter(Boolean);
