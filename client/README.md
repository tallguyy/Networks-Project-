# Messenger frontend

Run `node server/server.js` from the repository root and open
`http://localhost:3000`. Open another browser tab with a different username
to test live messages. Choose **Register** to create each account. For phones,
follow the [secure LAN setup](../server/README.md#secure-phone-access-httpswss).

Connect two users to populate the roster. Start a direct conversation,
switch contacts to check separate histories and drafts, and create a group
by selecting two other members. Enter inserts a newline. Use **Send** to submit.
Use **Export conversation** to download the selected chat's loaded messages.
The server authenticates **Log in** and **Register** requests and replays account history.

## Yassin's adapter

`index.html` loads Yassin's WebSocket adapter before the UI. The frontend calls:

- `connect(username, protocol, credentials?)` and waits for the session to be accepted. The selector supplies `json` or `compact`. Account actions provide `{ action, password }`. The adapter retains credentials in memory for reconnect and clears the session on manual disconnect.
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
Repeat the connection, history and group checks on the actual demo phones.
