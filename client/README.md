# Adam Frontend - CSEN 503 Messaging Project

## Adam's part
Frontend / UI for the mobile-friendly client.

## Already implemented
- Username input
- Connect/disconnect UI
- Connection status
- Incoming/outgoing chat bubbles
- Timestamps
- Send box/button
- Auto-scroll
- Responsive phone layout
- Fake replies so Adam can test without the real server
- Integration hooks for Yassin

## Test it
Open `index.html`, enter `Adam`, press Connect, and send messages.

## Yassin integration
Replace these functions in `app.js`:
- `networkConnect(username)`
- `networkDisconnect()`
- `networkSend(message)`

When a real server message arrives, call:

```js
window.receiveNetworkMessage({
  sender: "Mohab",
  text: "hello",
  timestamp: new Date().toISOString()
});
```

If the connection drops:

```js
window.setConnectionState(false);
```

## Suggested message structure

```json
{
  "type": "message",
  "sender": "Adam",
  "text": "Hello",
  "timestamp": "2026-12-01T01:20:00.000Z"
}
```
