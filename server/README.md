# Server accounts, history and secure LAN setup

## Authentication

Send the first WebSocket event as JSON:

```json
{"type":"register","username":"Adham","password":"choose-a-strong-password","protocol":"json"}
```

For an existing account use `type: "login"`. JSON and Compact are supported;
welcome is encoded in the requested codec only after authentication succeeds.
Passwords require at least 8 characters and at most 256 UTF-8 bytes. Passwords
are never stored: the adjacent `<CHAT_DATA_FILE>.accounts.json` holds a random
16-byte salt and scrypt hash per account (N=32768, r=8, p=1, 64-byte output).
Keep this file private and back it up together with message data. Registration
is persisted atomically before welcome. Wrong passwords, missing accounts,
duplicate registration, and username-only `hello` are rejected. Auth attempts
are bounded per socket/address and in concurrent work. Multiple devices can
log into the same account; the online roster deduplicates usernames.

The current integration frontend already sends register/login/password/protocol.
Use its Log in or Register modes. Its legacy username-only mode is intentionally
rejected. This server branch does not copy or change the team's frontend files;
merge the server changes with `integration/full-messaging-system` for the latest
account UI. Compatibility was checked with that branch's actual transport.

## Secure phone access (HTTPS/WSS)

Node.js 22/24 is recommended. The server has no npm dependencies. OpenSSL is
needed only to generate the private LAN demonstration certificates (Git for
Windows bundles it); set OPENSSL to an executable path if necessary.

1. Put the laptop and phones on the same trusted private Wi-Fi. Find the laptop's
   Wi-Fi IPv4 with `ipconfig`. It was `192.168.3.10` when this work was tested;
   check again if networks change.
2. Generate an IP-valid certificate and private demonstration CA:

   ```powershell
   node server/create-lan-certificate.js 192.168.3.10
   ```

3. The script prints the CA SHA-256 fingerprint. Transfer **only**
   `server/data/tls/ca.pem` to the demo phones over a trusted channel, verify
   the fingerprint, and explicitly install/trust it as a CA. iPhones may
   require enabling full certificate trust after installing the profile;
   Android may use the certificate/security settings. Do not bypass browser
   certificate errors. Keep `ca-key.pem` and `server-key.pem` on the laptop.
   Remove the demonstration CA trust from phones after the assessment.
4. Start the server in PowerShell:

   ```powershell
   $env:TLS_KEY_FILE = './server/data/tls/server-key.pem'
   $env:TLS_CERT_FILE = './server/data/tls/server.pem'
   $env:CHAT_DATA_FILE = './server/data/accounts-messages.json'
   $env:PORT = '3000'
   node server/server.js
   ```

5. Open `https://192.168.3.10:3000` on phones. The team's current transport
   automatically uses WSS for an HTTPS page. Test `/health` first, then register,
   log in and chat. If Windows Firewall requires a rule, scope inbound TCP 3000
   to the Private profile and Local subnet. Do not disable the firewall.
6. Use a fresh certificate output directory and the updated IP when changing
   networks; do not overwrite existing CA keys. Certificates expire deliberately
   (CA: 30 days, server: 14 days). A publicly trusted certificate can instead be
   supplied through the same TLS variables.

Without TLS the CLI binds only to `127.0.0.1` for local development. LAN account
requests over plaintext WS are rejected server-side, including clients that
bypass the frontend's check. TLS terminates directly in Node; forwarded headers
are not trusted as proof of encryption. Set both TLS variables or neither.
The private keys/certificates under `server/data/` are ignored by Git.

## Full history

After successful login/register, the server sends welcome, roster and group
membership, then the account's full authorized history as individual `message`
events followed by `history.complete`. This works with the existing JSON and
Compact codecs and the client's message-ID deduplication. Original IDs,
senders, text, recipients, and timestamps are preserved. Internal delivery
markers are not exposed. Direct history includes sent and received messages;
group history includes only groups of which the authenticated account is a
member. Group membership is immutable in the current API. Unrelated messages
are excluded. Replay is independent of prior socket-delivery/receipt markers,
so a second device can restore already-delivered conversations.

Messages and groups persist in CHAT_DATA_FILE; hashes persist alongside it.
Back up/restore both files together. Unauthenticated users never receive
history. Old username-only demonstration data has no verified account ownership:
startup refuses to attach it to newly registered accounts. Archive the old
file and choose a new CHAT_DATA_FILE; do not silently assign old private chats
to whoever registers a matching name.

Live sender identity is bound to the authenticated socket; group sends require
membership. Optional `receiptAcks: true` still enables recipient receipts with
`{"type":"receipt","id":"original-id"}` in the selected codec. Full history
replay is always available regardless of receipt mode. Metrics distinguish
message socket sends from persisted recipient receipts.

## Stale connections

Idle timeout is **9500 ms**, checked every **250 ms**. A silent connection should
therefore be removed about 9.5-9.75 seconds after its last frame, plus event-loop
scheduling. Authentication must complete before the separate 8-second hello
window expires. The team's 3-second application heartbeat keeps active clients
alive. Removal of one stale socket does not stop unrelated connections. Real
phone sleep/Wi-Fi loss can differ from a silent simulated client and needs the
physical-device check below.

## Verification

Run `node --test` (Node.js 22+ for the built-in WebSocket test client). TLS tests
generate temporary certificates with OpenSSL, verify HTTPS and WSS with a
trusted CA, and reject a WSS connection without CA trust. Tests also cover salted
hash storage, bad-password and guest rejection, second-session authorized
history, reload from disk after server restart, and the real default ~10-second
idle interval while other clients send messages. No test installs system trust.

Physical acceptance still requires your devices:
- Trust the demo CA and confirm HTTPS/WSS without warnings on all phones.
- Log into the same account on a second phone and compare direct/group history.
- Restart the laptop server and log in again; verify the same message IDs/history.
- Disconnect Wi-Fi on one phone; confirm roster removal near ten seconds while
  other phones continue chatting, then restore Wi-Fi and verify reconnect.

This remains a classroom LAN server: local files are plaintext, accounts have
no password-reset/recovery flow, and one Node process owns the data files.
