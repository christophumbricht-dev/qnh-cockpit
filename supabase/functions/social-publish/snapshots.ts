// Instagram numbers per post over time (op "snapshots", cron every 15 min; Christoph 10.12.2026: «zu folgenden
// zeiten nach dem posten eines reel einen snapshot speichern: 0h, 1h, 2h, 3h, 6h, 12h, 24h, 48h und dann einfach
// täglich»). Each run looks at the latest posts of every Instagram account and saves the one slot that is due now.
// A slot missed (function down) is skipped, never faked: the row keeps the real age in minutes.
import { graph, IG_HOST, type FetchFn } from "./graph.ts";
import { MEDIA_METRICS, parseInsights, tolerant, type StatsAccount } from "./stats.ts";

export const SNAPSHOT_HOURS = [0, 1, 2, 3, 6, 12, 24, 48];
export const SNAPSHOT_DAYS = 30; // after 48 h one snapshot a day (72 h, 96 h, …) up to 30 days
export const SNAPSHOT_MEDIA = 12; // latest posts per account looked at in each run

export type SnapshotRow = {
  media_id: string; slot_h: number; account_id: string; kind: string; posted_at: string; taken_at: string; age_min: number;
  permalink: string | null; caption: string; metrics: Record<string, number>;
};
export type SnapshotStore = {
  accounts(): Promise<StatsAccount[]>;
  token(accountId: string): Promise<string>;
  snapshotSlots(mediaIds: string[]): Promise<Map<string, Set<number>>>;
  saveSnapshots(rows: SnapshotRow[]): Promise<void>;
};
export type SnapshotDeps = { store: SnapshotStore; fetch: FetchFn; now: () => Date };

// the slot to save for a post of this age, or null (not yet, already saved, or too old)
export function dueSlot(ageMin: number, taken: Set<number>): number | null {
  const h = ageMin / 60;
  if (h < 0 || h >= SNAPSHOT_DAYS * 24 + 24) return null;
  let slot = -1;
  for (const s of SNAPSHOT_HOURS) if (h >= s) slot = s;
  if (h >= 72) slot = Math.floor(h / 24) * 24;
  return slot < 0 || taken.has(slot) ? null : slot;
}

export type SnapshotResult = { account: string; status: "ok" | "failed"; saved?: number; error?: string };

export async function collectSnapshots(deps: SnapshotDeps): Promise<SnapshotResult[]> {
  const now = deps.now();
  const out: SnapshotResult[] = [];
  for (const acc of await deps.store.accounts()) {
    if (!acc.active || acc.platform !== "instagram") continue;
    try {
      const g = graph(deps.fetch, IG_HOST, await deps.store.token(acc.id));
      const fields = "id,caption,media_type,media_product_type,timestamp,permalink,like_count,comments_count";
      const list = ((await g.get(`${acc.remote_id}/media`, { fields, limit: SNAPSHOT_MEDIA })).data ?? []) as Array<Record<string, string | number>>;
      const fresh = list.filter((m) => m.timestamp && now.getTime() - Date.parse(String(m.timestamp)) < (SNAPSHOT_DAYS + 1) * 864e5);
      const taken = fresh.length ? await deps.store.snapshotSlots(fresh.map((m) => String(m.id))) : new Map<string, Set<number>>();
      const rows: SnapshotRow[] = [];
      for (const m of fresh) {
        const ageMin = Math.floor((now.getTime() - Date.parse(String(m.timestamp))) / 60000);
        const slot = dueSlot(ageMin, taken.get(String(m.id)) ?? new Set());
        if (slot == null) continue;
        const kind = String(m.media_product_type ?? "FEED");
        const metrics: Record<string, number> = {};
        if (typeof m.like_count === "number") metrics.likes = m.like_count;
        if (typeof m.comments_count === "number") metrics.comments = m.comments_count;
        Object.assign(metrics, await tolerant(async (ms) => parseInsights(await g.get(`${m.id}/insights`, { metric: ms.join(",") })), MEDIA_METRICS[kind] ?? MEDIA_METRICS.FEED));
        rows.push({
          media_id: String(m.id), slot_h: slot, account_id: acc.id, kind: m.media_type === "CAROUSEL_ALBUM" && kind === "FEED" ? "CAROUSEL" : kind,
          posted_at: String(m.timestamp), taken_at: now.toISOString(), age_min: ageMin,
          permalink: (m.permalink as string) ?? null, caption: String(m.caption ?? "").slice(0, 300), metrics,
        });
      }
      await deps.store.saveSnapshots(rows);
      out.push({ account: acc.handle, status: "ok", saved: rows.length });
    } catch (err) {
      out.push({ account: acc.handle, status: "failed", error: err instanceof Error ? err.message : String(err) });
    }
  }
  return out;
}
