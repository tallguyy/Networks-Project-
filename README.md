# Real-Time Client-Server Messaging System

**Course:** CSEN 503 — Introduction to Communication Networks
**Instructor:** Amr Saber
**Semester:** Winter 2026

## Project description

This is a small real-time messaging system for a live TA demonstration. A laptop runs a central server and phones use a mobile-friendly web client over the same local Wi-Fi network. It demonstrates network/link, transport, and application-layer concepts in one working system.

## Architecture

```text
Phone browser (client) ─┐
Phone browser (client) ─┼─ local Wi-Fi ─ Laptop server ─ relay messages
Phone browser (client) ─┘
```

- **Network / Link:** Devices discover and reach the laptop on the local network.
- **Transport:** Clients maintain connections/sockets to the server.
- **Application:** Clients and server exchange agreed message objects and handle connection events.

The baseline uses Node.js, WebSockets, and a local JSON data file. JSON and Compact share a message envelope and use distinct encodings.

## Team

| Member | Role | Focus |
| --- | --- | --- |
| Adam | Frontend / UI | Mobile chat interface and networking integration hooks |
| Adham | Server / Networking | Central server, client handling, message relay, local Wi-Fi setup |
| Yassin | Client Communication | Real client connection, receive/send, reconnect/error handling |
| Mohab | Protocols, Testing & Integration | Message-format coordination, test plan, integration, demo |

## Expected message flow

1. A user enters a username and connects to the laptop server.
2. The client sends a message identifying its destination.
3. The server validates and relays the message to connected clients.
4. Receiving clients pass it to the UI, which displays sender, text, and timestamp.
5. Disconnects or errors update the visible connection state.

The integration contract appears in [docs/message-protocol.md](docs/message-protocol.md).

## Folder structure

```text
Networks-Project-/
├── README.md
├── .gitignore
├── client/             # Browser UI, networking adapter, and shared codec
├── server/             # WebSocket server, accounts, and persistence
├── docs/               # Protocol details and test procedures
├── test/               # Automated tests
├── tools/              # Benchmark runner and PDF report generator
└── reports/            # Final PDF and raw measurements
```

## Run the messenger

1. From the repository root, run `node --test` and `node server/server.js` with Node.js 22 or newer. No npm packages are required.
2. Open `http://localhost:3000` in Chrome. Use the HTTP address so the browser can load the JavaScript modules.
3. Choose **Register** the first time and use a password of at least 8 characters. Create two accounts in separate tabs to exchange live messages. Choose JSON or Compact before connecting.
4. For testing on phones, follow the [secure LAN setup](server/README.md#secure-phone-access-httpswss) and use the HTTPS address. If upgrading from the old username-only demo, start with a fresh data file as described in the server README.

The team’s chosen extensions are **group chat** and **user registration with persistent storage**, including history across devices.

## Local-network testing notes

- Use the laptop's LAN IPv4 address, not `localhost`, on phones.
- Confirm the firewall permits the chosen server port on the trusted demo network.
- Avoid guest/client-isolated Wi-Fi networks.
- Test connection, concurrent sends, reconnect, and an unavailable server before the demo.

## Report and testing

- [Final three-page project report](reports/CSEN503-project-report.pdf)
- [Raw benchmark results](reports/mohab-metrics.json), measured on localhost
- [Test commands and four-phone demo checklist](docs/mohab-protocol-testing.md)
