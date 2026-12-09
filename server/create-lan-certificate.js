import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { isIP } from 'node:net';
import { resolve } from 'node:path';

// Generate a private demo CA and an IP-valid leaf; never install trust automatically.
const ip = process.argv[2];
if (isIP(ip) !== 4) throw new Error('Usage: node server/create-lan-certificate.js <laptop-Wi-Fi-IPv4> [output-directory]');
const directory = resolve(process.argv[3] || 'server/data/tls');
mkdirSync(directory, { recursive: true });
if (existsSync(resolve(directory, 'ca-key.pem'))) throw new Error('CA already exists; use a new output directory rather than overwriting trust.');
const openssl = process.env.OPENSSL || (process.platform === 'win32' && existsSync('C:/Program Files/Git/usr/bin/openssl.exe') ? 'C:/Program Files/Git/usr/bin/openssl.exe' : 'openssl');
const run = args => execFileSync(openssl, args, { cwd: directory, stdio: 'pipe' });
writeFileSync(resolve(directory, 'server.ext'), `basicConstraints=critical,CA:FALSE\nkeyUsage=critical,digitalSignature,keyEncipherment\nextendedKeyUsage=serverAuth\nsubjectAltName=DNS:localhost,IP:127.0.0.1,IP:${ip}\n`);
run(['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-keyout', 'ca-key.pem', '-out', 'ca.pem', '-days', '30', '-sha256', '-subj', '/CN=CSEN503 Private Demo CA', '-addext', 'basicConstraints=critical,CA:TRUE', '-addext', 'keyUsage=critical,keyCertSign,cRLSign']);
run(['req', '-newkey', 'rsa:2048', '-nodes', '-keyout', 'server-key.pem', '-out', 'server.csr', '-subj', '/CN=CSEN503 LAN Server']);
run(['x509', '-req', '-in', 'server.csr', '-CA', 'ca.pem', '-CAkey', 'ca-key.pem', '-CAcreateserial', '-out', 'server.pem', '-days', '14', '-sha256', '-extfile', 'server.ext']);
console.log(`Certificates created in ${directory}. Keep both private keys on this laptop.`);
console.log(run(['x509', '-in', 'ca.pem', '-noout', '-fingerprint', '-sha256']).toString().trim());
console.log('Install ONLY ca.pem as a trusted CA on demo phones after verifying this fingerprint; remove trust after the demo.');
