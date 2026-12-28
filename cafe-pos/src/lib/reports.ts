import {
  Category,
  MenuItem,
  Order,
  RestaurantSettings,
  Shift,
} from '../types';
import { addDaysKey, dateKey, daysSince2025, formatDateShort } from './time';

export interface HourlyBucket {
  hour: number;
  avgNetCents: number;
  totalNetCents: number;
  checks: number;
}

export interface TopSellerRow {
  menuItemId: string;
  name: string;
  quantity: number;
  netCents: number;
}

export interface CategoryMixRow {
  categoryId: string;
  categoryName: string;
  netCents: number;
  sharePercent: number;
  itemsSold: number;
}

export interface DailyNetRow {
  dateKey: string;
  dateLabel: string;
  netCents: number;
  checks: number;
}

export interface ReasonRow {
  reason: string;
  count: number;
  amountCents: number;
}

export interface PeriodReport {
  fromKey: string;
  toKey: string;
  daysCount: number;
  checks: number;
  dineInChecks: number;
  takeawayChecks: number;
  covers: number;
  grossCents: number;
  happyHourCents: number;
  itemDiscountCents: number;
  compCents: number;
  staffDiscountCents: number;
  couponDiscountCents: number;
  orderDiscountCents: number;
  discountsTotalCents: number;
  netCents: number;
  serviceChargeCents: number;
  taxCents: number;
  totalCollectedCents: number;
  avgCheckCents: number;
  avgCoverCents: number;
  tableTurns: number;
  cashPaymentsCount: number;
  cashPaymentsCents: number;
  upiPaymentsCount: number;
  upiPaymentsCents: number;
  cardPaymentsCount: number;
  cardPaymentsCents: number;
  cardTipsCents: number;
  digitalPaymentsCount: number;
  digitalPaymentsCents: number;
  refundsCount: number;
  refundsCents: number;
  cashRefundsCents: number;
  upiRefundsCents: number;
  cardRefundsCents: number;
  netTendersCents: number;
  voidsCount: number;
  voidsCents: number;
  compReasons: ReasonRow[];
  voidReasons: ReasonRow[];
  hourly: HourlyBucket[];
  topSellersByQty: TopSellerRow[];
  topSellersByRev: TopSellerRow[];
  categoryMix: CategoryMixRow[];
  dailyNet: DailyNetRow[];
}

const MAX_REPORT_DAYS = 3660;

/**
 * Merges multiple order lists (e.g. `orderHistory` and live `orders`), deduplicating
 * by `order.id`. Later entries override earlier ones so live `orders` state always wins.
 */
export function mergeUniqueOrders(...orderLists: Order[][]): Order[] {
  const byId = new Map<string, Order>();
  for (const list of orderLists) {
    if (!Array.isArray(list)) continue;
    for (const order of list) {
      if (order && typeof order.id === 'string') {
        byId.set(order.id, order);
      }
    }
  }
  return Array.from(byId.values());
}

/**
 * Returns true if an order represents a real completed or paid sale that belongs
 * in sales reports & Z-Reports (excluding canceled orders and untouched empty drafts).
 */
export function isReportableOrder(order: Order): boolean {
  if (order.serviceStatus === 'canceled') return false;
  const hasContent =
    order.lines.some((l) => !l.voided) ||
    order.payments.length > 0 ||
    order.refunds.length > 0;
  if (!hasContent) return false;
  return (
    order.paymentStatus === 'paid' ||
    order.paymentStatus === 'partially_refunded' ||
    order.serviceStatus === 'closed'
  );
}

function orderEffectiveTimestamp(
  order: Pick<Order, 'openedAt'> & Partial<Pick<Order, 'closedAt' | 'payments'>>
): string {
  if (order.closedAt) return order.closedAt;
  if (order.payments && order.payments.length > 0) {
    return order.payments[order.payments.length - 1].timestamp || order.openedAt;
  }
  return order.openedAt;
}

export function orderBusinessDateKey(
  order: Pick<Order, 'openedAt'> & Partial<Pick<Order, 'closedAt' | 'payments'>>
): string {
  return dateKey(new Date(orderEffectiveTimestamp(order)));
}

