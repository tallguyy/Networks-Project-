export function encodeFrame(message, protocol = "json") {
  if (protocol !== "compact") return JSON.stringify({ protocol: "json", ...message });
  const fields = new URLSearchParams();
  for (const [key, value] of Object.entries(message)) {
    if (typeof value === "string") fields.append(`s.${key}`, value);
    else if (typeof value === "number" && Number.isFinite(value)) fields.append(`n.${key}`, value);
    else if (Array.isArray(value) && value.every(item => typeof item === "string")) {
      if (value.length === 0) fields.append(`e.${key}`, "");
      for (const item of value) fields.append(`a.${key}`, item);
    } else throw new Error("Unsupported compact field.");
  }
  return `C2:${fields}`;
}

export function decodeFrame(frame, protocol = "json") {
  try {
    if (typeof frame !== "string") throw new Error();
    if (protocol === "json" && !frame.startsWith("C2:")) return JSON.parse(frame);
    if (!frame.startsWith("C2:")) throw new Error();
    const fields = new Map();
    const tags = new Map();
    for (const [field, value] of new URLSearchParams(frame.slice(3))) {
      const match = /^([snae])\.([a-zA-Z][a-zA-Z0-9]*)$/.exec(field);
      if (!match) throw new Error();
      const [, tag, key] = match;
      if (tags.has(key) && (tag !== "a" || tags.get(key) !== "a")) throw new Error();
      tags.set(key, tag);
      if (tag === "a") fields.set(key, [...(fields.get(key) ?? []), value]);
      else if (tag === "e" && value === "") fields.set(key, []);
      else if (tag === "s") fields.set(key, value);
      else if (tag === "n" && value.trim() && Number.isFinite(Number(value))) fields.set(key, Number(value));
      else throw new Error();
    }
    return Object.fromEntries(fields);
  } catch {
    throw new Error("Malformed protocol frame.");
  }
}
