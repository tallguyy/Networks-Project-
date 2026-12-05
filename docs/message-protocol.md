# Message Protocol

> **Status: V1 implementation contract.** Mohab should own any future revisions and keep tests synchronized.

## Message example

```json
{
  "type": "message",
  "id": "uuid-or-client-generated-id",
  "sender": "Adam",
  "recipient": "Yassin",
  "text": "Hello",
  "timestamp": "2026-12-05T01:20:00.000Z"
}
```

`recipient` may be a username or `group:<group-name>`. Open a WebSocket at the same host and port as the frontend. Send the initial `hello` as plain JSON, for example `{"type":"hello","username":"Adam","protocol":"compact"}`. The server switches codecs before sending `welcome`. Use the browser-compatible codec in `client/chat-codec.js` for subsequent frames.

JSON carries a JSON object. Compact starts with `C2:` and carries URL-encoded key/value fields. Field prefixes are `s.` for strings, `n.` for finite numbers, repeated `a.` keys for string arrays, and `e.` with an empty value for an empty array. Compact is the selector name. Measure actual frame sizes for both formats, including Unicode and whitespace.

## Current UI assumptions

The UI submits the full message envelope, including ID and recipient. Keep the original ID on retry or replay. The server sets the sender from its session.

## Required V1 events

- `message`: has `id`, `sender`, `recipient`, `text`, and ISO `timestamp`.
- `ack`: confirms `{ type: "ack", id }` after server persistence.
- `ping` / `pong`: heartbeat frames.
- `presence`: `{ users, online }`, two arrays of usernames. Map `users` to `{ username, online: online.includes(username) }` and call `window.updateUsers`.
- `groups`: `{ names }`, the session user's group names. Pass `names` to `window.updateGroups`.
- `group.create`: creates `{ name, members }` for the signed-in sender. Include two distinct known users besides the creator. Wait for `group.created` before resolving the UI's request.
- `metrics`: `{ activeConnections, deliveredMessages, uptimeSeconds }`. Pass the event to `window.updateMetrics`. The delivery count tracks server sends to available sockets.
- `error`: describes a rejected or malformed event.

## Integration rule

Do not silently change field names in only one component. After agreement, update this document and matching client, server, and tests together.

## Course comparison evidence

The final report must compare JSON against compact protocol using at least 10 samples per metric.

The server's send count does not confirm client receipt. Adham and Yassin own the recipient acknowledgement and replay policy. Use direct routing, disconnect and reconnect checks before calling delivery ready.
