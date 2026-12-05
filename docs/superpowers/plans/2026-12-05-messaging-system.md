# CSEN 503 Messaging System Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Deliver a runnable local-Wi-Fi messaging system that lets teammates integrate, test, and demonstrate the CSEN 503 requirements.

**Architecture:** An Express server hosts the existing static client and a WebSocket endpoint. The server persists users, chat memberships, messages, and pending delivery state in a local JSON data store; the client keeps separate conversation state, reconnects automatically, and speaks either JSON or a compact line protocol.

**Tech Stack:** Node.js, Express, `ws`, browser JavaScript, Node test runner.

**Spec:** `docs/architecture.md`, `docs/message-protocol.md`, and the supplied CSEN 503 project specification.

## Global Constraints

- Preserve Adam's existing networking hook names and mobile-first UI.
- Use a laptop LAN IP, not `localhost`, for phone testing.
- Support JSON and compact line application protocols.
- Use message IDs and acknowledgements to avoid duplicate local display.
- Keep implementation intentionally demo-sized, documented, and testable.

## Review Focus

- Reconnect while messages are pending must not duplicate a displayed message.
- A private message must never reach a non-recipient.
- A malformed compact protocol frame must fail without crashing the server.
- Offline history must arrive after identification on reconnect.
- Closed clients must eventually leave active-connection metrics.

### Task 1: Server foundation and protocol module

**Files:** `package.json`, `server/protocol.js`, `server/store.js`, `server/server.js`, `test/protocol.test.js`

- [ ] Write protocol and persistence tests first.
- [ ] Implement JSON/compact frame parsing, message IDs, acknowledgements, and file-backed store.
- [ ] Implement static hosting, WebSocket lifecycle, heartbeat, routing, offline delivery, and metrics.
- [ ] Run the Node test suite.

### Task 2: Client conversations and network integration

**Files:** `client/index.html`, `client/style.css`, `client/app.js`

- [ ] Add tests for client state helpers where practical.
- [ ] Add contact/conversation list, group creation controls, and multiline composer.
- [ ] Replace fake network hooks with WebSocket connection, protocol selection, reconnect, ACK, and duplicate prevention.
- [ ] Run browser syntax checks and server tests.

### Task 3: Documentation, testing, and handoff

**Files:** `README.md`, `TASKS.md`, `docs/message-protocol.md`, `docs/demo-checklist.md`, `docs/testing.md`

- [ ] Document final choices, LAN startup, message contract, V1 checks, metrics, and teammate integration points.
- [ ] Add a repeatable test checklist and performance-data template.
- [ ] Run the full test/build verification and record remaining manual test requirements.
