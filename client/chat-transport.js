import { decodeFrame, encodeFrame } from "./chat-codec.js";

function stripUndefined(payload) {
  return Object.fromEntries(
    Object.entries(payload).filter(([, value]) => value !== undefined)
  );
}

export function defaultSocketUrl(loc = globalThis.location) {
  const scheme = loc?.protocol === "https:" ? "wss:" : "ws:";
  return `${scheme}//${loc?.host || "localhost:3000"}`;
}

function browserHooks() {
  return {
    receiveNetworkMessage: message => globalThis.receiveNetworkMessage?.(message),
    receiveNetworkHistory: batch => globalThis.receiveNetworkHistory?.(batch),
    setConnectionState: state => globalThis.setConnectionState?.(state),
    updateUsers: roster => globalThis.updateUsers?.(roster),
    updateGroups: names => globalThis.updateGroups?.(names),
    updateMetrics: data => globalThis.updateMetrics?.(data)
  };
}

function buildRoster(users, online) {
  const names = Array.isArray(users) ? users : [];
  const onlineSet = new Set(Array.isArray(online) ? online : []);
  return names.map(username => ({
    username,
    online: onlineSet.has(username)
  }));
}

export function createChatTransport({
  createSocket = url => new WebSocket(url),
  getUrl = defaultSocketUrl,
  hooks = browserHooks()
} = {}) {
  let socket = null;
  let activeProtocol = "json";
  let requestedProtocol = "json";
  let handshaked = false;
  let manualClose = false;
  let pendingHandshake = null;

  function closeSocket() {
    if (!socket) return;
    const closing = socket;
    socket = null;
    closing.close?.();
  }

  function finishHandshake(ok, value) {
    if (!pendingHandshake) return;
    const { resolve, reject } = pendingHandshake;
    pendingHandshake = null;
    if (ok) resolve(value);
    else reject(new Error(value));
  }

  function handleServerEvent(event) {
    if (!event || typeof event !== "object") return;

    switch (event.type) {
      case "welcome":
        activeProtocol = requestedProtocol;
        handshaked = true;
        finishHandshake(true, true);
        break;

      case "presence":
        hooks.updateUsers(buildRoster(event.users, event.online));
        break;

      case "groups":
        hooks.updateGroups(Array.isArray(event.names) ? event.names : []);
        break;

      case "metrics":
        hooks.updateMetrics(event);
        break;

      case "message":
        hooks.receiveNetworkMessage(event);
        break;

      case "error":
        finishHandshake(false, event.message || "Server rejected the connection.");
        break;

      default:
        break;
    }
  }

  function connect(username, protocol = "json") {
    disconnect();

    requestedProtocol = protocol === "compact" ? "compact" : "json";
    activeProtocol = "json";
    handshaked = false;
    manualClose = false;

    const currentSocket = createSocket(getUrl());
    socket = currentSocket;

    return new Promise((resolve, reject) => {
      pendingHandshake = { resolve, reject };

      currentSocket.addEventListener("open", () => {
        if (socket !== currentSocket) return;
        // hello is always sent as plain JSON before switching codecs
        currentSocket.send(
          JSON.stringify({
            type: "hello",
            username,
            protocol: requestedProtocol
          })
        );
      });

      currentSocket.addEventListener("message", event => {
        if (socket !== currentSocket) return;
        try {
          const raw = typeof event.data === "string" ? event.data : String(event.data);
          const codec = !handshaked && raw.startsWith("C2:") ? "compact" : activeProtocol;
          handleServerEvent(decodeFrame(raw, codec));
        } catch {
          return;
        }
      });

      currentSocket.addEventListener("error", () => {
        if (socket !== currentSocket) return;
        finishHandshake(false, "WebSocket connection error.");
      });

      currentSocket.addEventListener("close", () => {
        if (socket !== currentSocket) return;
        const wasHandshaked = handshaked;
        const wasManual = manualClose;
        socket = null;
        handshaked = false;
        finishHandshake(false, "WebSocket connection closed.");
        if (wasHandshaked && !wasManual) {
          hooks.setConnectionState(false);
        }
      });
    });
  }

  function disconnect() {
    manualClose = true;
    handshaked = false;
    finishHandshake(false, "Disconnected by user.");
    closeSocket();
  }

  function send(event) {
    if (!socket || !handshaked || socket.readyState !== 1) {
      return Promise.reject(new Error("Not connected to the server."));
    }
    const frame = encodeFrame(stripUndefined(event), activeProtocol);
    socket.send(frame);
    return Promise.resolve();
  }

  return { connect, disconnect, send };
}

if (typeof window !== "undefined") {
  window.chatTransport = createChatTransport();
}
