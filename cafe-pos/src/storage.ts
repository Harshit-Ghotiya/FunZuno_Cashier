import { useState, useCallback, useEffect, useMemo } from 'react';
import {
  RestaurantSettings,
  Operator,
  Category,
  ModifierGroup,
  MenuItem,
  RestaurantTable,
  Customer,
  Order,
  Shift,
  Reservation,
  WaitlistEntry,
  DiscountRule,
  StockLogEntry,
  StockChange,
} from './types';
import { buildSeed, getBundledCatalog, normalizeDishImageUrl } from './demoData';
import {
  CatalogSyncSummary,
  computeCatalogFingerprint,
  mergeBundledCatalog,
} from './lib/catalogSync';
import { formatCents, recalculateOrderTotals } from './lib/totals';

export { formatCents, recalculateOrderTotals };
export type { CatalogSyncSummary };

export const STORAGE_KEYS = {
  SETTINGS: 'cafe_pos_settings_v1',
  OPERATORS: 'cafe_pos_operators_v1',
  ACTIVE_OPERATOR_ID: 'cafe_pos_active_operator_id_v1',
  CATEGORIES: 'cafe_pos_categories_v1',
  MODIFIER_GROUPS: 'cafe_pos_modifier_groups_v1',
  MENU_ITEMS: 'cafe_pos_menu_items_v1',
  TABLES: 'cafe_pos_tables_v1',
  CUSTOMERS: 'cafe_pos_customers_v1',
  SHIFTS: 'cafe_pos_shifts_v1',
  ORDERS: 'cafe_pos_orders_v1',
  ORDER_HISTORY: 'cafe_pos_order_history_v1',
  RESERVATIONS: 'cafe_pos_reservations_v1',
  WAITLIST: 'cafe_pos_waitlist_v1',
  DISCOUNT_RULES: 'cafe_pos_discount_rules_v1',
  STOCK_LOG: 'cafe_pos_stock_log_v1',
  CURRENT_REGISTER_ORDER_ID: 'cafe_pos_current_reg_order_id_v1',
  SEEDED_AT: 'cafe_pos_seeded_at_v1',
  CATALOG_VERSION: 'cafe_pos_catalog_version_v1',
  BUNDLED_ITEM_IDS: 'cafe_pos_bundled_item_ids_v1',
  BUNDLED_CATEGORY_IDS: 'cafe_pos_bundled_category_ids_v1',
  BUNDLED_MODIFIER_IDS: 'cafe_pos_bundled_modifier_ids_v1',
  BUNDLED_HAS_PHOTOS: 'cafe_pos_bundled_has_photos_v1',
} as const;

let quotaHandler: (() => void) | null = null;
export function registerQuotaErrorHandler(fn: (() => void) | null) {
  quotaHandler = fn;
}

export function writeKey(key: string, value: string): boolean {
  try {
    localStorage.setItem(key, value);
    return true;
  } catch (err) {
    if (
      err instanceof DOMException &&
      (err.name === 'QuotaExceededError' || err.code === 22 || err.code === 1014)
    ) {
      quotaHandler?.();
    }
    return false;
  }
}

