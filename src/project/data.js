// Status of a project from QNH Core (table leitstand, row «projekt-<id>», uploaded by scripts/project-status.mjs).
import { DEMO, client } from "../api.js";
import { QNH } from "../apps.js";
import { demoStatus } from "./demo.js";

// null = nothing uploaded yet
export async function loadStatus(id) {
  if (DEMO) return demoStatus(id);
  const r = await client(QNH).from("leitstand").select("data, updated_at").eq("machine", `projekt-${id}`).maybeSingle();
  if (r.error) throw r.error;
  return r.data;
}
