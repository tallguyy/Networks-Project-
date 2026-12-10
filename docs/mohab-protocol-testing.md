# Mohab's protocol and test notes

## Current protocol contract

- Both application protocols use WebSocket over TCP. The first frame is a plain
  JSON `register` or `login` event with `username`, `password`, and `protocol`.
  The server verifies credentials and sends `welcome` in the selected codec.
- JSON serializes event objects. Compact C2 uses `C2:` plus URL-encoded
  fields: `s.` strings, `n.` numbers, repeated `a.` strings, and
  `e.` empty arrays. Neither format trims chat text. Compare actual UTF-8
  payload sizes, especially for Arabic or punctuation, before claiming a winner.
- `message` carries `id`, `sender`, `recipient`, `text`, and `timestamp`.
  The server sets sender identity. A recipient is an account name or
  `group:<name>`. Reuse the original ID when retrying. `ack` is the server's
  persistence confirmation, while optional `receipt` acknowledges delivery.
- `presence`, `groups`, `metrics`, `ping`/`pong`, `group.create`/
  `group.created`, `history.complete`, and `error` are control events.
  History replays authorized message events with original IDs.

## Verification

- `node --test test/mohab-integration.test.mjs` checks numbered mixed-codec
  direct messages, exact special-character and multiline text, routing
  isolation, authorized replay, and duplicate retry behavior.
- `node tools/mohab-benchmark.mjs reports/mohab-metrics.json` measures application
  frame bytes, sender ACK latency, and last-recipient delivery latency. It runs
  on localhost with a temporary store and three authenticated Node clients.
  Per condition it discards three warmups and retains 12 samples.
- The harness explicitly uses server receipt mode. Browser receipt opt-in is
  a separate integration check. Local socket closure and re-login do not
  establish that a mobile browser recovers automatically from airplane mode.

## Physical demo checklist

- [ ] Confirm all four phones can reach HTTPS with the verified demo certificate.
- [ ] Use JSON and Compact, exchange private messages both ways, and confirm
      that a third account sees none.
- [ ] Send Arabic, quotes, braces, pipes, backslashes, literal backslash-n and
      backslash-t, and actual tabs/newlines. Confirm each message is exact.
- [ ] Send numbered direct and group messages during airplane mode with Wi-Fi
      off. Restore Wi-Fi without refreshing. Confirm no gaps or duplicate bubbles.
- [ ] Time the active connection count dropping and show the remaining phones
      still chatting. Test clean browser close as well.
- [ ] Demonstrate a three-member group, wrong-password rejection, second-device
      history, and history after server restart.
- [ ] Record device and network conditions, demo steps, and any failures.