function readJson<T>(key: string, fallback: T): T {
  const raw = localStorage.getItem(key);
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function normalizeMenuItems(items: MenuItem[]): MenuItem[] {
  return items.map((item) => {
    const normalizedImage = normalizeDishImageUrl(item.image);
    return normalizedImage === item.image ? item : { ...item, image: normalizedImage };
  });
}

function removeV1Keys() {
  const toDelete: string[] = [];
  for (let i = 0; i < localStorage.length; i++) {
    const k = localStorage.key(i);
    if (k && k.startsWith('counter_pos_') && k.endsWith('_v1')) {
      toDelete.push(k);
    }
  }
  for (const k of toDelete) {
    localStorage.removeItem(k);
  }
}

function writeSeedToStorage(seed: ReturnType<typeof buildSeed>) {
  const bundled = getBundledCatalog();
  writeKey(STORAGE_KEYS.SETTINGS, JSON.stringify(seed.settings));
  writeKey(STORAGE_KEYS.OPERATORS, JSON.stringify(seed.operators));
  writeKey(STORAGE_KEYS.ACTIVE_OPERATOR_ID, seed.operators[0].id);
  writeKey(STORAGE_KEYS.CATEGORIES, JSON.stringify(seed.categories));
  writeKey(STORAGE_KEYS.MODIFIER_GROUPS, JSON.stringify(seed.modifierGroups));
  writeKey(STORAGE_KEYS.MENU_ITEMS, JSON.stringify(seed.menuItems));
  writeKey(STORAGE_KEYS.TABLES, JSON.stringify(seed.tables));
  writeKey(STORAGE_KEYS.CUSTOMERS, JSON.stringify(seed.customers));
  writeKey(STORAGE_KEYS.SHIFTS, JSON.stringify(seed.shifts));
  writeKey(STORAGE_KEYS.ORDERS, JSON.stringify(seed.orders));
  writeKey(STORAGE_KEYS.ORDER_HISTORY, JSON.stringify(seed.orderHistory));
  writeKey(STORAGE_KEYS.RESERVATIONS, JSON.stringify(seed.reservations));
  writeKey(STORAGE_KEYS.WAITLIST, JSON.stringify(seed.waitlist));
  writeKey(STORAGE_KEYS.DISCOUNT_RULES, JSON.stringify(seed.discountRules));
  writeKey(STORAGE_KEYS.STOCK_LOG, JSON.stringify(seed.stockLog));
  writeKey(STORAGE_KEYS.CURRENT_REGISTER_ORDER_ID, seed.currentRegisterOrderId);
  writeKey(STORAGE_KEYS.SEEDED_AT, new Date().toISOString());
  writeKey(STORAGE_KEYS.CATALOG_VERSION, computeCatalogFingerprint(bundled));
  writeKey(STORAGE_KEYS.BUNDLED_ITEM_IDS, JSON.stringify(bundled.menuItems.map((m) => m.id)));
  writeKey(STORAGE_KEYS.BUNDLED_CATEGORY_IDS, JSON.stringify(bundled.categories.map((c) => c.id)));
  writeKey(STORAGE_KEYS.BUNDLED_MODIFIER_IDS, JSON.stringify(bundled.modifierGroups.map((g) => g.id)));
  writeKey(
    STORAGE_KEYS.BUNDLED_HAS_PHOTOS,
    bundled.menuItems.some((m) => Boolean(m.image)) ? '1' : '0'
  );
}

function applyBundledCatalogSyncToStorage(): {
  categories: Category[];
  modifierGroups: ModifierGroup[];
  menuItems: MenuItem[];
  settings: RestaurantSettings;
  summary: CatalogSyncSummary;
} {
  const bundled = getBundledCatalog();
  const existingCategories = readJson<Category[]>(STORAGE_KEYS.CATEGORIES, []);
  const existingModifierGroups = readJson<ModifierGroup[]>(STORAGE_KEYS.MODIFIER_GROUPS, []);
  const existingMenuItems = normalizeMenuItems(readJson<MenuItem[]>(STORAGE_KEYS.MENU_ITEMS, []));
  const existingSettings = readJson<RestaurantSettings>(
    STORAGE_KEYS.SETTINGS,
    buildSeed(new Date()).settings
  );
  const previousBundledItemIds = readJson<string[]>(
    STORAGE_KEYS.BUNDLED_ITEM_IDS,
    bundled.menuItems.map((m) => m.id)
  );
  const previousBundledCategoryIds = readJson<string[]>(
    STORAGE_KEYS.BUNDLED_CATEGORY_IDS,
    bundled.categories.map((c) => c.id)
  );
  const previousBundledModifierGroupIds = readJson<string[]>(
    STORAGE_KEYS.BUNDLED_MODIFIER_IDS,
    bundled.modifierGroups.map((g) => g.id)
  );
  const previousHadBundledPhotos = localStorage.getItem(STORAGE_KEYS.BUNDLED_HAS_PHOTOS) === '1';

  const merged = mergeBundledCatalog({
    bundled,
    existingCategories,
    existingModifierGroups,
    existingMenuItems,
    existingSettings,
    previousBundledItemIds,
    previousBundledCategoryIds,
    previousBundledModifierGroupIds,
    previousHadBundledPhotos,
  });

  writeKey(STORAGE_KEYS.CATEGORIES, JSON.stringify(merged.categories));
  writeKey(STORAGE_KEYS.MODIFIER_GROUPS, JSON.stringify(merged.modifierGroups));
  writeKey(STORAGE_KEYS.MENU_ITEMS, JSON.stringify(merged.menuItems));
  if (merged.summary.switchedToPhotoTiles) {
    writeKey(STORAGE_KEYS.SETTINGS, JSON.stringify(merged.settings));
  }
  writeKey(STORAGE_KEYS.CATALOG_VERSION, computeCatalogFingerprint(bundled));
  writeKey(STORAGE_KEYS.BUNDLED_ITEM_IDS, JSON.stringify(merged.bundledItemIds));
  writeKey(STORAGE_KEYS.BUNDLED_CATEGORY_IDS, JSON.stringify(merged.bundledCategoryIds));
  writeKey(STORAGE_KEYS.BUNDLED_MODIFIER_IDS, JSON.stringify(merged.bundledModifierGroupIds));
  writeKey(STORAGE_KEYS.BUNDLED_HAS_PHOTOS, merged.hasBundledPhotos ? '1' : '0');

  return {
    categories: merged.categories,
    modifierGroups: merged.modifierGroups,
    menuItems: merged.menuItems,
    settings: merged.settings,
    summary: merged.summary,
  };
}

function ensureSeeded(): {
  seed: ReturnType<typeof buildSeed> | null;
  syncedSummary: CatalogSyncSummary | null;
} {
  if (!localStorage.getItem(STORAGE_KEYS.SEEDED_AT)) {
    const seed = buildSeed(new Date());
    writeSeedToStorage(seed);
    removeV1Keys();
    return { seed, syncedSummary: null };
  }

  const bundled = getBundledCatalog();
  const currentFingerprint = computeCatalogFingerprint(bundled);
  const storedFingerprint = localStorage.getItem(STORAGE_KEYS.CATALOG_VERSION);
  if (storedFingerprint !== currentFingerprint) {
    const synced = applyBundledCatalogSyncToStorage();
    const { addedItems, updatedItems, archivedItems, switchedToPhotoTiles } = synced.summary;
    const hasVisibleChanges =
      addedItems > 0 || updatedItems > 0 || archivedItems > 0 || switchedToPhotoTiles;
    return {
      seed: null,
      syncedSummary: hasVisibleChanges ? synced.summary : null,
    };
  }

  return { seed: null, syncedSummary: null };
}

export function buildLocalStorageBackupPayload(): string {
  const keys: Record<string, string> = {};
  for (let i = 0; i < localStorage.length; i++) {
    const k = localStorage.key(i);
    if (k && k.startsWith('cafe_pos_')) {
      const v = localStorage.getItem(k);
      if (v !== null) {
        keys[k] = v;
      }
    }
  }
  return JSON.stringify({
    schema: 'cafe_pos_backup_v1',
    exportedAt: new Date().toISOString(),
    keys,
  });
}

export function formatTime(isoString: string): string {
  try {
    const d = new Date(isoString);
    return d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
  } catch {
    return isoString;
  }
}

export function formatDateTime(isoString: string): string {
  try {
    const d = new Date(isoString);
    return d.toLocaleString('en-US', {
      month: 'short',
      day: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
    });
  } catch {
    return isoString;
  }
}

function downloadCSV(filename: string, content: string): void {
  const blob = new Blob([content], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.setAttribute('href', url);
  link.setAttribute('download', filename);
  link.style.visibility = 'hidden';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export function exportOrdersCSV(orders: Order[], filename = `counter_pos_orders_${new Date().toISOString().split('T')[0]}.csv`): void {
  const headers = [
    'Order Number',
    'Opened At',
    'Closed At',
    'Type',
    'Table',
    'Guests',
    'Customer',
    'Operator',
    'Service Status',
    'Payment Status',
    'Subtotal',
    'Discounts',
    'Comps',
    'Net',
    'Service Charge',
    'Tax',
    'Total Due',
    'Amount Paid',
    'Refunded',
  ];
  const rows = orders.map((o) => {
    const net = Math.max(0, o.subtotalCents - o.discountCents);
    return [
      o.orderNumber,
      o.openedAt,
      o.closedAt || '',
      o.type,
      o.tableNumber ? String(o.tableNumber) : 'Takeaway',
      String(o.guestCount),
      o.customerName || '',
      o.operatorName,
      o.serviceStatus,
      o.paymentStatus,
      (o.subtotalCents / 100).toFixed(2),
      ((o.lineDiscountCents + o.orderDiscountCents) / 100).toFixed(2),
      (o.compCents / 100).toFixed(2),
      (net / 100).toFixed(2),
      (o.serviceChargeCents / 100).toFixed(2),
      (o.taxCents / 100).toFixed(2),
      (o.totalDueCents / 100).toFixed(2),
      (o.amountPaidCents / 100).toFixed(2),
      (o.refundedAmountCents / 100).toFixed(2),
    ];
  });
  const csv = [headers, ...rows]
    .map((r) => r.map((f) => `"${String(f).replace(/"/g, '""')}"`).join(','))
    .join('\n');
  downloadCSV(filename, csv);
}

export function exportPaymentsCSV(orders: Order[]): void {
  const headers = ['Timestamp', 'Order Number', 'Method', 'Amount', 'Tip', 'Tendered', 'Change Due', 'Operator', 'Shift ID'];
  const rows: string[][] = [];
  orders.forEach((o) => {
    o.payments.forEach((p) => {
      rows.push([
        p.timestamp,
        o.orderNumber,
        p.method,
        (p.amountCents / 100).toFixed(2),
        ((p.tipCents || 0) / 100).toFixed(2),
        p.tenderedCents ? (p.tenderedCents / 100).toFixed(2) : '',
        p.changeDueCents ? (p.changeDueCents / 100).toFixed(2) : '',
        p.operatorName,
        p.shiftId || '',
      ]);
    });
  });
  const csv = [headers, ...rows]
    .map((r) => r.map((f) => `"${String(f).replace(/"/g, '""')}"`).join(','))
    .join('\n');
  downloadCSV(`counter_pos_payments_${new Date().toISOString().split('T')[0]}.csv`, csv);
}

export function exportShiftsCSV(shifts: Shift[]): void {
  const headers = ['Shift ID', 'Operator', 'Status', 'Opened At', 'Closed At', 'Float', 'Cash Sales', 'Cash Refunds', 'Paid In', 'Paid Out', 'Expected Cash', 'Counted Cash', 'Variance', 'Note'];
  const rows = shifts.map((s) => [
    s.id,
    s.operatorName,
    s.status,
    s.openedAt,
    s.closedAt || '',
    (s.openingFloatCents / 100).toFixed(2),
    (s.cashSalesCents / 100).toFixed(2),
    (s.cashRefundsCents / 100).toFixed(2),
    (s.paidInCents / 100).toFixed(2),
    (s.paidOutCents / 100).toFixed(2),
    (s.expectedCashCents / 100).toFixed(2),
    s.countedCashCents !== null ? (s.countedCashCents / 100).toFixed(2) : '',
    s.varianceCents !== null ? (s.varianceCents / 100).toFixed(2) : '',
    s.varianceNote || '',
  ]);
  const csv = [headers, ...rows]
    .map((r) => r.map((f) => `"${String(f).replace(/"/g, '""')}"`).join(','))
    .join('\n');
  downloadCSV(`counter_pos_shifts_${new Date().toISOString().split('T')[0]}.csv`, csv);
}

export function exportMenuCSV(menuItems: MenuItem[], categories: Category[]): void {
  const headers = ['Code', 'Name', 'Category', 'Station', 'Price', 'Tax Category', 'Available', 'Track Stock', 'On Hand', 'Par', 'Description'];
  const catMap = new Map(categories.map((c) => [c.id, c.name]));
  const rows = menuItems.map((m) => [
    m.code,
    m.name,
    catMap.get(m.category) || m.category,
    m.station,
    (m.priceCents / 100).toFixed(2),
    m.taxCategory,
    m.available ? 'Yes' : 'No',
    m.trackStock ? 'Yes' : 'No',
    String(m.stockOnHand),
    String(m.parLevel),
    m.description,
  ]);
  const csv = [headers, ...rows]
    .map((r) => r.map((f) => `"${String(f).replace(/"/g, '""')}"`).join(','))
    .join('\n');
  downloadCSV(`counter_pos_menu_${new Date().toISOString().split('T')[0]}.csv`, csv);
}

export function exportCustomersCSV(customers: Customer[]): void {
  const headers = ['Name', 'Phone', 'Email', 'Orders', 'Last Visit', 'Net Spend', 'Notes'];
  const rows = customers.map((c) => [
    c.name,
    c.phone,
    c.email,
    String(c.orderCount),
    c.lastVisit || '',
    (c.netPaidCents / 100).toFixed(2),
    c.serviceNotes,
  ]);
  const csv = [headers, ...rows]
    .map((r) => r.map((f) => `"${String(f).replace(/"/g, '""')}"`).join(','))
    .join('\n');
  downloadCSV(`counter_pos_customers_${new Date().toISOString().split('T')[0]}.csv`, csv);
}

export function computeStorageBytesUsed(): number {
  let chars = 0;
  for (let i = 0; i < localStorage.length; i++) {
    const k = localStorage.key(i);
    if (k && k.startsWith('cafe_pos_')) {
      const v = localStorage.getItem(k) || '';
      chars += k.length + v.length;
    }
  }
  return chars * 2;
}

export function useStorage() {
  const bootResult = useMemo(() => ensureSeeded(), []);
  const initialSeed = bootResult.seed;
  const initialCatalogSyncSummary = bootResult.syncedSummary;

  const [settings, setSettingsState] = useState<RestaurantSettings>(() =>
    initialSeed ? initialSeed.settings : readJson(STORAGE_KEYS.SETTINGS, buildSeed(new Date()).settings)
  );
  const [operators, setOperatorsState] = useState<Operator[]>(() =>
    initialSeed ? initialSeed.operators : readJson(STORAGE_KEYS.OPERATORS, [])
  );
  const [activeOperatorId, setActiveOperatorIdState] = useState<string>(() =>
    localStorage.getItem(STORAGE_KEYS.ACTIVE_OPERATOR_ID) || 'op-1'
  );
  const [categories, setCategoriesState] = useState<Category[]>(() =>
    initialSeed ? initialSeed.categories : readJson(STORAGE_KEYS.CATEGORIES, [])
  );
  const [modifierGroups, setModifierGroupsState] = useState<ModifierGroup[]>(() =>
    initialSeed ? initialSeed.modifierGroups : readJson(STORAGE_KEYS.MODIFIER_GROUPS, [])
  );
  const [menuItems, setMenuItemsState] = useState<MenuItem[]>(() =>
    initialSeed
      ? initialSeed.menuItems
      : normalizeMenuItems(readJson(STORAGE_KEYS.MENU_ITEMS, []))
  );
  const [tables, setTablesState] = useState<RestaurantTable[]>(() =>
    initialSeed ? initialSeed.tables : readJson(STORAGE_KEYS.TABLES, [])
  );
  const [customers, setCustomersState] = useState<Customer[]>(() =>
    initialSeed ? initialSeed.customers : readJson(STORAGE_KEYS.CUSTOMERS, [])
  );
  const [shifts, setShiftsState] = useState<Shift[]>(() =>
    initialSeed ? initialSeed.shifts : readJson(STORAGE_KEYS.SHIFTS, [])
  );
  const [orders, setOrdersState] = useState<Order[]>(() =>
    initialSeed ? initialSeed.orders : readJson(STORAGE_KEYS.ORDERS, [])
  );
  const [orderHistory, setOrderHistoryState] = useState<Order[]>(() =>
    initialSeed ? initialSeed.orderHistory : readJson(STORAGE_KEYS.ORDER_HISTORY, [])
  );
  const [reservations, setReservationsState] = useState<Reservation[]>(() =>
    initialSeed ? initialSeed.reservations : readJson(STORAGE_KEYS.RESERVATIONS, [])
  );
  const [waitlist, setWaitlistState] = useState<WaitlistEntry[]>(() =>
    initialSeed ? initialSeed.waitlist : readJson(STORAGE_KEYS.WAITLIST, [])
  );
  const [discountRules, setDiscountRulesState] = useState<DiscountRule[]>(() =>
    initialSeed ? initialSeed.discountRules : readJson(STORAGE_KEYS.DISCOUNT_RULES, [])
  );
  const [stockLog, setStockLogState] = useState<StockLogEntry[]>(() =>
    initialSeed ? initialSeed.stockLog : readJson(STORAGE_KEYS.STOCK_LOG, [])
  );
  const [currentRegisterOrderId, setCurrentRegisterOrderIdState] = useState<string>(() =>
    localStorage.getItem(STORAGE_KEYS.CURRENT_REGISTER_ORDER_ID) || ''
  );
  const [storageBytesUsed, setStorageBytesUsed] = useState<number>(() => computeStorageBytesUsed());

  const refreshStorageBytes = useCallback(() => {
    setStorageBytesUsed(computeStorageBytesUsed());
  }, []);

  // Cross-tab live updates
  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (!e.key || !e.key.startsWith('cafe_pos_') || !e.key.endsWith('_v1')) return;
      switch (e.key) {
        case STORAGE_KEYS.SETTINGS:
          setSettingsState((prev) => readJson(STORAGE_KEYS.SETTINGS, prev));
          break;
        case STORAGE_KEYS.OPERATORS:
          setOperatorsState((prev) => readJson(STORAGE_KEYS.OPERATORS, prev));
          break;
        case STORAGE_KEYS.ACTIVE_OPERATOR_ID:
          setActiveOperatorIdState(localStorage.getItem(STORAGE_KEYS.ACTIVE_OPERATOR_ID) || 'op-1');
          break;
        case STORAGE_KEYS.CATEGORIES:
          setCategoriesState((prev) => readJson(STORAGE_KEYS.CATEGORIES, prev));
          break;
        case STORAGE_KEYS.MODIFIER_GROUPS:
          setModifierGroupsState((prev) => readJson(STORAGE_KEYS.MODIFIER_GROUPS, prev));
          break;
        case STORAGE_KEYS.MENU_ITEMS:
          setMenuItemsState((prev) =>
            normalizeMenuItems(readJson(STORAGE_KEYS.MENU_ITEMS, prev))
          );
          break;
        case STORAGE_KEYS.TABLES:
          setTablesState((prev) => readJson(STORAGE_KEYS.TABLES, prev));
          break;
        case STORAGE_KEYS.CUSTOMERS:
          setCustomersState((prev) => readJson(STORAGE_KEYS.CUSTOMERS, prev));
          break;
        case STORAGE_KEYS.SHIFTS:
          setShiftsState((prev) => readJson(STORAGE_KEYS.SHIFTS, prev));
          break;
        case STORAGE_KEYS.ORDERS:
          setOrdersState((prev) => readJson(STORAGE_KEYS.ORDERS, prev));
          break;
        case STORAGE_KEYS.ORDER_HISTORY:
          setOrderHistoryState((prev) => readJson(STORAGE_KEYS.ORDER_HISTORY, prev));
          break;
        case STORAGE_KEYS.RESERVATIONS:
          setReservationsState((prev) => readJson(STORAGE_KEYS.RESERVATIONS, prev));
          break;
        case STORAGE_KEYS.WAITLIST:
          setWaitlistState((prev) => readJson(STORAGE_KEYS.WAITLIST, prev));
          break;
        case STORAGE_KEYS.DISCOUNT_RULES:
          setDiscountRulesState((prev) => readJson(STORAGE_KEYS.DISCOUNT_RULES, prev));
          break;
        case STORAGE_KEYS.STOCK_LOG:
          setStockLogState((prev) => readJson(STORAGE_KEYS.STOCK_LOG, prev));
          break;
        case STORAGE_KEYS.CURRENT_REGISTER_ORDER_ID:
          setCurrentRegisterOrderIdState(localStorage.getItem(STORAGE_KEYS.CURRENT_REGISTER_ORDER_ID) || '');
          break;
      }
      refreshStorageBytes();
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, [refreshStorageBytes]);

  const activeOperator =
    operators.find((o) => o.id === activeOperatorId) || operators[0];
  const currentShift = shifts.find((s) => s.status === 'open');

  const saveSettingsFn = useCallback((newSettings: RestaurantSettings) => {
    setSettingsState(newSettings);
    writeKey(STORAGE_KEYS.SETTINGS, JSON.stringify(newSettings));
    refreshStorageBytes();
  }, [refreshStorageBytes]);

  const saveOperatorsFn = useCallback((newOperators: Operator[]) => {
    setOperatorsState(newOperators);
    writeKey(STORAGE_KEYS.OPERATORS, JSON.stringify(newOperators));
    refreshStorageBytes();
  }, [refreshStorageBytes]);

  const setActiveOperatorIdFn = useCallback((id: string) => {
    setActiveOperatorIdState(id);
    writeKey(STORAGE_KEYS.ACTIVE_OPERATOR_ID, id);
  }, []);

  const setCurrentRegisterOrderIdFn = useCallback((id: string) => {
    setCurrentRegisterOrderIdState(id);
    writeKey(STORAGE_KEYS.CURRENT_REGISTER_ORDER_ID, id);
  }, []);

  const saveMenuItemFn = useCallback((item: MenuItem) => {
    setMenuItemsState((prev) => {
      const exists = prev.some((m) => m.id === item.id);
      const next = exists ? prev.map((m) => (m.id === item.id ? item : m)) : [...prev, item];
      writeKey(STORAGE_KEYS.MENU_ITEMS, JSON.stringify(next));
      return next;
    });
    refreshStorageBytes();
  }, [refreshStorageBytes]);

  const saveCategoryFn = useCallback((cat: Category) => {
    setCategoriesState((prev) => {
      const exists = prev.some((c) => c.id === cat.id);
      const next = exists ? prev.map((c) => (c.id === cat.id ? cat : c)) : [...prev, cat];
      writeKey(STORAGE_KEYS.CATEGORIES, JSON.stringify(next));
      return next;
    });
    refreshStorageBytes();
  }, [refreshStorageBytes]);

  const saveCategoriesBatchFn = useCallback((newCategories: Category[]) => {
    setCategoriesState(newCategories);
    writeKey(STORAGE_KEYS.CATEGORIES, JSON.stringify(newCategories));
    refreshStorageBytes();
  }, [refreshStorageBytes]);

  const saveModifierGroupFn = useCallback((group: ModifierGroup) => {
    setModifierGroupsState((prev) => {
      const exists = prev.some((g) => g.id === group.id);
      const next = exists ? prev.map((g) => (g.id === group.id ? group : g)) : [...prev, group];
      writeKey(STORAGE_KEYS.MODIFIER_GROUPS, JSON.stringify(next));
      return next;
    });
    refreshStorageBytes();
  }, [refreshStorageBytes]);

  const saveTableFn = useCallback((table: RestaurantTable) => {
    setTablesState((prev) => {
      const exists = prev.some((t) => t.id === table.id);
      const next = exists ? prev.map((t) => (t.id === table.id ? table : t)) : [...prev, table];
      writeKey(STORAGE_KEYS.TABLES, JSON.stringify(next));
      return next;
    });
    refreshStorageBytes();
  }, [refreshStorageBytes]);

  const saveTablesBatchFn = useCallback((newTables: RestaurantTable[]) => {
    setTablesState(newTables);
    writeKey(STORAGE_KEYS.TABLES, JSON.stringify(newTables));
    refreshStorageBytes();
  }, [refreshStorageBytes]);

  const saveOrderFn = useCallback(
    (order: Order) => {
      const menuMap = new Map<string, MenuItem>(menuItems.map((m) => [m.id, m]));
      const ruleMap = new Map<string, DiscountRule>(discountRules.map((r) => [r.id, r]));
      const recalculated = recalculateOrderTotals(order, settings, menuMap, ruleMap);
      setOrdersState((prev) => {
        const exists = prev.some((o) => o.id === recalculated.id);
        const next = exists
          ? prev.map((o) => (o.id === recalculated.id ? recalculated : o))
          : [recalculated, ...prev];
        writeKey(STORAGE_KEYS.ORDERS, JSON.stringify(next));
        return next;
      });
      refreshStorageBytes();
      return recalculated;
    },
    [menuItems, discountRules, settings, refreshStorageBytes]
  );

  const createDraftOrderFn = useCallback(
    (
      type: 'dine_in' | 'takeaway',
      tableNumber: number | null,
      guestCount: number,
      customer: Customer | null = null,
      reservationId: string | null = null,
      persistCounter = true
    ): Order => {
      const ordNum = `${settings.receiptPrefix}${settings.nextReceiptNumber}`;
      const newOrder: Order = {
        id: `ord-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
        orderNumber: ordNum,
        type,
        tableNumber,
        guestCount,
        customerId: customer?.id || null,
        customerName: customer?.name || null,
        operatorId: activeOperator.id,
        operatorName: activeOperator.name,
        shiftId: currentShift?.id || null,
        serviceStatus: 'draft',
        paymentStatus: 'unpaid',
        openedAt: new Date().toISOString(),
        sentAt: null,
        closedAt: null,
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
        timeline: [
          {
            timestamp: new Date().toISOString(),
            description: 'Order created',
            operatorName: activeOperator.name,
          },
        ],
        reservationId,
      };
      if (persistCounter) {
        saveSettingsFn({
          ...settings,
          nextReceiptNumber: settings.nextReceiptNumber + 1,
        });
      }
      return newOrder;
    },
    [settings, activeOperator, currentShift, saveSettingsFn]
  );

  const openShiftFn = useCallback(
    (openingFloatCents: number, notes: string) => {
      const now = new Date().toISOString();
      const newShift: Shift = {
        id: `shift-${Date.now()}`,
        operatorId: activeOperator.id,
        operatorName: activeOperator.name,
        openedAt: now,
        closedAt: null,
        openingFloatCents,
        status: 'open',
        cashSalesCents: 0,
        cashRefundsCents: 0,
        paidInCents: 0,
        paidOutCents: 0,
        expectedCashCents: openingFloatCents,
        countedCashCents: null,
        varianceCents: null,
        varianceNote: notes || null,
        movements: [],
      };
      setShiftsState((prev) => {
        const next = [newShift, ...prev];
        writeKey(STORAGE_KEYS.SHIFTS, JSON.stringify(next));
        return next;
      });
      refreshStorageBytes();
    },
    [activeOperator, refreshStorageBytes]
  );

  const closeShiftFn = useCallback(
    (countedCashCents: number, closingNotes: string, expectedCashOverride?: number) => {
      if (!currentShift) return;
      const now = new Date().toISOString();
      const expected =
        expectedCashOverride !== undefined
          ? expectedCashOverride
          : currentShift.expectedCashCents;
      const variance = countedCashCents - expected;
      const updatedShift: Shift = {
        ...currentShift,
        status: 'closed',
        closedAt: now,
        expectedCashCents: expected,
        countedCashCents,
        varianceCents: variance,
        varianceNote: closingNotes || currentShift.varianceNote,
      };
      setShiftsState((prev) => {
        const next = prev.map((s) => (s.id === currentShift.id ? updatedShift : s));
        writeKey(STORAGE_KEYS.SHIFTS, JSON.stringify(next));
        return next;
      });
      refreshStorageBytes();
    },
    [currentShift, refreshStorageBytes]
  );

  const addCashMovementFn = useCallback(
    (type: 'paid_in' | 'paid_out', amountCents: number, reason: string) => {
      if (!currentShift) return;
      const now = new Date().toISOString();
      const movement = {
        id: `mov-${Date.now()}`,
        timestamp: now,
        type,
        amountCents,
        reason,
        operatorId: activeOperator.id,
        operatorName: activeOperator.name,
      };
      const nextMovements = [...currentShift.movements, movement];
      const nextPaidIn = currentShift.paidInCents + (type === 'paid_in' ? amountCents : 0);
      const nextPaidOut = currentShift.paidOutCents + (type === 'paid_out' ? amountCents : 0);
      const nextExpected =
        currentShift.openingFloatCents +
        currentShift.cashSalesCents -
        currentShift.cashRefundsCents +
        nextPaidIn -
        nextPaidOut;

      const updatedShift: Shift = {
        ...currentShift,
        movements: nextMovements,
        paidInCents: nextPaidIn,
        paidOutCents: nextPaidOut,
        expectedCashCents: nextExpected,
      };

      setShiftsState((prev) => {
        const next = prev.map((s) => (s.id === currentShift.id ? updatedShift : s));
        writeKey(STORAGE_KEYS.SHIFTS, JSON.stringify(next));
        return next;
      });
      refreshStorageBytes();
    },
    [currentShift, activeOperator, refreshStorageBytes]
  );

  const saveCustomerFn = useCallback((cust: Customer) => {
    setCustomersState((prev) => {
      const exists = prev.some((c) => c.id === cust.id);
      const next = exists ? prev.map((c) => (c.id === cust.id ? cust : c)) : [...prev, cust];
      writeKey(STORAGE_KEYS.CUSTOMERS, JSON.stringify(next));
      return next;
    });
    refreshStorageBytes();
  }, [refreshStorageBytes]);

  const saveReservationFn = useCallback((r: Reservation) => {
    setReservationsState((prev) => {
      const exists = prev.some((x) => x.id === r.id);
      const next = exists ? prev.map((x) => (x.id === r.id ? r : x)) : [...prev, r];
      writeKey(STORAGE_KEYS.RESERVATIONS, JSON.stringify(next));
      return next;
    });
    refreshStorageBytes();
  }, [refreshStorageBytes]);

  const saveWaitlistEntryFn = useCallback((w: WaitlistEntry) => {
    setWaitlistState((prev) => {
      const exists = prev.some((x) => x.id === w.id);
      const next = exists ? prev.map((x) => (x.id === w.id ? w : x)) : [...prev, w];
      writeKey(STORAGE_KEYS.WAITLIST, JSON.stringify(next));
      return next;
    });
    refreshStorageBytes();
  }, [refreshStorageBytes]);

  const saveDiscountRuleFn = useCallback((rule: DiscountRule) => {
    setDiscountRulesState((prev) => {
      const exists = prev.some((x) => x.id === rule.id);
      const next = exists ? prev.map((x) => (x.id === rule.id ? rule : x)) : [...prev, rule];
      writeKey(STORAGE_KEYS.DISCOUNT_RULES, JSON.stringify(next));
      return next;
    });
    refreshStorageBytes();
  }, [refreshStorageBytes]);

  const deleteDiscountRuleFn = useCallback((id: string) => {
    setDiscountRulesState((prev) => {
      const next = prev.filter((x) => x.id !== id);
      writeKey(STORAGE_KEYS.DISCOUNT_RULES, JSON.stringify(next));
      return next;
    });
    refreshStorageBytes();
  }, [refreshStorageBytes]);

  const applyStockChangesFn = useCallback(
    (changes: StockChange[]) => {
      if (changes.length === 0) return;
      const nowIso = new Date().toISOString();
      const opName = activeOperator?.name || 'Staff';
      const newLogs: StockLogEntry[] = [];

      setMenuItemsState((prevItems) => {
        const nextItems = prevItems.map((item) => {
          const itemChanges = changes.filter((c) => c.menuItemId === item.id);
          if (itemChanges.length === 0 || !item.trackStock) return item;

          let updated = { ...item };
          for (const c of itemChanges) {
            const prevQty = updated.stockOnHand;
            let nextQty = prevQty;
            let delta = 0;
            if (c.setTo !== undefined) {
              nextQty = Math.max(0, Math.round(c.setTo));
              delta = nextQty - prevQty;
            } else if (c.change !== undefined) {
              nextQty = Math.max(0, prevQty + Math.round(c.change));
              delta = nextQty - prevQty;
            }
            updated.stockOnHand = nextQty;
            newLogs.push({
              id: `slog-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
              timestamp: nowIso,
              menuItemId: updated.id,
              itemName: updated.name,
              change: delta,
              balanceAfter: nextQty,
              reason: c.reason,
              note: c.note,
              operatorName: opName,
            });

            if (nextQty === 0) {
              if (updated.available || !updated.autoEightySixed) {
                updated.available = false;
                updated.autoEightySixed = true;
                newLogs.push({
                  id: `slog-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
                  timestamp: nowIso,
                  menuItemId: updated.id,
                  itemName: updated.name,
                  change: 0,
                  balanceAfter: 0,
                  reason: 'auto_86',
                  note: 'Sold out: auto-86 at zero',
                  operatorName: opName,
                });
              }
            } else if (nextQty > 0 && updated.autoEightySixed) {
              updated.available = true;
              updated.autoEightySixed = false;
              newLogs.push({
                id: `slog-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
                timestamp: nowIso,
                menuItemId: updated.id,
                itemName: updated.name,
                change: 0,
                balanceAfter: nextQty,
                reason: 'back_in_stock',
                note: 'Back in stock',
                operatorName: opName,
              });
            }
          }
          return updated;
        });

        writeKey(STORAGE_KEYS.MENU_ITEMS, JSON.stringify(nextItems));
        return nextItems;
      });

      if (newLogs.length > 0) {
        setStockLogState((prevLog) => {
          const nextLog = [...newLogs.reverse(), ...prevLog];
          writeKey(STORAGE_KEYS.STOCK_LOG, JSON.stringify(nextLog));
          return nextLog;
        });
      }
      refreshStorageBytes();
    },
    [activeOperator, refreshStorageBytes]
  );

  const bumpLinesFn = useCallback(
    (orderId: string, lineIds: string[]) => {
      const nowIso = new Date().toISOString();
      const idSet = new Set(lineIds);
      let becameReady: Order | null = null;

      setOrdersState((prev) => {
        const next = prev.map((o) => {
          if (o.id !== orderId) return o;
          const nextLines = o.lines.map((l) =>
            idSet.has(l.id) ? { ...l, bumpedAt: nowIso } : l
          );
          const sentNonVoided = nextLines.filter((l) => l.sent && !l.voided);
          const allBumped = sentNonVoided.length > 0 && sentNonVoided.every((l) => l.bumpedAt !== null);
          const anyBumped = sentNonVoided.some((l) => l.bumpedAt !== null);
          let nextStatus = o.serviceStatus;
          const nextTimeline = [...o.timeline];

          if (allBumped && (o.serviceStatus === 'sent' || o.serviceStatus === 'preparing')) {
            nextStatus = 'ready';
            nextTimeline.push({
              timestamp: nowIso,
              description: 'Kitchen marked all items ready',
              operatorName: activeOperator?.name || 'Kitchen',
            });
          } else if (anyBumped && o.serviceStatus === 'sent') {
            nextStatus = 'preparing';
            nextTimeline.push({
              timestamp: nowIso,
              description: 'Kitchen started preparation',
              operatorName: activeOperator?.name || 'Kitchen',
            });
          }

          const updated = { ...o, lines: nextLines, serviceStatus: nextStatus, timeline: nextTimeline };
          if (nextStatus === 'ready' && o.serviceStatus !== 'ready') {
            becameReady = updated;
          }
          return updated;
        });
        writeKey(STORAGE_KEYS.ORDERS, JSON.stringify(next));
        return next;
      });

      refreshStorageBytes();
      return becameReady as Order | null;
    },
    [activeOperator, refreshStorageBytes]
  );

  const unbumpLinesFn = useCallback(
    (orderId: string, lineIds: string[]) => {
      const idSet = new Set(lineIds);
      setOrdersState((prev) => {
        const next = prev.map((o) => {
          if (o.id !== orderId) return o;
          const nextLines = o.lines.map((l) =>
            idSet.has(l.id) ? { ...l, bumpedAt: null } : l
          );
          const nextStatus = o.serviceStatus === 'ready' ? 'preparing' : o.serviceStatus;
          return { ...o, lines: nextLines, serviceStatus: nextStatus };
        });
        writeKey(STORAGE_KEYS.ORDERS, JSON.stringify(next));
        return next;
      });
      refreshStorageBytes();
    },
    [refreshStorageBytes]
  );

  const exportCSVFn = useCallback(
    (type: 'orders' | 'history' | 'payments' | 'shifts' | 'menu' | 'customers') => {
      if (type === 'orders') exportOrdersCSV(orders);
      else if (type === 'history')
        exportOrdersCSV(
          orderHistory,
          `counter_pos_history_14d_${new Date().toISOString().split('T')[0]}.csv`
        );
      else if (type === 'payments') exportPaymentsCSV(orders);
      else if (type === 'shifts') exportShiftsCSV(shifts);
      else if (type === 'menu') exportMenuCSV(menuItems, categories);
      else if (type === 'customers') exportCustomersCSV(customers);
    },
    [orders, orderHistory, shifts, menuItems, categories, customers]
  );

  const syncBundledMenuFn = useCallback((): CatalogSyncSummary => {
    const synced = applyBundledCatalogSyncToStorage();
    setCategoriesState(synced.categories);
    setModifierGroupsState(synced.modifierGroups);
    setMenuItemsState(synced.menuItems);
    setSettingsState(synced.settings);
    refreshStorageBytes();
    return synced.summary;
  }, [refreshStorageBytes]);

  const resetAllDataFn = useCallback(() => {
    const seed = buildSeed(new Date());
    writeSeedToStorage(seed);
    setSettingsState(seed.settings);
    setOperatorsState(seed.operators);
    setActiveOperatorIdState(seed.operators[0].id);
    setCategoriesState(seed.categories);
    setModifierGroupsState(seed.modifierGroups);
    setMenuItemsState(seed.menuItems);
    setTablesState(seed.tables);
    setCustomersState(seed.customers);
    setShiftsState(seed.shifts);
    setOrdersState(seed.orders);
    setOrderHistoryState(seed.orderHistory);
    setReservationsState(seed.reservations);
    setWaitlistState(seed.waitlist);
    setDiscountRulesState(seed.discountRules);
    setStockLogState(seed.stockLog);
    setCurrentRegisterOrderIdState(seed.currentRegisterOrderId);
    refreshStorageBytes();
    return seed;
  }, [refreshStorageBytes]);

  return {
    settings,
    operators,
    activeOperator,
    menuItems,
    categories,
    modifierGroups,
    tables,
    customers,
    shifts,
    orders,
    orderHistory,
    reservations,
    waitlist,
    discountRules,
    stockLog,
    currentShift,
    currentRegisterOrderId,
    storageBytesUsed,
    initialCatalogSyncSummary,
    saveSettings: saveSettingsFn,
    saveOperators: saveOperatorsFn,
    setActiveOperatorId: setActiveOperatorIdFn,
    setCurrentRegisterOrderId: setCurrentRegisterOrderIdFn,
    saveMenuItem: saveMenuItemFn,
    saveCategory: saveCategoryFn,
    saveCategoriesBatch: saveCategoriesBatchFn,
    saveModifierGroup: saveModifierGroupFn,
    saveTable: saveTableFn,
    saveTablesBatch: saveTablesBatchFn,
    saveOrder: saveOrderFn,
    createDraftOrder: createDraftOrderFn,
    openShift: openShiftFn,
    closeShift: closeShiftFn,
    addCashMovement: addCashMovementFn,
    saveCustomer: saveCustomerFn,
    saveReservation: saveReservationFn,
    saveWaitlistEntry: saveWaitlistEntryFn,
    saveDiscountRule: saveDiscountRuleFn,
    deleteDiscountRule: deleteDiscountRuleFn,
    applyStockChanges: applyStockChangesFn,
    bumpLines: bumpLinesFn,
    unbumpLines: unbumpLinesFn,
    exportCSV: exportCSVFn,
    syncBundledMenu: syncBundledMenuFn,
    resetAllData: resetAllDataFn,
  };
}
