// CluPdraft (social media for Swiss clubs, updraft.setqnh.ch): pure helpers for the club list. Tested in tests/clubs.test.mjs.
// Clubs sign up themselves since 29.12.2026 and wait with active = false until Christoph unlocks them here.

export const APP_URL = "https://updraft.setqnh.ch";

// active = false means waiting for the first unlock, unless set-active blocked the club (profile.blocked, chat 67, 29.12.2026)
export const isBlocked = (t) => t.active === false && t.profile?.blocked === true;
export const isWaiting = (t) => t.active === false && !isBlocked(t);
export const isActive = (t) => t.active !== false;

// waiting clubs newest first, active and blocked ones by name
export function split(rows) {
  const list = rows ?? [];
  const byName = (a, b) => String(a.name ?? "").localeCompare(String(b.name ?? ""), "de");
  const waiting = list.filter(isWaiting).sort((a, b) => String(b.created_at ?? "").localeCompare(String(a.created_at ?? "")));
  return { waiting, active: list.filter(isActive).sort(byName), blocked: list.filter(isBlocked).sort(byName) };
}

export const waitingCount = (rows) => (rows ?? []).filter(isWaiting).length;

// e-mails of one club from the answer of op «clubs»: unknown people come back as «?»
export const emailsOf = (emails, id) => (emails?.[id] ?? []).filter((e) => e && e !== "?");

// a text field of the profile, trimmed and cut (the club writes it, so never trust its length)
export function profileText(t, key, max = 300) {
  const v = t?.profile?.[key];
  if (v == null) return "";
  const s = String(v).trim().replace(/\s+/g, " ");
  return s.length > max ? `${s.slice(0, max - 1).trimEnd()}…` : s;
}

// Instagram: connected with a name, connected without one, or not yet
export const instagramLine = (t) => (t.ig_user_id ? (t.ig_username ? `@${t.ig_username}` : "Instagram verbunden") : "Instagram fehlt");

// the list after set-active, with that one row changed
export const withActive = (rows, id, active) => (rows ?? []).map((t) => (t.id === id ? { ...t, active, profile: { ...(t.profile ?? {}), blocked: !active } } : t));

// one line on the card of the Projekte page
export function cardLine(rows) {
  if (!rows) return "";
  const { waiting, active, blocked } = split(rows);
  const parts = [`${active.length} ${active.length === 1 ? "Verein aktiv" : "Vereine aktiv"}`];
  if (blocked.length) parts.push(`${blocked.length} gesperrt`);
  if (waiting.length) parts.unshift(`${waiting.length} ${waiting.length === 1 ? "wartet" : "warten"} auf Freischaltung`);
  return parts.join(" · ");
}

// ---- faults and AI costs (29.12.2026, Christoph: «ja, beides bauen») ----------------------------------

const H = 36e5, D = 864e5;
const ms = (iso) => (iso ? Date.parse(iso) : NaN);

// the server counts the monthly AI budget from the first of the month in UTC (checkBudget in kmu/proposals.ts)
export const monthStart = (now = new Date()) => new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1)).toISOString();

// AI cost per club since `from` (rows of kmu_usage: tenant_id, cost_usd, at)
export function spentBy(usage, from) {
  const out = {};
  for (const u of usage ?? []) if (!from || String(u.at) >= from) out[u.tenant_id] = (out[u.tenant_id] ?? 0) + (Number(u.cost_usd) || 0);
  return out;
}

// { spent, budget, share } of one club; share 0 without a budget
export function budgetOf(t, spent) {
  const s = spent?.[t.id] ?? 0, b = Number(t.monthly_budget_usd) || 0;
  return { spent: s, budget: b, share: b > 0 ? s / b : 0 };
}

export const BUDGET_WARN = 0.8;     // shown on the page
export const BUDGET_URGENT = 0.9;   // also on «Für dich»: at 100 % the club cannot use the AI any more
export const FAILED_DAYS = 14;      // a failed post stays on the page this long
export const FAILED_URGENT_H = 48;  // and on «Für dich» this long
export const LATE_H = 3;            // approved but still not out this long after its time
export const TOKEN_DAYS = 20;       // same as the server's refresh-tokens check
export const TOKEN_URGENT_DAYS = 7;

