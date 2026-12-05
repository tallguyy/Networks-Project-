export function conversationFor(message, username) {
  if (typeof message.recipient !== "string" || !message.recipient) return null;
  if (message.recipient.startsWith("group:")) return message.recipient;
  if (message.sender === username) return message.recipient;
  return message.recipient === username ? message.sender : null;
}

export function createConversations(username) {
  const logs = new Map();
  return {
    add(message) {
      if (typeof message?.sender !== "string" || typeof message.text !== "string") return false;
      const key = conversationFor(message, username);
      if (!key) return false;
      const log = logs.get(key) ?? [];
      if (message.id && log.some(item => item.sender === message.sender && item.id === message.id)) return false;
      log.push({ ...message });
      logs.set(key, log);
      return true;
    },
    messages(key) {
      return [...(logs.get(key) ?? [])];
    }
  };
}

export function composeMessage(sender, recipient, text, id, timestamp) {
  if (!sender || !recipient || !text.trim() || text.length > 4000) return null;
  return { type: "message", sender, recipient, text, id, timestamp };
}

export function transcriptText(messages) {
  return messages.map(({ sender, timestamp, text }) => `[${timestamp ?? "Unknown time"}] ${sender}:\n${text}\n`).join("\n");
}
