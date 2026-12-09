import test from 'node:test';
import assert from 'node:assert/strict';
import { execFile, spawn } from 'node:child_process';
import { promisify } from 'node:util';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir, networkInterfaces } from 'node:os';
import { join, resolve } from 'node:path';
import { get } from 'node:https';
import { once } from 'node:events';
import { createChatServer } from '../server/server.js';
const exec = promisify(execFile);

test('HTTPS and WSS verify the demo CA and match the LAN certificate IP', { timeout: 20000 }, async t => {
  const directory = await mkdtemp(join(tmpdir(), 'chat-tls-'));
  const ip = Object.values(networkInterfaces()).flat().find(address => address.family === 'IPv4' && !address.internal)?.address || '127.0.0.1';
  await exec(process.execPath, ['server/create-lan-certificate.js', ip, directory]);
  const ca = await readFile(join(directory, 'ca.pem'));
  const app = await createChatServer({ dataFile: join(directory, 'messages.json'), tls: { key: await readFile(join(directory, 'server-key.pem')), cert: await readFile(join(directory, 'server.pem')) } });
  app.server.listen(0, '0.0.0.0'); await once(app.server, 'listening');
  t.after(async () => { await app.close(); await rm(directory, { recursive: true, force: true }); });
  const port = app.server.address().port;
  const page = await new Promise((done, reject) => {
    get(`https://${ip}:${port}/`, { ca }, response => {
      let body = ''; response.on('data', part => { body += part; }); response.on('end', () => done({ status: response.statusCode, body }));
    }).on('error', reject);
  });
  assert.equal(page.status, 200); assert.match(page.body, /html/i);
  const script = `
    const ws = new WebSocket('wss://${ip}:${port}');
    const timer = setTimeout(() => process.exit(2), 5000);
    ws.onopen = () => ws.send(JSON.stringify({type:'register',username:'TLS-user',password:'tls-test-password',protocol:'compact'}));
    ws.onerror = () => { clearTimeout(timer); process.exit(3); };
    ws.onmessage = event => { if (String(event.data).includes('welcome')) { console.log('WSS_AUTHENTICATED'); clearTimeout(timer); ws.close(); } };
  `;
  const child = await exec(process.execPath, ['--input-type=module', '-e', script], { env: { ...process.env, NODE_EXTRA_CA_CERTS: resolve(directory, 'ca.pem') } });
  assert.match(child.stdout, /WSS_AUTHENTICATED/);
  await assert.rejects(exec(process.execPath, ['--input-type=module', '-e', script], { env: { ...process.env, NODE_EXTRA_CA_CERTS: '' } }));
  t.diagnostic('HTTPS page and WSS registration passed with trusted CA; WSS without CA trust was rejected.');
});
