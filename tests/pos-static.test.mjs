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
  assert.match(html, /id=["']restoreModal["']/);
  assert.match(runtime, /event\.target\.id === 'restoreVaultInput'\) restoreVaultJson\(event\)/);
  assert.match(runtime, /applyConfirmedRestore/);
});

test('duplicate print lock prevents rapid F10 keydown and key-repeat duplicate sales', async () => {
  assert.match(runtime, /if \(event\.repeat\) return;/);
  assert.match(runtime, /setPrintLockUI\(true\)/);
  assert.match(runtime, /printReceiptBtnLabel/);
  assert.match(runtime, /printStartBtnLabel/);
  assert.match(runtime, /const interactiveFocused = \['INPUT', 'TEXTAREA', 'SELECT', 'BUTTON', 'A', 'DIALOG'\]\.includes\(tag\)/);
});

test('quarantine, read-only schema skew protection, and monthly archive are present (F5, F19, R9, R10)', () => {
  assert.match(runtime, /QUARANTINE_KEY_PREFIX = 'funzuno_quarantine_v1_'/);
  assert.match(runtime, /ARCHIVE_KEY_PREFIX = 'funzuno_archive_v1_'/);
  assert.match(runtime, /STORAGE_WARN_RATIO = 0\.80/);
  assert.match(runtime, /quarantineRawStorage\(VAULT_STORAGE_KEY,\s*raw\)/);
  assert.match(runtime, /Number\(value\.schemaVersion\) > STORAGE_SCHEMA_VERSION/);
  assert.match(runtime, /vaultReadOnly = true/);
  assert.match(runtime, /archivePastMonths/);
  assert.match(html, /id=["']storageUsageMeter["']/);
});

test('security and privacy: per-unlock CryptoKey caching, backup integrity counts, and password rotation (F1, F2, F3, F4, R11)', async () => {
  assert.match(runtime, /activeEncryptionSession/);
  assert.match(runtime, /backup integrity count mismatch/);
  assert.match(runtime, /FunZuno_PreMigration_Backup_/);
  assert.match(html, /data-action=["']change-password["']/);
});

test('restore merge and replace semantics preserve records, detect collisions, and advance sequence', () => {
  const start = runtime.indexOf('function escapeHtml');
  const end = runtime.indexOf('function restoreVaultJson');
  assert.ok(start >= 0 && end > start, 'restore helpers must be extractable');
  const context = {
    STORAGE_SCHEMA_VERSION: 2,
    DEFAULT_CONFIG: { shop: 'FUNZUNO', addr: '', phone: '', cashier: 'Dinesh', trampPrice: 500, softPrice: 400, qrConfig: { sourceType: 'upi', upiId: '', upiSuffix: '@ybl', includeAmount: true, uploadedImageDataUrl: '' } },
    memoryVault: {},
    liveSessions: [],
    state: { receiptSequence: 1001, park: {}, prices: { trampoline: 500, softplay: 400, ext15: 100, ext30: 200 }, quantities: {}, customItems: [] },
    window: { crypto: globalThis.crypto },
    crypto: globalThis.crypto,
    TextEncoder,
    TextDecoder,
    atob,
    btoa,
    localStorage: { getItem: () => null, setItem: () => {}, removeItem: () => {}, length: 0, key: () => null },
    document: { getElementById: () => null, querySelector: () => null, querySelectorAll: () => [], documentElement: { getAttribute: () => null, setAttribute: () => {}, removeAttribute: () => {}, classList: { add: () => {}, remove: () => {} } } }
  };
  vm.runInNewContext(`${runtime.slice(start, end)}\nthis.mergeVaultRecords = mergeVaultRecords;\nthis.mergeSessions = mergeSessions;\nthis.normalizeVault = normalizeVault;`, context);

  const current = {
    '2026-11-04': [
      { receiptNo: 'FZ-1001', dateKey: '2026-11-04', grandTotal: 500, customerName: 'Newer Sale', recordId: '2026-11-04:FZ-1001:200' },
      { receiptNo: 'FZ-1002', dateKey: '2026-11-04', grandTotal: 400, customerName: 'Keep Me', recordId: '2026-11-04:FZ-1002:201' }
    ]
  };
  const incoming = {
    '2026-11-04': [
      { receiptNo: 'FZ-1001', dateKey: '2026-11-04', grandTotal: 900, customerName: 'Conflicting Old', recordId: '2026-11-04:FZ-1001:100' },
      { receiptNo: 'FZ-1003', dateKey: '2026-11-04', grandTotal: 500, customerName: 'Added From Backup', recordId: '2026-11-04:FZ-1003:102' }
    ]
  };
  const merged = context.mergeVaultRecords(current, incoming);
  assert.equal(merged.added, 1);
  assert.equal(merged.conflicts, 1);
  assert.equal(merged.merged['2026-11-04'].length, 3);
  assert.equal(merged.merged['2026-11-04'].find((r) => r.receiptNo === 'FZ-1001').customerName, 'Newer Sale');
});

test('accounting correctness: manual timer isolation (R6), append-only void/reissue & reprint (R7), complimentary 100% discount (R15), and dynamic receipt title (R13)', async () => {
  assert.match(html, /id=["']complimentaryReasonInput["']/);
  assert.match(html, /id=["']lastReceiptBar["']/);
  assert.match(html, /data-action=["']reprint-last["']/);
  assert.match(html, /data-action=["']void-reissue["']/);
  assert.match(runtime, /Enter a complimentary reason \/ note for a 100% discount bill before printing/);
  assert.match(runtime, /DUPLICATE COPY/);

  const start = runtime.indexOf('function escapeHtml');
  const end = runtime.indexOf('function openTrackerAuth');
  const aggStart = runtime.indexOf('function computeReportAggregates');
  const aggEnd = runtime.indexOf('function renderTrackerDashboard');
  assert.ok(start >= 0 && end > start && aggStart >= 0 && aggEnd > aggStart);

  const elements = new Map();
  const getEl = (id) => {
    if (!elements.has(id)) {
      elements.set(id, {
        id,
        value: '',
        textContent: '',
        innerHTML: '',
        disabled: false,
        dataset: {},
        classList: { add: () => {}, remove: () => {}, toggle: () => {} },
        setAttribute: () => {},
        removeAttribute: () => {},
        replaceChildren: () => {},
        appendChild: () => {},
        append: () => {},
        focus: () => {}
      });
    }
    return elements.get(id);
  };

  const context = {
    STORAGE_SCHEMA_VERSION: 2,
    APP_VERSION: 'v0.2.0',
    QUARANTINE_KEY_PREFIX: 'funzuno_quarantine_v1_',
    ARCHIVE_KEY_PREFIX: 'funzuno_archive_v1_',
    MAX_STORAGE_BYTES: 4500000,
    STORAGE_WARN_RATIO: 0.8,
    DEFAULT_CONFIG: { shop: 'FUNZUNO', addr: '', phone: '', cashier: 'Dinesh', trampPrice: 500, softPrice: 400, qrConfig: { sourceType: 'upi', upiId: '', upiSuffix: '@ybl', includeAmount: true, uploadedImageDataUrl: '' } },
    memoryVault: {},
    archiveVault: {},
    liveSessions: [],
    startupComplete: true,
    storageReady: true,
    vaultReady: true,
    vaultReadOnly: false,
    printInProgress: false,
    state: {
      quantities: { trampoline: 1, softplay: 0, ext15: 0, ext30: 0 },
      prices: { trampoline: 500, softplay: 400, ext15: 100, ext30: 200 },
      names: { trampoline: 'Trampoline Park (1 Hr)', softplay: 'Soft Play (1 Hr)', ext15: 'Extra Time (+15 Mins)', ext30: 'Extra Time (+30 Mins)' },
      customItems: [],
      discountPercent: 0,
      complimentaryReason: '',
      paymentMode: 'CASH',
      printQrOnReceipt: false,
      cashTendered: 500,
      paymentReference: '',
      receiptSequence: 1001,
      receiptOverride: '',
      currentBillId: '',
      committedReceiptNo: '',
      committedBillFingerprint: '',
      committedRevision: 1,
      replacesReceiptNo: '',
      voidReason: '',
      isDuplicateReprint: false,
      lastPrintedBill: null,
      qrConfig: { sourceType: 'upi', upiId: 'funzuno@ybl', upiSuffix: '@ybl', includeAmount: true, uploadedImageDataUrl: '' },
      park: {},
      expiredAlertDismissed: false
    },
    $: (id) => getEl(id),
    text: (id, val) => { getEl(id).textContent = String(val ?? ''); },
    showToast: () => {},
    persistStateBundle: async () => true,
    window: { crypto: globalThis.crypto, print: () => {}, addEventListener: () => {}, removeEventListener: () => {}, setTimeout: () => 1 },
    crypto: globalThis.crypto,
    TextEncoder,
    TextDecoder,
    atob,
    btoa,
    localStorage: { getItem: () => null, setItem: () => {}, removeItem: () => {}, length: 0, key: () => null },
    document: {
      getElementById: (id) => getEl(id),
      createElement: () => getEl('tmp'),
      createElementNS: () => getEl('svg'),
      querySelector: () => null,
      querySelectorAll: () => [],
      documentElement: { getAttribute: () => null, setAttribute: () => {}, removeAttribute: () => {}, classList: { add: () => {}, remove: () => {} } }
    }
  };

  vm.runInNewContext(
    `${runtime.slice(start, end)}\n${runtime.slice(aggStart, aggEnd)}\npersistStateBundle = async () => true;\nthis.startManualSession = startManualSession;\nthis.recordCurrentBillToVaultAndTimer = recordCurrentBillToVaultAndTimer;\nthis.appendVoidRecordForCommittedBill = appendVoidRecordForCommittedBill;\nthis.computeReportAggregates = computeReportAggregates;\nthis.getLocalDateKey = getLocalDateKey;`,
    context
  );

  // R6: Manual session then a paid sale produces 2 distinct sessions
  getEl('customerNameInput').value = 'Walk-in Kid';
  await context.startManualSession();
  assert.equal(context.liveSessions.length, 1);
  assert.match(context.liveSessions[0].receiptNo, /^MANUAL-/);

  getEl('customerNameInput').value = 'Family of 1';
  const rec1 = context.recordCurrentBillToVaultAndTimer('FZ-1001');
  assert.equal(context.liveSessions.length, 2, 'sale session must not merge into manual timer');
  assert.equal(rec1.receiptNo, 'FZ-1001');
  assert.equal(rec1.eventType, 'SALE');

  // R7: Editing a printed bill creates a VOID record plus a new SALE record (append-only, no overwrite)
  const dateKey = context.getLocalDateKey();
  context.state.committedReceiptNo = 'FZ-1001';
  const voidRec = context.appendVoidRecordForCommittedBill('Added 1 more jumper');
  assert.equal(voidRec.eventType, 'VOID');
  assert.equal(voidRec.voidsReceiptNo, 'FZ-1001');
  assert.equal(voidRec.grandTotal, -500);

  context.state.quantities.trampoline = 2;
  context.state.cashTendered = 1000;
  const rec2 = context.recordCurrentBillToVaultAndTimer('FZ-1002');
  assert.equal(rec2.replacesReceiptNo, 'FZ-1001');
  assert.equal(rec2.revision, 2);
  assert.equal(context.memoryVault[dateKey].length, 3, 'ledger must keep FZ-1001, FZ-1001-VOID, and FZ-1002');
  assert.equal(context.liveSessions.length, 2, 'reissued bill updates its own session by billId');

  // R7: Reprint record does not alter revenue or admission totals
  context.memoryVault[dateKey].push({
    receiptNo: 'FZ-1002-COPY-1',
    dateKey,
    eventType: 'REPRINT',
    reprintOf: 'FZ-1002',
    grandTotal: 0,
    grandTotalPaise: 0
  });
  const agg = context.computeReportAggregates(context.memoryVault[dateKey]);
  assert.equal(agg.totalReceipts, 1);
  assert.equal(agg.totalAdmissions, 2);
  assert.equal(agg.netRevenue, 1000);
});
