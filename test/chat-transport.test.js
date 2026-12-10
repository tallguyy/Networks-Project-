import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { once } from "node:events";
import { createChatTransport } from "../client/chat-transport.js";
import { decodeFrame, encodeFrame } from "../client/chat-codec.js";
import { createConversations } from "../client/chat-state.js";
import { createChatServer } from "../server/server.js";

class TestSocket extends EventTarget {
  constructor() {
    super();
    this.readyState = 1;
    this.sent = [];
  }
  open() { this.dispatchEvent(new Event("open")); }
  send(frame) {
    this.sent.push(frame);
    try { this.request = JSON.parse(frame); } catch { this.request = frame; }
  }
  receive(event, protocol = "json") {
    this.dispatchEvent(new MessageEvent("message", { data: encodeFrame(event, protocol) }));
  }
  close() { this.readyState = 3; }
}

async function startServer(t, options = {}) {
  const directory = options.dataFile ? null : await mkdtemp(join(tmpdir(), "yassin-transport-"));
  const dataFile = options.dataFile || join(directory, "messages.json");
  const app = await createChatServer({ dataFile, ...options });
  app.server.listen(options.port ?? 0, "127.0.0.1");
  await once(app.server, "listening");
  const port = app.server.address().port;
  t.after(async () => {
    await app.close();
    if (directory) await rm(directory, { recursive: true, force: true });
  });
  return { ...app, port, dataFile, socketUrl: `ws://127.0.0.1:${port}` };
}

function createLiveClient(t, app, username, transportOptions = {}) {
  const chats = createConversations(username);
  const connectionStates = [];
  const sentFrames = [];
  const serverErrors = [];
  const sockets = [];
  let users = [];
  let groups = [];
  let blackholed = false;
  const networkTarget = new EventTarget();

  function wrapSocket(realWs) {
    const proxy = new EventTarget();
    sockets.push({ proxy, realWs });
    Object.defineProperty(proxy, "readyState", { get: () => realWs.readyState });

    realWs.addEventListener("open", () => { if (!blackholed) proxy.dispatchEvent(new Event("open")); });
    realWs.addEventListener("message", event => {
      if (blackholed) return;
      const raw = String(event.data);
      try {
        const parsed = decodeFrame(raw, raw.startsWith("C2:") ? "compact" : "json");
        if (parsed.type === "error") serverErrors.push(parsed);
      } catch {}
      proxy.dispatchEvent(new MessageEvent("message", { data: event.data }));
    });
    realWs.addEventListener("error", () => { if (!blackholed) proxy.dispatchEvent(new Event("error")); });
    realWs.addEventListener("close", () => { if (!blackholed) proxy.dispatchEvent(new Event("close")); });

    proxy.send = data => {
      sentFrames.push(String(data));
      if (blackholed) return;
      realWs.send(data);
    };
    proxy.close = () => { try { realWs.close(); } catch {} };
    return proxy;
  }

  const hooks = {
    receiveNetworkMessage(message) {
      const envelope = { ...message, recipient: message.recipient ?? username };
      return chats.add(envelope);
    },
    receiveNetworkHistory(batch) { for (const m of batch) hooks.receiveNetworkMessage(m); },
    setConnectionState(state) { connectionStates.push(Boolean(state)); },
    updateUsers(roster) { users = roster; },
    updateGroups(names) { groups = names; },
    updateMetrics() {}
  };

  const transport = createChatTransport({
    createSocket: url => wrapSocket(new WebSocket(url)),
    getUrl: () => app.socketUrl,
    hooks,
    networkTarget,
    heartbeatIntervalMs: transportOptions.heartbeatIntervalMs ?? 150,
    heartbeatTimeoutMs: transportOptions.heartbeatTimeoutMs ?? 450,
    reconnectBaseDelayMs: transportOptions.reconnectBaseDelayMs ?? 50,
    reconnectMaxDelayMs: transportOptions.reconnectMaxDelayMs ?? 150,
    handshakeTimeoutMs: transportOptions.handshakeTimeoutMs ?? 3000,
    requestTimeoutMs: transportOptions.requestTimeoutMs ?? 3000
  });
  t.after(() => transport.disconnect());

  return {
    transport,
    chats,
    hooks,
    networkTarget,
    sockets,
    sentFrames,
    serverErrors,
    connectionStates,
    get users() { return users; },
    get groups() { return groups; },
    setBlackhole(value) { blackholed = value; },
    async waitFor(predicate, label = "condition", timeoutMs = 4000) {
      const deadline = Date.now() + timeoutMs;
      while (Date.now() < deadline) {
        if (predicate()) return;
        await new Promise(resolve => setTimeout(resolve, 15));
      }
      throw new Error(`Timed out waiting for ${label}`);
    }
  };
}

