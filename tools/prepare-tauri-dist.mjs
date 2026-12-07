import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const src = path.join(root, 'FunZuno_POS.html');
const distDir = path.join(root, 'dist-tauri');
const dst = path.join(distDir, 'index.html');

fs.mkdirSync(distDir, { recursive: true });
const raw = fs.readFileSync(src);
fs.writeFileSync(dst, raw);
const srcHash = crypto.createHash('sha256').update(raw).digest('hex');
const dstHash = crypto.createHash('sha256').update(fs.readFileSync(dst)).digest('hex');
assert.equal(dstHash, srcHash, 'dist-tauri/index.html must match FunZuno_POS.html byte-for-byte');
console.log(`prepared dist-tauri/index.html (${raw.length} bytes, sha256=${srcHash.slice(0, 12)})`);
