import { composeMessage, conversationFor, createConversations, transcriptText } from "./chat-state.js";

const byId = id => document.getElementById(id);
const usernameInput = byId("username");
const connectButton = byId("connectBtn");
const accountMode = byId("accountMode");
const passwordInput = byId("password");
const conversation = byId("conversation");
const composer = byId("messageInput");
const messages = byId("messages");
const hint = byId("identityHint");
const contacts = new Map();
const groups = new Set();
const unread = new Map();
const drafts = new Map();
let username = "";
let connected = false;
let hasSession = false;
let connecting = false;
let selected = "";
let chats = createConversations("");

function renderControls() {
  conversation.disabled = !username || !conversation.options.length;
  composer.disabled = byId("sendBtn").disabled = !connected || !selected;
  byId("groupPanel").hidden = !connected || !contacts.size;
  byId("exportChat").disabled = !selected || !chats.messages(selected).length;
}

function renderConversations() {
  const options = [new Option("Choose a conversation", "")];
  for (const [name, online] of contacts) {
    options.push(new Option(`${name}${online ? " · Online" : " · Offline"}${unread.has(name) ? ` (${unread.get(name)} new)` : ""}`, name));
  }
  for (const key of groups) {
    options.push(new Option(`${key.slice(6)} · Group${unread.has(key) ? ` (${unread.get(key)} new)` : ""}`, key));
  }
  conversation.replaceChildren(...options);
  conversation.value = selected;
  renderControls();
}

function messageRow(message) {
  const row = document.createElement("div");
  row.className = `message-row ${message.sender === username ? "outgoing" : "incoming"}`;
  const bubble = document.createElement("div");
  bubble.className = "message-bubble";
  const meta = document.createElement("div");
  meta.className = "message-meta";
  const sender = document.createElement("strong");
  sender.textContent = message.sender;
  const time = document.createElement("time");
  const date = new Date(message.timestamp);
  if (Number.isFinite(date.getTime())) {
    time.dateTime = date.toISOString();
    time.textContent = date.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  }
  const body = document.createElement("p");
  body.className = "message-text";
  body.textContent = message.text;
  meta.append(sender, time);
  bubble.append(meta, body);
  row.append(bubble);
  return row;
}

function renderHistory() {
  messages.setAttribute("aria-label", selected ? `Chat history with ${selected.replace(/^group:/, "")}` : "Chat history");
  const log = chats.messages(selected);
  messages.replaceChildren(...log.map(messageRow));
  if (!log.length) {
    const placeholder = document.createElement("p");
    placeholder.className = "empty-state";
    placeholder.textContent = selected ? "No messages yet." : "Choose a contact or group to see its messages.";
    messages.append(placeholder);
  }
  messages.scrollTop = messages.scrollHeight;
  renderControls();
}