const makeMessage = (id, sender, recipient, text) => ({
  type: "message",
  id,
  sender,
  recipient,
  text,
  timestamp: new Date().toISOString()
});

test("account registration sends an explicit request with receiptAcks and reconnects with login", async t => {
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
  assert.deepEqual(sockets[0].request, {
    type: "register",
    username: "Adam",
    protocol: "json",
    password: " pass word ",
    receiptAcks: true
  });
  sockets[0].receive({ type: "welcome", username: "Adam", deliveryMode: "receipt" });
  assert.equal(await connecting, true);
  sockets[0].dispatchEvent(new Event("close"));
  for (let i = 0; i < 100 && sockets.length < 2; i++) await new Promise(resolve => setTimeout(resolve, 5));
  assert.equal(sockets.length, 2);
  sockets[1].open();
  assert.equal(sockets[1].request.type, "login");
  assert.equal(sockets[1].request.receiptAcks, true);
  sockets[1].receive({ type: "welcome", username: "Adam", deliveryMode: "receipt" });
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

test("receipt mode acknowledges incoming messages and replays in the active codec without duplicating bubbles", async t => {
  const sockets = [];
  const chats = createConversations("Yassin");
  const transport = createChatTransport({
    createSocket: () => { const socket = new TestSocket(); sockets.push(socket); return socket; },
    getUrl: () => "ws://localhost:3000",
    hooks: {
      receiveNetworkMessage: message => chats.add({ ...message, recipient: message.recipient ?? "Yassin" }),
      setConnectionState() {},
      updateUsers() {},
      updateGroups() {},
      updateMetrics() {}
    },
    heartbeatIntervalMs: 0
  });
  t.after(() => transport.disconnect());

  const connecting = transport.connect("Yassin", "compact", { action: "login", password: "password-123" });
  sockets[0].open();
  sockets[0].receive({ type: "welcome", username: "Yassin", deliveryMode: "receipt" }, "compact");
  await connecting;

  const incoming = makeMessage("msg-1", "Adham", "Yassin", "Hello");
  const ownSentReplay = makeMessage("msg-own", "Yassin", "Adham", "My own sent message");
  sockets[0].receive(incoming, "compact");
  sockets[0].receive(incoming, "compact"); // Replay already displayed
  sockets[0].receive(ownSentReplay, "compact"); // Own outgoing history replay

  assert.equal(chats.messages("Adham").length, 2, "Replay must not add a second bubble");
  const receipts = sockets[0].sent.slice(1).map(frame => decodeFrame(frame, "compact"));
  assert.deepEqual(receipts, [
    { type: "receipt", id: "msg-1" },
    { type: "receipt", id: "msg-1" }
  ]);
});

test("socket delivery mode does not emit client receipts", async t => {
  const sockets = [];
  const chats = createConversations("Yassin");
  const transport = createChatTransport({
    createSocket: () => { const socket = new TestSocket(); sockets.push(socket); return socket; },
    getUrl: () => "ws://localhost:3000",
    hooks: {
      receiveNetworkMessage: message => chats.add({ ...message, recipient: message.recipient ?? "Yassin" }),
      setConnectionState() {},
      updateUsers() {},
      updateGroups() {},
      updateMetrics() {}
    },
    heartbeatIntervalMs: 0
  });
  t.after(() => transport.disconnect());

  const connecting = transport.connect("Yassin", "json", { action: "login", password: "password-123" });
  sockets[0].open();
  sockets[0].receive({ type: "welcome", username: "Yassin", deliveryMode: "socket" });
  await connecting;

  sockets[0].receive(makeMessage("msg-socket", "Adham", "Yassin", "Legacy socket mode"));
  assert.equal(chats.messages("Adham").length, 1);
  assert.equal(sockets[0].sent.length, 1, "Only the initial login frame should have been sent");
});

test("live server: recipient receipts persist in JSON/compact and re-ack replays without errors or duplicates", async t => {
  const app = await startServer(t);
  const adham = createLiveClient(t, app, "Adham");
  const yassin = createLiveClient(t, app, "Yassin");

  await adham.transport.connect("Adham", "json", { action: "register", password: "password-123" });
  await yassin.transport.connect("Yassin", "compact", { action: "register", password: "password-123" });

  // Exchange messages both directions so login history replay contains both incoming and outgoing messages
  await adham.transport.send(makeMessage("r-in-1", "Adham", "Yassin", "Incoming to Yassin"));
  await yassin.waitFor(() => yassin.chats.messages("Adham").length === 1, "yassin received r-in-1");
  await yassin.waitFor(() => app.metrics().acknowledgedMessages >= 1, "r-in-1 acknowledged");

  const ownMsg = makeMessage("r-out-1", "Yassin", "Adham", "Outgoing from Yassin");
  await yassin.transport.send(ownMsg);
  yassin.hooks.receiveNetworkMessage(ownMsg);
  await adham.waitFor(() => adham.chats.messages("Yassin").length === 1, "adham received r-out-1");
  await adham.waitFor(() => app.metrics().acknowledgedMessages >= 2, "r-out-1 acknowledged by Adham");

  // Force drop and auto-reconnect on Yassin: server replays r-in-1 and r-out-1
  const acksBeforeReconnect = app.metrics().acknowledgedMessages;
  yassin.sockets.at(-1).realWs.close();
  await yassin.waitFor(() => yassin.connectionStates.at(-1) === true, "yassin reconnected");
  await yassin.waitFor(
    () => app.metrics().acknowledgedMessages >= acksBeforeReconnect + 1,
    "replayed r-in-1 re-acknowledged on reconnect"
  );
  await new Promise(resolve => setTimeout(resolve, 100));

  assert.equal(yassin.chats.messages("Adham").length, 2, "Replayed history must not duplicate bubbles");
  assert.deepEqual(yassin.serverErrors, [], "Own outgoing history replay must not trigger server receipt errors");
});

test("live server: airplane-mode drop and restore without refresh delivers numbered direct/group messages once with receipts", async t => {
  const app = await startServer(t, { idleTimeoutMs: 600, metricsIntervalMs: 50 });
  const adham = createLiveClient(t, app, "Adham", { heartbeatIntervalMs: 120, heartbeatTimeoutMs: 360 });
  const yassin = createLiveClient(t, app, "Yassin", { heartbeatIntervalMs: 120, heartbeatTimeoutMs: 360 });
  const mohab = createLiveClient(t, app, "Mohab", { heartbeatIntervalMs: 120, heartbeatTimeoutMs: 360 });

  await adham.transport.connect("Adham", "json", { action: "register", password: "password-123" });
  await yassin.transport.connect("Yassin", "compact", { action: "register", password: "password-123" });
  await mohab.transport.connect("Mohab", "json", { action: "register", password: "password-123" });

  await adham.transport.send({ type: "group.create", name: "Squad", members: ["Yassin", "Mohab"] });
  await yassin.waitFor(() => yassin.groups.includes("Squad"), "yassin sees group Squad");

  await adham.transport.send(makeMessage("dm-0", "Adham", "Yassin", "DM #0"));
  await adham.transport.send(makeMessage("grp-0", "Adham", "group:Squad", "GRP #0"));
  await yassin.waitFor(
    () => yassin.chats.messages("Adham").length === 1 && yassin.chats.messages("group:Squad").length === 1,
    "baseline messages received"
  );

  // Simulated airplane mode (blackhole + offline event, no page refresh)
  const staleWs = yassin.sockets.at(-1).realWs;
  yassin.setBlackhole(true);
  yassin.networkTarget.dispatchEvent(new Event("offline"));
  await yassin.waitFor(() => yassin.connectionStates.at(-1) === false, "yassin disconnected");

  // Send numbered direct and group messages both before and after stale-socket timeout
  await adham.transport.send(makeMessage("dm-1", "Adham", "Yassin", "DM #1 pre-timeout"));
  await adham.transport.send(makeMessage("grp-1", "Adham", "group:Squad", "GRP #1 pre-timeout"));
  await adham.waitFor(() => !adham.users.find(u => u.username === "Yassin")?.online, "server drops stale Yassin");

  await adham.transport.send(makeMessage("dm-2", "Adham", "Yassin", "DM #2 offline"));
  await adham.transport.send(makeMessage("dm-3", "Adham", "Yassin", "DM #3 offline"));
  await adham.transport.send(makeMessage("grp-2", "Adham", "group:Squad", "GRP #2 offline"));
  await adham.transport.send(makeMessage("grp-3", "Adham", "group:Squad", "GRP #3 offline"));

  // Restore Wi-Fi without refreshing
  try { staleWs.close(); } catch {}
  yassin.setBlackhole(false);
  yassin.networkTarget.dispatchEvent(new Event("online"));

  await yassin.waitFor(() => yassin.connectionStates.at(-1) === true, "yassin auto-reconnected");
  await yassin.waitFor(
    () => yassin.chats.messages("Adham").length === 4 && yassin.chats.messages("group:Squad").length === 4,
    "all numbered messages delivered"
  );
  // Wait for receipts of all 8 replayed incoming messages to persist
  await yassin.waitFor(() => app.metrics().acknowledgedMessages >= 10, "all recovered messages receipt-acknowledged");
  await new Promise(resolve => setTimeout(resolve, 100));

  assert.deepEqual(yassin.chats.messages("Adham").map(m => m.id), ["dm-0", "dm-1", "dm-2", "dm-3"]);
  assert.deepEqual(yassin.chats.messages("group:Squad").map(m => m.id), ["grp-0", "grp-1", "grp-2", "grp-3"]);
  assert.deepEqual(yassin.serverErrors, []);
});

test("live server: account flow covers registration, wrong-password rejection, second-device history, and login reconnect", async t => {
  const app = await startServer(t);
  const adham = createLiveClient(t, app, "Adham");
  const yassin1 = createLiveClient(t, app, "Yassin", { reconnectBaseDelayMs: 40, reconnectMaxDelayMs: 80 });
  const mohab = createLiveClient(t, app, "Mohab");
  const outsider = createLiveClient(t, app, "Adam");

  await adham.transport.connect("Adham", "json", { action: "register", password: "password-123" });
  await yassin1.transport.connect("Yassin", "compact", { action: "register", password: "yassin-secret-99" });
  await mohab.transport.connect("Mohab", "json", { action: "register", password: "password-123" });
  await outsider.transport.connect("Adam", "json", { action: "register", password: "password-123" });

  // Wrong password rejected in both JSON and Compact without reconnect
  for (const codec of ["json", "compact"]) {
    const bad = createLiveClient(t, app, "Yassin");
    await assert.rejects(
      bad.transport.connect("Yassin", codec, { action: "login", password: "wrong-password" }),
      /Invalid username or password/i
    );
    assert.equal(bad.sockets.length, 1);
  }

  // Plaintext non-loopback LAN account URL rejected client-side
  const lanTransport = createChatTransport({
    createSocket: () => { throw new Error("Must not open plaintext LAN socket"); },
    getUrl: () => "ws://192.168.1.50:3000",
    heartbeatIntervalMs: 0
  });
  await assert.rejects(
    lanTransport.connect("Yassin", "json", { action: "login", password: "yassin-secret-99" }),
    /HTTPS/i
  );

  // Build authorized direct + group history and unrelated outsider traffic
  await adham.transport.send(makeMessage("acc-dm-in", "Adham", "Yassin", "Hi Yassin"));
  await yassin1.waitFor(() => yassin1.chats.messages("Adham").length === 1, "yassin1 dm in");
  const dmOut = makeMessage("acc-dm-out", "Yassin", "Adham", "Reply from Yassin");
  await yassin1.transport.send(dmOut);
  yassin1.hooks.receiveNetworkMessage(dmOut);
  await adham.transport.send({ type: "group.create", name: "Lab503", members: ["Yassin", "Mohab"] });
  await yassin1.waitFor(() => yassin1.groups.includes("Lab503"), "yassin1 group");
  await mohab.transport.send(makeMessage("acc-grp-in", "Mohab", "group:Lab503", "Group msg"));
  await yassin1.waitFor(() => yassin1.chats.messages("group:Lab503").length === 1, "yassin1 grp in");
  await outsider.transport.send(makeMessage("acc-outsider", "Adam", "Mohab", "Private outsider"));
  await mohab.waitFor(() => mohab.chats.messages("Adam").length === 1, "mohab outsider");

  // Second device logs in and receives full authorized history with zero outsider leakage
  const yassin2 = createLiveClient(t, app, "Yassin");
  await yassin2.transport.connect("Yassin", "compact", { action: "login", password: "yassin-secret-99" });
  await yassin2.waitFor(
    () => yassin2.chats.messages("Adham").length === 2 && yassin2.chats.messages("group:Lab503").length === 1,
    "second device history restored"
  );
  assert.deepEqual(yassin2.chats.messages("Adham").map(m => m.id), ["acc-dm-in", "acc-dm-out"]);
  assert.deepEqual(yassin2.chats.messages("group:Lab503").map(m => m.id), ["acc-grp-in"]);
  assert.deepEqual(yassin2.chats.messages("Adam"), []);
  assert.deepEqual(yassin2.serverErrors, []);

  // Automatic reconnect after initial register uses login across a server restart
  const samePort = app.port;
  const sameDataFile = app.dataFile;
  const sentBeforeRestart = yassin1.sentFrames.length;
  await app.close();
  await yassin1.waitFor(() => yassin1.connectionStates.at(-1) === false, "yassin1 saw restart");

  const restarted = await startServer(t, { port: samePort, dataFile: sameDataFile });
  await yassin1.waitFor(() => yassin1.connectionStates.at(-1) === true, "yassin1 reconnected after restart", 5000);
  const reconnectHandshake = JSON.parse(yassin1.sentFrames[sentBeforeRestart]);
  assert.equal(reconnectHandshake.type, "login");
  assert.equal(reconnectHandshake.receiptAcks, true);
  assert.equal(yassin1.chats.messages("Adham").length, 2, "No duplicate bubbles after restart reconnect");
  assert.equal(yassin1.chats.messages("group:Lab503").length, 1);
  assert.equal(restarted.metrics().activeConnections >= 1, true);
  assert.deepEqual(yassin1.serverErrors, []);
});
