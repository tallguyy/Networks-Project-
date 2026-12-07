import { decodeFrame, encodeFrame } from "./chat-codec.js";

const DEFAULT_TIMEOUT_MS = 8000;
const DEFAULT_HEARTBEAT_INTERVAL_MS = 3000;
const DEFAULT_HEARTBEAT_TIMEOUT_MS = 7500;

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
  hooks = browserHooks(),
  handshakeTimeoutMs = DEFAULT_TIMEOUT_MS,
  requestTimeoutMs = DEFAULT_TIMEOUT_MS,
  heartbeatIntervalMs = DEFAULT_HEARTBEAT_INTERVAL_MS,
  heartbeatTimeoutMs = DEFAULT_HEARTBEAT_TIMEOUT_MS
} = {}) {
  let socket = null;
  let activeProtocol = "json";
  let requestedProtocol = "json";
  let handshaked = false;
  let manualClose = false;
  let pendingHandshake = null;
  let pingTimer = null;
  let pongTimer = null;
  let pingSequence = 0;
  const pendingRequests = [];

  function closeSocket() {
    if (!socket) return;
    const closing = socket;
    socket = null;
    try {
      closing.close?.();
    } catch {
      return;
    }
  }

  function stopHeartbeat() {
    if (pingTimer) {
      clearInterval(pingTimer);
      pingTimer = null;
    }
    if (pongTimer) {
      clearTimeout(pongTimer);
      pongTimer = null;
    }
  }

  function resetHeartbeatTimeout(targetSocket = socket) {
    if (pongTimer) {
      clearTimeout(pongTimer);
      pongTimer = null;
    }
    if (!targetSocket || socket !== targetSocket || !handshaked) return;
    if (!Number.isFinite(heartbeatIntervalMs) || heartbeatIntervalMs <= 0) return;
    if (!Number.isFinite(heartbeatTimeoutMs) || heartbeatTimeoutMs <= 0) return;

    pongTimer = setTimeout(() => {
      if (socket !== targetSocket || !handshaked) return;
      handleConnectionDrop("Heartbeat timed out.", true);
    }, heartbeatTimeoutMs);
  }

  function sendPing(targetSocket) {
    if (socket !== targetSocket || !handshaked) return;
    if (targetSocket.readyState !== 1) {
      handleConnectionDrop("Connection closed before heartbeat.", true);
      return;
    }

    try {
      const frame = encodeFrame({ type: "ping", id: `ping-${++pingSequence}` }, activeProtocol);
      targetSocket.send(frame);
    } catch {
      handleConnectionDrop("Failed to send heartbeat.", true);
    }
  }

  function startHeartbeat(targetSocket) {
    stopHeartbeat();
    if (!Number.isFinite(heartbeatIntervalMs) || heartbeatIntervalMs <= 0) return;

    resetHeartbeatTimeout(targetSocket);
    pingTimer = setInterval(() => sendPing(targetSocket), heartbeatIntervalMs);
  }

  function handleConnectionDrop(reason, shouldClose = false) {
    const wasHandshaked = handshaked;
    const wasManual = manualClose;
    stopHeartbeat();
    handshaked = false;
    if (shouldClose) closeSocket();
    else socket = null;
    finishHandshake(false, "WebSocket connection closed.");
    rejectAllRequests(reason);
    if (wasHandshaked && !wasManual) {
      hooks.setConnectionState?.(false);
    }
  }

  function finishHandshake(ok, value) {
    if (!pendingHandshake) return;
    const { resolve, reject, timer } = pendingHandshake;
    pendingHandshake = null;
    if (timer) clearTimeout(timer);
    if (ok) resolve(value);
    else reject(new Error(value));
  }

  function settleRequest(index, ok, value) {
    if (index < 0 || index >= pendingRequests.length) return false;
    const [entry] = pendingRequests.splice(index, 1);
    if (entry.timer) clearTimeout(entry.timer);
    if (ok) entry.resolve(value);
    else entry.reject(new Error(value));
    return true;
  }

  function rejectAllRequests(reason) {
    while (pendingRequests.length > 0) {
      settleRequest(0, false, reason);
    }
  }

  function trackRequest(kind, key, timeoutMessage) {
    let entry;
    const promise = new Promise((resolve, reject) => {
      entry = { kind, key, resolve, reject, timer: null };
      if (Number.isFinite(requestTimeoutMs) && requestTimeoutMs > 0) {
        entry.timer = setTimeout(() => {
          settleRequest(pendingRequests.indexOf(entry), false, timeoutMessage);
        }, requestTimeoutMs);
      }
      pendingRequests.push(entry);
    });
    return { promise, entry };
  }

  function findRequest(kind, key) {
    return pendingRequests.findIndex(entry => entry.kind === kind && entry.key === key);
  }

  function handleServerError(event) {
    const reason = event.message || "Server rejected the request.";

    if (pendingHandshake) {
      closeSocket();
      finishHandshake(false, event.message || "Server rejected the connection.");
      return;
    }

    if (typeof event.id === "string" && settleRequest(findRequest("ack", event.id), false, reason)) {
      return;
    }

    if (typeof event.name === "string" && settleRequest(findRequest("group.created", event.name), false, reason)) {
      return;
    }

    settleRequest(0, false, reason);
  }

  function handleServerEvent(event) {
    if (!event || typeof event !== "object") return;

    switch (event.type) {
      case "welcome":
        if (handshaked) break;
        activeProtocol = requestedProtocol;
        handshaked = true;
        startHeartbeat(socket);
        finishHandshake(true, true);
        break;

      case "pong":
        if (handshaked) resetHeartbeatTimeout(socket);
        break;

      case "ack":
        settleRequest(findRequest("ack", event.id), true, event);
        break;

      case "group.created":
        settleRequest(findRequest("group.created", event.name), true, event);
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
        handleServerError(event);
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

    return new Promise((resolve, reject) => {
      let currentSocket;
      try {
        currentSocket = createSocket(getUrl());
      } catch (error) {
        reject(error instanceof Error ? error : new Error("Failed to open WebSocket."));
        return;
      }

      socket = currentSocket;

      let timer = null;
      if (Number.isFinite(handshakeTimeoutMs) && handshakeTimeoutMs > 0) {
        timer = setTimeout(() => {
          if (socket !== currentSocket) return;
          closeSocket();
          finishHandshake(false, "Connection timed out.");
        }, handshakeTimeoutMs);
      }

      pendingHandshake = { resolve, reject, timer };

      currentSocket.addEventListener("open", () => {
        if (socket !== currentSocket) return;
        try {
          // hello is always sent as plain JSON before switching codecs
          currentSocket.send(
            JSON.stringify({
              type: "hello",
              username,
              protocol: requestedProtocol
            })
          );
        } catch {
          closeSocket();
          finishHandshake(false, "Failed to send handshake.");
        }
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
        if (pendingHandshake) {
          closeSocket();
          finishHandshake(false, "WebSocket connection error.");
        }
      });

      currentSocket.addEventListener("close", () => {
        if (socket !== currentSocket) return;
        handleConnectionDrop("Connection closed before server confirmation.", false);
      });
    });
  }

  function disconnect() {
    manualClose = true;
    stopHeartbeat();
    handshaked = false;
    finishHandshake(false, "Disconnected by user.");
    rejectAllRequests("Disconnected by user.");
    closeSocket();
  }

  function send(event) {
    if (!socket || !handshaked || socket.readyState !== 1) {
      return Promise.reject(new Error("Not connected to the server."));
    }
    if (!event || typeof event !== "object") {
      return Promise.reject(new Error("Expected an event object."));
    }

    let frame;
    try {
      frame = encodeFrame(stripUndefined(event), activeProtocol);
    } catch (error) {
      return Promise.reject(error instanceof Error ? error : new Error("Failed to encode frame."));
    }

    let tracked = null;
    if (event.type === "message" && typeof event.id === "string" && event.id) {
      tracked = trackRequest("ack", event.id, "Message acknowledgement timed out.");
    } else if (event.type === "group.create") {
      const name = typeof event.name === "string" ? event.name.trim() : "";
      tracked = trackRequest("group.created", name, "Group creation timed out.");
    }

    try {
      socket.send(frame);
    } catch {
      if (tracked) {
        settleRequest(pendingRequests.indexOf(tracked.entry), false, "Failed to send frame.");
        return tracked.promise;
      }
      return Promise.reject(new Error("Failed to send frame."));
    }

    return tracked ? tracked.promise : Promise.resolve();
  }

  return { connect, disconnect, send };
}

if (typeof window !== "undefined") {
  window.chatTransport = createChatTransport();
}
