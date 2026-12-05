import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname } from "node:path";

export class MessageStore {
  constructor(file) { this.file = file; this.data = { messages: [], groups: {} }; }
  async load() {
    try { this.data = JSON.parse(await readFile(this.file, "utf8")); }
    catch (error) { if (error.code !== "ENOENT") throw error; await this.persist(); }
  }
  async persist() { await mkdir(dirname(this.file), { recursive: true }); await writeFile(this.file, JSON.stringify(this.data, null, 2)); }
  async createGroup(name, owner, members) {
    this.data.groups[name] = [...new Set([owner, ...members])];
    await this.persist();
  }
  recipientsFor(message) {
    if (message.recipient.startsWith("group:")) return (this.data.groups[message.recipient.slice(6)] || []).filter((name) => name !== message.sender);
    return [message.recipient];
  }
  async saveMessage(message) {
    if (this.data.messages.some((item) => item.id === message.id)) return false;
    this.data.messages.push({ ...message, deliveredTo: [] });
    await this.persist();
    return true;
  }
  async pendingFor(username) {
    return this.data.messages.filter((message) => this.recipientsFor(message).includes(username) && !message.deliveredTo.includes(username));
  }
  async markDelivered(id, username) {
    const message = this.data.messages.find((item) => item.id === id);
    if (message && !message.deliveredTo.includes(username)) { message.deliveredTo.push(username); await this.persist(); }
  }
}
