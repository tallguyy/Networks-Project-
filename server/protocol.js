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

export function encodeFrame(message, protocol = "json") {
  if (protocol === "compact") return `C1:${Buffer.from(JSON.stringify(message)).toString("base64url")}`;
  return JSON.stringify({ ...message, protocol: "json" });
}

export function decodeFrame(frame, protocol = "json") {
  if (typeof frame !== "string") throw new Error("Frame must be text.");
  try {
    return protocol === "compact" || frame.startsWith("C1:")
      ? JSON.parse(Buffer.from(frame.slice(3), "base64url").toString("utf8"))
      : JSON.parse(frame);
  } catch {
    throw new Error("Malformed protocol frame.");
  }
}
