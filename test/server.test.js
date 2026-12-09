import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm, readFile } from "node:fs/promises";
import { tmpdir, networkInterfaces } from "node:os";
import { join } from "node:path";
import { once } from "node:events";
import { createChatServer } from "../server/server.js";
import { encodeFrame, decodeFrame } from "../server/protocol.js";

async function setup(t, options = {}) {
  const directory = await mkdtemp(join(tmpdir(), "adham-server-"));
  const app = await createChatServer({ dataFile: join(directory, "messages.json"), ...options });
  app.server.listen(0, options.listenHost || "127.0.0.1"); await once(app.server, "listening");
  const port = app.server.address().port;
  t.after(async () => { await app.close(); await rm(directory, { recursive: true, force: true }); });
  return { ...app, dataFile: options.dataFile || join(directory, "messages.json"), url: `http://127.0.0.1:${port}`, socketUrl: `ws://127.0.0.1:${port}` };
}
async function connect(t, app, username, protocol = "json", receipts = false, action = "register", password = "test-password-123") {
  const ws = new WebSocket(app.socketUrl), events = [], waiters = [];
  ws.addEventListener("message", event => {
    const value = decodeFrame(String(event.data), protocol);
    const index = waiters.findIndex(entry => entry.matches(value));
    if (index >= 0) { const [entry] = waiters.splice(index, 1); clearTimeout(entry.timer); entry.resolve(value); }
    else events.push(value);
  });
  const next = (type, predicate = () => true) => {
    const matches = value => value.type === type && predicate(value);
    const index = events.findIndex(matches);
    if (index >= 0) return Promise.resolve(events.splice(index, 1)[0]);
    return new Promise((resolve, reject) => {
      const entry = { matches, resolve, timer: null };
      entry.timer = setTimeout(() => { waiters.splice(waiters.indexOf(entry), 1); reject(new Error(`Timed out waiting for ${type}`)); }, 3000);
      waiters.push(entry);
    });
  };
  t.after(() => { for (const waiter of waiters) clearTimeout(waiter.timer); ws.close(); });
  await once(ws, "open");
  ws.send(JSON.stringify({ type: action, username, password, protocol, receiptAcks: receipts }));
  return { ws, next, events, send: event => ws.send(encodeFrame(event, protocol)) };
}
const message = (id, recipient, text = "hello") => ({ type: "message", id, recipient, text });

test("four clients route JSON/compact messages, bind sender identity and protect groups", async t => {
  const app = await setup(t);
  const peers = [];
  for (const [name, codec] of [["Adham", "json"], ["Yassin", "compact"], ["Adam", "json"], ["Mohab", "compact"]]) {
    const peer = await connect(t, app, name, codec); await peer.next("welcome"); peers.push(peer);
  }
  const [a, y, adam, m] = peers;
  await a.next("presence", e => e.online.length === 4);
  assert.equal(app.metrics().activeConnections, 4);
  a.send({ ...message("direct", "Yassin", "hello عربي\nworld"), sender: "Mohab", deliveredTo: ["Yassin"] });
  await a.next("ack");
  const received = await y.next("message");
  assert.equal(received.sender, "Adham"); assert.equal(received.text, "hello عربي\nworld"); assert.equal(received.deliveredTo, undefined);
  a.send({ type: "group.create", name: "team", members: ["Yassin", "Adam"] }); await a.next("group.created");
  a.send(message("group", "group:team")); await a.next("ack", e => e.id === "group");
  await y.next("message", e => e.id === "group"); await adam.next("message", e => e.id === "group");
  m.send(message("intruder", "group:team")); assert.match((await m.next("error")).message, /unavailable/);
  y.send(message("direct", "Adam", "collision")); assert.match((await y.next("error")).message, /ID already used/);
  a.send(message("concurrent-a", "Yassin")); m.send(message("concurrent-m", "Yassin"));
  await Promise.all([a.next("ack", e => e.id === "concurrent-a"), m.next("ack", e => e.id === "concurrent-m")]);
  const concurrent = await Promise.all([y.next("message", e => e.id === "concurrent-a"), y.next("message", e => e.id === "concurrent-m")]);
  assert.equal(concurrent.length, 2);
  a.ws.send("{broken"); assert.match((await a.next("error")).message, /Malformed/);
  a.send({ type: "ping", id: "still-alive" }); assert.equal((await a.next("pong")).id, "still-alive");
  const gone = once(y.ws, "close"); y.ws.close(); await gone;
  await a.next("presence", e => e.online.length === 3);
});

