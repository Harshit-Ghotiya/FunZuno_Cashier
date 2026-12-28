import { useState, useCallback, useEffect, useMemo, useRef } from 'react';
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
import { buildSeed, getBundledCatalog, initialSettings, normalizeDishImageUrl } from './demoData';
import {
  CatalogSyncSummary,
  computeCatalogFingerprint,
  mergeBundledCatalog,
} from './lib/catalogSync';
import {
  initDesktopStore,
  isDesktopStoreAvailable,
  storeGetItem,
  storeSetItem,
  storeRemoveItem,
  storeListKeys,
  saveDesktopExportFile,
  saveDailyRollingBackup,
} from './lib/desktopStore';
import { mergeUniqueOrders } from './lib/reports';
import { dateKey } from './lib/time';
import { formatCents, recalculateOrderTotals } from './lib/totals';

export { formatCents, recalculateOrderTotals, initDesktopStore, isDesktopStoreAvailable };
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
    const ok = storeSetItem(key, value);
    if (!ok) {
      quotaHandler?.();
    }
    return ok;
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
  const raw = storeGetItem(key);
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

const LEGACY_CAFE_NAMES = new Set(['zuno café', 'zuno cafe']);
const LEGACY_DEFAULT_FOOTERS = new Set([
  'thank you! please visit again.',
  'thank you for visiting zuno café!',
  'thank you for visiting zuno cafe!',
]);

function upgradeLegacyCafeName(val: string | undefined): string {
  const trimmed = (val || '').trim();
  if (!trimmed || LEGACY_CAFE_NAMES.has(trimmed.toLowerCase())) {
    return initialSettings.name;
  }
  return trimmed;
}

export function normalizeSettings(
  raw: Partial<RestaurantSettings> | null | undefined
): RestaurantSettings {
  const merged: RestaurantSettings = {
    ...initialSettings,
    ...(raw || {}),
  };
  const resolvedName = upgradeLegacyCafeName(merged.name || merged.restaurantName);
  const resolvedRestaurantName = upgradeLegacyCafeName(merged.restaurantName || merged.name);
  const rawAddress = (merged.address || '').trim();
  const resolvedAddress = rawAddress.toLowerCase() === 'main counter' ? '' : rawAddress;
  const rawFooter = (merged.receiptFooter || '').trim();
  const resolvedFooter =
    !rawFooter || LEGACY_DEFAULT_FOOTERS.has(rawFooter.toLowerCase())
      ? initialSettings.receiptFooter || 'Thank you! Visit Zuno Star Cafe again.'
      : rawFooter;

  return {
    ...merged,
    name: resolvedName,
    restaurantName: resolvedRestaurantName,
    address: resolvedAddress,
    receiptFooter: resolvedFooter,
    currency: '₹',
    taxRatePercent: 0,
    serviceChargeEnabled: false,
    serviceChargePercent: 0,
    receiptPrefix: merged.receiptPrefix || initialSettings.receiptPrefix,
    nextReceiptNumber:
      typeof merged.nextReceiptNumber === 'number' &&
      Number.isFinite(merged.nextReceiptNumber) &&
      merged.nextReceiptNumber >= 1
        ? Math.floor(merged.nextReceiptNumber)
        : 1,
    defaultOrderType:
      merged.defaultOrderType === 'dine_in' || merged.defaultOrderType === 'takeaway'
        ? merged.defaultOrderType
        : 'takeaway',
    autoPrintOnPay: Boolean(merged.autoPrintOnPay),
    autoPrintKotOnPay: Boolean(merged.autoPrintKotOnPay),
  };
}

function normalizeMenuItems(items: MenuItem[]): MenuItem[] {
  return items.map((item) => {
    const normalizedImage = normalizeDishImageUrl(item.image);
    return normalizedImage === item.image ? item : { ...item, image: normalizedImage };
  });
}

export function isUntouchedEmptyDraft(order: Order): boolean {
  return (
    order.serviceStatus === 'draft' &&
    order.lines.length === 0 &&
    order.payments.length === 0 &&
    order.refunds.length === 0 &&
    order.tableNumber === null &&
    !order.customerId &&
    !order.reservationId
  );
}

export interface ShiftFinancials {
  orderCount: number;
  cashSalesCents: number;
  cardSalesCents: number;
  totalSalesCents: number;
  cashRefundsCents: number;
  totalRefundsCents: number;
  totalDiscountCents: number;
  paidInCents: number;
  paidOutCents: number;
  expectedCashCents: number;
}

export function computeShiftFinancials(shift: Shift, allOrders: Order[] = []): ShiftFinancials {
  const uniqueOrders = mergeUniqueOrders(allOrders);
  let matchedOrderCount = 0;
  let cashSalesCents = 0;
  let cardSalesCents = 0;
  let cashRefundsCents = 0;
  let totalRefundsCents = 0;
  let totalDiscountCents = 0;
  let hasAnyMatchingRecords = false;

  for (const ord of uniqueOrders) {
    if (ord.serviceStatus === 'canceled' && ord.payments.length === 0 && ord.refunds.length === 0) {
      continue;
    }
    let orderTouchedShift = ord.shiftId === shift.id && !isUntouchedEmptyDraft(ord);

    for (const p of ord.payments) {
      const effectiveShiftId = p.shiftId ?? ord.shiftId;
      if (effectiveShiftId === shift.id) {
        hasAnyMatchingRecords = true;
        orderTouchedShift = true;
        if (p.method === 'cash') {
          cashSalesCents += p.amountCents;
        } else {
          cardSalesCents += p.amountCents;
        }
      }
    }

    for (const r of ord.refunds) {
      const effectiveShiftId = r.shiftId ?? ord.shiftId;
      if (effectiveShiftId === shift.id) {
        hasAnyMatchingRecords = true;
        orderTouchedShift = true;
        totalRefundsCents += r.amountCents;
        if (r.method === 'cash') {
          cashRefundsCents += r.amountCents;
        }
      }
    }

    if (orderTouchedShift) {
      matchedOrderCount += 1;
      totalDiscountCents += ord.discountCents;
    }
  }

  if (!hasAnyMatchingRecords && matchedOrderCount === 0) {
    cashSalesCents = shift.cashSalesCents || 0;
    cardSalesCents = shift.cardSalesCents || 0;
    cashRefundsCents = shift.cashRefundsCents || 0;
    totalRefundsCents = shift.totalRefundsCents ?? cashRefundsCents;
    totalDiscountCents = shift.totalDiscountCents || 0;
  }

  const movementsList = shift.cashMovements || shift.movements || [];
  let paidInCents = 0;
  let paidOutCents = 0;
  if (movementsList.length > 0) {
    for (const m of movementsList) {
      if (m.type === 'paid_in') paidInCents += m.amountCents;
      else paidOutCents += m.amountCents;
    }
  } else {
    paidInCents = shift.paidInCents || 0;
    paidOutCents = shift.paidOutCents || 0;
  }

  const totalSalesCents = cashSalesCents + cardSalesCents;
  const expectedCashCents =
    shift.openingFloatCents +
    cashSalesCents -
    cashRefundsCents +
    paidInCents -
    paidOutCents;

  return {
    orderCount: matchedOrderCount,
    cashSalesCents,
    cardSalesCents,
    totalSalesCents,
    cashRefundsCents,
    totalRefundsCents,
    totalDiscountCents,
    paidInCents,
    paidOutCents,
    expectedCashCents,
  };
}

