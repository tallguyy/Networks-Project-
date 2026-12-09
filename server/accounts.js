import { randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { readFile, writeFile, mkdir, rename } from 'node:fs/promises';
import { dirname } from 'node:path';

const derive = promisify(scrypt);
const options = { N: 32768, r: 8, p: 1, maxmem: 64 * 1024 * 1024 };
export class Accounts {
  #queue = Promise.resolve();
  constructor(file) { this.file = file; this.users = {}; }
  async load() {
    try { this.users = JSON.parse(await readFile(this.file, 'utf8')); }
    catch (error) { if (error.code !== 'ENOENT') throw error; }
  }
  async authenticate(action, username, password) {
    if (typeof password !== 'string' || Buffer.byteLength(password) > 256 || password.length < 8) throw new Error('Password needs at least 8 characters and at most 256 UTF-8 bytes.');
    // Serialize registration with login so a welcome never precedes durable storage.
    const operation = this.#queue.then(async () => {
      const existing = Object.hasOwn(this.users, username) ? this.users[username] : null;
      if (action === 'register' && existing) throw new Error('Account already exists. Log in instead.');
      const salt = existing?.salt || randomBytes(16).toString('hex');
      const hash = await derive(password, salt, 64, options);
      if (action === 'login') {
        if (!existing || !timingSafeEqual(hash, Buffer.from(existing.hash, 'hex'))) throw new Error('Invalid username or password.');
        return;
      }
      const next = { ...this.users, [username]: { algorithm: 'scrypt', salt, hash: hash.toString('hex'), N: options.N, r: options.r, p: options.p } };
      await mkdir(dirname(this.file), { recursive: true });
      await writeFile(this.file + '.tmp', JSON.stringify(next, null, 2), { mode: 0o600 });
      await rename(this.file + '.tmp', this.file);
      this.users = next;
    });
    this.#queue = operation.catch(() => {});
    return operation;
  }
}
