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

## Account handshake

- Account mode sends an initial JSON frame with `type: "register"` or `type: "login"`, plus `username`, `password`, and `protocol`. Registration opens the first session. Later reconnects use `login`.
- The server should send `welcome` only after accepting credentials. On rejection, send `{ "type": "error", "message": "Invalid credentials." }` without creating a session. After confirmation, replay authorized history as normal `message` events with their original IDs. Keep welcome and subsequent events in the selected codec.
- The browser sends credentials only over WSS or on loopback for development. Serve the phone-facing account demo over HTTPS with WebSocket upgrade support. The server must hash passwords and avoid logging them.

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

## Server receipt extension and validation (Adham)

The initial JSON `hello` may include `receiptAcks: true`. Welcome includes
`deliveryMode` as `receipt` or `socket`. This is optional and does not change
Yassin's current V1 client behavior. In receipt mode, the recipient sends
`{"type":"receipt","id":"original-message-id"}` in the selected codec after
accepting/displaying a message. Only an in-flight message sent to that session
may be acknowledged. It stays pending until the receipt is persisted and is
replayed on reconnect otherwise. Deduplicate by original ID and acknowledge
replayed messages too. There is no timed resend while the same session remains
connected. Legacy socket mode still marks delivery after a socket write.

Server sender identity comes from hello, not the submitted sender field.
Usernames are unique while online, at most 24 characters, exclude control
characters and the `group:` prefix. Identity is self-asserted on this demo LAN;
this is not account authentication. Unknown direct recipients must connect once
before messages can be queued for them. Group sends require membership.
Message IDs have a maximum of 128 characters; conflicting reuse is rejected.
Timestamps must parse as dates; message text has a 4000-character limit.
Event frames are limited to 64 KiB. Errors include the request `id`/`name` when
available so Yassin can correlate simultaneous requests.

Application pings must arrive within 15 seconds; Yassin's 3-second heartbeat
meets this. Hello must arrive within 8 seconds. Metrics retain their original
fields and add `acknowledgedMessages`, the count of persisted recipient receipts
since this process started. `deliveredMessages` still counts socket sends,
including replay; it must not be described as proven recipient delivery.

## Authenticated account sessions and full history

The account-enabled server replaces username-only hello with a first JSON
`register` or `login` event containing `username`, `password`, and `protocol`.
Welcome is sent only after success. LAN account access requires HTTPS/WSS;
plaintext loopback remains available for development. Guest hello is rejected.
Multiple authenticated sockets may share an account, with one roster entry.

After welcome/presence/groups the server replays authorized sent and received
direct messages and member-group messages as individual `message` events with
original IDs. `history.complete` marks the end; current clients can ignore this
marker. The existing receiveNetworkMessage path restores these without adding
a nested-array event unsupported by Compact. Deduplicate replay by original ID.
History is account-authorized and independent of delivery markers.

The idle deadline is now 9500ms with a 250ms sweep, replacing 15 seconds. Keep
the existing 3-second heartbeat. See server/README.md for TLS trust/setup and
migration from unowned legacy demo data.