export function closedOrdersInRange(
  allOrders: Order[],
  fromKey: string,
  toKey: string
): Order[] {
  const uniqueOrders = mergeUniqueOrders(allOrders);
  return uniqueOrders.filter((o) => {
    if (!isReportableOrder(o)) return false;
    const dk = orderBusinessDateKey(o);
    return dk >= fromKey && dk <= toKey;
  });
}

export function computePeriodReport(
  allOrders: Order[],
  fromKey: string,
  toKey: string,
  menuItems: MenuItem[],
  categories: Category[],
  tableCount = 6
): PeriodReport {
  const reportable = closedOrdersInRange(allOrders, fromKey, toKey);
  const menuMap = new Map(menuItems.map((m) => [m.id, m]));
  const knownCategoryIds = new Set(categories.map((c) => c.id));

  let daysCount = 0;
  const dayKeys: string[] = [];
  let cursor = fromKey;
  while (cursor <= toKey && daysCount < MAX_REPORT_DAYS) {
    dayKeys.push(cursor);
    daysCount++;
    cursor = addDaysKey(cursor, 1);
  }
  if (daysCount === 0) daysCount = 1;

  let dineInChecks = 0;
  let takeawayChecks = 0;
  let covers = 0;
  let grossCents = 0;
  let happyHourCents = 0;
  let itemDiscountCents = 0;
  let compCents = 0;
  let staffDiscountCents = 0;
  let couponDiscountCents = 0;
  let orderDiscountCents = 0;
  let serviceChargeCents = 0;

  let cashPaymentsCount = 0;
  let cashPaymentsCents = 0;
  let upiPaymentsCount = 0;
  let upiPaymentsCents = 0;
  let cardPaymentsCount = 0;
  let cardPaymentsCents = 0;
  let cardTipsCents = 0;
  let refundsCount = 0;
  let refundsCents = 0;
  let cashRefundsCents = 0;
  let upiRefundsCents = 0;
  let cardRefundsCents = 0;

  let voidsCount = 0;
  let voidsCents = 0;

  const compReasonMap = new Map<string, ReasonRow>();
  const voidReasonMap = new Map<string, ReasonRow>();

  // Track all 24 hours so early morning / late night cafe sales are never dropped
  const hourlyMap = new Map<number, { netCents: number; checks: number }>();
  for (let h = 0; h < 24; h++) {
    hourlyMap.set(h, { netCents: 0, checks: 0 });
  }
  let minObservedHour = 9;
  let maxObservedHour = 22;

  const itemStatsMap = new Map<string, TopSellerRow>();
  const catStatsMap = new Map<string, { netCents: number; itemsSold: number }>();
  for (const c of categories) {
    catStatsMap.set(c.id, { netCents: 0, itemsSold: 0 });
  }

  const dailyMap = new Map<string, { netCents: number; checks: number }>();
  for (const dk of dayKeys) {
    dailyMap.set(dk, { netCents: 0, checks: 0 });
  }

  for (const o of reportable) {
    if (o.type === 'dine_in') dineInChecks++;
    else takeawayChecks++;

    covers += Math.max(1, o.guestCount || 1);
    grossCents += o.subtotalCents;
    happyHourCents += o.happyHourCents;
    itemDiscountCents += Math.max(0, o.lineDiscountCents - o.happyHourCents);
    compCents += o.compCents;
    orderDiscountCents += o.orderDiscountCents;
    serviceChargeCents += o.serviceChargeCents;

    for (const od of o.orderDiscounts) {
      if (od.source === 'coupon') couponDiscountCents += od.amountCents;
      else staffDiscountCents += od.amountCents;
    }

    const orderNet = Math.max(0, o.subtotalCents - o.discountCents);
    const dk = orderBusinessDateKey(o);
    const dEntry = dailyMap.get(dk);
    if (dEntry) {
      dEntry.netCents += orderNet;
      dEntry.checks += 1;
    }

    const saleHour = new Date(orderEffectiveTimestamp(o)).getHours();
    if (Number.isInteger(saleHour) && saleHour >= 0 && saleHour < 24) {
      if (saleHour < minObservedHour) minObservedHour = saleHour;
      if (saleHour > maxObservedHour) maxObservedHour = saleHour;
      const hBucket = hourlyMap.get(saleHour)!;
      hBucket.netCents += orderNet;
      hBucket.checks += 1;
    }

    for (const l of o.lines) {
      if (l.voided) {
        if (l.sent) {
          voidsCount += l.quantity;
          voidsCents += l.lineTotalCents;
          const rKey = l.voidReason || 'Other';
          const prev = voidReasonMap.get(rKey) || { reason: rKey, count: 0, amountCents: 0 };
          prev.count += l.quantity;
          prev.amountCents += l.lineTotalCents;
          voidReasonMap.set(rKey, prev);
        }
        continue;
      }

      if (l.lineDiscountType === 'comp') {
        const rKey = l.compReason || 'Other';
        const prev = compReasonMap.get(rKey) || { reason: rKey, count: 0, amountCents: 0 };
        prev.count += l.quantity;
        prev.amountCents += l.lineDiscountCents;
        compReasonMap.set(rKey, prev);
      }

      const lineNet = Math.max(0, l.lineTotalCents - l.lineDiscountCents);
      const existingItem = itemStatsMap.get(l.menuItemId);
      if (existingItem) {
        existingItem.quantity += l.quantity;
        existingItem.netCents += lineNet;
      } else {
        itemStatsMap.set(l.menuItemId, {
          menuItemId: l.menuItemId,
          name: l.nameSnapshot,
          quantity: l.quantity,
          netCents: lineNet,
        });
      }

      const menuItem = menuMap.get(l.menuItemId);
      const catId = menuItem?.category || 'other';
      const cEntry = catStatsMap.get(catId) || { netCents: 0, itemsSold: 0 };
      cEntry.netCents += lineNet;
      cEntry.itemsSold += l.quantity;
      catStatsMap.set(catId, cEntry);
    }

    for (const p of o.payments) {
      if (p.method === 'upi') {
        upiPaymentsCount++;
        upiPaymentsCents += p.amountCents;
      } else if (p.method === 'card' || p.method === 'card_demo') {
        cardPaymentsCount++;
        cardPaymentsCents += p.amountCents;
        cardTipsCents += p.tipCents || 0;
      } else {
        cashPaymentsCount++;
        cashPaymentsCents += p.amountCents;
      }
    }

    for (const r of o.refunds) {
      refundsCount++;
      refundsCents += r.amountCents;
      if (r.method === 'cash') {
        cashRefundsCents += r.amountCents;
      } else if (r.method === 'upi') {
        upiRefundsCents += r.amountCents;
      } else {
        cardRefundsCents += r.amountCents;
      }
    }
  }

  const checks = reportable.length;
  const discountsTotalCents = compCents + happyHourCents + itemDiscountCents + orderDiscountCents;
  const netCents = Math.max(0, grossCents - discountsTotalCents);
  // Non-GST cafe POS: tax is strictly 0
  const taxCents = 0;
  const totalCollectedCents = netCents + serviceChargeCents;
  const avgCheckCents = checks > 0 ? Math.round(netCents / checks) : 0;
  const avgCoverCents = covers > 0 ? Math.round(netCents / covers) : 0;
  const safeTableCount = Math.max(1, tableCount);
  const tableTurns = Number((dineInChecks / (safeTableCount * daysCount)).toFixed(1));
  const digitalPaymentsCount = upiPaymentsCount + cardPaymentsCount;
  const digitalPaymentsCents = upiPaymentsCents + cardPaymentsCents;
  const netTendersCents = cashPaymentsCents + digitalPaymentsCents - refundsCents;

  const hourly: HourlyBucket[] = [];
  for (let h = minObservedHour; h <= maxObservedHour; h++) {
    const b = hourlyMap.get(h)!;
    hourly.push({
      hour: h,
      avgNetCents: Math.round(b.netCents / daysCount),
      totalNetCents: b.netCents,
      checks: b.checks,
    });
  }

  const allItems = Array.from(itemStatsMap.values());
  const topSellersByQty = [...allItems]
    .sort((a, b) => b.quantity - a.quantity || b.netCents - a.netCents)
    .slice(0, 10);
  const topSellersByRev = [...allItems]
    .sort((a, b) => b.netCents - a.netCents || b.quantity - a.quantity)
    .slice(0, 10);

  const categoryDefs: Array<{ id: string; name: string }> = categories.map((c) => ({
    id: c.id,
    name: c.name,
  }));
  for (const [catId, stats] of catStatsMap.entries()) {
    if (!knownCategoryIds.has(catId) && (stats.netCents > 0 || stats.itemsSold > 0)) {
      categoryDefs.push({ id: catId, name: catId === 'other' ? 'Other Items' : catId });
    }
  }

  const totalCatNet = Array.from(catStatsMap.values()).reduce((s, c) => s + c.netCents, 0);
  const rawCats = categoryDefs.map((c) => {
    const entry = catStatsMap.get(c.id) || { netCents: 0, itemsSold: 0 };
    return {
      categoryId: c.id,
      categoryName: c.name,
      netCents: entry.netCents,
      itemsSold: entry.itemsSold,
      rawPct: totalCatNet > 0 ? (entry.netCents * 100) / totalCatNet : 0,
    };
  });

  const nonZeroCatIndices = rawCats
    .map((c, i) => (c.netCents > 0 ? i : -1))
    .filter((i) => i >= 0);
  const lastNonZeroIdx =
    nonZeroCatIndices.length > 0
      ? nonZeroCatIndices[nonZeroCatIndices.length - 1]
      : rawCats.length - 1;

  let pctSum = 0;
  const categoryMix: CategoryMixRow[] = rawCats.map((c, idx) => {
    let sharePercent = 0;
    if (totalCatNet > 0 && c.netCents > 0) {
      if (idx === lastNonZeroIdx) {
        sharePercent = Math.max(0, 100 - pctSum);
      } else {
        sharePercent = Math.round(c.rawPct);
        pctSum += sharePercent;
      }
    }
    return {
      categoryId: c.categoryId,
      categoryName: c.categoryName,
      netCents: c.netCents,
      sharePercent,
      itemsSold: c.itemsSold,
    };
  });

  const dailyNet: DailyNetRow[] = dayKeys.map((dk) => {
    const d = dailyMap.get(dk)!;
    return {
      dateKey: dk,
      dateLabel: formatDateShort(dk),
      netCents: d.netCents,
      checks: d.checks,
    };
  });

  return {
    fromKey,
    toKey,
    daysCount,
    checks,
    dineInChecks,
    takeawayChecks,
    covers,
    grossCents,
    happyHourCents,
    itemDiscountCents,
    compCents,
    staffDiscountCents,
    couponDiscountCents,
    orderDiscountCents,
    discountsTotalCents,
    netCents,
    serviceChargeCents,
    taxCents,
    totalCollectedCents,
    avgCheckCents,
    avgCoverCents,
    tableTurns,
    cashPaymentsCount,
    cashPaymentsCents,
    upiPaymentsCount,
    upiPaymentsCents,
    cardPaymentsCount,
    cardPaymentsCents,
    cardTipsCents,
    digitalPaymentsCount,
    digitalPaymentsCents,
    refundsCount,
    refundsCents,
    cashRefundsCents,
    upiRefundsCents,
    cardRefundsCents,
    netTendersCents,
    voidsCount,
    voidsCents,
    compReasons: Array.from(compReasonMap.values()).sort((a, b) => b.amountCents - a.amountCents),
    voidReasons: Array.from(voidReasonMap.values()).sort((a, b) => b.amountCents - a.amountCents),
    hourly,
    topSellersByQty,
    topSellersByRev,
    categoryMix,
    dailyNet,
  };
}