byId("exportChat").addEventListener("click", () => {
  const log = chats.messages(selected);
  if (!log.length) return;
  const url = URL.createObjectURL(new Blob([transcriptText(log)], { type: "text/plain;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = `chat-${selected.replace(/[^\p{L}\p{N}_-]/gu, "-")}.txt`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
});

function updateMetrics(data) {
  for (const id of ["activeConnections", "deliveredMessages", "uptimeSeconds"]) {
    const value = data?.[id];
    byId(id).textContent = Number.isFinite(value) && value >= 0
      ? `${value}${id === "uptimeSeconds" ? " s" : ""}`
      : "—";
  }
}

function selectConversation(key) {
  if (selected) drafts.set(selected, composer.value);
  selected = key;
  unread.delete(key);
  composer.value = drafts.get(key) ?? "";
  renderConversations();
  renderHistory();
}

function setConnectionState(value) {
  connected = Boolean(value);
  byId("statusDot").classList.toggle("connected", connected);
  byId("statusDot").classList.toggle("disconnected", !connected);
  byId("statusText").textContent = connected ? "Connected" : hasSession ? "Reconnecting…" : "Disconnected";
  if (!connected) updateMetrics(null);
  hint.textContent = connected ? `Connected as ${username} · ${window.chatTransport ? "Live" : "Local preview"}`
    : hasSession ? "Waiting for the connection to return." : "Connect to send messages.";
  renderIdentityControls();
  renderControls();
}

function renderIdentityControls() {
  const locked = connecting || hasSession;
  const usesPassword = accountMode.value !== "guest";
  byId("passwordField").hidden = !usesPassword || hasSession;
  passwordInput.disabled = locked || !usesPassword;
  passwordInput.autocomplete = accountMode.value === "register" ? "new-password" : "current-password";
  usernameInput.disabled = accountMode.disabled = byId("protocol").disabled = locked;
  connectButton.disabled = connecting;
  connectButton.textContent = connecting ? "Connecting…" : hasSession ? "Disconnect"
    : { guest: "Connect", login: "Log in", register: "Register" }[accountMode.value];
}

function receiveNetworkMessage(message) {
  if (!username || !message) return false;
  // Older direct-message callers omitted recipient. Group traffic needs its group key.
  const envelope = { ...message, recipient: message.recipient ?? username };
  if (!chats.add(envelope)) return false;
  const key = conversationFor(envelope, username);
  if (key.startsWith("group:")) groups.add(key);
  else if (!contacts.has(key)) contacts.set(key, false);
  if (key === selected) {
    renderHistory();
  } else if (envelope.sender !== username) {
    unread.set(key, (unread.get(key) ?? 0) + 1);
  }
  renderConversations();
  return true;
}

function setNetworkContacts(roster) {
  for (const name of contacts.keys()) contacts.set(name, false);
  for (const { username: name, online } of roster) {
    if (typeof name === "string" && name && name !== username && !name.startsWith("group:")) {
      contacts.set(name, online === true);
    }
  }
  renderConversations();
}

function setNetworkGroups(names) {
  for (const name of names) if (typeof name === "string" && name) groups.add(`group:${name}`);
  renderConversations();
}

function messageId() {
  // crypto.randomUUID is unavailable on some plain-HTTP LAN origins.
  return Array.from(crypto.getRandomValues(new Uint8Array(16)), byte => byte.toString(16).padStart(2, "0")).join("");
}

const previewTransport = {
  connect() {
    setNetworkContacts(["Yassin", "Adham", "Mohab", "Adam"].map(name => ({ username: name, online: true })));
    return true;
  },
  disconnect() {
    setNetworkContacts([]);
  },
  send(event) {
    if (event.type !== "message" || event.recipient.startsWith("group:")) return;
    receiveNetworkMessage({ ...event, id: messageId(), sender: event.recipient, recipient: event.sender, text: `Preview reply:\n${event.text}` });
  }
};

function transport() { return window.chatTransport ?? previewTransport; }
async function networkConnect(name, protocol, credentials) {
  if (credentials && !window.chatTransport) throw new Error("Account access requires a live server.");
  return transport().connect(name, protocol, credentials);
}
async function networkDisconnect() { return transport().disconnect(); }
async function networkSend(event) { return transport().send(event); }

Object.assign(window, {
  receiveNetworkMessage,
  setConnectionState,
  setNetworkContacts,
  setNetworkGroups,
  updateUsers: setNetworkContacts,
  updateGroups: setNetworkGroups,
  updateMetrics,
  receiveNetworkHistory(batch) { for (const message of batch) receiveNetworkMessage(message); }
});

accountMode.addEventListener("change", () => {
  passwordInput.value = "";
  renderIdentityControls();
});

function resetConversations(name) {
  contacts.clear();
  groups.clear();
  unread.clear();
  drafts.clear();
  username = name;
  chats = createConversations(name);
  selected = "";
  composer.value = "";
  byId("groupForm").reset();
  byId("groupPanel").open = false;
  renderConversations();
  renderHistory();
}

byId("identityForm").addEventListener("submit", async event => {
  event.preventDefault();
  if (connecting) return;
  try {
    if (hasSession) {
      await networkDisconnect();
      hasSession = false;
      resetConversations("");
      setConnectionState(false);
      return;
    }
    const name = usernameInput.value.trim();
    if (!name || name.startsWith("group:")) {
      hint.textContent = "Enter a username that does not begin with group:.";
      usernameInput.focus();
      return;
    }
    const action = accountMode.value;
    const credentials = action === "guest" ? undefined : { action, password: passwordInput.value };
    if (credentials && !credentials.password) {
      hint.textContent = "Enter your password.";
      passwordInput.focus();
      return;
    }
    const protocol = byId("protocol").value;
    connecting = true;
    renderIdentityControls();
    resetConversations(name);
    if (await networkConnect(name, protocol, credentials) === false) throw new Error("Connection failed.");
    hasSession = true;
    setConnectionState(true);
  } catch (error) {
    if (!hasSession) resetConversations("");
    setConnectionState(false);
    hint.textContent = error.message === "Identify with hello first."
      ? "This server is not ready for registration or login."
      : error.message || "Could not connect. Try again.";
  } finally {
    connecting = false;
    passwordInput.value = "";
    renderIdentityControls();
  }
});

conversation.addEventListener("change", () => selectConversation(conversation.value));
byId("messageForm").addEventListener("submit", async event => {
  event.preventDefault();
  if (!connected) return;
  const key = selected;
  const profile = chats;
  const message = composeMessage(username, key, composer.value, messageId(), new Date().toISOString());
  if (!message) return;
  composer.value = "";
  drafts.delete(key);
  try {
    await networkSend(message);
    if (profile === chats) receiveNetworkMessage(message);
  } catch {
    if (profile !== chats) return;
    hint.textContent = "Message could not be sent.";
    const currentDraft = selected === key ? composer.value : drafts.get(key);
    const restored = currentDraft ? `${message.text}\n${currentDraft}` : message.text;
    if (selected === key) composer.value = restored;
    else drafts.set(key, restored);
  }
});

byId("groupPanel").addEventListener("toggle", () => {
  if (!byId("groupPanel").open) return;
  const members = byId("groupMembers");
  members.replaceChildren();
  for (const name of contacts.keys()) {
    const label = document.createElement("label");
    const checkbox = document.createElement("input");
    checkbox.type = "checkbox";
    checkbox.name = "members";
    checkbox.value = name;
    label.append(checkbox, document.createTextNode(name));
    members.append(label);
  }
});

byId("groupForm").addEventListener("submit", async event => {
  event.preventDefault();
  if (!connected) return;
  const profile = chats;
  const fields = new FormData(event.currentTarget);
  const name = byId("groupName").value.trim();
  const members = fields.getAll("members");
  if (!name || members.length < 2 || groups.has(`group:${name}`)) {
    hint.textContent = "Choose a new group name and at least two other members.";
    return;
  }
  byId("createGroup").disabled = true;
  try {
    await networkSend({ type: "group.create", name, members });
    if (profile !== chats) return;
    setNetworkGroups([name]);
    selectConversation(`group:${name}`);
    byId("groupPanel").open = false;
    byId("groupForm").reset();
  } catch {
    if (profile === chats) hint.textContent = "Could not create the group. Try again.";
  } finally {
    byId("createGroup").disabled = false;
  }
});

renderConversations();
renderHistory();
