import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import ts from 'typescript';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const requireFromRoot = createRequire(path.join(rootDir, 'package.json'));

const moduleUrlCache = new Map();

function transpileTsToDataUrl(absPath) {
  if (moduleUrlCache.has(absPath)) {
    return moduleUrlCache.get(absPath);
  }
  const src = fs.readFileSync(absPath, 'utf8');
  let transpiled = ts.transpileModule(src, {
    compilerOptions: {
      module: ts.ModuleKind.ESNext,
      target: ts.ScriptTarget.ES2022,
    },
  }).outputText;

  transpiled = transpiled.replace(
    /((?:import|export)\s+(?:[^'"]+?\s+from\s+)?['"])([^'"]+)(['"])/g,
    (full, prefix, spec, suffix) => {
      if (spec.startsWith('data:') || spec.startsWith('file:') || spec.startsWith('node:')) {
        return full;
      }
      if (spec.startsWith('.')) {
        const baseDir = path.dirname(absPath);
        const candidates = [
          path.resolve(baseDir, spec),
          path.resolve(baseDir, `${spec}.ts`),
          path.resolve(baseDir, `${spec}.tsx`),
          path.resolve(baseDir, spec, 'index.ts'),
        ];
        const target = candidates.find((p) => fs.existsSync(p) && fs.statSync(p).isFile());
        if (!target) return full;
        const depUrl = transpileTsToDataUrl(target);
        return `${prefix}${depUrl}${suffix}`;
      }
      try {
        const resolved = requireFromRoot.resolve(spec);
        return `${prefix}${pathToFileURL(resolved).href}${suffix}`;
      } catch {
        return full;
      }
    }
  );

  const dataUrl = `data:text/javascript;base64,${Buffer.from(transpiled, 'utf8').toString('base64')}`;
  moduleUrlCache.set(absPath, dataUrl);
  return dataUrl;
}

async function loadTsModule(relPath) {
  return import(transpileTsToDataUrl(path.join(rootDir, relPath)));
}

const { computeCatalogFingerprint, mergeBundledCatalog } = await loadTsModule(
  'src/lib/catalogSync.ts'
);
const {
  BUNDLED_CATALOG_VERSION,
  DISH_IMAGES_BASE_URL,
  initialCategories,
  initialMenuItems,
  initialModifierGroups,
  initialSettings,
} = await loadTsModule('src/demoData.ts');
const { formatCents, formatRupeesWhole, recalculateOrderTotals } = await loadTsModule(
  'src/lib/totals.ts'
);
const {
  buildZReport,
  closedOrdersInRange,
  computePeriodReport,
  generateReportCSV,
  isReportableOrder,
  mergeUniqueOrders,
} = await loadTsModule('src/lib/reports.ts');
const { buildTickets } = await loadTsModule('src/lib/kds.ts');
const { dateKey } = await loadTsModule('src/lib/time.ts');
const {
  STORAGE_KEYS,
  applyBumpToOrders,
  applyUnbumpToOrders,
  buildLocalStorageBackupPayload,
  computeShiftFinancials,
  computeStorageBytesUsed,
  exportOrdersCSV,
  exportShiftsCSV,
  isUntouchedEmptyDraft,
  normalizeSettings,
  writeKey,
} = await loadTsModule('src/storage.ts');

function makeItem(overrides = {}) {
  return {
    id: 'item-1',
    code: 'HD01',
    name: 'Masala Chai',
    category: 'hot-drinks',
    description: '',
    priceCents: 3000,
    taxCategory: 'exempt',
    station: 'bar',
    available: true,
    archived: false,
    ingredientsAllergens: '',
    modifierGroupIds: ['mod-sugar'],
    image: null,
    imageAlt: 'Masala Chai',
    trackStock: false,
    stockOnHand: 0,
    parLevel: 0,
    lowStockAt: 0,
    autoEightySixed: false,
    ...overrides,
  };
}

function makeOrderLine(overrides = {}) {
  return {
    id: 'line-1',
    menuItemId: 'item-sh-1',
    nameSnapshot: 'Vanilla Shake',
    basePriceCentsSnapshot: 9000,
    quantity: 1,
    selectedModifiers: [
      {
        groupId: 'mod-shake-style',
        groupName: 'Shake Style',
        optionId: 'shake-icecream',
        optionName: 'Ice Cream Shake',
        priceDeltaCents: 3000,
      },
    ],
    unitPriceCentsSnapshot: 12000,
    lineTotalCents: 12000,
    station: 'bar',
    addedAt: '2026-12-27T10:15:00.000Z',
    sent: true,
    sentAt: '2026-12-27T10:15:30.000Z',
    bumpedAt: null,
    voided: false,
    voidReason: null,
    voidedAt: null,
    lineNote: '',
    lineDiscountType: 'none',
    lineDiscountKind: null,
    lineDiscountValue: 0,
    lineDiscountLabel: null,
    lineDiscountRuleId: null,
    lineDiscountCents: 0,
    compReason: null,
    approvedBy: null,
    ...overrides,
  };
}

function makeOrder(overrides = {}) {
  return {
    id: 'ord-1',
    orderNumber: 'ZUNO-1',
    type: 'takeaway',
    tableNumber: null,
    guestCount: 1,
    customerId: null,
    customerName: null,
    operatorId: 'op-1',
    operatorName: 'Counter',
    shiftId: 'shift-1',
    serviceStatus: 'closed',
    paymentStatus: 'paid',
    openedAt: '2026-12-27T10:15:00.000Z',
    sentAt: '2026-12-27T10:15:30.000Z',
    closedAt: '2026-12-27T10:16:00.000Z',
    lines: [],
    prepNote: '',
    internalNote: '',
    orderDiscounts: [],
    subtotalCents: 0,
    lineDiscountCents: 0,
    compCents: 0,
    happyHourCents: 0,
    orderDiscountCents: 0,
    discountCents: 0,
    serviceChargeCents: 0,
    taxCents: 0,
    totalDueCents: 0,
    amountPaidCents: 0,
    refundedAmountCents: 0,
    payments: [],
    refunds: [],
    timeline: [],
    reservationId: null,
    ...overrides,
  };
}

const baseSettings = {
  name: 'Zuno Star Cafe',
  restaurantName: 'Zuno Star Cafe',
  address: '',
  phone: '',
  receiptFooter: 'Thank you! Visit Zuno Star Cafe again.',
  timezone: 'Asia/Kolkata (IST)',
  currency: '₹',
  taxRatePercent: 0,
  serviceChargeEnabled: false,
  serviceChargePercent: 0,
  receiptPrefix: 'ZUNO-',
  nextReceiptNumber: 42,
  kdsWarnMinutes: 8,
  kdsLateMinutes: 15,
  registerTileStyle: 'compact',
  defaultOrderType: 'takeaway',
  printerName: 'TVS RP 3200 Lite',
  autoPrintOnPay: true,
  autoPrintKotOnPay: false,
  compReasons: [],
};

// ---------------------------------------------------------------------------
// 1. Catalog Fingerprinting & Merge Logic (4 existing tests)
// ---------------------------------------------------------------------------

test('computeCatalogFingerprint changes when menu item price or photo changes', () => {
  const catA = {
    version: '2026.12.26-1',
    categories: [{ id: 'hot-drinks', name: 'Hot Drinks', sortOrder: 1, visible: true }],
    modifierGroups: [],
    menuItems: [makeItem()],
  };
  const catB = {
    ...catA,
    menuItems: [makeItem({ priceCents: 4000 })],
  };
  const catC = {
    ...catA,
    menuItems: [makeItem({ image: '/dishes/masala-chai.jpg' })],
  };

  const fpA = computeCatalogFingerprint(catA);
  const fpA2 = computeCatalogFingerprint(catA);
  const fpB = computeCatalogFingerprint(catB);
  const fpC = computeCatalogFingerprint(catC);

  assert.equal(fpA, fpA2);
  assert.notEqual(fpA, fpB);
  assert.notEqual(fpA, fpC);
  assert.notEqual(fpB, fpC);
});

test('mergeBundledCatalog updates bundled items/photos, adds new items, archives removed bundled items, and preserves local custom items & stock', () => {
  const existingMenuItems = [
    makeItem({
      id: 'item-1',
      name: 'Masala Chai',
      priceCents: 3000,
      trackStock: true,
      stockOnHand: 12,
      parLevel: 20,
      lowStockAt: 4,
    }),
    makeItem({
      id: 'item-old-bundled',
      code: 'SN99',
      name: 'Discontinued Snack',
      priceCents: 5000,
    }),
    makeItem({
      id: 'item-local-1735000',
      code: 'LOC1',
      name: 'Owner Special Sandwich',
      priceCents: 14000,
    }),
  ];

  const bundled = {
    version: '2026.12.27-1',
    categories: [
      { id: 'hot-drinks', name: 'Hot Drinks', sortOrder: 1, visible: true },
      { id: 'shakes', name: 'Shakes', sortOrder: 2, visible: true },
    ],
    modifierGroups: [],
    menuItems: [
      makeItem({
        id: 'item-1',
        name: 'Special Masala Chai',
        priceCents: 3500,
        image: '/dishes/masala-chai.jpg',
      }),
      makeItem({
        id: 'item-2',
        code: 'SH01',
        name: 'Oreo Shake',
        category: 'shakes',
        priceCents: 15000,
        image: '/dishes/oreo-shake.png',
      }),
    ],
  };

  const result = mergeBundledCatalog({
    bundled,
    existingCategories: [
      { id: 'hot-drinks', name: 'Hot Drinks', sortOrder: 1, visible: true },
      { id: 'cat-custom', name: 'Local Combos', sortOrder: 2, visible: true },
    ],
    existingModifierGroups: [],
    existingMenuItems,
    existingSettings: baseSettings,
    previousBundledItemIds: ['item-1', 'item-old-bundled'],
    previousBundledCategoryIds: ['hot-drinks'],
    previousBundledModifierGroupIds: [],
    previousHadBundledPhotos: false,
  });

  assert.equal(result.summary.addedItems, 1);
  assert.equal(result.summary.updatedItems, 1);
  assert.equal(result.summary.archivedItems, 1);
  assert.equal(result.summary.photosCount, 2);
  assert.equal(result.summary.switchedToPhotoTiles, true);

  assert.equal(result.settings.registerTileStyle, 'photo');
  assert.equal(result.settings.printerName, 'TVS RP 3200 Lite');
  assert.equal(result.settings.nextReceiptNumber, 42);

  const chai = result.menuItems.find((m) => m.id === 'item-1');
  assert.equal(chai.name, 'Special Masala Chai');
  assert.equal(chai.priceCents, 3500);
  assert.equal(chai.image, '/dishes/masala-chai.jpg');
  assert.equal(chai.trackStock, true);
  assert.equal(chai.stockOnHand, 12);

  const shake = result.menuItems.find((m) => m.id === 'item-2');
  assert.equal(shake.name, 'Oreo Shake');
  assert.equal(shake.image, '/dishes/oreo-shake.png');

  const discontinued = result.menuItems.find((m) => m.id === 'item-old-bundled');
  assert.equal(discontinued.archived, true);

  const localItem = result.menuItems.find((m) => m.id === 'item-local-1735000');
  assert.equal(localItem.archived, false);
  assert.equal(localItem.name, 'Owner Special Sandwich');
  assert.ok(result.categories.some((c) => c.id === 'cat-custom'));
});

test('mergeBundledCatalog respects user compact tile preference on subsequent photo updates', () => {
  const result = mergeBundledCatalog({
    bundled: {
      version: '2026.12.28-1',
      categories: [{ id: 'hot-drinks', name: 'Hot Drinks', sortOrder: 1, visible: true }],
      modifierGroups: [],
      menuItems: [makeItem({ image: '/dishes/chai-v2.jpg' })],
    },
    existingCategories: [{ id: 'hot-drinks', name: 'Hot Drinks', sortOrder: 1, visible: true }],
    existingModifierGroups: [],
    existingMenuItems: [makeItem({ image: '/dishes/chai-v1.jpg' })],
    existingSettings: { ...baseSettings, registerTileStyle: 'compact' },
    previousBundledItemIds: ['item-1'],
    previousBundledCategoryIds: ['hot-drinks'],
    previousBundledModifierGroupIds: [],
    previousHadBundledPhotos: true,
  });

  assert.equal(result.summary.switchedToPhotoTiles, false);
  assert.equal(result.settings.registerTileStyle, 'compact');
});

test('Tauri updater config uses isolated cafe-pos-latest endpoint and valid signing pubkey', () => {
  const conf = JSON.parse(
    fs.readFileSync(path.join(rootDir, 'src-tauri/tauri.conf.json'), 'utf8')
  );
  assert.equal(conf.bundle.createUpdaterArtifacts, true);
  assert.ok(conf.plugins?.updater?.pubkey?.length > 40);
  assert.deepEqual(conf.plugins?.updater?.endpoints, [
    'https://github.com/Harshit-Ghotiya/FunZuno_Cashier/releases/download/cafe-pos-latest/latest.json',
  ]);
  assert.equal(conf.plugins?.updater?.windows?.installMode, 'passive');
});

// ---------------------------------------------------------------------------
// 2. All 73 Zuno Café Items, Rates, Counter Defaults, and On-Disk JPEGs
// ---------------------------------------------------------------------------

test('Zuno Star Cafe bundled catalog has all 73 menu items, counter defaults, rates, and valid on-disk JPEG dish photos', () => {
  assert.equal(BUNDLED_CATALOG_VERSION, '2026.12.26-zuno-cafe-v1');
  assert.equal(initialSettings.name, 'Zuno Star Cafe');
  assert.equal(initialSettings.restaurantName, 'Zuno Star Cafe');
  assert.equal(initialSettings.address, '');
  assert.equal(initialSettings.receiptFooter, 'Thank you! Visit Zuno Star Cafe again.');
  assert.equal(initialSettings.receiptPrefix, 'ZUNO-');
  assert.equal(initialSettings.currency, '₹');
  assert.equal(initialSettings.taxRatePercent, 0);
  assert.equal(initialSettings.serviceChargeEnabled, false);
  assert.equal(initialSettings.defaultOrderType, 'takeaway');
  assert.equal(initialSettings.autoPrintKotOnPay, false);
  assert.equal(initialCategories.length, 15);
  assert.equal(initialModifierGroups.length, 3);
  assert.equal(initialMenuItems.length, 73);

  // Spot-check key Zuno Café rates (paise)
  const byId = new Map(initialMenuItems.map((m) => [m.id, m]));
  assert.equal(byId.get('item-cc-1')?.priceCents, 8000);  // Cold Coffee ₹80
  assert.equal(byId.get('item-mj-1')?.priceCents, 7000);  // Mint Mojito ₹70
  assert.equal(byId.get('item-sh-1')?.priceCents, 9000);  // Vanilla Shake ₹90
  assert.equal(byId.get('item-hc-1')?.priceCents, 18000); // Sizzler Brownie ₹180
  assert.equal(byId.get('item-pz-1')?.priceCents, 15000); // Margherita Pizza ₹150
  assert.equal(byId.get('item-pz-7')?.priceCents, 23000); // Tandoori Pizza ₹230

  const shakeMod = initialModifierGroups.find((g) => g.id === 'mod-shake-style');
  assert.ok(shakeMod);
  assert.equal(
    shakeMod.options.find((o) => o.id === 'shake-icecream')?.priceDeltaCents,
    3000
  );

  const categoryIds = new Set(initialCategories.map((c) => c.id));
  const modifierGroupIds = new Set(initialModifierGroups.map((g) => g.id));
  const seenIds = new Set();
  const seenCodes = new Set();
  const dishesDir = path.join(rootDir, 'public', 'dishes');

  for (const item of initialMenuItems) {
    assert.ok(!seenIds.has(item.id), `Duplicate menu item id: ${item.id}`);
    seenIds.add(item.id);
    assert.ok(!seenCodes.has(item.code), `Duplicate menu item code: ${item.code}`);
    seenCodes.add(item.code);
    assert.ok(
      item.priceCents > 0 && item.priceCents % 100 === 0,
      `Menu item ${item.id} must have a whole-rupee positive rate, got ${item.priceCents}`
    );
    assert.ok(
      categoryIds.has(item.category),
      `Menu item ${item.id} references unknown category ${item.category}`
    );
    for (const modId of item.modifierGroupIds) {
      assert.ok(
        modifierGroupIds.has(modId),
        `Menu item ${item.id} references unknown modifier group ${modId}`
      );
    }

    assert.ok(
      typeof item.image === 'string' && item.image.startsWith(`${DISH_IMAGES_BASE_URL}/`),
      `Menu item ${item.id} (${item.name}) must have a ${DISH_IMAGES_BASE_URL}/... image path, got: ${item.image}`
    );

    const filename = item.image.slice(DISH_IMAGES_BASE_URL.length + 1);
    assert.ok(
      filename.endsWith('.jpg'),
      `Menu item ${item.id} image must be a .jpg file, got: ${filename}`
    );

    const diskPath = path.join(dishesDir, filename);
    assert.ok(
      fs.existsSync(diskPath),
      `Missing dish photo on disk for ${item.id} (${item.name}): ${diskPath}`
    );

    const buf = fs.readFileSync(diskPath);
    assert.ok(
      buf.length > 0,
      `Dish photo is empty for ${item.id} (${item.name}): ${diskPath}`
    );
    assert.equal(
      buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff,
      true,
      `Dish photo is not a valid JPEG (magic bytes mismatch) for ${item.id}: ${diskPath}`
    );
  }
});

// ---------------------------------------------------------------------------
// 3. totals.ts Whole-Rupee INR Formatting + Zero-Tax Enforcement
// ---------------------------------------------------------------------------

test('totals.ts formats whole-rupee INR cleanly and strictly enforces zero GST/tax on orders', () => {
  assert.equal(formatCents(0), '₹0');
  assert.equal(formatCents(9000), '₹90');
  assert.equal(formatCents(27000), '₹270');
  assert.equal(formatCents(125000), '₹1,250');
  assert.equal(formatCents(125050), '₹1,250.50');
  assert.equal(formatCents(-23000), '-₹230');
  assert.equal(formatRupeesWhole(27000), '₹270');
  assert.equal(formatRupeesWhole(-5000), '-₹50');
  assert.ok(!formatCents(27000).includes('$'));

  // Even if legacy settings pass a non-zero taxRatePercent, recalculateOrderTotals enforces taxCents === 0
  const legacyTaxSettings = {
    ...baseSettings,
    taxRatePercent: 18,
    serviceChargeEnabled: false,
  };

  const rawOrder = makeOrder({
    lines: [
      makeOrderLine({
        id: 'l-shake',
        menuItemId: 'item-sh-1',
        nameSnapshot: 'Vanilla Shake',
        unitPriceCentsSnapshot: 12000, // ₹90 + ₹30 Ice Cream Shake
        quantity: 1,
      }),
      makeOrderLine({
        id: 'l-pizza',
        menuItemId: 'item-pz-1',
        nameSnapshot: 'Margherita Pizza',
        basePriceCentsSnapshot: 15000,
        selectedModifiers: [],
        unitPriceCentsSnapshot: 15000, // ₹150
        quantity: 1,
        station: 'grill',
      }),
    ],
    payments: [
      {
        id: 'pay-cash-1',
        timestamp: '2026-12-27T10:16:00.000Z',
        shiftId: 'shift-1',
        method: 'cash',
        amountCents: 27000,
        tenderedCents: 50000,
        changeDueCents: 23000,
        operatorId: 'op-1',
        operatorName: 'Counter',
      },
    ],
  });

  const menuMap = new Map(initialMenuItems.map((m) => [m.id, m]));
  const recalculated = recalculateOrderTotals(rawOrder, legacyTaxSettings, menuMap);

  assert.equal(recalculated.subtotalCents, 27000);
  assert.equal(recalculated.taxCents, 0);
  assert.equal(recalculated.serviceChargeCents, 0);
  assert.equal(recalculated.totalDueCents, 27000);
  assert.equal(recalculated.amountPaidCents, 27000);
  assert.equal(recalculated.paymentStatus, 'paid');
});

// ---------------------------------------------------------------------------
// 4. reports.ts Real Paid-Order Aggregation, Cash/UPI/Card Split, Deduplication & KDS
// ---------------------------------------------------------------------------

test('reports.ts aggregates real paid counter orders (including unclosed KDS orders), splits Cash/UPI/Card, deduplicates by id, and omits tax columns', () => {
  const localDay = new Date(2026, 11, 27, 9, 30, 0); // 9:30 AM local time (tests < 11 AM bucket too!)
  const targetDayKey = dateKey(localDay);
  const earlyIso = localDay.toISOString();
  const afternoonIso = new Date(2026, 11, 27, 15, 45, 0).toISOString();
  const lateNightIso = new Date(2026, 11, 27, 23, 20, 0).toISOString();

  // Order 1: Paid Cash takeaway order still in 'sent' status for KDS (₹270)
  const cashSentOrder = makeOrder({
    id: 'ord-cash-1',
    orderNumber: 'ZUNO-1',
    type: 'takeaway',
    serviceStatus: 'sent',
    paymentStatus: 'paid',
    openedAt: earlyIso,
    sentAt: earlyIso,
    closedAt: null,
    subtotalCents: 27000,
    totalDueCents: 27000,
    amountPaidCents: 27000,
    lines: [
      makeOrderLine({
        id: 'l-1',
        menuItemId: 'item-sh-1',
        nameSnapshot: 'Vanilla Shake',
        unitPriceCentsSnapshot: 12000,
        lineTotalCents: 12000,
        quantity: 1,
      }),
      makeOrderLine({
        id: 'l-2',
        menuItemId: 'item-pz-1',
        nameSnapshot: 'Margherita Pizza',
        unitPriceCentsSnapshot: 15000,
        lineTotalCents: 15000,
        quantity: 1,
        station: 'grill',
      }),
    ],
    payments: [
      {
        id: 'p-1',
        timestamp: earlyIso,
        shiftId: 'shift-1',
        method: 'cash',
        amountCents: 27000,
        tenderedCents: 50000,
        changeDueCents: 23000,
        operatorId: 'op-1',
        operatorName: 'Counter',
      },
    ],
  });

  // Order 2: Paid UPI closed order (₹180), present in BOTH orderHistory and orders (must deduplicate!)
  const upiClosedOrder = makeOrder({
    id: 'ord-upi-2',
    orderNumber: 'ZUNO-2',
    type: 'takeaway',
    serviceStatus: 'closed',
    paymentStatus: 'paid',
    openedAt: afternoonIso,
    sentAt: afternoonIso,
    closedAt: afternoonIso,
    subtotalCents: 18000,
    totalDueCents: 18000,
    amountPaidCents: 18000,
    lines: [
      makeOrderLine({
        id: 'l-3',
        menuItemId: 'item-hc-1',
        nameSnapshot: 'Sizzler Brownie',
        unitPriceCentsSnapshot: 18000,
        lineTotalCents: 18000,
        quantity: 1,
        selectedModifiers: [],
      }),
    ],
    payments: [
      {
        id: 'p-2',
        timestamp: afternoonIso,
        shiftId: 'shift-1',
        method: 'upi',
        amountCents: 18000,
        operatorId: 'op-1',
        operatorName: 'Counter',
      },
    ],
  });

  // Order 3: Late-night 11:20 PM Card order (₹160 = 2 x Cold Coffee ₹80)
  const cardLateOrder = makeOrder({
    id: 'ord-card-3',
    orderNumber: 'ZUNO-3',
    type: 'dine_in',
    tableNumber: 2,
    guestCount: 2,
    serviceStatus: 'closed',
    paymentStatus: 'paid',
    openedAt: lateNightIso,
    sentAt: lateNightIso,
    closedAt: lateNightIso,
    subtotalCents: 16000,
    totalDueCents: 16000,
    amountPaidCents: 16000,
    lines: [
      makeOrderLine({
        id: 'l-4',
        menuItemId: 'item-cc-1',
        nameSnapshot: 'Cold Coffee',
        unitPriceCentsSnapshot: 8000,
        lineTotalCents: 16000,
        quantity: 2,
        selectedModifiers: [],
      }),
    ],
    payments: [
      {
        id: 'p-3',
        timestamp: lateNightIso,
        shiftId: 'shift-1',
        method: 'card',
        amountCents: 16000,
        operatorId: 'op-1',
        operatorName: 'Counter',
      },
    ],
  });

  // Noise orders that must NOT be counted: untouched empty draft + canceled order
  const untouchedDraft = makeOrder({
    id: 'ord-draft-empty',
    orderNumber: 'ZUNO-4',
    serviceStatus: 'draft',
    paymentStatus: 'unpaid',
    openedAt: afternoonIso,
    closedAt: null,
    lines: [],
    payments: [],
  });
  const canceledOrder = makeOrder({
    id: 'ord-canceled',
    orderNumber: 'ZUNO-5',
    serviceStatus: 'canceled',
    paymentStatus: 'refunded',
    openedAt: afternoonIso,
    subtotalCents: 9000,
    lines: [makeOrderLine({ id: 'l-canc' })],
  });

  assert.equal(isReportableOrder(cashSentOrder), true);
  assert.equal(isReportableOrder(upiClosedOrder), true);
  assert.equal(isReportableOrder(untouchedDraft), false);
  assert.equal(isReportableOrder(canceledOrder), false);

  // Pass duplicate upiClosedOrder in both orderHistory and live orders
  const merged = mergeUniqueOrders(
    [upiClosedOrder],
    [cashSentOrder, upiClosedOrder, cardLateOrder, untouchedDraft, canceledOrder]
  );
  assert.equal(merged.length, 5);

  const rawCombinedWithDuplicate = [
    upiClosedOrder, // from orderHistory
    cashSentOrder,
    upiClosedOrder, // duplicate in live orders
    cardLateOrder,
    untouchedDraft,
    canceledOrder,
  ];

  const inRange = closedOrdersInRange(rawCombinedWithDuplicate, targetDayKey, targetDayKey);
  assert.equal(inRange.length, 3);

  const report = computePeriodReport(
    rawCombinedWithDuplicate,
    targetDayKey,
    targetDayKey,
    initialMenuItems,
    initialCategories
  );

  // ₹270 + ₹180 + ₹160 = ₹610 (61000 paise) across 3 real orders
  assert.equal(report.checks, 3);
  assert.equal(report.takeawayChecks, 2);
  assert.equal(report.dineInChecks, 1);
  assert.equal(report.grossCents, 61000);
  assert.equal(report.netCents, 61000);
  assert.equal(report.taxCents, 0);
  assert.equal(report.totalCollectedCents, 61000);

  // Payment breakdown: Cash ₹270, UPI ₹180, Card ₹160
  assert.equal(report.cashPaymentsCount, 1);
  assert.equal(report.cashPaymentsCents, 27000);
  assert.equal(report.upiPaymentsCount, 1);
  assert.equal(report.upiPaymentsCents, 18000);
  assert.equal(report.cardPaymentsCount, 1);
  assert.equal(report.cardPaymentsCents, 16000);
  assert.equal(report.digitalPaymentsCount, 2);
  assert.equal(report.digitalPaymentsCents, 34000);
  assert.equal(report.netTendersCents, 61000);

  // Hourly buckets must capture ALL 3 orders (including 9:30 AM and 11:20 PM!)
  const hourlySum = report.hourly.reduce((sum, h) => sum + h.totalNetCents, 0);
  const hourlyChecks = report.hourly.reduce((sum, h) => sum + h.checks, 0);
  assert.equal(hourlySum, 61000);
  assert.equal(hourlyChecks, 3);

  // Top sellers
  assert.equal(report.topSellersByQty[0].name, 'Cold Coffee');
  assert.equal(report.topSellersByQty[0].quantity, 2);
  assert.equal(report.topSellersByRev[0].name, 'Sizzler Brownie');
  assert.equal(report.topSellersByRev[0].netCents, 18000);

  // Z-Report cash drawer reconciliation
  const shifts = [
    {
      id: 'shift-1',
      operatorId: 'op-1',
      operatorName: 'Counter',
      openedAt: earlyIso,
      closedAt: null,
      openingFloatCents: 100000, // ₹1,000 float
      status: 'open',
      cashSalesCents: 0,
      cashRefundsCents: 0,
      paidInCents: 0,
      paidOutCents: 5000, // ₹50 paid out
      expectedCashCents: 0,
      countedCashCents: null,
      varianceCents: null,
      varianceNote: null,
      movements: [],
    },
  ];
  const zReport = buildZReport(
    targetDayKey,
    rawCombinedWithDuplicate,
    shifts,
    initialMenuItems,
    initialCategories,
    initialSettings
  );
  assert.equal(zReport.report.netCents, 61000);
  assert.equal(zReport.shift?.cashSalesCents, 27000);
  assert.equal(zReport.shift?.expectedCashCents, 122000); // ₹1,000 + ₹270 - ₹50 = ₹1,220

  // CSV export has UTF-8 BOM, Cash/UPI/Card columns, and zero Tax/GST/$ columns
  const csv = generateReportCSV(
    rawCombinedWithDuplicate,
    targetDayKey,
    targetDayKey,
    initialMenuItems,
    initialCategories
  );
  assert.ok(csv.startsWith('\uFEFF'), 'Report CSV must start with UTF-8 BOM for Excel INR support');
  assert.ok(csv.includes('"Cash (₹)"'));
  assert.ok(csv.includes('"UPI (₹)"'));
  assert.ok(csv.includes('"Card (₹)"'));
  assert.ok(!csv.includes('Tax'));
  assert.ok(!csv.includes('GST'));
  assert.ok(!csv.includes('$'));
  assert.ok(!csv.includes('card_demo'));

  // KDS keeps unbumped lines visible even when takeaway order is already auto-closed after payment
  const closedTakeawayForKds = makeOrder({
    ...cashSentOrder,
    serviceStatus: 'closed',
    closedAt: earlyIso,
  });
  const kdsBeforeBump = buildTickets([closedTakeawayForKds], initialMenuItems);
  assert.equal(kdsBeforeBump.activeTickets.length, 2); // bar (Vanilla Shake) + grill (Margherita Pizza)

  const bumpedTakeaway = {
    ...closedTakeawayForKds,
    lines: closedTakeawayForKds.lines.map((l) => ({ ...l, bumpedAt: afternoonIso })),
  };
  const kdsAfterBump = buildTickets([bumpedTakeaway], initialMenuItems);
  assert.equal(kdsAfterBump.activeTickets.length, 0);
});

// ---------------------------------------------------------------------------
// 5. storage.ts Empty-Draft Guard, Backup Payload Schema & UTF-8 BOM CSV Export
// ---------------------------------------------------------------------------

test('storage.ts identifies untouched empty drafts, routes keys through desktopStore, and builds cafe_pos_backup_v1 JSON', async () => {
  const emptyDraft = makeOrder({
    id: 'ord-empty',
    orderNumber: 'ZUNO-1',
    serviceStatus: 'draft',
    paymentStatus: 'unpaid',
    tableNumber: null,
    customerId: null,
    reservationId: null,
    lines: [],
    payments: [],
    refunds: [],
  });
  assert.equal(isUntouchedEmptyDraft(emptyDraft), true);

  // Adding a line or seating a table makes it a real order (no longer untouched)
  assert.equal(
    isUntouchedEmptyDraft({ ...emptyDraft, lines: [makeOrderLine()] }),
    false
  );
  assert.equal(
    isUntouchedEmptyDraft({ ...emptyDraft, type: 'dine_in', tableNumber: 3 }),
    false
  );

  // Write keys via desktopStore fallback and verify backup payload + byte count
  assert.equal(writeKey(STORAGE_KEYS.SETTINGS, JSON.stringify(initialSettings)), true);
  assert.equal(writeKey(STORAGE_KEYS.MENU_ITEMS, JSON.stringify(initialMenuItems)), true);
  assert.ok(computeStorageBytesUsed() > 1000);

  const backupRaw = buildLocalStorageBackupPayload();
  const parsed = JSON.parse(backupRaw);
  assert.equal(parsed.schema, 'cafe_pos_backup_v1');
  assert.ok(typeof parsed.exportedAt === 'string');
  assert.equal(JSON.parse(parsed.keys[STORAGE_KEYS.SETTINGS]).name, 'Zuno Star Cafe');
  assert.equal(JSON.parse(parsed.keys[STORAGE_KEYS.MENU_ITEMS]).length, 73);

  // Legacy persisted "Zuno Café" / "Main Counter" settings automatically upgrade to Zuno Star Cafe
  const upgraded = normalizeSettings({
    name: 'Zuno Café',
    restaurantName: 'Zuno Café',
    address: 'Main Counter',
    receiptFooter: 'Thank you! Please visit again.',
    printerName: 'TVS RP 3200 Lite',
    nextReceiptNumber: 99,
  });
  assert.equal(upgraded.name, 'Zuno Star Cafe');
  assert.equal(upgraded.restaurantName, 'Zuno Star Cafe');
  assert.equal(upgraded.address, '');
  assert.equal(upgraded.receiptFooter, 'Thank you! Visit Zuno Star Cafe again.');
  assert.equal(upgraded.printerName, 'TVS RP 3200 Lite');
  assert.equal(upgraded.nextReceiptNumber, 99);

  // Custom owner shop name / street address / custom footer remain untouched
  const custom = normalizeSettings({
    name: 'Zuno Star Cafe Rooftop',
    restaurantName: 'Zuno Star Cafe Rooftop',
    address: 'Kuchaman City',
    receiptFooter: 'See you soon!',
  });
  assert.equal(custom.name, 'Zuno Star Cafe Rooftop');
  assert.equal(custom.address, 'Kuchaman City');
  assert.equal(custom.receiptFooter, 'See you soon!');

  // exportOrdersCSV succeeds cleanly in headless/Node mode without throwing
  const exportMsg = await exportOrdersCSV([emptyDraft], 'zuno_cafe_orders_test.csv');
  assert.equal(exportMsg, 'Downloaded zuno_cafe_orders_test.csv');
});

// ---------------------------------------------------------------------------
// 6. Paid Takeaway KDS Bump Auto-Closure & Live Shift Sales Reconciliation
// ---------------------------------------------------------------------------

test('applyBumpToOrders auto-closes paid takeaway orders when all KDS lines are bumped and applyUnbumpToOrders reopens on recall', () => {
  const sentIso = new Date().toISOString();
  const bumpIso = new Date(Date.now() + 15000).toISOString();

  const paidTakeawaySent = makeOrder({
    id: 'ord-tk-paid',
    orderNumber: 'ZUNO-10',
    type: 'takeaway',
    serviceStatus: 'sent',
    paymentStatus: 'paid',
    closedAt: null,
    lines: [
      makeOrderLine({ id: 'tk-l1', station: 'bar', sent: true, sentAt: sentIso, bumpedAt: null }),
      makeOrderLine({ id: 'tk-l2', station: 'grill', sent: true, sentAt: sentIso, bumpedAt: null }),
    ],
  });

  // Bumping only 1 station transitions 'sent' -> 'preparing' (not closed yet)
  const step1 = applyBumpToOrders([paidTakeawaySent], 'ord-tk-paid', ['tk-l1'], 'Kitchen', bumpIso);
  assert.equal(step1.becameReady, null);
  assert.equal(step1.nextOrders[0].serviceStatus, 'preparing');
  assert.equal(step1.nextOrders[0].closedAt, null);

  // Bumping final station closes paid takeaway order AND triggers becameReady toast + 30-min recall
  const step2 = applyBumpToOrders(step1.nextOrders, 'ord-tk-paid', ['tk-l2'], 'Kitchen', bumpIso);
  assert.ok(step2.becameReady);
  assert.equal(step2.nextOrders[0].serviceStatus, 'closed');
  assert.equal(step2.nextOrders[0].closedAt, bumpIso);

  const kdsAfterClose = buildTickets(step2.nextOrders, initialMenuItems);
  assert.equal(kdsAfterClose.activeTickets.length, 0);
  assert.equal(kdsAfterClose.recallTickets.length, 2);

  // Unbumping (recall) reopens closed takeaway order back to 'preparing'
  const recalled = applyUnbumpToOrders(step2.nextOrders, 'ord-tk-paid', ['tk-l2']);
  assert.equal(recalled[0].serviceStatus, 'preparing');
  assert.equal(recalled[0].closedAt, null);
  assert.equal(buildTickets(recalled, initialMenuItems).activeTickets.length, 1);

  // Unpaid dine-in order bumped ready goes to 'ready' (not 'closed')
  const unpaidDineIn = makeOrder({
    id: 'ord-di-1',
    orderNumber: 'ZUNO-11',
    type: 'dine_in',
    tableNumber: 2,
    serviceStatus: 'sent',
    paymentStatus: 'unpaid',
    closedAt: null,
    lines: [makeOrderLine({ id: 'di-l1', sent: true, sentAt: sentIso, bumpedAt: null })],
  });
  const diStep = applyBumpToOrders([unpaidDineIn], 'ord-di-1', ['di-l1'], 'Kitchen', bumpIso);
  assert.equal(diStep.nextOrders[0].serviceStatus, 'ready');
});

test('computeShiftFinancials aggregates Cash + UPI/Card sales, refunds, and movements accurately across orders & orderHistory', async () => {
  const shift = {
    id: 'shift-live-1',
    operatorId: 'op-1',
    operatorName: 'Counter',
    openedAt: '2026-12-27T09:00:00.000Z',
    closedAt: null,
    openingFloatCents: 200000, // ₹2,000
    status: 'open',
    cashSalesCents: 0,
    cardSalesCents: 0,
    totalSalesCents: 0,
    cashRefundsCents: 0,
    paidInCents: 0,
    paidOutCents: 0,
    expectedCashCents: 200000,
    countedCashCents: null,
    varianceCents: null,
    varianceNote: null,
    movements: [
      {
        id: 'mov-1',
        timestamp: '2026-12-27T11:00:00.000Z',
        type: 'paid_out',
        amountCents: 10000, // ₹100 milk purchase
        reason: 'Milk',
        operatorId: 'op-1',
        operatorName: 'Counter',
      },
    ],
  };

  const cashOrder = makeOrder({
    id: 'ord-s1',
    shiftId: 'shift-live-1',
    discountCents: 2000,
    payments: [
      {
        id: 'pay-s1',
        timestamp: '2026-12-27T10:00:00.000Z',
        shiftId: null, // tests fallback to ord.shiftId!
        method: 'cash',
        amountCents: 27000, // ₹270
        operatorId: 'op-1',
        operatorName: 'Counter',
      },
    ],
    refunds: [
      {
        id: 'ref-s1',
        timestamp: '2026-12-27T10:30:00.000Z',
        shiftId: 'shift-live-1',
        method: 'cash',
        amountCents: 5000, // ₹50 cash refund
        reason: 'Item cancelled',
        operatorId: 'op-1',
        operatorName: 'Counter',
      },
    ],
  });

  const upiOrder = makeOrder({
    id: 'ord-s2',
    shiftId: null,
    payments: [
      {
        id: 'pay-s2',
        timestamp: '2026-12-27T12:00:00.000Z',
        shiftId: 'shift-live-1', // tests explicit p.shiftId!
        method: 'upi',
        amountCents: 18000, // ₹180
        operatorId: 'op-1',
        operatorName: 'Counter',
      },
    ],
  });

  // Pass duplicate cashOrder to ensure deduplication
  const fin = computeShiftFinancials(shift, [cashOrder, cashOrder, upiOrder]);
  assert.equal(fin.orderCount, 2);
  assert.equal(fin.cashSalesCents, 27000);
  assert.equal(fin.cardSalesCents, 18000);
  assert.equal(fin.totalSalesCents, 45000);
  assert.equal(fin.cashRefundsCents, 5000);
  assert.equal(fin.totalRefundsCents, 5000);
  assert.equal(fin.paidOutCents, 10000);
  // Expected drawer cash: ₹2,000 + ₹270 - ₹50 - ₹100 = ₹2,120 (212000 paise)
  assert.equal(fin.expectedCashCents, 212000);

  const shiftCsvMsg = await exportShiftsCSV([shift], [cashOrder, upiOrder]);
  assert.ok(shiftCsvMsg.startsWith('Downloaded zuno_cafe_shifts_'));
});
