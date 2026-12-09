# Team handoff

- **Adam:** Frontend branch contains contacts, direct and group history, multiline drafting, protocol selection, metrics display, TXT export, and account controls. Verify the account flow and chat on phones after the server is ready.
- **Adham:** Start with `server/server.js` and `server/store.js`. Own user registration/login with hashed passwords and full persistent history retrieval across devices and server restarts, plus recipient acknowledgements, heartbeat timeouts, access control, and LAN verification. Metrics count socket sends until receipt acknowledgements are implemented.
- **Yassin:** The WebSocket adapter, reconnect, and sender ACK tracking are integrated. Validate account reconnect, recipient acknowledgements and replay with Adham against [the message protocol](message-protocol.md).
- **Mohab:** Use `node --test` for the baseline. Compare JSON and Compact frame size and delivery latency, and measure reconnect recovery time. For the additional-feature comparison, compare persistent disk-backed storage versus in-memory delivery latency (and/or 1-to-1 versus group fan-out latency). Record at least ten samples per measurement, report device/network conditions, and commit the final PDF under `reports/`.

Use pull requests for integration. To preserve individual commits, choose **Create a merge commit** when merging. Repository owners can verify each teammate has accepted an invitation with push access under **Settings → Collaborators**.
