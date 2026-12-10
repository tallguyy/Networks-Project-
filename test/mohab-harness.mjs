import assert from "node:assert/strict";
import { once } from "node:events";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createChatServer } from "../server/server.js";
import { encodeFrame, decodeFrame } from "../client/chat-codec.js";

export { encodeFrame, decodeFrame };

export async function runScenario(run) {
  const dir = await mkdtemp(join(tmpdir(), "csen503-mohab-"));
  let app;
  try {
    app = await createChatServer({ dataFile: join(dir, "messages.json") });
    app.server.listen(0, "127.0.0.1");
    await once(app.server, "listening");
    const url = `ws://127.0.0.1:${app.server.address().port}`;
    async function connect(username, protocol, action = "register") {
      const socket = new WebSocket(url);
      const inbox = [];
      const watchers = new Set();
      socket.addEventListener("message", event => {
        const entry = { event: decodeFrame(String(event.data), protocol), at: performance.now() };
        const waiter = [...watchers].find(item => item.match(entry.event));
        if (waiter) waiter.resolve(entry);
        else inbox.push(entry);
      });
      function next(type, filter = () => true) {
        const match = event => event.type === type && filter(event);
        const index = inbox.findIndex(entry => match(entry.event));
        if (index >= 0) return Promise.resolve(inbox.splice(index, 1)[0]);
        return new Promise((resolve, reject) => {
          const waiter = { match, resolve: entry => {
            clearTimeout(timer);
            watchers.delete(waiter);
            resolve(entry);
          }};
          const timer = setTimeout(() => {
            watchers.delete(waiter);
            reject(new Error(`${username} timed out waiting for ${type}`));
          }, 5000);
          watchers.add(waiter);
        });
      }
      const send = event => socket.send(encodeFrame(event, protocol));
      await once(socket, "open", { signal: AbortSignal.timeout(5000) });
      socket.send(JSON.stringify({ type: action, username, protocol, password: "local-test-credential-503", receiptAcks: true }));
      assert.equal((await next("welcome")).event.deliveryMode, "receipt");
      await next("history.complete");
      return { socket, next, send, inbox };
    }
    return await run({ connect, metrics: app.metrics });
  } finally {
    try { await app?.close(); } finally { await rm(dir, { recursive: true, force: true }); }
  }
}

export async function sendReceipt(peer, id) {
  peer.send({ type: "receipt", id });
  peer.send({ type: "ping", id: `barrier-${id}` });
  await peer.next("pong", event => event.id === `barrier-${id}`);
}