export function applyBumpToOrders(
  orders: Order[],
  orderId: string,
  lineIds: string[],
  operatorName = 'Kitchen',
  nowIso = new Date().toISOString()
): { nextOrders: Order[]; becameReady: Order | null } {
  const idSet = new Set(lineIds);
  let becameReady: Order | null = null;

  const nextOrders = orders.map((o) => {
    if (o.id !== orderId) return o;
    const hadUnbumpedBefore = o.lines.some((l) => l.sent && !l.voided && l.bumpedAt === null);
    const nextLines = o.lines.map((l) =>
      idSet.has(l.id) ? { ...l, bumpedAt: nowIso } : l
    );
    const sentNonVoided = nextLines.filter((l) => l.sent && !l.voided);
    const allBumped =
      sentNonVoided.length > 0 && sentNonVoided.every((l) => l.bumpedAt !== null);
    const anyBumped = sentNonVoided.some((l) => l.bumpedAt !== null);
    let nextStatus = o.serviceStatus;
    let nextClosedAt = o.closedAt;
    const nextTimeline = [...o.timeline];

    const isPaidTakeaway =
      o.type === 'takeaway' &&
      (o.paymentStatus === 'paid' || o.paymentStatus === 'partially_refunded');

    if (allBumped && hadUnbumpedBefore) {
      if (isPaidTakeaway) {
        nextStatus = 'closed';
        nextClosedAt = o.closedAt || nowIso;
        nextTimeline.push({
          timestamp: nowIso,
          description: 'Kitchen marked all items ready — takeaway order completed',
          operatorName,
        });
      } else if (o.serviceStatus === 'sent' || o.serviceStatus === 'preparing') {
        nextStatus = 'ready';
        nextTimeline.push({
          timestamp: nowIso,
          description: 'Kitchen marked all items ready',
          operatorName,
        });
      } else if (o.serviceStatus === 'closed') {
        nextTimeline.push({
          timestamp: nowIso,
          description: 'Kitchen marked all items ready',
          operatorName,
        });
      }
    } else if (anyBumped && o.serviceStatus === 'sent') {
      nextStatus = 'preparing';
      nextTimeline.push({
        timestamp: nowIso,
        description: 'Kitchen started preparation',
        operatorName,
      });
    }

    const updated: Order = {
      ...o,
      lines: nextLines,
      serviceStatus: nextStatus,
      closedAt: nextClosedAt,
      timeline: nextTimeline,
    };
    if (allBumped && hadUnbumpedBefore) {
      becameReady = updated;
    }
    return updated;
  });

  return { nextOrders, becameReady };
}

export function applyUnbumpToOrders(
  orders: Order[],
  orderId: string,
  lineIds: string[]
): Order[] {
  const idSet = new Set(lineIds);
  return orders.map((o) => {
    if (o.id !== orderId) return o;
    const nextLines = o.lines.map((l) =>
      idSet.has(l.id) ? { ...l, bumpedAt: null } : l
    );
    const shouldReopen =
      o.serviceStatus === 'ready' ||
      (o.serviceStatus === 'closed' && o.type === 'takeaway');
    return {
      ...o,
      lines: nextLines,
      serviceStatus: shouldReopen ? 'preparing' : o.serviceStatus,
      closedAt: shouldReopen ? null : o.closedAt,
    };
  });
}

function extractReceiptSequence(orderNumber: string, receiptPrefix: string): number | null {
  if (!receiptPrefix || !orderNumber.startsWith(receiptPrefix)) return null;
  const suffix = orderNumber.slice(receiptPrefix.length).trim();
  if (!/^\d+$/.test(suffix)) return null;
  const parsed = Number(suffix);
  return Number.isSafeInteger(parsed) && parsed >= 1 ? parsed : null;
}

function removeV1Keys() {
  for (const k of storeListKeys('counter_pos_')) {
    if (k.endsWith('_v1')) {
      storeRemoveItem(k);
    }
  }
}

