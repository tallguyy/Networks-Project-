import test from "node:test";
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { attachWebSocket, MAX_MESSAGE_BYTES } from "../server/websocket.js";

function setup() {
  const socket = new EventEmitter();
  const writes = [], texts = [];
  socket.write = body => writes.push(body);
  socket.end = body => { writes.push(body); socket.emit("close"); };
  socket.destroy = () => socket.emit("close");
  const ws = attachWebSocket(socket, { onText: text => texts.push(text) });
  return { ...ws, writes, texts };
}
function masked(text, opcode = 1, final = true) {
  const body = Buffer.from(text), mask = Buffer.from([1, 2, 3, 4]);
  const header = body.length < 126 ? Buffer.from([(final ? 128 : 0) | opcode, 128 | body.length]) : Buffer.from([(final ? 128 : 0) | opcode, 254, body.length >> 8, body.length & 255]);
  for (let i = 0; i < body.length; i++) body[i] ^= mask[i % 4];
  return Buffer.concat([header, mask, body]);
}
test("split TCP chunks, fragmented UTF-8 and interleaved ping are handled", () => {
  const ws = setup(), bytes = Buffer.from("مرحبا");
  const input = Buffer.concat([masked(bytes.subarray(0, 3), 1, false), masked("ping", 9), masked(bytes.subarray(3), 0), masked("second")]);
  for (const byte of input) ws.consume(Buffer.from([byte]));
  assert.deepEqual(ws.texts, ["مرحبا", "second"]);
  assert.equal(ws.writes[0][0], 0x8a); assert.equal(ws.writes[0].subarray(2).toString(), "ping");
});
test("unmasked frames, unexpected continuations and invalid UTF-8 close the socket", () => {
  for (const [input, code] of [[Buffer.from([0x81, 1, 65]), 1002], [masked("bad", 0), 1002], [masked(Buffer.from([0xff])), 1007]]) {
    const ws = setup(); ws.consume(input);
    assert.equal(ws.writes[0].readUInt16BE(2), code); assert.deepEqual(ws.texts, []);
  }
});
test("extended payloads work and oversized declared lengths are rejected before buffering", () => {
  const ws = setup(); ws.consume(masked("x".repeat(1000))); assert.equal(ws.texts[0].length, 1000);
  const huge = Buffer.alloc(10); huge[0] = 0x81; huge[1] = 255; huge.writeBigUInt64BE(BigInt(MAX_MESSAGE_BYTES + 1), 2);
  const rejected = setup(); rejected.consume(huge); assert.equal(rejected.writes[0].readUInt16BE(2), 1009);
});
