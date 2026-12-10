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
├── TASKS.md
├── .gitignore
├── client/             # Adam's mobile-friendly frontend
├── server/             # Adham's future server implementation
└── docs/               # Architecture, protocol, integration, and demo notes
```

## Development workflow

- Keep `main` stable and integrated.
- Use focused feature branches: `adam/frontend`, `adham/server`, `yassin/client-networking`, and `mohab/protocol-testing`.
- Agree on the message contract before wiring Yassin's networking implementation into the client.
- Keep integration changes small and test them with multiple clients before merging to `main`.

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

## Demo requirements

- Reachable laptop server on local Wi-Fi.
- At least two connected phone clients.
- Real-time messages with sender and timestamp.
- Clear connection/disconnection behavior.
- A short explanation of network, transport, and application-layer roles.
- A live flow that completes within the course's five-minute demo window.

## Course deliverable planning

The supplied course brief additionally requires the team to plan for:

- at least two application-layer protocol implementations/comparisons;
- two additional features chosen by the team;
- real-time server metrics/statistics for monitoring and debugging;
- three reported performance metrics, including at least one comparison related to an additional feature;
- a maximum three-page, bullet-point PDF design document (the README may be used as its source); and
- meaningful GitHub contributions and oral-defense readiness from every team member.

Read the [three-page project report](reports/CSEN503-project-report.pdf) and [raw benchmark results](reports/mohab-metrics.json). The reported benchmark ran on localhost. Use the team handoff and demo checklist for the physical-device rehearsal.

See [docs/demo-checklist.md](docs/demo-checklist.md) for the run-of-show.