test("receipt-capable recipient gets replay until receipt, retries remain idempotent", async t => {
  const app = await setup(t);
  const a = await connect(t, app, "Adham"); await a.next("welcome");
  let y = await connect(t, app, "Yassin", "compact", true); assert.equal((await y.next("welcome")).deliveryMode, "receipt");
  a.send(message("retry", "Yassin")); await a.next("ack"); await y.next("message");
  const gone = once(y.ws, "close"); y.ws.close(); await gone;
  await a.next("presence", e => !e.online.includes("Yassin"));
  y = await connect(t, app, "Yassin", "compact", true, "login"); await y.next("welcome"); await y.next("message", e => e.id === "retry");
  y.send({ type: "receipt", id: "retry" }); y.send({ type: "ping", id: "barrier" }); await y.next("pong");
  assert.equal(app.metrics().acknowledgedMessages, 1);
  a.send(message("retry", "Yassin")); await a.next("ack", e => e.id === "retry");
  y.send({ type: "ping" }); await y.next("pong"); assert.equal(y.events.filter(e => e.type === "message").length, 0);
});

test("duplicate registration, unauthenticated events and idle connections are rejected", async t => {
  const app = await setup(t, { idleTimeoutMs: 300, metricsIntervalMs: 30 });
  const anonymous = new WebSocket(app.socketUrl);
  await once(anonymous, "open");
  const rejection = once(anonymous, "message"); anonymous.send(JSON.stringify(message("anonymous", "Adham")));
  assert.match(JSON.parse((await rejection)[0].data).message, /log in first/); anonymous.close();
  const a = await connect(t, app, "Adham"); await a.next("welcome");
  const duplicate = await connect(t, app, "Adham"); assert.match((await duplicate.next("error")).message, /already exists/);
  const closed = once(a.ws, "close"); await closed;
  const replacement = await connect(t, app, "Adham", "json", false, "login"); await replacement.next("welcome");
  assert.equal(app.metrics().activeConnections, 1);
});

test("HTTP serves the client and health, rejects malformed URLs and private paths", async t => {
  const app = await setup(t);
  assert.equal((await fetch(app.url + "/?demo=1")).status, 200);
  assert.equal((await fetch(app.url + "/health")).status, 200);
  assert.equal((await fetch(app.url + "/%ZZ")).status, 400);
  assert.equal((await fetch(app.url + "/..%2fserver%2fserver.js")).status, 404);
  assert.equal((await fetch(app.url + "/", { method: "POST" })).status, 405);
});

test("register/login persists salted hashes and never welcomes wrong passwords or username-only clients", async t => {
  const app = await setup(t);
  const registered = await connect(t, app, "Adham"); await registered.next("welcome");
  const other = await connect(t, app, "Adam"); await other.next("welcome");
  const saved = await readFile(app.dataFile + '.accounts.json', 'utf8');
  assert.equal(saved.includes('test-password-123'), false);
  const accounts = JSON.parse(saved);
  assert.notEqual(accounts.Adham.salt, accounts.Adam.salt);
  assert.notEqual(accounts.Adham.hash, accounts.Adam.hash);
  assert.equal(accounts.Adham.algorithm, 'scrypt');
  const wrong = await connect(t, app, "Adham", "json", false, "login", "wrong-password");
  assert.match((await wrong.next("error")).message, /Invalid username or password/);
  const missing = await connect(t, app, "Nobody", "json", false, "login");
  assert.match((await missing.next("error")).message, /Invalid username or password/);
  const guest = await connect(t, app, "Adham", "json", false, "hello");
  assert.match((await guest.next("error")).message, /password/);
  assert.equal(wrong.events.some(event => event.type === 'welcome'), false);
  assert.equal(guest.events.some(event => event.type === 'welcome'), false);
  assert.equal(app.metrics().activeConnections, 2);
});

