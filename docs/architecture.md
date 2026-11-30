# Architecture

## Purpose

The system demonstrates a real-time client-server messaging application on a shared local Wi-Fi network.

```text
┌───────────────────────┐        ┌──────────────────────┐
│ Phone web client      │        │ Laptop server        │
│ - Adam's UI           │◀──────▶│ - connections        │
│ - Yassin's networking │  LAN   │ - validation         │
└───────────────────────┘        │ - message relay      │
                                 └──────────────────────┘
┌───────────────────────┐                  ▲
│ Other phone clients   │──────────────────┘
└───────────────────────┘
```

## Layer mapping

| Course layer | Demonstration |
| --- | --- |
| Network / Link | Phones and laptop share Wi-Fi and use the laptop's LAN address. |
| Transport | Client-server connections/sockets carry events and messages. Choice is **TBD**. |
| Application | The application interprets connect, message, error, and disconnect events. Protocol is **TBD**. |

## Components and contracts

- **Client UI:** identity entry, connection status, chat history, message entry, and timestamps.
- **Client communication:** connects, sends/receives objects, and manages errors/reconnection.
- **Server:** accepts clients, validates objects, and relays messages.
- **Protocol/testing:** keeps field names and tests aligned across components.

Adam's UI already exposes `networkConnect(username)`, `networkDisconnect()`, `networkSend(message)`, `window.receiveNetworkMessage(message)`, and `window.setConnectionState(false)`. The endpoint, event names, validation, delivery scope, and reconnect policy remain **TBD**.
