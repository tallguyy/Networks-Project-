import test from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { runScenario, sendReceipt } from "./mohab-harness.mjs";

test("mixed codecs preserve numbered private messages across reconnect and exclude a third account", async () => {
  await runScenario(async ({ connect }) => {
    const sender = await connect("Adam", "json");
    let receiver = await connect("Yassin", "compact");
    const third = await connect("Mohab", "json");
    const text = '  عربي "quotes" {brace} | \\ literal \\n \\t\n\tsecond line  ';
    const message = index => ({ type: "message", id: `number-${index}`, recipient: "Yassin", text: `${index}: ${text}` });
    sender.send(message(0));
    await sender.next("ack", event => event.id === "number-0");
    assert.equal((await receiver.next("message")).event.text, message(0).text);
    await sendReceipt(receiver, "number-0");

    const closed = once(receiver.socket, "close");
    receiver.socket.close();
    await closed;
    await sender.next("presence", event => !event.online.includes("Yassin"));
    for (let i = 1; i <= 12; i++) {
      sender.send(message(i));
      await sender.next("ack", event => event.id === `number-${i}`);
    }
    receiver = await connect("Yassin", "compact", "login");
    const replay = receiver.inbox.filter(entry => entry.event.type === "message").map(entry => entry.event);
    assert.deepEqual(replay.map(event => event.id), Array.from({ length: 13 }, (_, i) => `number-${i}`));
    assert.deepEqual(replay.map(event => event.text), Array.from({ length: 13 }, (_, i) => message(i).text));
    for (let i = 1; i <= 12; i++) await sendReceipt(receiver, `number-${i}`);
    sender.send(message(12));
    await sender.next("ack", event => event.id === "number-12");
    for (const peer of [receiver, third]) {
      peer.send({ type: "ping", id: "settled" });
      await peer.next("pong", event => event.id === "settled");
    }
    assert.equal(third.inbox.filter(entry => entry.event.type === "message").length, 0);
    assert.equal(receiver.inbox.filter(entry => entry.event.id === "number-12").length, 1);
  });
});
