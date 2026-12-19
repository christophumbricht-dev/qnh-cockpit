import { assertEquals, assertRejects } from "jsr:@std/assert@1";
import { analyseAccount, PAGE } from "./ig-analyse.ts";

const store = { outreachSettings: async () => ({ ig_user_id: "IG1" }), outreachToken: async () => "EAAtoken" };
const media = (id: string) => ({ id, caption: `c${id}`, timestamp: "2026-12-10T10:00:00+0000", permalink: `https://www.instagram.com/p/${id}/`, media_type: "VIDEO", media_product_type: "REELS", like_count: 5, comments_count: 1 });

Deno.test("analyseAccount pages through all media and reads only", async () => {
  const urls: URL[] = [];
  const fetch = async (input: string | URL, init?: RequestInit) => {
    const url = new URL(String(input));
    urls.push(url);
    assertEquals(init?.method, "GET");
    const f = url.searchParams.get("fields")!;
    const page2 = f.includes(".after(CUR1)");
    const bd = page2
      ? { username: "piloteautrement", media: { data: [media("x")], paging: { cursors: { after: "CUR2" } } } }
      : { username: "piloteautrement", name: "Pilote", followers_count: 100000, media_count: 3, media: { data: Array.from({ length: PAGE }, (_, i) => media(String(i + 1))), paging: { cursors: { after: "CUR1" }, next: "https://x" } } };
    return new Response(JSON.stringify({ business_discovery: bd }), { status: 200 });
  };
  const r = await analyseAccount({ store, fetch, deadline: Date.now() + 10_000 }, "@PiloteAutrement");
  assertEquals(r.media.length, PAGE + 1);
  assertEquals(r.followers_count, 100000);
  assertEquals(r.complete, true);
  assertEquals(urls.length, 2);
  assertEquals(urls[0].searchParams.get("fields")!.startsWith("business_discovery.username(piloteautrement)"), true);
});

Deno.test("analyseAccount refuses odd names", async () => {
  await assertRejects(() => analyseAccount({ store, fetch: async () => new Response("{}"), deadline: Date.now() + 1000 }, "a){x"), Error, "Ungültig");
});
