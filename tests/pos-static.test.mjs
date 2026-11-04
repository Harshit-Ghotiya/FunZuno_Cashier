import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import jsQR from 'jsqr';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const htmlPath = path.join(root, 'FunZuno_POS.html');
const html = fs.readFileSync(htmlPath, 'utf8');
const scriptBlocks = [...html.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/gi)].map((match) => match[1]);
const runtime = scriptBlocks.at(-1);
const ids = new Set([...html.matchAll(/\bid=["']([^"']+)["']/g)].map((match) => match[1]));

assert.ok(runtime, 'the production runtime script must exist');

test('production runtime parses as JavaScript', () => {
  assert.doesNotThrow(() => new vm.Script(runtime, { filename: htmlPath }));
});

test('production HTML has no remote runtime dependencies or inline handlers', () => {
  assert.doesNotMatch(html, /<(?:script|link)[^>]+(?:src|href)=["']https?:\/\//i);
  assert.doesNotMatch(html, /\bonclick\s*=/i);
  assert.doesNotMatch(html, /(?:cdn\.tailwindcss|unpkg\.com|cdnjs\.cloudflare)/i);
});

test('required print, storage, and security invariants remain present', () => {
  for (const invariant of [
    "VAULT_STORAGE_KEY = 'funzuno_encrypted_vault_v1'",
    "SESSIONS_STORAGE_KEY = 'funzuno_live_sessions_v1'",
    "CONFIG_STORAGE_KEY = 'funzuno_park_config_v2'",
    "SEQ_STORAGE_KEY = 'funzuno_receipt_seq_v1'",
    "PENDING_COMMIT_STORAGE_KEY = 'funzuno_pending_commit_v1'",
    'MIN_OWNER_PASSWORD_LENGTH = 8',
    'iterations: 50000',
    'name: \'AES-GCM\'',
    'classList.add(\'print-report\')',
    'escapeHtml',
    'ENC_BACKUP_V2',
    'Cash received must be at least',
    'paymentReference'
  ]) assert.match(runtime, new RegExp(invariant.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
  assert.doesNotMatch(runtime, /VAULT_KDF_MATERIAL\s*=/);
  assert.doesNotMatch(runtime, /localStorage\.setItem\([^,]+,\s*obfuscateJson/);
  assert.match(html, /@page\s*\{[\s\S]*?size:\s*80mm auto[\s\S]*?margin:\s*0mm/);
  assert.match(html, /#printable-receipt[\s\S]*?width:\s*72mm/);
});

test('literal runtime DOM references and data-target hooks resolve', () => {
  const refs = new Set([...runtime.matchAll(/\$\(\s*["']([^"']+)["']/g)].map((match) => match[1]));
  assert.deepEqual([...refs].filter((id) => !ids.has(id)), []);
  const targets = new Set([...html.matchAll(/data-target=["']([^"']+)["']/g)].map((match) => match[1]));
  assert.deepEqual([...targets].filter((id) => !ids.has(id)), []);
});

test('every static data-action is handled by delegated event routing', () => {
  const actions = new Set([...html.matchAll(/data-action=["']([^"']+)["']/g)].map((match) => match[1]));
  const handlers = new Set([...runtime.matchAll(/case\s+["']([^"']+)["']/g)].map((match) => match[1]));
  assert.deepEqual([...actions].filter((action) => !handlers.has(action)), []);
});

test('QR generator produces valid structural matrices for the requested payload and supported versions', () => {
  const start = runtime.indexOf('const QR_VERSIONS_L');
  const end = runtime.indexOf('function getResolvedUpiVpa');
  assert.ok(start >= 0 && end > start, 'QR generator block must be discoverable');
  const context = { TextEncoder };
  vm.runInNewContext(`${runtime.slice(start, end)}\nthis.generateQRMatrix = generateQRMatrix;`, context);
  const sample = 'upi://pay?pa=9876543210@ybl&pn=FUNZUNO&cu=INR&am=500.00';
  const matrix = context.generateQRMatrix(sample);
  assert.equal(matrix.length, 33, 'sample payload should fit QR version 4');
  assert.ok(matrix.every((row) => row.length === matrix.length && row.every((bit) => bit === 0 || bit === 1)));
  assert.equal(matrix[0][0], 1, 'top-left finder pattern must be dark');
  assert.equal(matrix[6][6], 1, 'top-left finder center must be dark');
  assert.equal(matrix[matrix.length - 7][6], 1, 'bottom-left finder center must be dark');
  for (const length of [100, 140, 180, 220, 260]) {
    const longMatrix = context.generateQRMatrix('A'.repeat(length));
    assert.ok([37, 45, 49, 53, 57].includes(longMatrix.length), `payload length ${length} must use a supported QR version`);
  }
});

test('QR raster output decodes to the exact UPI payload', () => {
  const start = runtime.indexOf('const QR_VERSIONS_L');
  const end = runtime.indexOf('function getResolvedUpiVpa');
  const context = { TextEncoder };
  vm.runInNewContext(`${runtime.slice(start, end)}\nthis.generateQRMatrix = generateQRMatrix;`, context);
  const payload = 'upi://pay?pa=9876543210@ybl&pn=FUNZUNO&cu=INR&am=500.00';
  const matrix = context.generateQRMatrix(payload);
  const quiet = 4;
  const scale = 5;
  const modules = matrix.length + quiet * 2;
  const size = modules * scale;
  const pixels = new Uint8ClampedArray(size * size * 4).fill(255);
  for (let row = 0; row < matrix.length; row++) for (let col = 0; col < matrix.length; col++) if (matrix[row][col]) {
    for (let y = 0; y < scale; y++) for (let x = 0; x < scale; x++) {
      const index = (((row + quiet) * scale + y) * size + (col + quiet) * scale + x) * 4;
      pixels[index] = 0; pixels[index + 1] = 0; pixels[index + 2] = 0; pixels[index + 3] = 255;
    }
  }
  const decoded = jsQR(pixels, size, size, { inversionAttempts: 'dontInvert' });
  assert.equal(decoded?.data, payload);
});

test('descriptive export filenames are encoded in the production runtime', () => {
  for (const name of [
    'FunZuno_Sales_Customer_Report_',
    'FunZuno_Customer_Sales_Export_',
    'FunZuno_A4_Sales_Customer_Report_',
    'FunZuno_Encrypted_Vault_Backup_'
  ]) assert.match(runtime, new RegExp(name));
});

test('business guardrails cover printing, recovery, payment audit, and restore wiring', () => {
  assert.match(runtime, /if \(!startupComplete \|\| !storageReady\)/);
  assert.match(runtime, /if \(state\.paymentMode === 'CASH' && toPaise\(state\.cashTendered\) < totals\.grandTotalPaise\)/);
  assert.match(runtime, /if \(state\.paymentMode === 'UPI \/ QR' && !String\(state\.paymentReference \|\| ''\)\.trim\(\)\)/);
  assert.match(runtime, /PENDING_COMMIT_STORAGE_KEY/);
  assert.match(runtime, /mergeVaultRecords/);
  assert.match(runtime, /ENC_BACKUP_V2/);
  assert.match(runtime, /spreadsheetText/);
  assert.doesNotMatch(runtime, /setTimeout\(forceCloseWindow/);
  assert.match(html, /id=["']vaultAccessModal["']/);
  assert.match(html, /id=["']paymentReferenceInput["']/);
  assert.match(runtime, /event\.target\.id === 'restoreVaultInput'\) restoreVaultJson\(event\)/);
});