export interface ZReportData {
  dateKey: string;
  dateLabel: string;
  zNumber: number;
  report: PeriodReport;
  shift: {
    openingFloatCents: number;
    cashSalesCents: number;
    cashRefundsCents: number;
    paidInCents: number;
    paidOutCents: number;
    expectedCashCents: number;
    countedCashCents: number | null;
    varianceCents: number | null;
    status: 'open' | 'closed';
  } | null;
}

export function buildZReport(
  targetDateKey: string,
  allOrders: Order[],
  shifts: Shift[],
  menuItems: MenuItem[],
  categories: Category[],
  _settings: RestaurantSettings
): ZReportData {
  const uniqueOrders = mergeUniqueOrders(allOrders);
  const report = computePeriodReport(
    uniqueOrders,
    targetDateKey,
    targetDateKey,
    menuItems,
    categories,
    6
  );

  const todayKey = dateKey(new Date());
  const shiftOnDate =
    shifts.find((s) => dateKey(new Date(s.openedAt)) === targetDateKey) ||
    (targetDateKey === todayKey ? shifts.find((s) => s.status === 'open') || null : null);

  let shiftSummary: ZReportData['shift'] = null;
  if (shiftOnDate) {
    const cashSalesCents = report.cashPaymentsCents;
    const cashRefundsCents = report.cashRefundsCents;
    const expectedCashCents =
      shiftOnDate.openingFloatCents +
      cashSalesCents -
      cashRefundsCents +
      shiftOnDate.paidInCents -
      shiftOnDate.paidOutCents;
    const counted =
      shiftOnDate.countedCashCents ?? shiftOnDate.closingCountedCashCents ?? null;
    const variance = counted !== null ? counted - expectedCashCents : null;
    shiftSummary = {
      openingFloatCents: shiftOnDate.openingFloatCents,
      cashSalesCents,
      cashRefundsCents,
      paidInCents: shiftOnDate.paidInCents,
      paidOutCents: shiftOnDate.paidOutCents,
      expectedCashCents,
      countedCashCents: counted,
      varianceCents: variance,
      status: shiftOnDate.status,
    };
  }

  return {
    dateKey: targetDateKey,
    dateLabel: formatDateShort(targetDateKey),
    zNumber: 1000 + daysSince2025(targetDateKey),
    report,
    shift: shiftSummary,
  };
}

