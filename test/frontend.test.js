import test from "node:test";
import assert from "node:assert/strict";
import { conversationFor, createConversations, composeMessage, transcriptText } from "../client/chat-state.js";

test("conversation exports preserve multiline content and include sender and date", () => {
  assert.equal(transcriptText([{ sender: "Adam", timestamp: "2026-12-05T12:00:00Z", text: "hi\n\tthere" }]), "[2026-12-05T12:00:00Z] Adam:\nhi\n\tthere\n");
});

test("direct messages stay in separate logs and unrelated messages are rejected", () => {
  const chats = createConversations("Adam");
  chats.add({ id: "1", sender: "Yassin", recipient: "Adam", text: "one" });
  chats.add({ id: "2", sender: "Adam", recipient: "Adham", text: "two" });
  assert.equal(chats.add({ id: "3", sender: "Adham", recipient: "Yassin", text: "other" }), false);
  assert.deepEqual(chats.messages("Yassin").map(item => item.text), ["one"]);
  assert.deepEqual(chats.messages("Adham").map(item => item.text), ["two"]);
});

test("group messages use the group log and a replay adds no duplicate", () => {
  const chats = createConversations("Adam");
  const message = { id: "1", sender: "Yassin", recipient: "group:Team", text: "group" };
  assert.equal(conversationFor(message, "Adam"), "group:Team");
  assert.equal(chats.add(message), true);
  assert.equal(chats.add(message), false);
  assert.equal(chats.messages("group:Team").length, 1);
  assert.equal(chats.messages("Yassin").length, 0);
});

test("composer preserves tabs and newlines while rejecting blank drafts", () => {
  const text = "\n\thello | café 👋\n";
  const message = composeMessage("Adam", "Yassin", text, "client-1", "2026-12-05T01:20:00Z");
  assert.deepEqual(message, { type: "message", sender: "Adam", recipient: "Yassin", text, id: "client-1", timestamp: "2026-12-05T01:20:00Z" });
  assert.equal(composeMessage("Adam", "Yassin", " \t\n"), null);
});
