# Integration Plan

## Goal

Replace demo networking with the real client-server path while preserving Adam's UI and hooks.

## Sequence

1. Adham, Yassin, and Mohab agree on **TBD** transport, endpoint configuration, and protocol details.
2. Adham makes the server accept connections and relay a minimal valid message.
3. Yassin wires real behavior into `networkConnect`, `networkDisconnect`, and `networkSend`.
4. Yassin sends received messages into `window.receiveNetworkMessage({ sender, text, timestamp })`.
5. On connection loss, Yassin calls `window.setConnectionState(false)` and uses the agreed error/reconnect behavior.
6. Adam checks status, bubbles, timestamps, disabled controls, and mobile layout.
7. Mohab coordinates multi-client, disconnect, invalid-message, and demo tests.

## Constraints

- Preserve Adam's client structure unless the team agrees to change it.
- Replace marked demo functions instead of duplicating UI state logic.
- Keep the protocol document synchronized with actual field names.
- Use the laptop's LAN address, not `localhost`, for phones.
- Keep configuration reproducible in a classroom demo.

## Acceptance checks

- A client connects using a username.
- Two clients exchange visible messages through the server.
- Received objects show sender, text, and timestamp.
- Lost/unavailable connection visibly becomes disconnected.
- Invalid input follows agreed **TBD** behavior without crashing.

## Ownership

| Area | Primary | Support |
| --- | --- | --- |
| UI hooks and presentation | Adam | Yassin |
| Server connections and relay | Adham | Mohab |
| Client networking | Yassin | Adham |
| Protocol agreement and test matrix | Mohab | All |
