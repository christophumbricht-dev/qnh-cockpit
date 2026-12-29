// CluPdraft clubs in QNH Core: table kmu_tenants (admins read all, is_qnh_admin()), e-mails and unlocking only
// through the Edge Function `kmu` (ops «clubs» and «set-active»); the cockpit never writes the table itself.
import { DEMO, client } from "../api.js";
import { QNH } from "../apps.js";
import * as demo from "./demo.js";
import { FAILED_DAYS, monthStart } from "./logic.js";

const sb = () => client(QNH);
const POST_COLS = "id, tenant_id, status, format, scheduled_at, last_error, updated_at";
const COLS = "id, name, profile, active, ig_user_id, ig_username, token_expires_at, monthly_budget_usd, created_at";

async function kmu(body) {
  const { data, error } = await sb().functions.invoke("kmu", { body });
  if (error) {
    let msg = error.message;
    try { msg = (await error.context?.json?.())?.error ?? msg; } catch { /* keep the message */ }
    throw new Error(msg);
  }
  if (data?.error) throw new Error(data.error);
  return data;
}

export async function loadClubs() {
  if (DEMO) return demo.clubs();
  const since = new Date(Date.now() - FAILED_DAYS * 864e5).toISOString();
  const [rows, mail, failed, open, usage] = await Promise.all([
    sb().from("kmu_tenants").select(COLS).order("created_at", { ascending: false }).limit(500),
    kmu({ op: "clubs" }).catch((e) => ({ failed: e.message })),
    // faults: failed posts of the last 14 days, approved posts whose time is past (logic.js decides how late is late)
    sb().from("kmu_posts").select(POST_COLS).eq("status", "failed").gte("updated_at", since).limit(200),
    sb().from("kmu_posts").select(POST_COLS).in("status", ["approved", "publishing"]).lt("scheduled_at", new Date().toISOString()).limit(200),
    // AI costs of this month (the server counts the budget from the first in UTC)
    sb().from("kmu_usage").select("tenant_id, cost_usd, at").gte("at", monthStart()).limit(10000),
  ]);
  if (rows.error) throw Object.assign(new Error(rows.error.message), { code: rows.error.code });
  const extraError = [failed, open, usage].find((r) => r.error)?.error?.message ?? null;
  return { rows: rows.data, emails: mail.emails ?? {}, emailError: mail.failed ?? null,
    posts: [...(failed.data ?? []), ...(open.data ?? [])], usage: usage.data ?? [], extraError };
}

export async function setActive(id, active) {
  if (DEMO) return demo.setActive(id, active);
  return kmu({ op: "set-active", tenant_id: id, active });
}
