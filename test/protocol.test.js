import test from "node:test";
import assert from "node:assert/strict";
import { decodeFrame, encodeFrame, validateEnvelope } from "../server/protocol.js";

test("JSON protocol round-trips a private message envelope", () => {
  const message = { protocol: "json", type: "message", id: "m-1", sender: "adam", recipient: "yassin", text: "hello\nworld", timestamp: "2026-12-05T10:00:00.000Z" };
  assert.deepEqual(decodeFrame(encodeFrame(message, "json"), "json"), message);
});

test("compact protocol preserves delimiter characters in text", () => {
  const message = { protocol: "compact", type: "message", id: "m-2", sender: "adam", recipient: "group:team", text: "a|b\n✓", timestamp: "2026-12-05T10:00:00.000Z" };
  assert.deepEqual(decodeFrame(encodeFrame(message, "compact"), "compact"), message);
});

test("compact uses URL-encoded fields and preserves arrays and numeric metrics", () => {
  assert.equal(encodeFrame({ type: "group.create", name: "Study & chat", members: ["Adam", "Adham"] }, "compact"),
    "C2:s.type=group.create&s.name=Study+%26+chat&a.members=Adam&a.members=Adham");
  assert.deepEqual(decodeFrame("C2:s.type=metrics&n.activeConnections=2", "compact"), { type: "metrics", activeConnections: 2 });
});

test("message validation requires ID, sender, recipient, and text", () => {
  assert.equal(validateEnvelope({ type: "message", id: "m-3", sender: "adam", recipient: "yassin", text: "hi", timestamp: "2026-12-05T10:00:00.000Z" }), null);
  assert.match(validateEnvelope({ type: "message", sender: "adam", text: "hi" }), /id/i);
});
