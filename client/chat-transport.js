import { decodeFrame, encodeFrame } from "./chat-codec.js";

const DEFAULT_TIMEOUT_MS = 8000;
const DEFAULT_HEARTBEAT_INTERVAL_MS = 3000;
const DEFAULT_HEARTBEAT_TIMEOUT_MS = 7500;
const DEFAULT_RECONNECT_BASE_MS = 500;
const DEFAULT_RECONNECT_MAX_MS = 5000;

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

function buildHelloPayload(session, isReconnect) {
  const { credentials } = session;
  return stripUndefined({
    type: credentials ? (isReconnect ? "login" : credentials.action) : "hello",
    username: session.username,
    protocol: session.protocol,
    password: credentials?.password,
    receiptAcks: true
  });
}

function shouldAcknowledgeMessage(event, username) {
  if (!event || typeof event.id !== "string" || !event.id) return false;
  if (typeof event.sender !== "string" || typeof event.text !== "string") return false;
  if (typeof event.recipient === "string" && event.recipient.length > 0) {
    if (event.recipient.startsWith("group:")) {
      return event.sender !== username;
    }
    return event.recipient === username;
  }
  return event.sender !== username;
}

function canSendCredentials(url) {
  const { protocol, hostname } = new URL(url);
  return protocol === "wss:" || (protocol === "ws:" && ["localhost", "127.0.0.1", "[::1]"].includes(hostname));
}

