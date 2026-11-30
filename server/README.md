# Server Area

This folder is reserved for Adham's central laptop-hosted server.

## Responsibilities

- Accept multiple client connections.
- Track client connect and disconnect events.
- Receive messages from clients.
- Validate messages according to the team-agreed protocol.
- Relay valid messages to appropriate clients.
- Handle malformed messages and connection errors.
- Document local Wi-Fi address, port, startup command, and firewall requirements.

## Before implementation

The team must still agree on the server language/framework, transport mechanism, connection lifecycle, and final protocol. These are **TBD** and should be recorded in `docs/` before implementation locks them in.

Keep the first version small: it needs reliable course-demo behavior, not production-scale deployment.
