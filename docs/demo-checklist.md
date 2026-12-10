# Demo Checklist

## Before the demo

- [ ] Confirm server implementation, transport, port, and startup command.
- [ ] Record the laptop's local IPv4 address.
- [ ] Ensure laptop and phones share a reachable Wi-Fi network.
- [ ] Confirm firewall rules permit the server port.
- [ ] Charge devices and prepare a backup hotspot/network.
- [ ] Start the server and verify its connection log.
- [ ] Confirm the server metrics/statistics display is available.
- [ ] Prepare the two protocol and two additional-feature explanations.
- [ ] Verify the repo link and evaluation slot were submitted. Open the three-page PDF from the repo. V1 does not require a printed copy.
- [ ] Open the client on all four phones using trusted HTTPS. Keep the screens awake.

## Live flow

- [ ] Identify the laptop as server and phones as clients.
- [ ] Connect all four clients with different usernames and confirm the active connection count.
- [ ] Send a message and show real-time arrival on another client.
- [ ] Point out sender and timestamp.
- [ ] Switch conversations, confirm the third phone does not receive a private message, and send a message with tabs, newlines, and Unicode.
- [ ] Register a new user and log in (verify a wrong password is rejected and passwords are not stored in plain text), log in on a second device to confirm full history appears, and restart the server to confirm no accepted messages are lost.
- [ ] Create a group with three members including its creator, send a message, verify offline group catch-up, and confirm group messages never appear in 1-to-1 chats.
- [ ] Run a JSON client and a Compact client together and verify both exchange messages.
- [ ] Toggle airplane mode and switch Wi-Fi off on one phone. Send numbered direct and group messages to it. Restore Wi-Fi without refreshing and verify the messages appear once, in the correct chat.
- [ ] Demonstrate agreed disconnect or connection-loss behavior.
- [ ] Show or explain real-time server metrics/statistics.
- [ ] Explain two application-layer protocol implementations and the selected additional features.
- [ ] Explain shared Wi-Fi, client-server transport, and application message handling.

## If something fails

- [ ] Verify Wi-Fi, laptop LAN IP, port, and firewall.
- [ ] Restart server and reconnect clients.
- [ ] Use the backup network if peer access is blocked.
- [ ] Record any failed check so the team can reproduce it before the evaluation.