export function createChatTransport({
  createSocket = url => new WebSocket(url),
  getUrl = defaultSocketUrl,
  hooks = browserHooks(),
  networkTarget = globalThis,
  handshakeTimeoutMs = DEFAULT_TIMEOUT_MS,
  requestTimeoutMs = DEFAULT_TIMEOUT_MS,
  heartbeatIntervalMs = DEFAULT_HEARTBEAT_INTERVAL_MS,
  heartbeatTimeoutMs = DEFAULT_HEARTBEAT_TIMEOUT_MS,
  reconnectBaseDelayMs = DEFAULT_RECONNECT_BASE_MS,
  reconnectMaxDelayMs = DEFAULT_RECONNECT_MAX_MS
} = {}) {
  let socket = null;
  let activeProtocol = "json";
  let requestedProtocol = "json";
  let activeUsername = "";
  let receiptMode = false;
  let handshaked = false;
  let notifiedConnected = false;
  let manualClose = false;
  let browserOffline = false;
  let session = null;
  let pendingHandshake = null;
  let pingTimer = null;
  let pongTimer = null;
  let reconnectTimer = null;
  let reconnectAttempts = 0;
  let pingSequence = 0;
  let networkListenersAttached = false;
  const pendingRequests = [];

  function canReconnect() {
    return Number.isFinite(reconnectBaseDelayMs) && reconnectBaseDelayMs > 0;
  }

  function nextReconnectDelay() {
    const cap = Number.isFinite(reconnectMaxDelayMs) && reconnectMaxDelayMs > 0
      ? Math.max(reconnectBaseDelayMs, reconnectMaxDelayMs)
      : reconnectBaseDelayMs;
    const step = Math.min(reconnectAttempts, 20);
    return Math.min(cap, reconnectBaseDelayMs * (2 ** step));
  }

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

  function cancelReconnectTimer() {
    if (!reconnectTimer) return;
    clearTimeout(reconnectTimer);
    reconnectTimer = null;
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

  function attachNetworkListeners() {
    if (networkListenersAttached || typeof networkTarget?.addEventListener !== "function") return;
    networkTarget.addEventListener("offline", handleOffline);
    networkTarget.addEventListener("online", handleOnline);
    networkListenersAttached = true;
  }

  function detachNetworkListeners() {
    if (!networkListenersAttached || typeof networkTarget?.removeEventListener !== "function") return;
    networkTarget.removeEventListener("offline", handleOffline);
    networkTarget.removeEventListener("online", handleOnline);
    networkListenersAttached = false;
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

  function finishHandshake(ok, value) {
    if (!pendingHandshake) return;
    const { resolve, reject, timer } = pendingHandshake;
    pendingHandshake = null;
    if (timer) clearTimeout(timer);
    if (ok) resolve(value);
    else reject(new Error(value));
  }

  function clearRequestTimer(entry) {
    if (!entry.timer) return;
    clearTimeout(entry.timer);
    entry.timer = null;
  }

  function armRequestTimer(entry) {
    clearRequestTimer(entry);
    if (!Number.isFinite(requestTimeoutMs) || requestTimeoutMs <= 0) return;
    entry.timer = setTimeout(() => {
      settleRequest(pendingRequests.indexOf(entry), false, entry.timeoutMessage);
    }, requestTimeoutMs);
  }

  function settleRequest(index, ok, value) {
    if (index < 0 || index >= pendingRequests.length) return false;
    const [entry] = pendingRequests.splice(index, 1);
    clearRequestTimer(entry);
    if (ok) entry.resolve(value);
    else entry.reject(new Error(value));
    return true;
  }

  function rejectAllRequests(reason) {
    while (pendingRequests.length > 0) {
      settleRequest(0, false, reason);
    }
  }

  function pauseQueuedRequests(reason) {
    let i = 0;
    while (i < pendingRequests.length) {
      const entry = pendingRequests[i];
      if (entry.retryable) {
        clearRequestTimer(entry);
        entry.sent = false;
        i++;
      } else {
        settleRequest(i, false, reason);
      }
    }
  }

  function trackRequest(kind, key, timeoutMessage, { payload = null, retryable = false, armTimer = true } = {}) {
    let entry;
    const promise = new Promise((resolve, reject) => {
      entry = { kind, key, payload, retryable, sent: false, timeoutMessage, resolve, reject, timer: null };
      pendingRequests.push(entry);
      if (armTimer) armRequestTimer(entry);
    });
    return { promise, entry };
  }

  function findRequest(kind, key) {
    return pendingRequests.findIndex(entry => entry.kind === kind && entry.key === key);
  }

  function transmitQueuedEntry(entry) {
    const frame = encodeFrame(entry.payload, activeProtocol);
    entry.sent = true;
    armRequestTimer(entry);
    try {
      socket.send(frame);
    } catch (error) {
      clearRequestTimer(entry);
      entry.sent = false;
      throw error;
    }
  }

  function flushQueuedMessages() {
    if (!socket || !handshaked || socket.readyState !== 1) return;
    for (const entry of [...pendingRequests]) {
      if (!entry.retryable || entry.sent) continue;
      if (!socket || !handshaked || socket.readyState !== 1) return;
      try {
        transmitQueuedEntry(entry);
      } catch {
        handleConnectionDrop("Failed to send queued message.", true);
        return;
      }
    }
  }

  function scheduleReconnect() {
    if (manualClose || !session || browserOffline || !canReconnect()) return;
    if (reconnectTimer || socket || handshaked) return;

    const delay = nextReconnectDelay();
    reconnectAttempts++;
    reconnectTimer = setTimeout(() => {
      reconnectTimer = null;
      attemptReconnect();
    }, delay);
  }

  function attemptReconnect() {
    if (manualClose || !session || browserOffline || !canReconnect()) return;
    if (socket || handshaked) return;

    const targetSession = session;
    openConnection(targetSession, true).catch(() => {
      if (session === targetSession && !manualClose && !browserOffline) {
        scheduleReconnect();
      }
    });
  }

  function handleOffline() {
    if (!session || manualClose) return;
    browserOffline = true;
    cancelReconnectTimer();
    if (socket) {
      handleConnectionDrop("Network offline.", true);
    }
  }

  function handleOnline() {
    if (!session || manualClose) return;
    browserOffline = false;
    if (handshaked || socket || !canReconnect()) return;
    cancelReconnectTimer();
    reconnectAttempts = 0;
    attemptReconnect();
  }

  function sendReceipt(id) {
    if (!receiptMode || !socket || !handshaked) return;
    if (socket.readyState !== undefined && socket.readyState !== 1) return;
    try {
      socket.send(encodeFrame({ type: "receipt", id }, activeProtocol));
    } catch {
      handleConnectionDrop("Failed to send receipt.", true);
    }
  }

  function handleConnectionDrop(reason, shouldClose = false) {
    const wasManual = manualClose;
    const wasNotified = notifiedConnected;
    stopHeartbeat();
    receiptMode = false;
    handshaked = false;
    notifiedConnected = false;
    if (shouldClose) closeSocket();
    else socket = null;
    finishHandshake(false, "WebSocket connection closed.");

    if (!wasManual && session && canReconnect()) {
      pauseQueuedRequests(reason);
    } else {
      rejectAllRequests(reason);
    }

    if (wasNotified && !wasManual) {
      hooks.setConnectionState?.(false);
    }

    if (!wasManual && session && !browserOffline && canReconnect()) {
      scheduleReconnect();
    }
  }

  function handleServerError(event) {
    const reason = event.message || "Server rejected the request.";

    if (pendingHandshake) {
      closeSocket();
      finishHandshake(false, event.message || "Server rejected the connection.");
      return;
    }

    if (typeof event.id === "string") {
      settleRequest(findRequest("ack", event.id), false, reason);
      return;
    }

    if (typeof event.name === "string") {
      settleRequest(findRequest("group.created", event.name), false, reason);
      return;
    }

    const activeIndex = pendingRequests.findIndex(entry => entry.sent);
    if (activeIndex >= 0) {
      settleRequest(activeIndex, false, reason);
    }
  }

  function handleServerEvent(event) {
    if (!event || typeof event !== "object") return;

    switch (event.type) {
      case "welcome": {
        if (handshaked) break;
        const handshake = pendingHandshake;
        const isReconnect = Boolean(handshake?.isReconnect);
        if (handshake?.session) {
          session = handshake.session;
          attachNetworkListeners();
        }
        activeProtocol = requestedProtocol;
        activeUsername = typeof event.username === "string" && event.username.length > 0
          ? event.username
          : (session?.username || "");
        receiptMode = event.deliveryMode === "receipt";
        handshaked = true;
        reconnectAttempts = 0;
        startHeartbeat(socket);
        if (!isReconnect) {
          notifiedConnected = true;
        }
        finishHandshake(true, true);
        if (isReconnect) {
          flushQueuedMessages();
          if (handshaked) {
            notifiedConnected = true;
            hooks.setConnectionState?.(true);
          }
        }
        break;
      }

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
        if (receiptMode && shouldAcknowledgeMessage(event, activeUsername)) {
          sendReceipt(event.id);
        }
        break;

      case "history":
        if (Array.isArray(event.messages)) {
          hooks.receiveNetworkHistory(event.messages);
          if (receiptMode) {
            for (const item of event.messages) {
              if (shouldAcknowledgeMessage(item, activeUsername)) {
                sendReceipt(item.id);
              }
            }
          }
        }
        break;

      case "history.complete":
        break;

      case "error":
        handleServerError(event);
        break;

      default:
        break;
    }
  }

  function openConnection(targetSession, isReconnect) {
    requestedProtocol = targetSession.protocol;
    activeProtocol = "json";
    activeUsername = "";
    receiptMode = false;
    handshaked = false;

    return new Promise((resolve, reject) => {
      let currentSocket;
      try {
        const url = getUrl();
        if (targetSession.credentials && !canSendCredentials(url)) {
          throw new Error("Account access requires HTTPS on phones. Ask the server host for the secure demo URL.");
        }
        currentSocket = createSocket(url);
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

      pendingHandshake = { resolve, reject, timer, isReconnect, session: targetSession };

      currentSocket.addEventListener("open", () => {
        if (socket !== currentSocket) return;
        try {
          // Session requests use JSON before the server switches codecs.
          currentSocket.send(JSON.stringify(buildHelloPayload(targetSession, isReconnect)));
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

  function connect(username, protocol = "json", credentials) {
    if (credentials && (!["register", "login"].includes(credentials.action) ||
        typeof credentials.password !== "string" || !credentials.password.length)) {
      return Promise.reject(new Error("Enter your password and choose Log in or Register."));
    }
    disconnect();

    manualClose = false;
    browserOffline = false;

    const targetSession = {
      username,
      protocol: protocol === "compact" ? "compact" : "json",
      credentials: credentials && { action: credentials.action, password: credentials.password }
    };

    return openConnection(targetSession, false);
  }

  function disconnect() {
    manualClose = true;
    browserOffline = false;
    session = null;
    reconnectAttempts = 0;
    cancelReconnectTimer();
    detachNetworkListeners();
    stopHeartbeat();
    activeUsername = "";
    receiptMode = false;
    handshaked = false;
    notifiedConnected = false;
    finishHandshake(false, "Disconnected by user.");
    rejectAllRequests("Disconnected by user.");
    closeSocket();
  }

  function send(event) {
    if (!event || typeof event !== "object") {
      return Promise.reject(new Error("Expected an event object."));
    }

    const payload = stripUndefined(event);
    const isRetryableMessage = payload.type === "message" && typeof payload.id === "string" && payload.id.length > 0;
    const isConnected = Boolean(socket && handshaked && socket.readyState === 1);

    if (!isConnected) {
      if (!isRetryableMessage || !session || manualClose || !canReconnect()) {
        return Promise.reject(new Error("Not connected to the server."));
      }
      try {
        encodeFrame(payload, session.protocol);
      } catch (error) {
        return Promise.reject(error instanceof Error ? error : new Error("Failed to encode frame."));
      }
      const tracked = trackRequest("ack", payload.id, "Message acknowledgement timed out.", {
        payload,
        retryable: true,
        armTimer: false
      });
      if (handshaked) {
        handleConnectionDrop("Connection closed before send.", true);
      }
      return tracked.promise;
    }

    let frame;
    try {
      frame = encodeFrame(payload, activeProtocol);
    } catch (error) {
      return Promise.reject(error instanceof Error ? error : new Error("Failed to encode frame."));
    }

    let tracked = null;
    if (isRetryableMessage) {
      tracked = trackRequest("ack", payload.id, "Message acknowledgement timed out.", {
        payload,
        retryable: true,
        armTimer: true
      });
      tracked.entry.sent = true;
    } else if (payload.type === "group.create") {
      const name = typeof payload.name === "string" ? payload.name.trim() : "";
      tracked = trackRequest("group.created", name, "Group creation timed out.", {
        retryable: false,
        armTimer: true
      });
      tracked.entry.sent = true;
    }

    try {
      socket.send(frame);
    } catch {
      if (tracked) {
        if (tracked.entry.retryable && session && !manualClose && canReconnect()) {
          clearRequestTimer(tracked.entry);
          tracked.entry.sent = false;
          handleConnectionDrop("Failed to send frame.", true);
          return tracked.promise;
        }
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
