import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { dirname } from "node:path";

export class MessageStore {
  #writes = Promise.resolve();
  constructor(file) { this.file = file; this.data = { messages: [], groups: {} }; }
  async load() {
    try { this.data = JSON.parse(await readFile(this.file, "utf8")); }
    catch (error) { if (error.code !== "ENOENT") throw error; await this.persist(); }
  }
  persist() {
    const snapshot = JSON.stringify(this.data, null, 2);
    const write = this.#writes.then(async () => {
      await mkdir(dirname(this.file), { recursive: true });
      const temporary = `${this.file}.tmp`;
      await writeFile(temporary, snapshot);
      await rename(temporary, this.file);
    });
    this.#writes = write.catch(() => {});
    return write;
  }
  async createGroup(name, owner, members) {
    if (typeof name !== "string" || !name.trim() || name.length > 24 || !Array.isArray(members)) return false;
    if (Object.hasOwn(this.data.groups, name) || members.some(member => typeof member !== "string" || !member.trim())) return false;
    const unique = [...new Set([owner, ...members])];
    if (unique.length < 3) return false;
    this.data.groups = { ...this.data.groups, [name]: unique };
    await this.persist();
    return true;
  }
  groupsFor(username) {
    return Object.entries(this.data.groups).filter(([, members]) => members.includes(username)).map(([name]) => name);
  }
  recipientsFor(message) {
    if (message.recipient.startsWith("group:")) {
      const group = message.recipient.slice(6);
      if (!Object.hasOwn(this.data.groups, group)) return [];
      const members = this.data.groups[group];
      return members.includes(message.sender) ? members.filter(name => name !== message.sender) : [];
    }
    return [message.recipient];
  }
  async saveMessage(message) {
    if (this.data.messages.some((item) => item.id === message.id)) { await this.#writes; return false; }
    this.data.messages.push({ ...message, deliveredTo: [] });
    await this.persist();
    return true;
  }
  async pendingFor(username) {
    return this.data.messages.filter((message) => this.recipientsFor(message).includes(username) && !message.deliveredTo.includes(username));
  }
  historyFor(username) {
    return this.data.messages.filter(message => {
      if (!message.recipient.startsWith('group:')) return message.sender === username || message.recipient === username;
      return this.groupsFor(username).includes(message.recipient.slice(6));
    }).map(({ deliveredTo, ...message }) => message);
  }
  async markDelivered(id, username) {
    const message = this.data.messages.find((item) => item.id === id);
    if (message && !message.deliveredTo.includes(username)) { message.deliveredTo.push(username); await this.persist(); }
  }
}
