import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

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
    "VAULT_KDF_MATERIAL = 'Harshit12'",
    'iterations: 50000',
    'name: \'AES-GCM\'',
    'classList.add(\'print-report\')',
    'escapeHtml'
  ]) assert.match(runtime, new RegExp(invariant.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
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

test('descriptive export filenames are encoded in the production runtime', () => {
  for (const name of [
    'FunZuno_Sales_Customer_Report_',
    'FunZuno_Customer_Sales_Export_',
    'FunZuno_A4_Sales_Customer_Report_',
    'FunZuno_Encrypted_Vault_Backup_'
  ]) assert.match(runtime, new RegExp(name));
});
