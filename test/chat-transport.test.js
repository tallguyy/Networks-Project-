import test from "node:test";
import assert from "node:assert/strict";
import { createChatTransport } from "../client/chat-transport.js";

class TestSocket extends EventTarget {
  open() { this.dispatchEvent(new Event("open")); }
  send(frame) { this.request = JSON.parse(frame); }
  receive(event) { this.dispatchEvent(new MessageEvent("message", { data: JSON.stringify(event) })); }
  close() {}
}

test("account registration sends an explicit request and reconnects with login", async t => {
  const sockets = [];
  const transport = createChatTransport({
    createSocket: () => { const socket = new TestSocket(); sockets.push(socket); return socket; },
    getUrl: () => "ws://localhost:3000",
    heartbeatIntervalMs: 0,
    reconnectBaseDelayMs: 1
  });
  t.after(() => transport.disconnect());
  const connecting = transport.connect("Adam", "json", { action: "register", password: " pass word " });
  sockets[0].open();
  assert.deepEqual(sockets[0].request, { type: "register", username: "Adam", protocol: "json", password: " pass word " });
  sockets[0].receive({ type: "welcome", username: "Adam" });
  assert.equal(await connecting, true);
  sockets[0].dispatchEvent(new Event("close"));
  for (let i = 0; i < 100 && sockets.length < 2; i++) await new Promise(resolve => setTimeout(resolve, 5));
  assert.equal(sockets.length, 2);
  sockets[1].open();
  assert.equal(sockets[1].request.type, "login");
  sockets[1].receive({ type: "welcome", username: "Adam" });
});

test("a rejected login does not fall back to a username-only connection", async t => {
  const sockets = [];
  const transport = createChatTransport({
    createSocket: () => { const socket = new TestSocket(); sockets.push(socket); return socket; },
    getUrl: () => "ws://localhost:3000",
    heartbeatIntervalMs: 0
  });
  t.after(() => transport.disconnect());
  const connecting = transport.connect("Adam", "json", { action: "login", password: "wrong" });
  sockets[0].open();
  assert.equal(sockets[0].request.type, "login");
  sockets[0].receive({ type: "error", message: "Invalid credentials." });
  await assert.rejects(connecting, /Invalid credentials/);
  assert.equal(sockets.length, 1);
});
