// «Kanal-Analyse»: all public posts of one other Instagram business/creator account via Business Discovery
// (Facebook token of «Bei anderen», our account leesidelab as the asking user). Read only: nothing is stored,
// nothing is downloaded, no comment texts (the API gives only the count for other accounts).
// Christoph 19.12.2026: «ja, gut, umsetzen» (nur lesen, nichts speichern).
import { FB_HOST, graph, GraphError, scrubToken, type FetchFn } from "./graph.ts";

export type AnalyseStore = {
  outreachSettings(): Promise<{ ig_user_id: string | null } | null>;
  outreachToken(): Promise<string | null>;
};
export type AnalyseDeps = { store: AnalyseStore; fetch: FetchFn; deadline: number };

export type AnalysedMedia = {
  id: string; caption: string; timestamp: string; permalink: string;
  media_type: string; media_product_type: string; like_count: number | null; comments_count: number | null;
};
export type AnalyseResult = {
  username: string; name: string; followers_count: number | null; media_count: number | null;
  media: AnalysedMedia[]; complete: boolean;
};

export const HANDLE = /^[a-z0-9._]{1,30}$/;
export const PAGE = 50;
const FIELDS = "id,caption,timestamp,permalink,media_type,media_product_type,like_count,comments_count";
const BASIC_FIELDS = "id,caption,timestamp,permalink,media_type,like_count,comments_count";

const str = (v: unknown) => (typeof v === "string" ? v : "");
const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : null);

export function toMedia(m: Record<string, unknown>): AnalysedMedia | null {
  const id = str(m.id);
  if (!id) return null;
  return {
    id, caption: str(m.caption), timestamp: str(m.timestamp), permalink: str(m.permalink),
    media_type: str(m.media_type), media_product_type: str(m.media_product_type),
    like_count: num(m.like_count), comments_count: num(m.comments_count),
  };
}

export async function analyseAccount(deps: AnalyseDeps, handle: string, maxMedia = 1000): Promise<AnalyseResult> {
  const h = handle.trim().replace(/^@/, "").toLowerCase();
  if (!HANDLE.test(h)) throw new Error("Ungültiger Instagram-Name (nur a-z, 0-9, Punkt, Unterstrich).");
  const s = await deps.store.outreachSettings();
  const token = await deps.store.outreachToken();
  if (!token || !s?.ig_user_id) throw new Error("«Bei anderen» ist nicht eingerichtet (Facebook-Token oder Instagram-Konto fehlt, docs/social-outreach.md).");
  const g = graph(deps.fetch, FB_HOST, token);
  let fields = FIELDS;
  const ask = async (after: string) => {
    const media = `media.limit(${PAGE})${after ? `.after(${after})` : ""}{${fields}}`;
    return await g.get(s.ig_user_id!, { fields: `business_discovery.username(${h}){username,name,followers_count,media_count,${media}}` });
  };
  const out: AnalyseResult = { username: h, name: "", followers_count: null, media_count: null, media: [], complete: false };
  let after = "";
  for (let page = 0; page < Math.ceil(maxMedia / PAGE); page++) {
    if (Date.now() > deps.deadline) return out;
    let r;
    try {
      r = await ask(after);
    } catch (err) {
      // older API setups do not know media_product_type: retry once without it
      if (fields === FIELDS && err instanceof GraphError && err.code === 100 && !/permission/i.test(err.message)) {
        fields = BASIC_FIELDS;
        r = await ask(after);
      } else throw new Error(scrubToken(err instanceof Error ? err.message : String(err)));
    }
    const bd = r.business_discovery ?? {};
    if (page === 0) {
      out.username = str(bd.username) || h;
      out.name = str(bd.name);
      out.followers_count = num(bd.followers_count);
      out.media_count = num(bd.media_count);
    }
    const list = ((bd.media?.data ?? []) as Record<string, unknown>[]).map(toMedia).filter((m): m is AnalysedMedia => m !== null);
    out.media.push(...list);
    after = str(bd.media?.paging?.cursors?.after);
    if (!list.length || !after || list.length < PAGE) { out.complete = true; return out; }
  }
  return out;
}

// «Konkurrenz» on Instagram (Reel-Labor, 19.12.2026): the latest posts of the watched Instagram accounts into the same
// tables as YouTube. Likes and comments per post and day; views stay null (not available for other accounts).
export type IgCompetitor = { id: string; handle: string; active: boolean; platform?: string };
export type IgCompetitorStore = AnalyseStore & {
  competitors(): Promise<IgCompetitor[]>;
  saveCompetitor(id: string, patch: Record<string, unknown>): Promise<void>;
  saveCompetitorVideos(videos: Record<string, unknown>[], days: Record<string, unknown>[]): Promise<void>;
};
export const IG_PER_ACCOUNT = 100;
const zurichDay = (d: Date) => new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Zurich" }).format(d);

export function igVideoRow(m: AnalysedMedia, competitorId: string) {
  const first = m.caption.split("\n")[0].trim();
  return {
    video_id: m.id, competitor_id: competitorId, title: first.slice(0, 300), description: m.caption.slice(0, 5000),
    published_at: m.timestamp ? new Date(m.timestamp).toISOString() : null, duration_s: null,
    is_short: m.media_product_type === "REELS" || m.media_type === "VIDEO", thumbnail_url: null, tags: [],
    permalink: /^https:\/\/www\.instagram\.com\//.test(m.permalink) ? m.permalink.slice(0, 300) : null,
  };
}

export async function collectIgCompetitors(deps: { store: IgCompetitorStore; fetch: FetchFn; now: () => Date; deadline: number }, only?: string) {
  const list = (await deps.store.competitors()).filter((c) => c.platform === "instagram" && c.active && (!only || c.id === only));
  const out: Array<{ handle: string; status: "ok" | "failed"; videos?: number; error?: string }> = [];
  const now = deps.now(), day = zurichDay(now);
  for (const c of list) {
    try {
      const r = await analyseAccount({ store: deps.store, fetch: deps.fetch, deadline: deps.deadline }, c.handle, IG_PER_ACCOUNT);
      const videos = r.media.map((m) => igVideoRow(m, c.id));
      const days = r.media.map((m) => ({ video_id: m.id, day, views: null, likes: m.like_count, comments: m.comments_count }));
      await deps.store.saveCompetitorVideos(videos, days);
      await deps.store.saveCompetitor(c.id, { title: (r.name || r.username).slice(0, 200), subscribers: r.followers_count, videos: r.media_count, last_checked_at: now.toISOString(), last_error: null });
      out.push({ handle: c.handle, status: "ok", videos: videos.length });
    } catch (err) {
      const error = (err instanceof Error ? err.message : String(err)).slice(0, 500);
      await deps.store.saveCompetitor(c.id, { last_checked_at: now.toISOString(), last_error: error }).catch(() => {});
      out.push({ handle: c.handle, status: "failed", error });
    }
  }
  return out;
}
