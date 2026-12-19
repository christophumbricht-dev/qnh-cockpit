// quietReload (egress 19.12.2026): one reload per burst of realtime changes, none while the page is hidden
import { test } from "node:test";
import assert from "node:assert/strict";

const listeners = {};
globalThis.document = { hidden: false, addEventListener: (ev, fn) => { listeners[ev] = fn; } };
const { quietReload, FOCUS_RELOAD_MS } = await import("../src/refresh.js");
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

test("a burst of changes reloads once", async () => {
  let n = 0;
  const change = quietReload(() => n++, 20);
  change(); change(); change();
  await wait(50);
  assert.equal(n, 1);
  change();
  await wait(50);
  assert.equal(n, 2);
});

test("hidden page: nothing until it is shown, then exactly once", async () => {
  let n = 0;
  const change = quietReload(() => n++, 10);
  document.hidden = true;
  change(); await wait(30); change(); await wait(30);
  assert.equal(n, 0);
  document.hidden = false;
  listeners.visibilitychange();
  assert.equal(n, 1);
  listeners.visibilitychange();
  assert.equal(n, 1);
});

test("focus reload waits 15 minutes", () => assert.equal(FOCUS_RELOAD_MS, 900000));
