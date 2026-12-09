import { createHash, randomUUID } from 'node:crypto';
import { readFile, stat } from 'node:fs/promises';
import { createServer } from 'node:http';
import { networkInterfaces } from 'node:os';
import { extname, isAbsolute, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { decodeFrame, encodeFrame, validateEnvelope } from './protocol.js';
import { MessageStore } from './store.js';
import { attachWebSocket, frame } from './websocket.js';

const here = fileURLToPath(new URL('.', import.meta.url));
const validName = name => typeof name === 'string' && name.length > 0 && name.length <= 24 && !name.startsWith('group:') && !/[\x00-\x1f\x7f]/.test(name);

export async function createChatServer({ dataFile = process.env.CHAT_DATA_FILE || join(here, 'data/messages.json'), clientRoot = resolve(here, '../client'), idleTimeoutMs = 15000, helloTimeoutMs = 8000, metricsIntervalMs = 1000 } = {}) {
  const store = new MessageStore(dataFile);
  await store.load();
  const clients = new Map(), connections = new Set();
  const knownUsers = new Set(store.data.messages.flatMap(message => [message.sender, ...store.recipientsFor(message)]));
  for (const members of Object.values(store.data.groups)) for (const name of members) knownUsers.add(name);
  const startedAt = Date.now();
  let deliveredMessages = 0, acknowledgedMessages = 0;
  const metrics = () => ({ type: 'metrics', activeConnections: clients.size, deliveredMessages, acknowledgedMessages, uptimeSeconds: Math.floor((Date.now() - startedAt) / 1000) });
  function send(client, message) {
    const socket = client.socket;
    if (socket.destroyed || !socket.writable || socket.writableEnded) return false;
    if (socket.writableLength > 256 * 1024) { socket.destroy(); return false; }
    socket.write(frame(encodeFrame(message, client.protocol)));
    return true;
  }
  function error(client, message, event = {}) {
    const reply = { type: 'error', message };
    if (typeof event.id === 'string') reply.id = event.id;
    if (typeof event.name === 'string') reply.name = event.name;
    return send(client, reply);
  }
  function presence() {
    for (const client of clients.values()) send(client, { type: 'presence', users: [...knownUsers], online: [...clients.keys()] });
  }
  const sendGroups = client => send(client, { type: 'groups', names: store.groupsFor(client.username) });
  async function deliver(username) {
    const client = clients.get(username);
    if (!client) return;
    client.delivery = client.delivery.then(async () => {
      for (const message of await store.pendingFor(username)) {
        if (clients.get(username) !== client) return;
        if (client.inFlight.has(message.id)) continue;
        const { deliveredTo, ...envelope } = message;
        if (!send(client, envelope)) return;
        if (client.receiptAcks) client.inFlight.add(message.id);
        deliveredMessages++;
        // Preserve V1 socket-send semantics unless the recipient opts into receipts.
        if (!client.receiptAcks) await store.markDelivered(message.id, username);
      }
    });
    try { await client.delivery; } catch (cause) { client.delivery = Promise.resolve(); throw cause; }
  }
  async function receive(client, raw) {
    if (client.socket.destroyed || client.socket.writableEnded) return;
    let message;
    try { message = decodeFrame(raw, client.protocol); } catch (cause) { return error(client, cause.message); }
    if (!message || typeof message !== 'object' || Array.isArray(message)) return error(client, 'Expected an event object.');
    if (message.type === 'hello') {
      const username = typeof message.username === 'string' ? message.username.trim() : '';
      if (!validName(username)) return error(client, 'Invalid username.');
      if (client.username || clients.has(username)) return error(client, 'Username already connected.');
      if (message.protocol !== undefined && !['json', 'compact'].includes(message.protocol)) return error(client, 'Unsupported protocol.');
      client.username = username; client.protocol = message.protocol || 'json'; client.receiptAcks = message.receiptAcks === true;
      clients.set(username, client); knownUsers.add(username);
      send(client, { type: 'welcome', username, id: randomUUID(), deliveryMode: client.receiptAcks ? 'receipt' : 'socket' });
      presence(); sendGroups(client); await deliver(username); return;
    }
    if (!client.username) return error(client, 'Identify with hello first.', message);
    if (message.type === 'ping') return send(client, { type: 'pong', id: typeof message.id === 'string' ? message.id : randomUUID() });
    if (message.type === 'receipt') {
      if (!client.receiptAcks || typeof message.id !== 'string' || !client.inFlight.has(message.id)) return error(client, 'No pending receipt for this session.', message);
      await store.markDelivered(message.id, client.username);
      client.inFlight.delete(message.id); acknowledgedMessages++; return;
    }
    if (message.type === 'group.create') {
      const name = typeof message.name === 'string' ? message.name.trim() : '';
      if (!validName(name) || !Array.isArray(message.members) || message.members.some(member => !knownUsers.has(member)) || !(await store.createGroup(name, client.username, message.members))) return error(client, 'Choose a new group name and at least two known contacts.', message);
      send(client, { type: 'group.created', name });
      for (const peer of clients.values()) if (store.groupsFor(peer.username).includes(name)) sendGroups(peer);
      return;
    }
    if (message.type !== 'message') return error(client, 'Unsupported message type.', message);
    // Whitelist fields and bind identity to the socket, not the submitted envelope.
    const envelope = { type: 'message', sender: client.username, id: message.id ?? randomUUID(), recipient: message.recipient, text: message.text, timestamp: message.timestamp ?? new Date().toISOString() };
    const invalid = validateEnvelope(envelope);
    if (invalid) return error(client, invalid, message);
    if (envelope.recipient.startsWith('group:')) {
      if (!store.groupsFor(client.username).includes(envelope.recipient.slice(6))) return error(client, 'Group unavailable.', message);
    } else if (!knownUsers.has(envelope.recipient)) return error(client, 'Unknown recipient; connect that user first.', message);
    const existing = store.data.messages.find(item => item.id === envelope.id);
    if (existing && (existing.sender !== envelope.sender || existing.recipient !== envelope.recipient || existing.text !== envelope.text)) return error(client, 'Message ID already used for a different message.', message);
    await store.saveMessage(envelope);
    send(client, { type: 'ack', id: envelope.id });
    for (const name of store.recipientsFor(envelope)) await deliver(name);
  }
  const mime = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' };
  const server = createServer(async (request, response) => {
    try {
      if (!['GET', 'HEAD'].includes(request.method)) { response.writeHead(405, { Allow: 'GET, HEAD' }); return response.end(); }
      const path = decodeURIComponent(request.url.split('?')[0]);
      if (path === '/health') { response.writeHead(200, { 'Content-Type': 'application/json' }); return response.end(request.method === 'HEAD' ? undefined : JSON.stringify(metrics())); }
      const file = resolve(clientRoot, `.${path === '/' ? '/index.html' : path}`), local = relative(clientRoot, file);
      if (local.startsWith('..') || isAbsolute(local) || !(await stat(file)).isFile()) { response.writeHead(404); return response.end('Not found'); }
      const body = await readFile(file);
      response.writeHead(200, { 'Content-Type': `${mime[extname(file)] || 'application/octet-stream'}; charset=utf-8`, 'X-Content-Type-Options': 'nosniff' });
      response.end(request.method === 'HEAD' ? undefined : body);
    } catch (cause) {
      response.writeHead(cause instanceof URIError ? 400 : cause.code === 'ENOENT' ? 404 : 500); response.end('Request unavailable');
    }
  });
  server.on('upgrade', (request, socket, head) => {
    const reject = () => socket.end('HTTP/1.1 400 Bad Request\r\nConnection: close\r\nContent-Length: 0\r\n\r\n');
    const key = request.headers['sec-websocket-key'];
    if (request.method !== 'GET' || request.headers.upgrade?.toLowerCase() !== 'websocket' || request.headers['sec-websocket-version'] !== '13' || typeof key !== 'string' || !/^[A-Za-z0-9+/]{22}==$/.test(key)) return reject();
    if (request.headers.origin) {
      try { const origin = new URL(request.headers.origin); if (origin.host !== request.headers.host || origin.protocol !== 'http:') return reject(); } catch { return reject(); }
    }
    const accept = createHash('sha1').update(`${key}258EAFA5-E914-47DA-95CA-C5AB0DC85B11`).digest('base64');
    socket.write(`HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${accept}\r\n\r\n`);
    socket.setNoDelay(true);
    const client = { socket, username: null, protocol: 'json', receiptAcks: false, inFlight: new Set(), delivery: Promise.resolve(), lastActivity: Date.now(), connectedAt: Date.now(), queued: 0 };
    connections.add(client);
    let pending = Promise.resolve();
    const ws = attachWebSocket(socket, {
      onActivity: () => { client.lastActivity = Date.now(); },
      onText: raw => {
        if (++client.queued > 100) return socket.destroy();
        pending = pending.then(() => receive(client, raw)).catch(cause => { console.error('Could not process chat event:', cause); error(client, 'Could not process chat event.'); }).finally(() => { client.queued--; });
      }
    });
    socket.on('close', () => {
      connections.delete(client);
      if (client.username && clients.get(client.username) === client) { clients.delete(client.username); presence(); }
    });
    socket.on('error', () => socket.destroy());
    if (head.length) ws.consume(head);
  });
  const timer = setInterval(() => {
    const now = Date.now();
    for (const client of connections) if ((!client.username && now - client.connectedAt > helloTimeoutMs) || now - client.lastActivity > idleTimeoutMs) client.socket.destroy();
    for (const client of clients.values()) send(client, metrics());
  }, metricsIntervalMs);
  timer.unref();
  server.on('close', () => clearInterval(timer));
  return { server, metrics, async close() {
    clearInterval(timer);
    for (const client of connections) client.socket.destroy();
    if (server.listening) await new Promise((done, reject) => server.close(cause => cause ? reject(cause) : done()));
  } };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const port = Number(process.env.PORT || 3000), host = process.env.HOST || '0.0.0.0';
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('PORT must be an integer from 1 to 65535.');
  const app = await createChatServer();
  app.server.on('error', cause => { console.error(`Cannot start chat server: ${cause.message}`); process.exitCode = 1; });
  app.server.listen(port, host, () => {
    console.log(`CSEN 503 Messenger: http://localhost:${port}`);
    for (const addresses of Object.values(networkInterfaces())) for (const address of addresses || []) if (address.family === 'IPv4' && !address.internal) console.log(`Possible LAN URL: http://${address.address}:${port}`);
    console.log(`Listening on ${host}:${port}; phones must share a reachable private Wi-Fi network.`);
  });
  for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, () => { app.close().catch(console.error); });
}
