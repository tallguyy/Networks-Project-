import { createHash, randomUUID } from "node:crypto";
import { createReadStream, existsSync } from "node:fs";
import { createServer } from "node:http";
import { extname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { decodeFrame, encodeFrame, validateEnvelope } from "./protocol.js";
import { MessageStore } from "./store.js";

const here = fileURLToPath(new URL(".", import.meta.url));
const root = resolve(here, "..");
const clientRoot = join(root, "client");
const store = new MessageStore(process.env.CHAT_DATA_FILE || join(here, "data", "messages.json"));
const clients = new Map();
const knownUsers = new Set();
const startedAt = Date.now();
let deliveredMessages = 0;

function wsFrame(text) {
  const body = Buffer.from(text); const head = body.length < 126 ? Buffer.from([0x81, body.length]) : Buffer.from([0x81, 126, body.length >> 8, body.length & 255]);
  return Buffer.concat([head, body]);
}
function parseFrames(socket, chunk) {
  socket.buffer = Buffer.concat([socket.buffer || Buffer.alloc(0), chunk]);
  while (socket.buffer.length >= 2) {
    const length = socket.buffer[1] & 127; const offset = 2 + (length === 126 ? 2 : 0); const masked = (socket.buffer[1] & 128) !== 0;
    const opcode = socket.buffer[0] & 15;
    if (length === 127) { socket.destroy(); return; }
    if (socket.buffer.length < offset) return;
    const payloadLength = length === 126 ? socket.buffer.readUInt16BE(2) : length;
    const total = offset + (masked ? 4 : 0) + payloadLength; if (socket.buffer.length < total) return;
    const maskOffset = offset; const bodyOffset = offset + (masked ? 4 : 0); const body = Buffer.from(socket.buffer.subarray(bodyOffset, bodyOffset + payloadLength));
    if (masked) for (let i = 0; i < body.length; i++) body[i] ^= socket.buffer[maskOffset + (i % 4)];
    socket.buffer = socket.buffer.subarray(total);
    if (opcode === 8) { socket.end(Buffer.from([0x88, 0x00])); return; }
    if (opcode === 1) socket.onFrame?.(body.toString("utf8"));
  }
}
function canWrite(socket) { return !socket.destroyed && socket.writable && !socket.writableEnded; }
function send(client, message) {
  if (!canWrite(client.socket)) return false;
  client.socket.write(wsFrame(encodeFrame(message, client.protocol)));
  return true;
}
function broadcastPresence() {
  const event = { type: "presence", users: [...knownUsers], online: [...clients.keys()] };
  for (const client of clients.values()) send(client, event);
}
function sendGroups(client) {
  send(client, { type: "groups", names: store.groupsFor(client.username) });
}
function metrics() { return { type: "metrics", activeConnections: clients.size, deliveredMessages, uptimeSeconds: Math.floor((Date.now() - startedAt) / 1000) }; }
async function deliver(username) {
  const client = clients.get(username); if (!client) return;
  for (const message of await store.pendingFor(username)) {
    if (clients.get(username) !== client || !send(client, message) || !canWrite(client.socket)) return;
    await store.markDelivered(message.id, username);
    deliveredMessages++;
  }
}
async function receive(client, raw) {
  let message; try { message = decodeFrame(raw, client.protocol); } catch (error) { return send(client, { type: "error", message: error.message }); }
  if (!message || typeof message !== "object" || Array.isArray(message)) return send(client, { type: "error", message: "Expected an event object." });
  if (message.type === "hello") {
    const username = typeof message.username === "string" ? message.username.trim() : "";
    if (!username || username.length > 24 || username.startsWith("group:")) return send(client, { type: "error", message: "Invalid username." });
    if (client.username || clients.has(username)) return send(client, { type: "error", message: "Username already connected." });
    client.username = username; client.protocol = message.protocol === "compact" ? "compact" : "json"; clients.set(username, client);
    knownUsers.add(username);
    send(client, { type: "welcome", username, id: randomUUID() });
    broadcastPresence();
    sendGroups(client);
    await deliver(username);
    return;
  }
  if (!client.username) return send(client, { type: "error", message: "Identify with hello first." });
  if (message.type === "ping") return send(client, { type: "pong", id: message.id || randomUUID() });
  if (message.type === "group.create") {
    const name = typeof message.name === "string" ? message.name.trim() : "";
    const { members } = message;
    if (!Array.isArray(members) || members.some(member => !knownUsers.has(member)) || !(await store.createGroup(name, client.username, members))) {
      return send(client, { type: "error", message: "Choose a new group name and at least two known contacts." });
    }
    send(client, { type: "group.created", name });
    for (const peer of clients.values()) if (store.groupsFor(peer.username).includes(name)) sendGroups(peer);
    return;
  }
  if (message.type !== "message") return send(client, { type: "error", message: "Unsupported message type." });
  message.sender = client.username; message.timestamp ||= new Date().toISOString(); message.id ||= randomUUID();
  const error = validateEnvelope(message); if (error) return send(client, { type: "error", message: error });
  if (message.recipient.startsWith("group:") && !store.groupsFor(client.username).includes(message.recipient.slice(6))) {
    return send(client, { type: "error", message: "Group unavailable." });
  }
  await store.saveMessage(message); send(client, { type: "ack", id: message.id });
  for (const name of store.recipientsFor(message)) await deliver(name);
}

const mime = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css" };
const server = createServer((request, response) => {
  const requestPath = request.url === "/" ? "/index.html" : decodeURIComponent(request.url.split("?")[0]);
  const file = resolve(clientRoot, `.${requestPath}`); if (!file.startsWith(clientRoot) || !existsSync(file)) { response.writeHead(404); return response.end("Not found"); }
  response.writeHead(200, { "Content-Type": `${mime[extname(file)] || "application/octet-stream"}; charset=utf-8` }); createReadStream(file).pipe(response);
});
server.on("upgrade", (request, socket) => {
  if (request.headers.upgrade?.toLowerCase() !== "websocket") return socket.destroy();
  const accept = createHash("sha1").update(`${request.headers["sec-websocket-key"]}258EAFA5-E914-47DA-95CA-C5AB0DC85B11`).digest("base64");
  socket.write(`HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${accept}\r\n\r\n`);
  const client = { socket, username: null, protocol: "json" };
  let pending = Promise.resolve();
  socket.onFrame = raw => {
    pending = pending.then(() => receive(client, raw)).catch(error => {
      console.error("Could not process chat event:", error);
      send(client, { type: "error", message: "Could not process chat event." });
    });
  };
  socket.on("data", chunk => parseFrames(socket, chunk));
  socket.on("close", () => {
    if (client.username && clients.get(client.username) === client) {
      clients.delete(client.username);
      broadcastPresence();
    }
  });
  socket.on("error", () => socket.destroy());
});
await store.load();
setInterval(() => { for (const client of clients.values()) send(client, metrics()); }, 1000).unref();
const port = Number(process.env.PORT || 3000); server.listen(port, "0.0.0.0", () => console.log(`CSEN 503 Messenger on http://0.0.0.0:${port}`));
