# Message Protocol (Provisional)

> **Status: TBD.** This is a discussion starter, not a finalized protocol. Mohab should coordinate agreement with Adham and Yassin before networking code is treated as stable.

## Provisional example

```json
{
  "type": "message",
  "sender": "Adam",
  "text": "Hello",
  "timestamp": "2026-12-01T01:20:00.000Z"
}
```

## Current UI assumptions

The client creates outgoing objects with `type`, `sender`, `text`, and `timestamp`. Incoming objects are displayed through `window.receiveNetworkMessage(...)` using `sender`, `text`, and `timestamp`.

## Decisions still required

- **TBD:** two application-layer protocol formats/implementations to compare for the course requirement.
- **TBD:** transport and framing method.
- **TBD:** server endpoint/address configuration.
- **TBD:** exact connect, disconnect, error, acknowledgement, and message event types.
- **TBD:** required fields, types, limits, and validation rules.
- **TBD:** whether the server overwrites sender/timestamp fields.
- **TBD:** whether a sender receives its own broadcast.
- **TBD:** malformed-message and error response behavior.

## Integration rule

Do not silently change field names in only one component. After agreement, update this document and matching client, server, and tests together.

## Course comparison evidence

The final report must clearly describe the two protocol implementations and their comparison. Preserve enough test data to support that discussion; the actual comparison metric and protocol designs are **TBD**.
