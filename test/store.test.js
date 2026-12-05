import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { MessageStore } from "../server/store.js";

test("offline private messages are delivered once after recipient reconnects", async () => {
  const directory = await mkdtemp(join(tmpdir(), "csen503-"));
  try {
    const store = new MessageStore(join(directory, "messages.json"));
    await store.load();
    await store.saveMessage({ id: "m-1", type: "message", sender: "adam", recipient: "yassin", text: "offline", timestamp: "2026-12-05T10:00:00.000Z" });
    assert.equal((await store.pendingFor("yassin")).length, 1);
    await store.markDelivered("m-1", "yassin");
    assert.equal((await store.pendingFor("yassin")).length, 0);
  } finally { await rm(directory, { recursive: true, force: true }); }
});

test("group messages are pending for each group member except sender", async () => {
  const directory = await mkdtemp(join(tmpdir(), "csen503-"));
  try {
    const store = new MessageStore(join(directory, "messages.json"));
    await store.load();
    await store.createGroup("team", "adam", ["yassin", "mohab"]);
    assert.equal(await store.createGroup("two", "adam", ["yassin"]), false);
    assert.deepEqual(store.groupsFor("yassin"), ["team"]);
    await store.saveMessage({ id: "m-2", type: "message", sender: "adam", recipient: "group:team", text: "group", timestamp: "2026-12-05T10:00:00.000Z" });
    assert.equal((await store.pendingFor("yassin")).length, 1);
    assert.equal((await store.pendingFor("mohab")).length, 1);
    assert.equal((await store.pendingFor("adam")).length, 0);
  } finally { await rm(directory, { recursive: true, force: true }); }
});

test("concurrent message writes survive a reload in order", async () => {
  const directory = await mkdtemp(join(tmpdir(), "csen503-"));
  try {
    const file = join(directory, "messages.json");
    const store = new MessageStore(file);
    await store.load();
    const ids = Array.from({ length: 20 }, (_, index) => String(index));
    await Promise.all(ids.map(id => store.saveMessage({ id, sender: "adam", recipient: "yassin", text: id })));
    const reopened = new MessageStore(file);
    await reopened.load();
    assert.deepEqual((await reopened.pendingFor("yassin")).map(message => message.id), ids);
  } finally { await rm(directory, { recursive: true, force: true }); }
});
