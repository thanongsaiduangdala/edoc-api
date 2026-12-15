const { generateKeyPairSync } = require('crypto');
const fs = require('fs');
const path = require('path');

const dir = path.join(process.cwd(), 'src/common/jwt');
fs.mkdirSync(dir, { recursive: true });
const { publicKey, privateKey } = generateKeyPairSync('rsa', {
  modulusLength: 2048,
  publicKeyEncoding: { type: 'spki', format: 'pem' },
  privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
});
fs.writeFileSync(path.join(dir, 'private.key'), privateKey, { mode: 0o600 });
fs.writeFileSync(path.join(dir, 'public.key'), publicKey);
console.log(`Keys written to ${dir} (keep private.key secret; it is git-ignored)`);
