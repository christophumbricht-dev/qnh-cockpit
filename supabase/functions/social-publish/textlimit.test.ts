// Deno tests for the Instagram text limit before publishing: npm run test:functions
import { assertEquals, assertThrows } from "jsr:@std/assert@1";
import { checkText, FinalError, germanError } from "./publish.ts";
import { GraphError } from "./graph.ts";

Deno.test("checkText: 2'200 code points and 30 hashtags in caption and first comment", () => {
  const emoji = "✈️".repeat(1100);   // 2'200 code points (2 each), more UTF-16 units: still fine
  checkText({ caption: emoji, first_comment: "" });
  assertThrows(() => checkText({ caption: "a".repeat(2201), first_comment: "" }), FinalError, "2201 Zeichen");
  assertThrows(() => checkText({ caption: "ok", first_comment: "b".repeat(2259) }), FinalError, "Erster Kommentar");
  assertThrows(() => checkText({ caption: Array.from({ length: 31 }, (_, i) => `#t${i}`).join(" "), first_comment: "" }), FinalError, "31 Hashtags");
});

Deno.test("2207010 is reported as text too long", () => {
  const err = new GraphError("The caption is too long", 400, 36004, 2207010);
  assertEquals(germanError(err).startsWith("Text zu lang für Instagram"), true);
});
