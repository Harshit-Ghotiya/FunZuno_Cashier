import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');

async function loadTsModule(relPath) {
  const absPath = path.join(rootDir, relPath);
  const src = fs.readFileSync(absPath, 'utf8');
  const transpiled = ts.transpileModule(src, {
    compilerOptions: {
      module: ts.ModuleKind.ESNext,
      target: ts.ScriptTarget.ES2022,
    },
  }).outputText;
  const dataUrl = `data:text/javascript;base64,${Buffer.from(transpiled, 'utf8').toString('base64')}`;
  return import(dataUrl);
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

const baseSettings = {
  name: 'Cafe POS',
  restaurantName: 'Cafe POS',
  address: 'Main Counter',
  phone: '',
  receiptFooter: 'Thank you!',
  timezone: 'Asia/Kolkata (IST)',
  currency: '₹',
  taxRatePercent: 0,
  serviceChargeEnabled: false,
  serviceChargePercent: 0,
  receiptPrefix: 'CAFE-',
  nextReceiptNumber: 42,
  kdsWarnMinutes: 8,
  kdsLateMinutes: 15,
  registerTileStyle: 'compact',
  printerName: 'TVS RP 3200 Lite',
  autoPrintOnPay: true,
  compReasons: [],
};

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

  // Settings preserved (printer, receipt counter) + tile style auto-enabled on first photos
  assert.equal(result.settings.registerTileStyle, 'photo');
  assert.equal(result.settings.printerName, 'TVS RP 3200 Lite');
  assert.equal(result.settings.nextReceiptNumber, 42);

  // Updated bundled item keeps local stock tracking
  const chai = result.menuItems.find((m) => m.id === 'item-1');
  assert.equal(chai.name, 'Special Masala Chai');
  assert.equal(chai.priceCents, 3500);
  assert.equal(chai.image, '/dishes/masala-chai.jpg');
  assert.equal(chai.trackStock, true);
  assert.equal(chai.stockOnHand, 12);

  // New bundled item added
  const shake = result.menuItems.find((m) => m.id === 'item-2');
  assert.equal(shake.name, 'Oreo Shake');
  assert.equal(shake.image, '/dishes/oreo-shake.png');

  // Removed bundled item soft-archived
  const discontinued = result.menuItems.find((m) => m.id === 'item-old-bundled');
  assert.equal(discontinued.archived, true);

  // Local custom item & category preserved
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

test('Zuno Café bundled catalog has all 73 menu items with valid on-disk JPEG dish photos', () => {
  assert.equal(BUNDLED_CATALOG_VERSION, '2026.12.26-zuno-cafe-v1');
  assert.equal(initialSettings.name, 'Zuno Café');
  assert.equal(initialSettings.restaurantName, 'Zuno Café');
  assert.equal(initialSettings.receiptPrefix, 'ZUNO-');
  assert.equal(initialCategories.length, 15);
  assert.equal(initialModifierGroups.length, 3);
  assert.equal(initialMenuItems.length, 73);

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
