# CSEN 503 Team Tasks

## Adam — Frontend / UI

- [x] Build the mobile-friendly chat screen, identity controls, status UI, bubbles, timestamps, and responsive layout.
- [x] Provide `networkConnect`, `networkDisconnect`, and `networkSend` integration hooks.
- [x] Add a contact picker, separate direct/group conversations, unread indicators, and group creation UI.
- [x] Preserve multiline text, tabs, and special characters in the composer.
- [x] Provide roster, group, and history hooks for Yassin's transport.
- [x] Add JSON/Compact selection, server metrics display, three-member group validation, and conversation export.
- [x] Add user registration and login password UI for persistent-account authentication.
- [ ] Preserve UI behavior while Yassin replaces demo networking.
- [ ] Verify frontend behavior with real messages after integration.

## Adham — Server / Networking

- [x] Establish the Node.js and WebSocket baseline.
- [x] Create the laptop-hosted central server.
- [x] Accept and track multiple client connections.
- [x] Handle connect/disconnect events.
- [x] Receive, validate, and relay messages.
- [x] Document the local IP/port and firewall setup.
- [x] Expose real-time server metrics/statistics for monitoring and debugging.
- [x] Implement user registration and login with hashed passwords (no plaintext storage) and full persistent message history retrieval across devices and server restarts.
- [ ] Test reachability from phones on local Wi-Fi.

## Yassin — Client Communication

- [x] Define the WebSocket adapter contract and provide the shared codec.
- [x] Replace Adam's demo `networkConnect(username)`, `networkDisconnect()`, and `networkSend(message)` implementations.
- [x] Deliver incoming messages to `window.receiveNetworkMessage(...)`.
- [x] Send register/login credentials on connect and load returned history via `window.receiveNetworkHistory(...)`.
- [x] Update the UI with `window.setConnectionState(false)` on connection loss.
- [x] Add agreed reconnect/error behavior (heartbeat, auto-reconnect with login, offline retry queue, and recipient receipt acknowledgements).
- [ ] Test from multiple phones.

## Mohab — Protocols / Testing / Integration

- [ ] Coordinate the message format with the team.
- [ ] Resolve all protocol **TBD** decisions.
- [ ] Define validation and malformed-message behavior.
- [ ] Coordinate two application-layer protocol implementations/comparison (**TBD**).
- [ ] Coordinate the selection and evaluation of two additional features (**TBD**).
- [ ] Define three performance metrics and at least one additional-feature comparison (**TBD**).
- [ ] Prepare the three-page bullet-point design report/PDF content.
- [ ] Prepare simultaneous-client, disconnect, and error tests.
- [ ] Coordinate integration testing and the TA demo flow.

## Shared integration tasks

- [x] Define the baseline stack and message events.
- [x] Finalize recipient acknowledgements and reconnect error behavior.
- [x] Integrate Yassin's real networking with Adam's UI hooks.
- [x] Verify server relay with at least two clients.
- [ ] Record laptop IP, port, and Wi-Fi setup for the demo.
- [x] Select group chat and user registration with persistent storage as the two additional features.
- [ ] Collect performance results for three agreed metrics (**TBD**).
- [ ] Review [docs/integration-plan.md](docs/integration-plan.md) before integration.

## Final demo checklist

- [ ] Laptop server starts cleanly.
- [ ] Phones are on the same reachable local Wi-Fi.
- [ ] Two or more clients connect successfully.
- [ ] Messages appear in real time on other clients.
- [ ] Sender names and timestamps display correctly.
- [ ] Disconnect/reconnect or server-loss behavior is demonstrated.
- [ ] Team can explain network, transport, and application layers.
- [ ] Two application-layer protocol implementations/comparison are ready to explain.
- [ ] Server metrics and two additional features are ready to demonstrate.
- [ ] Three-page design report is prepared for upload/printing.
- [ ] Backup hotspot/network plan is ready.
