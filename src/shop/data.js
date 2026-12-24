// Orders of the shop «damals heute» in QNH Core (table shop_orders, admins only, migration 20261224100000_shop_orders.sql).
import { DEMO, client } from "../api.js";
import { QNH } from "../apps.js";
import * as demo from "./demo.js";

const sb = () => client(QNH);
const must = (r) => { if (r.error) throw Object.assign(new Error(r.error.message), { code: r.error.code }); return r.data; };
const FIELDS = ["status", "note", "print_file", "customer", "seen_at"];
const pick = (o) => Object.fromEntries(FIELDS.filter((k) => k in o).map((k) => [k, o[k]]));

export async function loadOrders() {
  if (DEMO) return demo.orders();
  return must(await sb().from("shop_orders").select("*").order("created_at", { ascending: false }).limit(500));
}

// a new order from a pasted mail; the same order number twice is refused by the database (23505)
export async function addOrder({ id, spec, customer, note = "" }) {
  if (DEMO) return demo.addOrder({ id, spec, customer, note });
  return must(await sb().from("shop_orders").insert({ id, spec, customer, note }).select().single());
}

export async function updateOrder(id, patch) {
  if (DEMO) return demo.updateOrder(id, pick(patch));
  return must(await sb().from("shop_orders").update(pick(patch)).eq("id", id).select().single());
}

export async function deleteOrder(id) {
  if (DEMO) return demo.deleteOrder(id);
  must(await sb().from("shop_orders").delete().eq("id", id));
}
