const requiredMessageFields = ["id", "sender", "recipient", "text", "timestamp"];

export function validateEnvelope(message) {
  if (!message || typeof message !== "object") return "Frame must be an object.";
  if (typeof message.type !== "string") return "Frame requires a type.";
  if (message.type === "message") {
    for (const field of requiredMessageFields) {
      if (typeof message[field] !== "string" || message[field] === "") return `Message requires ${field}.`;
    }
    if (message.text.length > 4000) return "Message text is too long.";
  }
  return null;
}

export { encodeFrame, decodeFrame } from "../client/chat-codec.js";