export function percentDelta(
  current: number,
  previous: number
): { label: string; direction: 'up' | 'down' | 'flat' } {
  if (previous === 0) {
    return { label: '–', direction: 'flat' };
  }
  const pct = ((current - previous) / previous) * 100;
  const rounded = Number(pct.toFixed(1));
  if (rounded > 0) return { label: `+${rounded}%`, direction: 'up' };
  if (rounded < 0) return { label: `${rounded}%`, direction: 'down' };
  return { label: '0.0%', direction: 'flat' };
}

export function generateReportCSV(
  allOrders: Order[],
  fromKey: string,
  toKey: string,
  menuItems: MenuItem[],
  categories: Category[]
): string {
  const uniqueOrders = mergeUniqueOrders(allOrders);
  const headers = [
    'Date',
    'Orders',
    'Guests',
    'Gross Sales (₹)',
    'Happy Hour (₹)',
    'Item Discounts (₹)',
    'Comps (₹)',
    'Order Discounts (₹)',
    'Net Sales (₹)',
    'Cash (₹)',
    'UPI (₹)',
    'Card (₹)',
    'Refunds (₹)',
    'Voids Count',
    'Voids Value (₹)',
  ];

  const rows: string[][] = [];
  let cursor = fromKey;
  let guard = 0;
  while (cursor <= toKey && guard < MAX_REPORT_DAYS) {
    const r = computePeriodReport(uniqueOrders, cursor, cursor, menuItems, categories);
    rows.push([
      cursor,
      String(r.checks),
      String(r.covers),
      (r.grossCents / 100).toFixed(2),
      (r.happyHourCents / 100).toFixed(2),
      (r.itemDiscountCents / 100).toFixed(2),
      (r.compCents / 100).toFixed(2),
      (r.orderDiscountCents / 100).toFixed(2),
      (r.netCents / 100).toFixed(2),
      (r.cashPaymentsCents / 100).toFixed(2),
      (r.upiPaymentsCents / 100).toFixed(2),
      (r.cardPaymentsCents / 100).toFixed(2),
      (r.refundsCents / 100).toFixed(2),
      String(r.voidsCount),
      (r.voidsCents / 100).toFixed(2),
    ]);
    cursor = addDaysKey(cursor, 1);
    guard++;
  }

  const csvBody = [headers, ...rows]
    .map((r) => r.map((f) => `"${String(f).replace(/"/g, '""')}"`).join(','))
    .join('\n');
  return `\uFEFF${csvBody}`;
}
