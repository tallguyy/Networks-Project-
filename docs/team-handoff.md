# Team handoff

- **Adam:** Frontend branch contains contacts, direct and group history, multiline drafting, protocol selection, metrics display, and TXT export. Test the integrated app on phones once the adapter is available.
- **Adham:** Start with `server/server.js` and `server/store.js`. Own recipient acknowledgements, heartbeat timeouts, access control, and LAN verification. Metrics count socket sends until receipt acknowledgements are implemented.
- **Yassin:** Use [the adapter contract](../client/README.md) and [the message protocol](message-protocol.md). Connect the selected protocol, apply presence/groups/metrics events, and implement reconnect, queued sends, acknowledgements, and replay.
- **Mohab:** Use `node --test` for the baseline. Compare JSON and Compact frame size and delivery latency, and measure reconnect recovery time. For the export feature comparison, time manual copying versus export for the same loaded conversation. Record at least ten samples per measurement, report device/network conditions, and commit the final PDF under `reports/`.

Use pull requests for integration. To preserve individual commits, choose **Create a merge commit** when merging. Repository owners can verify each teammate has accepted an invitation with push access under **Settings → Collaborators**.
