import { TextDecoder } from "node:util";

export const MAX_MESSAGE_BYTES = 64 * 1024;
const decoder = new TextDecoder("utf-8", { fatal: true });

export function frame(payload, opcode = 1) {
  const body = Buffer.from(payload);
  let head;
  if (body.length < 126) head = Buffer.from([0x80 | opcode, body.length]);
  else if (body.length <= 65535) {
    head = Buffer.alloc(4); head[0] = 0x80 | opcode; head[1] = 126; head.writeUInt16BE(body.length, 2);
  } else {
    head = Buffer.alloc(10); head[0] = 0x80 | opcode; head[1] = 127; head.writeBigUInt64BE(BigInt(body.length), 2);
  }
  return Buffer.concat([head, body]);
}

// Incremental RFC 6455 reader: TCP chunks need not align with WebSocket frames.
export function attachWebSocket(socket, { onText, onActivity = () => {} }) {
  let buffered = Buffer.alloc(0), fragments = [], messageBytes = 0, fragmenting = false, closed = false;
  function close(code = 1000) {
    if (closed) return;
    closed = true;
    const body = Buffer.alloc(2); body.writeUInt16BE(code);
    socket.end(frame(body, 8));
    const timer = setTimeout(() => socket.destroy(), 1000); timer.unref();
    socket.once("close", () => clearTimeout(timer));
  }
  function consume(chunk) {
    if (closed) return;
    buffered = Buffer.concat([buffered, chunk]);
    while (buffered.length >= 2 && !closed) {
      const first = buffered[0], second = buffered[1], opcode = first & 15, final = Boolean(first & 128);
      if ((first & 112) || !(second & 128) || ![0, 1, 2, 8, 9, 10].includes(opcode)) return close(1002);
      let length = second & 127, offset = 2;
      if (length === 126) {
        if (buffered.length < 4) return;
        length = buffered.readUInt16BE(2); offset = 4;
        if (length < 126) return close(1002);
      } else if (length === 127) {
        if (buffered.length < 10) return;
        const large = buffered.readBigUInt64BE(2);
        if (large < 65536n || (large >> 63n)) return close(1002);
        if (large > BigInt(MAX_MESSAGE_BYTES)) return close(1009);
        length = Number(large); offset = 10;
      }
      if (opcode >= 8 && (!final || length > 125)) return close(1002);
      if (length > MAX_MESSAGE_BYTES || (opcode < 8 && messageBytes + length > MAX_MESSAGE_BYTES)) return close(1009);
      if (buffered.length < offset + 4 + length) return;
      const mask = buffered.subarray(offset, offset + 4);
      const body = Buffer.from(buffered.subarray(offset + 4, offset + 4 + length));
      for (let i = 0; i < body.length; i++) body[i] ^= mask[i % 4];
      buffered = buffered.subarray(offset + 4 + length);
      onActivity();
      if (opcode === 8) {
        if (length === 1) return close(1002);
        if (length >= 2) {
          const code = body.readUInt16BE(0);
          if (!(code >= 1000 && code <= 1014 && ![1004, 1005, 1006].includes(code)) && !(code >= 3000 && code <= 4999)) return close(1002);
          try { decoder.decode(body.subarray(2)); } catch { return close(1007); }
        }
        return close();
      }
      if (opcode === 9) { socket.write(frame(body, 10)); continue; }
      if (opcode === 10) continue;
      if (opcode === 2) return close(1003);
      if ((opcode === 0 && !fragmenting) || (opcode === 1 && fragmenting)) return close(1002);
      fragments.push(body); messageBytes += length;
      if (!final) { fragmenting = true; continue; }
      let text;
      try { text = decoder.decode(Buffer.concat(fragments)); } catch { return close(1007); }
      fragments = []; messageBytes = 0; fragmenting = false;
      onText(text);
    }
  }
  socket.on("data", consume);
  return { consume, close };
}