test('plaintext LAN account requests are rejected server-side', async t => {
  const ip = Object.values(networkInterfaces()).flat().find(address => address.family === 'IPv4' && !address.internal)?.address;
  if (!ip) return t.skip('No LAN IPv4 adapter available');
  const app = await setup(t, { listenHost: '0.0.0.0' });
  const lan = { ...app, socketUrl: app.socketUrl.replace('127.0.0.1', ip) };
  const client = await connect(t, lan, 'LAN-account');
  assert.match((await client.next('error')).message, /HTTPS\/WSS/);
  assert.equal(app.metrics().activeConnections, 0);
});

test("full authorized history reaches a second device and survives server restart with IDs intact", async t => {
  const app = await setup(t);
  const a = await connect(t, app, "Adham"); await a.next('welcome');
  const y = await connect(t, app, "Yassin"); await y.next('welcome');
  const m = await connect(t, app, "Mohab"); await m.next('welcome');
  const outsider = await connect(t, app, "Adam"); await outsider.next('welcome');
  a.send(message('a-to-y', 'Yassin')); await a.next('ack'); await y.next('message');
  y.send(message('y-to-a', 'Adham')); await y.next('ack'); await a.next('message');
  a.send({ type: 'group.create', name: 'private', members: ['Yassin', 'Mohab'] }); await a.next('group.created');
  a.send(message('group-history', 'group:private')); await a.next('ack'); await y.next('message');
  outsider.send(message('unrelated', 'Mohab', 'private outsider text')); await outsider.next('ack'); await m.next('message', e => e.id === 'unrelated');
  const second = await connect(t, app, 'Yassin', 'compact', false, 'login');
  await second.next('welcome'); await second.next('history.complete');
  assert.deepEqual(second.events.filter(e => e.type === 'message').map(e => e.id), ['a-to-y', 'y-to-a', 'group-history']);
  const outsiderSecond = await connect(t, app, 'Adam', 'json', false, 'login');
  await outsiderSecond.next('welcome'); await outsiderSecond.next('history.complete');
  assert.deepEqual(outsiderSecond.events.filter(e => e.type === 'message').map(e => e.id), ['unrelated']);
  await app.close();
  const restarted = await setup(t, { dataFile: app.dataFile });
  const restored = await connect(t, restarted, 'Yassin', 'compact', false, 'login');
  await restored.next('welcome'); await restored.next('history.complete');
  assert.deepEqual(restored.events.filter(e => e.type === 'message').map(e => e.id), ['a-to-y', 'y-to-a', 'group-history']);
  assert.deepEqual((await restored.next('groups')).names, ['private']);
});

test("real default timeout removes a stale socket near ten seconds while healthy peers keep chatting", { timeout: 16000 }, async t => {
  const app = await setup(t);
  const a = await connect(t, app, 'Adham'); await a.next('welcome');
  const y = await connect(t, app, 'Yassin'); await y.next('welcome');
  const stale = await connect(t, app, 'Stale'); await stale.next('welcome');
  const start = performance.now();
  const closed = once(stale.ws, 'close');
  const heartbeat = setInterval(() => { a.send({ type: 'ping' }); y.send({ type: 'ping' }); }, 2000);
  t.after(() => clearInterval(heartbeat));
  let number = 0;
  const traffic = setInterval(() => a.send(message(`live-${++number}`, 'Yassin')), 1000);
  t.after(() => clearInterval(traffic));
  await closed;
  const elapsed = performance.now() - start;
  clearInterval(heartbeat); clearInterval(traffic);
  assert.ok(elapsed >= 9000 && elapsed < 10500, `stale close took ${elapsed}ms`);
  await a.next('presence', e => !e.online.includes('Stale'));
  a.send(message('after-stale', 'Yassin')); await a.next('ack', e => e.id === 'after-stale');
  await y.next('message', e => e.id === 'after-stale');
  a.send({ type: 'ping', id: 'flushed' }); await a.next('pong', e => e.id === 'flushed');
  assert.equal(app.metrics().activeConnections, 2);
  assert.ok(y.events.filter(e => e.type === 'message' && e.id.startsWith('live-')).length >= 8);
  t.diagnostic(`Stale client removed in ${elapsed.toFixed(0)}ms; ${number} chat sends continued between healthy peers.`);
});
