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
const store = new MessageStore(join(here, "data", "messages.json"));
const clients = new Map();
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
    const payloadLength = length === 126 ? socket.buffer.readUInt16BE(2) : length;
    const total = offset + (masked ? 4 : 0) + payloadLength; if (socket.buffer.length < total) return;
    const maskOffset = offset; const bodyOffset = offset + (masked ? 4 : 0); const body = Buffer.from(socket.buffer.subarray(bodyOffset, bodyOffset + payloadLength));
    if (masked) for (let i = 0; i < body.length; i++) body[i] ^= socket.buffer[maskOffset + (i % 4)];
    socket.buffer = socket.buffer.subarray(total); if ((socket.buffer[0] & 15) === 8) socket.end(); else socket.onFrame?.(body.toString("utf8"));
  }
}
function send(client, message) { if (!client.socket.destroyed) client.socket.write(wsFrame(encodeFrame(message, client.protocol))); }
function metrics() { return { type: "metrics", activeConnections: clients.size, deliveredMessages, uptimeSeconds: Math.floor((Date.now() - startedAt) / 1000) }; }
async function deliver(username) {
  const client = clients.get(username); if (!client) return;
  for (const message of await store.pendingFor(username)) { send(client, message); await store.markDelivered(message.id, username); deliveredMessages++; }
}
async function receive(client, raw) {
  let message; try { message = decodeFrame(raw, client.protocol); } catch (error) { return send(client, { type: "error", message: error.message }); }
  if (message.type === "hello") {
    const username = String(message.username || "").trim(); if (!username) return send(client, { type: "error", message: "Username is required." });
    client.username = username; client.protocol = message.protocol === "compact" ? "compact" : "json"; clients.set(username, client);
    send(client, { type: "welcome", username, id: randomUUID() }); await deliver(username); return;
  }
  if (!client.username) return send(client, { type: "error", message: "Identify with hello first." });
  if (message.type === "ping") return send(client, { type: "pong", id: message.id || randomUUID() });
  if (message.type === "group.create") { await store.createGroup(message.name, client.username, message.members || []); return send(client, { type: "group.created", name: message.name }); }
  if (message.type !== "message") return send(client, { type: "error", message: "Unsupported message type." });
  message.sender = client.username; message.timestamp ||= new Date().toISOString(); message.id ||= randomUUID();
  const error = validateEnvelope(message); if (error) return send(client, { type: "error", message: error });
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
  const client = { socket, username: null, protocol: "json" }; socket.onFrame = (raw) => receive(client, raw); socket.on("data", (chunk) => parseFrames(socket, chunk));
  socket.on("close", () => { if (client.username && clients.get(client.username) === client) clients.delete(client.username); }); socket.on("error", () => socket.destroy());
});
await store.load();
setInterval(() => { for (const client of clients.values()) send(client, metrics()); }, 1000).unref();
const port = Number(process.env.PORT || 3000); server.listen(port, "0.0.0.0", () => console.log(`CSEN 503 Messenger on http://0.0.0.0:${port}`));
