# Messenger frontend

Run `node server/server.js` from the repository root and open
`http://localhost:3000`. For a UI-only preview, any local static web
server serving this directory also works. The app uses browser modules.

Connect as Adam to preview sample contacts. Start a direct conversation,
switch contacts to check separate histories and drafts, and create a group
by selecting two other members. Enter inserts a newline. Use **Send** to submit.
Use **Export conversation** to download the selected chat's loaded messages.
The preview simulates direct replies and keeps conversation history for the
current page session.

## Yassin's adapter

Install `window.chatTransport = { connect, disconnect, send }` before the
user connects. Without an adapter, the connection status identifies the
session as a local preview. The frontend calls:

- `connect(username, protocol)` and waits for the session to be accepted. The selector supplies `json` or `compact`. Reject or return `false` on failure.
- `disconnect()` to close the session and cancel retries.
- `send(event)` with a `message` envelope or a `group.create` event. Reject on failure. For messages, resolve when your queue has accepted responsibility for retries or the server confirms acceptance. For group creation, resolve when the server confirms creation.

Call these UI hooks from the adapter:

- `setNetworkContacts([{ username: "Yassin", online: true }])` for a complete roster snapshot. Contacts omitted from later snapshots remain available as offline conversations.
- `setNetworkGroups(["Study group"])` with confirmed memberships. Use `group:Study group` as the recipient in message envelopes.
- `updateUsers(roster)` and `updateGroups(names)` are aliases for those hooks. Call `updateMetrics({ activeConnections, deliveredMessages, uptimeSeconds })` when a metrics event arrives. The local preview displays dashes until it receives metrics.
- `receiveNetworkMessage({ id, sender, recipient, text, timestamp })` for live deliveries and `receiveNetworkHistory(envelopes)` for restored history. Include the original message IDs and sender/recipient on replay. Previously shown IDs from the same sender in a conversation are skipped.
- `setConnectionState(false)` when disconnected and `setConnectionState(true)` after reconnecting the same identity. The UI retains the current session's history and drafts on connection loss. A different username starts a clean UI session.

See [the protocol contract](../docs/message-protocol.md) for envelope details.
Import `encodeFrame` and `decodeFrame` from `chat-codec.js` when wiring the adapter.
Transport, server authorization of groups, and cross-device persistence are
integration work. Use the preview for UI checks and repeat them on phones
once the adapter is connected.
