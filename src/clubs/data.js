// CluPdraft clubs in QNH Core: table kmu_tenants (admins read all, is_qnh_admin()), e-mails and unlocking only
// through the Edge Function `kmu` (ops «clubs» and «set-active»); the cockpit never writes the table itself.
import { DEMO, client } from "../api.js";
import { QNH } from "../apps.js";
import * as demo from "./demo.js";

const sb = () => client(QNH);
const COLS = "id, name, profile, active, ig_user_id, ig_username, created_at";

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
  const [rows, mail] = await Promise.all([
    sb().from("kmu_tenants").select(COLS).order("created_at", { ascending: false }).limit(500),
    kmu({ op: "clubs" }).catch((e) => ({ failed: e.message })),
  ]);
  if (rows.error) throw Object.assign(new Error(rows.error.message), { code: rows.error.code });
  return { rows: rows.data, emails: mail.emails ?? {}, emailError: mail.failed ?? null };
}

export async function setActive(id, active) {
  if (DEMO) return demo.setActive(id, active);
  return kmu({ op: "set-active", tenant_id: id, active });
}