function writeSeedToStorage(seed: ReturnType<typeof buildSeed>) {
  const bundled = getBundledCatalog();
  const normalizedSettings = normalizeSettings(seed.settings);
  writeKey(STORAGE_KEYS.SETTINGS, JSON.stringify(normalizedSettings));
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
  const existingSettings = normalizeSettings(
    readJson<RestaurantSettings>(STORAGE_KEYS.SETTINGS, buildSeed(new Date()).settings)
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
  const previousHadBundledPhotos = storeGetItem(STORAGE_KEYS.BUNDLED_HAS_PHOTOS) === '1';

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

  const normalizedMergedSettings = normalizeSettings(merged.settings);
  writeKey(STORAGE_KEYS.CATEGORIES, JSON.stringify(merged.categories));
  writeKey(STORAGE_KEYS.MODIFIER_GROUPS, JSON.stringify(merged.modifierGroups));
  writeKey(STORAGE_KEYS.MENU_ITEMS, JSON.stringify(merged.menuItems));
  if (merged.summary.switchedToPhotoTiles) {
    writeKey(STORAGE_KEYS.SETTINGS, JSON.stringify(normalizedMergedSettings));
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
    settings: normalizedMergedSettings,
    summary: merged.summary,
  };
}

function ensureSeeded(): {
  seed: ReturnType<typeof buildSeed> | null;
  syncedSummary: CatalogSyncSummary | null;
} {
  if (!storeGetItem(STORAGE_KEYS.SEEDED_AT)) {
    const seed = buildSeed(new Date());
    writeSeedToStorage(seed);
    removeV1Keys();
    return { seed, syncedSummary: null };
  }

  const bundled = getBundledCatalog();
  const currentFingerprint = computeCatalogFingerprint(bundled);
  const storedFingerprint = storeGetItem(STORAGE_KEYS.CATALOG_VERSION);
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

  const storedSettingsRaw = storeGetItem(STORAGE_KEYS.SETTINGS);
  if (storedSettingsRaw) {
    try {
      const parsed = JSON.parse(storedSettingsRaw) as Partial<RestaurantSettings>;
      const upgraded = normalizeSettings(parsed);
      if (
        parsed.name !== upgraded.name ||
        parsed.restaurantName !== upgraded.restaurantName ||
        (parsed.address || '') !== upgraded.address ||
        (parsed.receiptFooter || '') !== (upgraded.receiptFooter || '')
      ) {
        writeKey(STORAGE_KEYS.SETTINGS, JSON.stringify(upgraded));
      }
    } catch {
      // ignore invalid JSON; default fallback will handle it
    }
  }

  return { seed: null, syncedSummary: null };
}

export function buildLocalStorageBackupPayload(): string {
  const keys: Record<string, string> = {};
  for (const k of storeListKeys('cafe_pos_')) {
    const v = storeGetItem(k);
    if (v !== null) {
      keys[k] = v;
    }
  }
  return JSON.stringify(
    {
      schema: 'cafe_pos_backup_v1',
      exportedAt: new Date().toISOString(),
      keys,
    },
    null,
    2
  );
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

function triggerBrowserDownload(filename: string, content: string, mimeType: string): void {
  if (typeof document === 'undefined') return;
  const blob = new Blob([content], { type: mimeType });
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

export async function exportCsvContent(filename: string, csv: string): Promise<string> {
  const withBom = csv.startsWith('\uFEFF') ? csv : `\uFEFF${csv}`;
  if (isDesktopStoreAvailable()) {
    try {
      const res = await saveDesktopExportFile(filename, withBom);
      if (res.savedToDisk && res.path) {
        return `Saved CSV to ${res.path}`;
      }
    } catch (err) {
      console.warn('Desktop CSV save failed, falling back to browser download:', err);
    }
  }
  triggerBrowserDownload(filename, withBom, 'text/csv;charset=utf-8;');
  return `Downloaded ${filename}`;
}

function normalizeCsvMethod(method: string): string {
  if (method === 'upi') return 'UPI';
  if (method === 'card' || method === 'card_demo') return 'Card';
  if (method === 'cash') return 'Cash';
  return method;
}

export async function exportOrdersCSV(
  orders: Order[],
  filename = `zuno_cafe_orders_${dateKey(new Date())}.csv`
): Promise<string> {
  const realOrders = orders.filter((o) => !isUntouchedEmptyDraft(o));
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
    'Payment Methods',
    'Subtotal (₹)',
    'Discounts (₹)',
    'Comps (₹)',
    'Net Total (₹)',
    'Amount Paid (₹)',
    'Refunded (₹)',
  ];
  const rows = realOrders.map((o) => {
    const net = Math.max(0, o.subtotalCents - o.discountCents);
    const methods = Array.from(
      new Set(o.payments.map((p) => normalizeCsvMethod(p.method)))
    ).join(' + ');
    return [
      o.orderNumber,
      o.openedAt,
      o.closedAt || '',
      o.type === 'dine_in' ? 'Dine-in' : 'Takeaway',
      o.tableNumber ? String(o.tableNumber) : 'Counter',
      String(o.guestCount),
      o.customerName || '',
      o.operatorName,
      o.serviceStatus,
      o.paymentStatus,
      methods,
      (o.subtotalCents / 100).toFixed(2),
      ((o.lineDiscountCents + o.orderDiscountCents) / 100).toFixed(2),
      (o.compCents / 100).toFixed(2),
      (net / 100).toFixed(2),
      (o.amountPaidCents / 100).toFixed(2),
      (o.refundedAmountCents / 100).toFixed(2),
    ];
  });
  const csv = [headers, ...rows]
    .map((r) => r.map((f) => `"${String(f).replace(/"/g, '""')}"`).join(','))
    .join('\n');
  return exportCsvContent(filename, csv);
}

export async function exportPaymentsCSV(orders: Order[]): Promise<string> {
  const headers = [
    'Timestamp',
    'Order Number',
    'Method',
    'Amount (₹)',
    'Tendered (₹)',
    'Change Due (₹)',
    'Operator',
    'Shift ID',
  ];
  const rows: string[][] = [];
  orders.forEach((o) => {
    o.payments.forEach((p) => {
      rows.push([
        p.timestamp,
        o.orderNumber,
        normalizeCsvMethod(p.method),
        (p.amountCents / 100).toFixed(2),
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
  return exportCsvContent(`zuno_cafe_payments_${dateKey(new Date())}.csv`, csv);
}

export async function exportShiftsCSV(
  shifts: Shift[],
  allOrders: Order[] = []
): Promise<string> {
  const headers = [
    'Shift ID',
    'Operator',
    'Status',
    'Opened At',
    'Closed At',
    'Float (₹)',
    'Cash Sales (₹)',
    'UPI / Card Sales (₹)',
    'Total Sales (₹)',
    'Cash Refunds (₹)',
    'Paid In (₹)',
    'Paid Out (₹)',
    'Expected Cash (₹)',
    'Counted Cash (₹)',
    'Variance (₹)',
    'Note',
  ];
  const rows = shifts.map((s) => {
    const fin = computeShiftFinancials(s, allOrders);
    const counted = s.countedCashCents ?? s.closingCountedCashCents ?? null;
    const variance = counted !== null ? counted - fin.expectedCashCents : s.varianceCents;
    return [
      s.id,
      s.operatorName,
      s.status,
      s.openedAt,
      s.closedAt || '',
      (s.openingFloatCents / 100).toFixed(2),
      (fin.cashSalesCents / 100).toFixed(2),
      (fin.cardSalesCents / 100).toFixed(2),
      (fin.totalSalesCents / 100).toFixed(2),
      (fin.cashRefundsCents / 100).toFixed(2),
      (fin.paidInCents / 100).toFixed(2),
      (fin.paidOutCents / 100).toFixed(2),
      (fin.expectedCashCents / 100).toFixed(2),
      counted !== null ? (counted / 100).toFixed(2) : '',
      variance !== null ? (variance / 100).toFixed(2) : '',
      s.varianceNote || s.closingNotes || '',
    ];
  });
  const csv = [headers, ...rows]
    .map((r) => r.map((f) => `"${String(f).replace(/"/g, '""')}"`).join(','))
    .join('\n');
  return exportCsvContent(`zuno_cafe_shifts_${dateKey(new Date())}.csv`, csv);
}

export async function exportMenuCSV(menuItems: MenuItem[], categories: Category[]): Promise<string> {
  const headers = [
    'Code',
    'Name',
    'Category',
    'Station',
    'Price (₹)',
    'Available',
    'Track Stock',
    'On Hand',
    'Par',
    'Description',
  ];
  const catMap = new Map(categories.map((c) => [c.id, c.name]));
  const rows = menuItems.map((m) => [
    m.code,
    m.name,
    catMap.get(m.category) || m.category,
    m.station,
    (m.priceCents / 100).toFixed(2),
    m.available ? 'Yes' : 'No',
    m.trackStock ? 'Yes' : 'No',
    String(m.stockOnHand),
    String(m.parLevel),
    m.description,
  ]);
  const csv = [headers, ...rows]
    .map((r) => r.map((f) => `"${String(f).replace(/"/g, '""')}"`).join(','))
    .join('\n');
  return exportCsvContent(`zuno_cafe_menu_${dateKey(new Date())}.csv`, csv);
}

export async function exportCustomersCSV(customers: Customer[]): Promise<string> {
  const headers = ['Name', 'Phone', 'Email', 'Orders', 'Last Visit', 'Net Spend (₹)', 'Notes'];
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
  return exportCsvContent(`zuno_cafe_customers_${dateKey(new Date())}.csv`, csv);
}

export function computeStorageBytesUsed(): number {
  let chars = 0;
  for (const k of storeListKeys('cafe_pos_')) {
    const v = storeGetItem(k) || '';
    chars += k.length + v.length;
  }
  return chars * 2;
}

const ARRAY_BACKUP_KEYS = [
  STORAGE_KEYS.OPERATORS,
  STORAGE_KEYS.CATEGORIES,
  STORAGE_KEYS.MODIFIER_GROUPS,
  STORAGE_KEYS.MENU_ITEMS,
  STORAGE_KEYS.TABLES,
  STORAGE_KEYS.CUSTOMERS,
  STORAGE_KEYS.SHIFTS,
  STORAGE_KEYS.ORDERS,
  STORAGE_KEYS.ORDER_HISTORY,
  STORAGE_KEYS.RESERVATIONS,
  STORAGE_KEYS.WAITLIST,
  STORAGE_KEYS.DISCOUNT_RULES,
  STORAGE_KEYS.STOCK_LOG,
  STORAGE_KEYS.BUNDLED_ITEM_IDS,
  STORAGE_KEYS.BUNDLED_CATEGORY_IDS,
  STORAGE_KEYS.BUNDLED_MODIFIER_IDS,
] as const;

export function useStorage() {
  const bootResult = useMemo(() => ensureSeeded(), []);
  const initialSeed = bootResult.seed;
  const initialCatalogSyncSummary = bootResult.syncedSummary;

  const [settings, setSettingsState] = useState<RestaurantSettings>(() =>
    normalizeSettings(
      initialSeed
        ? initialSeed.settings
        : readJson(STORAGE_KEYS.SETTINGS, buildSeed(new Date()).settings)
    )
  );
  const [operators, setOperatorsState] = useState<Operator[]>(() =>
    initialSeed ? initialSeed.operators : readJson(STORAGE_KEYS.OPERATORS, [])
  );
  const [activeOperatorId, setActiveOperatorIdState] = useState<string>(() =>
    storeGetItem(STORAGE_KEYS.ACTIVE_OPERATOR_ID) || 'op-1'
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
    storeGetItem(STORAGE_KEYS.CURRENT_REGISTER_ORDER_ID) || ''
  );
  const [storageBytesUsed, setStorageBytesUsed] = useState<number>(() => computeStorageBytesUsed());

  const settingsRef = useRef<RestaurantSettings>(settings);
  settingsRef.current = settings;

  const ordersRef = useRef<Order[]>(orders);
  ordersRef.current = orders;

  const orderHistoryRef = useRef<Order[]>(orderHistory);
  orderHistoryRef.current = orderHistory;

  const shiftsRef = useRef<Shift[]>(shifts);
  shiftsRef.current = shifts;

  const lastRollingBackupDateRef = useRef<string>('');

  const refreshStorageBytes = useCallback(() => {
    setStorageBytesUsed(computeStorageBytesUsed());
  }, []);

  const maybeTriggerDailyRollingBackup = useCallback(() => {
    if (!isDesktopStoreAvailable()) return;
    const todayKey = dateKey(new Date());
    if (lastRollingBackupDateRef.current === todayKey) return;
    lastRollingBackupDateRef.current = todayKey;
    void saveDailyRollingBackup(todayKey, buildLocalStorageBackupPayload()).catch((err) => {
      console.warn('Daily rolling backup skipped:', err);
    });
  }, []);

  // Automatic 14-day daily rolling backup on startup in desktop mode
  useEffect(() => {
    maybeTriggerDailyRollingBackup();
  }, [maybeTriggerDailyRollingBackup]);

  // Cross-tab live updates (browser mode)
  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (!e.key || !e.key.startsWith('cafe_pos_') || !e.key.endsWith('_v1')) return;
      switch (e.key) {
        case STORAGE_KEYS.SETTINGS: {
          const next = normalizeSettings(readJson(STORAGE_KEYS.SETTINGS, settingsRef.current));
          settingsRef.current = next;
          setSettingsState(next);
          break;
        }
        case STORAGE_KEYS.OPERATORS:
          setOperatorsState((prev) => readJson(STORAGE_KEYS.OPERATORS, prev));
          break;
        case STORAGE_KEYS.ACTIVE_OPERATOR_ID:
          setActiveOperatorIdState(storeGetItem(STORAGE_KEYS.ACTIVE_OPERATOR_ID) || 'op-1');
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
        case STORAGE_KEYS.SHIFTS: {
          const next = readJson(STORAGE_KEYS.SHIFTS, shiftsRef.current);
          shiftsRef.current = next;
          setShiftsState(next);
          break;
        }
        case STORAGE_KEYS.ORDERS: {
          const next = readJson(STORAGE_KEYS.ORDERS, ordersRef.current);
          ordersRef.current = next;
          setOrdersState(next);
          break;
        }
        case STORAGE_KEYS.ORDER_HISTORY: {
          const next = readJson(STORAGE_KEYS.ORDER_HISTORY, orderHistoryRef.current);
          orderHistoryRef.current = next;
          setOrderHistoryState(next);
          break;
        }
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
          setCurrentRegisterOrderIdState(storeGetItem(STORAGE_KEYS.CURRENT_REGISTER_ORDER_ID) || '');
          break;
      }
      refreshStorageBytes();
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, [refreshStorageBytes]);

  const activeOperator =
    operators.find((o) => o.id === activeOperatorId) ||
    operators[0] || {
      id: 'op-1',
      name: 'Counter',
      initials: 'CT',
      active: true,
      role: 'manager' as const,
      pin: '1234',
    };
  const currentShift = shifts.find((s) => s.status === 'open');

  const saveSettingsFn = useCallback(
    (newSettings: RestaurantSettings) => {
      const normalized = normalizeSettings(newSettings);
      settingsRef.current = normalized;
      setSettingsState(normalized);
      writeKey(STORAGE_KEYS.SETTINGS, JSON.stringify(normalized));
      refreshStorageBytes();
    },
    [refreshStorageBytes]
  );

  const saveOperatorsFn = useCallback(
    (newOperators: Operator[]) => {
      setOperatorsState(newOperators);
      writeKey(STORAGE_KEYS.OPERATORS, JSON.stringify(newOperators));
      refreshStorageBytes();
    },
    [refreshStorageBytes]
  );

  const setActiveOperatorIdFn = useCallback((id: string) => {
    setActiveOperatorIdState(id);
    writeKey(STORAGE_KEYS.ACTIVE_OPERATOR_ID, id);
  }, []);

  const setCurrentRegisterOrderIdFn = useCallback((id: string) => {
    setCurrentRegisterOrderIdState(id);
    writeKey(STORAGE_KEYS.CURRENT_REGISTER_ORDER_ID, id);
  }, []);

  const saveMenuItemFn = useCallback(
    (item: MenuItem) => {
      setMenuItemsState((prev) => {
        const exists = prev.some((m) => m.id === item.id);
        const next = exists ? prev.map((m) => (m.id === item.id ? item : m)) : [...prev, item];
        writeKey(STORAGE_KEYS.MENU_ITEMS, JSON.stringify(next));
        return next;
      });
      refreshStorageBytes();
    },
    [refreshStorageBytes]
  );

  const saveCategoryFn = useCallback(
    (cat: Category) => {
      setCategoriesState((prev) => {
        const exists = prev.some((c) => c.id === cat.id);
        const next = exists ? prev.map((c) => (c.id === cat.id ? cat : c)) : [...prev, cat];
        writeKey(STORAGE_KEYS.CATEGORIES, JSON.stringify(next));
        return next;
      });
      refreshStorageBytes();
    },
    [refreshStorageBytes]
  );

  const saveCategoriesBatchFn = useCallback(
    (newCategories: Category[]) => {
      setCategoriesState(newCategories);
      writeKey(STORAGE_KEYS.CATEGORIES, JSON.stringify(newCategories));
      refreshStorageBytes();
    },
    [refreshStorageBytes]
  );

  const saveModifierGroupFn = useCallback(
    (group: ModifierGroup) => {
      setModifierGroupsState((prev) => {
        const exists = prev.some((g) => g.id === group.id);
        const next = exists ? prev.map((g) => (g.id === group.id ? group : g)) : [...prev, group];
        writeKey(STORAGE_KEYS.MODIFIER_GROUPS, JSON.stringify(next));
        return next;
      });
      refreshStorageBytes();
    },
    [refreshStorageBytes]
  );

  const saveTableFn = useCallback(
    (table: RestaurantTable) => {
      setTablesState((prev) => {
        const exists = prev.some((t) => t.id === table.id);
        const next = exists ? prev.map((t) => (t.id === table.id ? table : t)) : [...prev, table];
        writeKey(STORAGE_KEYS.TABLES, JSON.stringify(next));
        return next;
      });
      refreshStorageBytes();
    },
    [refreshStorageBytes]
  );

  const saveTablesBatchFn = useCallback(
    (newTables: RestaurantTable[]) => {
      setTablesState(newTables);
      writeKey(STORAGE_KEYS.TABLES, JSON.stringify(newTables));
      refreshStorageBytes();
    },
    [refreshStorageBytes]
  );

  const saveOrderFn = useCallback(
    (order: Order) => {
      const liveSettings = settingsRef.current;
      const menuMap = new Map<string, MenuItem>(menuItems.map((m) => [m.id, m]));
      const ruleMap = new Map<string, DiscountRule>(discountRules.map((r) => [r.id, r]));
      const recalculated = recalculateOrderTotals(order, liveSettings, menuMap, ruleMap);

      const prevOrders = ordersRef.current;
      const exists = prevOrders.some((o) => o.id === recalculated.id);
      const nextOrders = exists
        ? prevOrders.map((o) => (o.id === recalculated.id ? recalculated : o))
        : [recalculated, ...prevOrders];
      ordersRef.current = nextOrders;
      setOrdersState(nextOrders);
      writeKey(STORAGE_KEYS.ORDERS, JSON.stringify(nextOrders));

      // Advance receipt sequence ONLY when an order actually has items, payments, table assignment, or non-draft activity
      if (!isUntouchedEmptyDraft(recalculated)) {
        const seq = extractReceiptSequence(recalculated.orderNumber, liveSettings.receiptPrefix);
        if (seq !== null && seq >= liveSettings.nextReceiptNumber) {
          const updatedSettings: RestaurantSettings = {
            ...liveSettings,
            nextReceiptNumber: seq + 1,
          };
          settingsRef.current = updatedSettings;
          setSettingsState(updatedSettings);
          writeKey(STORAGE_KEYS.SETTINGS, JSON.stringify(updatedSettings));
        }
      }

      // Keep any affected shift's persisted sales & expected drawer cash synchronized live
      if (recalculated.payments.length > 0 || recalculated.refunds.length > 0) {
        const allCombined = mergeUniqueOrders(orderHistoryRef.current, nextOrders);
        let shiftChanged = false;
        const nextShifts = shiftsRef.current.map((s) => {
          const touchesShift =
            recalculated.shiftId === s.id ||
            recalculated.payments.some((p) => (p.shiftId ?? recalculated.shiftId) === s.id) ||
            recalculated.refunds.some((r) => (r.shiftId ?? recalculated.shiftId) === s.id);
          if (!touchesShift) return s;
          const fin = computeShiftFinancials(s, allCombined);
          if (
            s.cashSalesCents === fin.cashSalesCents &&
            s.cardSalesCents === fin.cardSalesCents &&
            s.totalSalesCents === fin.totalSalesCents &&
            s.cashRefundsCents === fin.cashRefundsCents &&
            s.totalRefundsCents === fin.totalRefundsCents &&
            s.expectedCashCents === fin.expectedCashCents
          ) {
            return s;
          }
          shiftChanged = true;
          return {
            ...s,
            cashSalesCents: fin.cashSalesCents,
            cardSalesCents: fin.cardSalesCents,
            totalSalesCents: fin.totalSalesCents,
            totalTaxCents: 0,
            totalDiscountCents: fin.totalDiscountCents,
            totalRefundsCents: fin.totalRefundsCents,
            cashRefundsCents: fin.cashRefundsCents,
            expectedCashCents: fin.expectedCashCents,
          };
        });
        if (shiftChanged) {
          shiftsRef.current = nextShifts;
          setShiftsState(nextShifts);
          writeKey(STORAGE_KEYS.SHIFTS, JSON.stringify(nextShifts));
        }
      }

      maybeTriggerDailyRollingBackup();
      refreshStorageBytes();
      return recalculated;
    },
    [menuItems, discountRules, maybeTriggerDailyRollingBackup, refreshStorageBytes]
  );

  const createDraftOrderFn = useCallback(
    (
      type?: 'dine_in' | 'takeaway',
      tableNumber: number | null = null,
      guestCount?: number,
      customer: Customer | null = null,
      reservationId: string | null = null,
      persistCounter = false
    ): Order => {
      const liveSettings = settingsRef.current;
      const resolvedType = type ?? (liveSettings.defaultOrderType || 'takeaway');
      const resolvedTable = resolvedType === 'takeaway' ? null : tableNumber;
      const resolvedGuests =
        guestCount !== undefined ? guestCount : resolvedType === 'takeaway' ? 1 : 2;
      const ordNum = `${liveSettings.receiptPrefix}${liveSettings.nextReceiptNumber}`;

      // Reuse an existing untouched empty draft in storage if one exists so reloads never pile up blank drafts
      if (resolvedTable === null && !customer && !reservationId) {
        const existingEmpty = ordersRef.current.find(isUntouchedEmptyDraft);
        if (existingEmpty) {
          return {
            ...existingEmpty,
            orderNumber: ordNum,
            type: resolvedType,
            tableNumber: null,
            guestCount: resolvedGuests,
            operatorId: activeOperator.id,
            operatorName: activeOperator.name,
            shiftId: currentShift?.id || null,
          };
        }
      }

      const nowIso = new Date().toISOString();
      const newOrder: Order = {
        id: `ord-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
        orderNumber: ordNum,
        type: resolvedType,
        tableNumber: resolvedTable,
        guestCount: resolvedGuests,
        customerId: customer?.id || null,
        customerName: customer?.name || null,
        operatorId: activeOperator.id,
        operatorName: activeOperator.name,
        shiftId: currentShift?.id || null,
        serviceStatus: 'draft',
        paymentStatus: 'unpaid',
        openedAt: nowIso,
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
            timestamp: nowIso,
            description: 'Order created',
            operatorName: activeOperator.name,
          },
        ],
        reservationId,
      };

      // Never burn receipt numbers for untouched empty drafts; only advance immediately if tied to a table/customer/reservation
      if (persistCounter && (resolvedTable !== null || customer !== null || reservationId !== null)) {
        const updatedSettings: RestaurantSettings = {
          ...liveSettings,
          nextReceiptNumber: liveSettings.nextReceiptNumber + 1,
        };
        settingsRef.current = updatedSettings;
        setSettingsState(updatedSettings);
        writeKey(STORAGE_KEYS.SETTINGS, JSON.stringify(updatedSettings));
      }

      return newOrder;
    },
    [activeOperator, currentShift]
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
        cardSalesCents: 0,
        totalSalesCents: 0,
        totalTaxCents: 0,
        totalDiscountCents: 0,
        totalRefundsCents: 0,
        cashRefundsCents: 0,
        paidInCents: 0,
        paidOutCents: 0,
        expectedCashCents: openingFloatCents,
        countedCashCents: null,
        varianceCents: null,
        varianceNote: notes || null,
        movements: [],
      };
      const next = [newShift, ...shiftsRef.current];
      shiftsRef.current = next;
      setShiftsState(next);
      writeKey(STORAGE_KEYS.SHIFTS, JSON.stringify(next));
      refreshStorageBytes();
    },
    [activeOperator, refreshStorageBytes]
  );

  const closeShiftFn = useCallback(
    (countedCashCents: number, closingNotes: string, expectedCashOverride?: number) => {
      if (!currentShift) return;
      const now = new Date().toISOString();
      const combinedOrders = mergeUniqueOrders(orderHistoryRef.current, ordersRef.current);
      const fin = computeShiftFinancials(currentShift, combinedOrders);
      const expected =
        expectedCashOverride !== undefined ? expectedCashOverride : fin.expectedCashCents;
      const variance = countedCashCents - expected;
      const updatedShift: Shift = {
        ...currentShift,
        status: 'closed',
        closedAt: now,
        cashSalesCents: fin.cashSalesCents,
        cardSalesCents: fin.cardSalesCents,
        totalSalesCents: fin.totalSalesCents,
        totalTaxCents: 0,
        totalDiscountCents: fin.totalDiscountCents,
        totalRefundsCents: fin.totalRefundsCents,
        cashRefundsCents: fin.cashRefundsCents,
        paidInCents: fin.paidInCents,
        paidOutCents: fin.paidOutCents,
        expectedCashCents: expected,
        countedCashCents,
        closingCountedCashCents: countedCashCents,
        varianceCents: variance,
        varianceNote: closingNotes || currentShift.varianceNote,
        closingNotes: closingNotes || currentShift.closingNotes || null,
      };
      const next = shiftsRef.current.map((s) => (s.id === currentShift.id ? updatedShift : s));
      shiftsRef.current = next;
      setShiftsState(next);
      writeKey(STORAGE_KEYS.SHIFTS, JSON.stringify(next));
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
      const draftWithMovement: Shift = {
        ...currentShift,
        movements: nextMovements,
      };
      const combinedOrders = mergeUniqueOrders(orderHistoryRef.current, ordersRef.current);
      const fin = computeShiftFinancials(draftWithMovement, combinedOrders);

      const updatedShift: Shift = {
        ...draftWithMovement,
        cashSalesCents: fin.cashSalesCents,
        cardSalesCents: fin.cardSalesCents,
        totalSalesCents: fin.totalSalesCents,
        totalTaxCents: 0,
        totalDiscountCents: fin.totalDiscountCents,
        totalRefundsCents: fin.totalRefundsCents,
        cashRefundsCents: fin.cashRefundsCents,
        paidInCents: fin.paidInCents,
        paidOutCents: fin.paidOutCents,
        expectedCashCents: fin.expectedCashCents,
      };
      const next = shiftsRef.current.map((s) => (s.id === currentShift.id ? updatedShift : s));
      shiftsRef.current = next;
      setShiftsState(next);
      writeKey(STORAGE_KEYS.SHIFTS, JSON.stringify(next));
      refreshStorageBytes();
    },
    [currentShift, activeOperator, refreshStorageBytes]
  );

  const saveCustomerFn = useCallback(
    (cust: Customer) => {
      setCustomersState((prev) => {
        const exists = prev.some((c) => c.id === cust.id);
        const next = exists ? prev.map((c) => (c.id === cust.id ? cust : c)) : [...prev, cust];
        writeKey(STORAGE_KEYS.CUSTOMERS, JSON.stringify(next));
        return next;
      });
      refreshStorageBytes();
    },
    [refreshStorageBytes]
  );

  const saveReservationFn = useCallback(
    (r: Reservation) => {
      setReservationsState((prev) => {
        const exists = prev.some((x) => x.id === r.id);
        const next = exists ? prev.map((x) => (x.id === r.id ? r : x)) : [...prev, r];
        writeKey(STORAGE_KEYS.RESERVATIONS, JSON.stringify(next));
        return next;
      });
      refreshStorageBytes();
    },
    [refreshStorageBytes]
  );

  const saveWaitlistEntryFn = useCallback(
    (w: WaitlistEntry) => {
      setWaitlistState((prev) => {
        const exists = prev.some((x) => x.id === w.id);
        const next = exists ? prev.map((x) => (x.id === w.id ? w : x)) : [...prev, w];
        writeKey(STORAGE_KEYS.WAITLIST, JSON.stringify(next));
        return next;
      });
      refreshStorageBytes();
    },
    [refreshStorageBytes]
  );

  const saveDiscountRuleFn = useCallback(
    (rule: DiscountRule) => {
      setDiscountRulesState((prev) => {
        const exists = prev.some((x) => x.id === rule.id);
        const next = exists ? prev.map((x) => (x.id === rule.id ? rule : x)) : [...prev, rule];
        writeKey(STORAGE_KEYS.DISCOUNT_RULES, JSON.stringify(next));
        return next;
      });
      refreshStorageBytes();
    },
    [refreshStorageBytes]
  );

  const deleteDiscountRuleFn = useCallback(
    (id: string) => {
      setDiscountRulesState((prev) => {
        const next = prev.filter((x) => x.id !== id);
        writeKey(STORAGE_KEYS.DISCOUNT_RULES, JSON.stringify(next));
        return next;
      });
      refreshStorageBytes();
    },
    [refreshStorageBytes]
  );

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

          const updated = { ...item };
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
      const { nextOrders, becameReady } = applyBumpToOrders(
        ordersRef.current,
        orderId,
        lineIds,
        activeOperator?.name || 'Kitchen'
      );
      ordersRef.current = nextOrders;
      setOrdersState(nextOrders);
      writeKey(STORAGE_KEYS.ORDERS, JSON.stringify(nextOrders));

      refreshStorageBytes();
      return becameReady;
    },
    [activeOperator, refreshStorageBytes]
  );

  const unbumpLinesFn = useCallback(
    (orderId: string, lineIds: string[]) => {
      const nextOrders = applyUnbumpToOrders(ordersRef.current, orderId, lineIds);
      ordersRef.current = nextOrders;
      setOrdersState(nextOrders);
      writeKey(STORAGE_KEYS.ORDERS, JSON.stringify(nextOrders));
      refreshStorageBytes();
    },
    [refreshStorageBytes]
  );

  const exportCSVFn = useCallback(
    async (
      type: 'orders' | 'history' | 'payments' | 'shifts' | 'menu' | 'customers'
    ): Promise<string> => {
      const combinedOrders = mergeUniqueOrders(orderHistoryRef.current, ordersRef.current);
      if (type === 'orders') return exportOrdersCSV(combinedOrders);
      if (type === 'history') {
        return exportOrdersCSV(
          orderHistoryRef.current.length > 0 ? orderHistoryRef.current : combinedOrders,
          `zuno_cafe_history_${dateKey(new Date())}.csv`
        );
      }
      if (type === 'payments') return exportPaymentsCSV(combinedOrders);
      if (type === 'shifts') return exportShiftsCSV(shiftsRef.current, combinedOrders);
      if (type === 'menu') return exportMenuCSV(menuItems, categories);
      return exportCustomersCSV(customers);
    },
    [menuItems, categories, customers]
  );

  const exportFullBackupFn = useCallback(async (): Promise<string> => {
    const filename = `zuno_cafe_backup_${dateKey(new Date())}.json`;
    const payload = buildLocalStorageBackupPayload();
    if (isDesktopStoreAvailable()) {
      try {
        const res = await saveDesktopExportFile(filename, payload);
        if (res.savedToDisk && res.path) {
          return `Full backup saved to ${res.path}`;
        }
      } catch (err) {
        console.warn('Desktop backup save failed, falling back to browser download:', err);
      }
    }
    triggerBrowserDownload(filename, payload, 'application/json;charset=utf-8;');
    return `Downloaded ${filename}`;
  }, []);

  const importFullBackupFn = useCallback(
    (rawJson: string): { ok: boolean; message: string } => {
      try {
        if (typeof rawJson !== 'string' || !rawJson.trim()) {
          return { ok: false, message: 'Backup file is empty.' };
        }
        const cleaned = rawJson.replace(/^\uFEFF/, '');
        const parsed = JSON.parse(cleaned) as {
          schema?: unknown;
          keys?: unknown;
        };

        if (
          typeof parsed !== 'object' ||
          parsed === null ||
          Array.isArray(parsed) ||
          parsed.schema !== 'cafe_pos_backup_v1'
        ) {
          return {
            ok: false,
            message: 'Invalid backup format: expected Zuno Star Cafe POS backup (cafe_pos_backup_v1).',
          };
        }

        if (
          typeof parsed.keys !== 'object' ||
          parsed.keys === null ||
          Array.isArray(parsed.keys)
        ) {
          return { ok: false, message: 'Invalid backup file: missing keys map.' };
        }

        const rawKeys = parsed.keys as Record<string, unknown>;
        const validatedEntries: Record<string, string> = {};
        for (const [k, v] of Object.entries(rawKeys)) {
          if (!/^cafe_pos_[a-z0-9_]+$/.test(k)) continue;
          if (typeof v !== 'string') {
            return { ok: false, message: `Invalid value for key "${k}" in backup.` };
          }
          validatedEntries[k] = v;
        }

        const settingsStr = validatedEntries[STORAGE_KEYS.SETTINGS];
        const menuItemsStr = validatedEntries[STORAGE_KEYS.MENU_ITEMS];
        if (!settingsStr || !menuItemsStr) {
          return {
            ok: false,
            message: 'Backup is incomplete: missing settings or menu items.',
          };
        }

        const parsedSettingsRaw = JSON.parse(settingsStr);
        if (
          typeof parsedSettingsRaw !== 'object' ||
          parsedSettingsRaw === null ||
          Array.isArray(parsedSettingsRaw)
        ) {
          return { ok: false, message: 'Backup contains corrupted settings data.' };
        }

        const parsedMenuRaw = JSON.parse(menuItemsStr);
        if (!Array.isArray(parsedMenuRaw) || parsedMenuRaw.length === 0) {
          return { ok: false, message: 'Backup contains empty or corrupted menu items.' };
        }

        for (const arrKey of ARRAY_BACKUP_KEYS) {
          if (arrKey in validatedEntries) {
            const val = JSON.parse(validatedEntries[arrKey]);
            if (!Array.isArray(val)) {
              return {
                ok: false,
                message: `Backup key "${arrKey}" is malformed (expected array).`,
              };
            }
          }
        }

        // Normalize settings before persisting
        const restoredSettings = normalizeSettings(parsedSettingsRaw as Partial<RestaurantSettings>);
        validatedEntries[STORAGE_KEYS.SETTINGS] = JSON.stringify(restoredSettings);
        if (!validatedEntries[STORAGE_KEYS.SEEDED_AT]) {
          validatedEntries[STORAGE_KEYS.SEEDED_AT] = new Date().toISOString();
        }

        // Atomically replace cafe_pos_* keys in store
        for (const existingKey of storeListKeys('cafe_pos_')) {
          if (!(existingKey in validatedEntries)) {
            storeRemoveItem(existingKey);
          }
        }
        for (const [k, v] of Object.entries(validatedEntries)) {
          if (!writeKey(k, v)) {
            return { ok: false, message: 'Storage quota exceeded while restoring backup.' };
          }
        }

        const seedFallback = buildSeed(new Date());
        const restoredOperators = readJson<Operator[]>(STORAGE_KEYS.OPERATORS, seedFallback.operators);
        const restoredActiveOpId =
          storeGetItem(STORAGE_KEYS.ACTIVE_OPERATOR_ID) || restoredOperators[0]?.id || 'op-1';
        const restoredCategories = readJson<Category[]>(
          STORAGE_KEYS.CATEGORIES,
          seedFallback.categories
        );
        const restoredModGroups = readJson<ModifierGroup[]>(
          STORAGE_KEYS.MODIFIER_GROUPS,
          seedFallback.modifierGroups
        );
        const restoredMenuItems = normalizeMenuItems(
          readJson<MenuItem[]>(STORAGE_KEYS.MENU_ITEMS, seedFallback.menuItems)
        );
        const restoredTables = readJson<RestaurantTable[]>(STORAGE_KEYS.TABLES, seedFallback.tables);
        const restoredCustomers = readJson<Customer[]>(STORAGE_KEYS.CUSTOMERS, []);
        const restoredShifts = readJson<Shift[]>(STORAGE_KEYS.SHIFTS, seedFallback.shifts);
        const restoredOrders = readJson<Order[]>(STORAGE_KEYS.ORDERS, []);
        const restoredOrderHistory = readJson<Order[]>(STORAGE_KEYS.ORDER_HISTORY, []);
        const restoredReservations = readJson<Reservation[]>(STORAGE_KEYS.RESERVATIONS, []);
        const restoredWaitlist = readJson<WaitlistEntry[]>(STORAGE_KEYS.WAITLIST, []);
        const restoredDiscounts = readJson<DiscountRule[]>(STORAGE_KEYS.DISCOUNT_RULES, []);
        const restoredStockLog = readJson<StockLogEntry[]>(STORAGE_KEYS.STOCK_LOG, []);
        const restoredRegOrderId = storeGetItem(STORAGE_KEYS.CURRENT_REGISTER_ORDER_ID) || '';

        settingsRef.current = restoredSettings;
        ordersRef.current = restoredOrders;
        orderHistoryRef.current = restoredOrderHistory;
        shiftsRef.current = restoredShifts;

        setSettingsState(restoredSettings);
        setOperatorsState(restoredOperators);
        setActiveOperatorIdState(restoredActiveOpId);
        setCategoriesState(restoredCategories);
        setModifierGroupsState(restoredModGroups);
        setMenuItemsState(restoredMenuItems);
        setTablesState(restoredTables);
        setCustomersState(restoredCustomers);
        setShiftsState(restoredShifts);
        setOrdersState(restoredOrders);
        setOrderHistoryState(restoredOrderHistory);
        setReservationsState(restoredReservations);
        setWaitlistState(restoredWaitlist);
        setDiscountRulesState(restoredDiscounts);
        setStockLogState(restoredStockLog);
        setCurrentRegisterOrderIdState(restoredRegOrderId);
        refreshStorageBytes();

        const totalRestoredOrders = mergeUniqueOrders(
          restoredOrderHistory,
          restoredOrders
        ).filter((o) => !isUntouchedEmptyDraft(o)).length;

        return {
          ok: true,
          message: `Backup restored: ${restoredMenuItems.length} menu items and ${totalRestoredOrders} orders loaded.`,
        };
      } catch {
        return {
          ok: false,
          message: 'Could not read backup file. Please select a valid Zuno Star Cafe POS .json backup.',
        };
      }
    },
    [refreshStorageBytes]
  );

  const syncBundledMenuFn = useCallback((): CatalogSyncSummary => {
    const synced = applyBundledCatalogSyncToStorage();
    settingsRef.current = synced.settings;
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
    const normalizedSettings = normalizeSettings(seed.settings);
    settingsRef.current = normalizedSettings;
    ordersRef.current = seed.orders;
    orderHistoryRef.current = seed.orderHistory;
    shiftsRef.current = seed.shifts;
    setSettingsState(normalizedSettings);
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
    return { ...seed, settings: normalizedSettings };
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
    exportFullBackup: exportFullBackupFn,
    importFullBackup: importFullBackupFn,
    syncBundledMenu: syncBundledMenuFn,
    resetAllData: resetAllDataFn,
  };
}