// What does not work for a club, newest first: failed posts, approved posts that did not go out,
// an Instagram access that runs out, an AI budget nearly used up. Only active clubs count.
export function faults(rows, posts, spent, now = Date.now()) {
  const byId = new Map((rows ?? []).filter(isActive).map((t) => [t.id, t]));
  const out = [];
  for (const p of posts ?? []) {
    const t = byId.get(p.tenant_id);
    if (!t) continue;
    if (p.status === "failed") {
      const at = ms(p.updated_at);
      if (!(now - at <= FAILED_DAYS * D)) continue;
      out.push({ key: `failed:${p.id}`, tenant: t, kind: "failed", at, urgent: now - at <= FAILED_URGENT_H * H,
        title: `Beitrag von «${t.name}» nicht gepostet`, sub: p.last_error ? String(p.last_error).slice(0, 160) : "Instagram hat ihn abgelehnt." });
    } else if ((p.status === "approved" || p.status === "publishing") && now - ms(p.scheduled_at) > LATE_H * H) {
      out.push({ key: `late:${p.id}`, tenant: t, kind: "late", at: ms(p.scheduled_at), urgent: true,
        title: `Beitrag von «${t.name}» hängt`, sub: `freigegeben, aber noch nicht draussen${p.last_error ? `: ${String(p.last_error).slice(0, 120)}` : ""}` });
    }
  }
  for (const t of byId.values()) {
    const end = ms(t.token_expires_at);
    if (t.ig_user_id && end - now < TOKEN_DAYS * D) {
      const days = Math.max(0, Math.floor((end - now) / D));
      out.push({ key: `token:${t.id}`, tenant: t, kind: "token", at: end, urgent: end - now < TOKEN_URGENT_DAYS * D,
        title: end <= now ? `Instagram von «${t.name}» ist abgelaufen` : `Instagram von «${t.name}» läuft in ${days} ${days === 1 ? "Tag" : "Tagen"} ab`, sub: "Der Verein muss Instagram in der App neu verbinden." });
    }
    const b = budgetOf(t, spent);
    if (b.budget > 0 && b.share >= BUDGET_WARN) {
      out.push({ key: `budget:${t.id}`, tenant: t, kind: "budget", at: now, urgent: b.share >= BUDGET_URGENT,
        title: `«${t.name}» hat ${Math.round(b.share * 100)} % des KI-Budgets verbraucht`,
        sub: `${b.spent.toFixed(2)} von ${b.budget.toFixed(2)} USD in diesem Monat${b.share >= 1 ? ", die KI schreibt bis Monatsende nichts mehr" : ""}` });
    }
  }
  return out.sort((a, b) => (b.at || 0) - (a.at || 0));
}

// all clubs together this month: { usd, clubs (with cost), budget (sum of active clubs' budgets) }
export function monthTotal(rows, spent) {
  const active = (rows ?? []).filter(isActive);
  return {
    usd: Object.values(spent ?? {}).reduce((s, v) => s + v, 0),
    clubs: Object.values(spent ?? {}).filter((v) => v > 0).length,
    budget: active.reduce((s, t) => s + (Number(t.monthly_budget_usd) || 0), 0),
  };
}

// the Instagram account a club typed into its profile (profile.instagram, for the tester invite in the Meta app):
// «@name», «name» or an instagram.com link → «name»; anything else → "" (the club writes it, so it is checked here)
export function igHandle(t) {
  const raw = String(t?.profile?.instagram ?? "").trim();
  const m = raw.match(/^(?:https?:\/\/)?(?:www\.)?instagram\.com\/([^/?#\s]+)\/?(?:[?#].*)?$/i) ?? raw.match(/^@?([^\s/]+)$/);
  const h = m?.[1] ?? "";
  return /^[A-Za-z0-9._]{1,30}$/.test(h) ? h : "";
}
