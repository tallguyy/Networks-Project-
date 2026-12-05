# Message Protocol (Provisional)

> **Status: V1 implementation contract.** Mohab should own any future revisions and keep tests synchronized.

## Provisional example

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

`recipient` may be a username or `group:<group-name>`. Clients identify with `{ "type": "hello", "username": "Adam", "protocol": "json" }`; the alternate protocol is `compact`, encoded as `C1:` followed by base64url JSON. Both protocols carry the same envelope so their latency/throughput can be compared fairly.

## Current UI assumptions

The client creates outgoing objects with `type`, `sender`, `text`, and `timestamp`. Incoming objects are displayed through `window.receiveNetworkMessage(...)` using `sender`, `text`, and `timestamp`.

## Required V1 events

- `message`: has `id`, `sender`, `recipient`, `text`, and ISO `timestamp`.
- `ack`: confirms `{ type: "ack", id }` after server persistence.
- `ping` / `pong`: heartbeat frames.
- `group.create`: creates `{ name, members }` for the signed-in sender.
- `metrics`: server-pushed active connections, delivered count, and uptime.
- `error`: describes a rejected or malformed event.

## Integration rule

Do not silently change field names in only one component. After agreement, update this document and matching client, server, and tests together.

## Course comparison evidence

The final report must compare JSON against compact protocol using at least 10 samples per metric.
