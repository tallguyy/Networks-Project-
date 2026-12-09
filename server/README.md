# Adham - Server and Networking

## Start the laptop server

Use Node.js 20 or newer (Node.js 22/24 recommended). No npm dependencies are needed.
From the repository root:

```powershell
node server/server.js
```

Open `http://localhost:3000` on the laptop. Startup prints possible LAN URLs;
choose the Wi-Fi adapter's IPv4 address, not a VPN/virtual adapter. Confirm it
with `ipconfig`. On each phone, open `http://<Wi-Fi-IPv4>:3000`.
`http://<Wi-Fi-IPv4>:3000/health` returns live server metrics.

Configuration in PowerShell (optional):

```powershell
$env:PORT = '3000'
$env:HOST = '0.0.0.0'
$env:CHAT_DATA_FILE = './server/data/messages.json'
node server/server.js
```

`HOST=127.0.0.1` limits access to the laptop. The default `0.0.0.0` accepts LAN
connections. PORT must be 1-65535. Stop with Ctrl+C; sockets and timers close.
Persistent message/group data stays in the ignored `server/data/` directory.
Do not commit real chat history.

## Local Wi-Fi setup and acceptance

1. Connect the laptop and all four phones to the same trusted private Wi-Fi or
   hotspot. Avoid guest Wi-Fi/client isolation. Keep the laptop awake.
2. Confirm the chosen network is your intended private network. If Windows
   Firewall prompts, allow Node.js on **Private networks** only.
3. If incoming connections are still blocked, an administrator can add a scoped
   rule in Windows Defender Firewall with Advanced Security: inbound TCP 3000,
   Private profile, remote addresses Local subnet. Match your configured PORT.
   Remove the demo rule afterward. Do not disable the firewall.
4. Open `/health` from a phone first. If unreachable, check the LAN IP, server
   startup, port, firewall profile, VPN routing, and AP client isolation.
5. Once Yassin's adapter is integrated, connect four unique usernames. Exchange
   direct and group messages, disconnect/reconnect one phone, and verify roster
   updates and offline delivery. Test JSON and Compact sessions together.
6. Record device/network details and actual results. Automated loopback tests
   do not certify physical-phone reachability; this check remains outstanding.

## Server behavior

- One server hosts the existing client and WebSockets on the same HTTP port.
- Unique usernames identify connected sockets; sender fields are server-owned.
- Direct messages route to known users (connect each user once); offline users
  from saved messages/groups are restored when the server restarts.
- Group sends require membership; only members receive the group list/messages.
- Message IDs are idempotent; reusing an ID for another sender/body/destination
  is rejected. `ack` means server persistence, not recipient receipt.
- JSON and Compact use the existing shared codec. Hello is always JSON.
- Each client sends application `ping` every 3 seconds (Yassin's current adapter
  does this). Inactive sockets expire after 15 seconds; unidentified sockets
  expire after 8 seconds. Presence updates when a socket closes.
- Frame/message size is limited to 64 KiB, message text to 4000 characters,
  pending events to 100 per socket, and stalled socket output to 256 KiB.
- WebSocket framing handles split TCP reads, UTF-8 fragments, control ping/pong,
  close, masking and invalid frames. No compression/binary messages are used.
- `/health` and per-second metrics expose activeConnections, deliveredMessages
  (socket sends), acknowledgedMessages (receipt confirmations), and uptimeSeconds.
- Browser WebSockets require the same origin as the served client. Use the
  laptop-hosted UI; opening the HTML as file:// or a different development
  origin is not supported by this default configuration.

## Recipient receipt extension (ready for Yassin)

Existing clients work unchanged with socket-send delivery marking. To opt into
replay until actual recipient acknowledgement, add `receiptAcks: true` to the
initial JSON hello. Welcome reports `deliveryMode: 'receipt'` or `'socket'`.
After accepting/displaying each message, the recipient sends an event in its
selected codec: `{"type":"receipt","id":"original-message-id"}`.
The server validates that this session was sent that message, then persists the
receipt. Unacknowledged messages replay on reconnect with their original IDs;
clients must deduplicate and acknowledge replayed messages too. Retries within
the same connected session do not repeatedly send the same in-flight message.
This provides at-least-once replay across reconnects, not exactly-once display.
Yassin's current transport does not opt in; integrating receipt sending is his
client-side follow-up. No client files are changed in this assignment.

## Tests and limits

Run `node --test` from the repository root. Server integration tests require
Node.js 22+ for its built-in WebSocket test client (the server runs on Node 20+).
Tests use temporary data and ephemeral loopback ports.

This is a trusted classroom LAN demonstration, not an Internet messaging service.
Usernames are self-asserted, with no password/account authentication or TLS:
anyone able to reach the server can claim an offline username. Group routing
checks apply to the claimed session identity. Do not port-forward it or use
sensitive real conversations. Persistent data is local plaintext. These limits
are explicit so the team can explain the demonstration accurately.
