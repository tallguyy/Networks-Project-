# Server Area

This folder contains the central laptop-hosted Node.js server.

## Responsibilities

- Accept multiple client connections.
- Track client connect and disconnect events.
- Receive messages from clients.
- Validate messages according to the team-agreed protocol.
- Relay valid messages to appropriate clients.
- Handle malformed messages and connection errors.
- Document local Wi-Fi address, port, startup command, and firewall requirements.

## Run locally

1. Install Node.js 20 or later.
2. From the repository root, run `node server/server.js`.
3. On the laptop, open `http://localhost:3000`.
4. On phones connected to the same Wi-Fi, open `http://<laptop-LAN-IP>:3000`.

The server uses only Node built-ins, so no package installation is required. It stores message history in `server/data/messages.json`, which must stay uncommitted.

## Current support

- Static serving of the client over local Wi-Fi.
- Raw WebSocket connections with JSON and compact application protocols.
- Direct and group message routing.
- File-backed offline-message delivery.
- ACKs, message IDs, ping/pong heartbeats, and live active-connection/message metrics frames.
