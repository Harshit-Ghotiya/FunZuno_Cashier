import {
  DiscountRule,
  MenuItem,
  Order,
  OrderDiscount,
  OrderLine,
  PaymentStatus,
  RestaurantSettings,
} from '../types';

export function formatCents(cents: number): string {
  const rounded = Math.round(cents);
  const isNegative = rounded < 0;
  const absPaise = Math.abs(rounded);
  const hasPaise = absPaise % 100 !== 0;
  const absRupees = absPaise / 100;
  const formatted = `₹${absRupees.toLocaleString('en-IN', {
    minimumFractionDigits: hasPaise ? 2 : 0,
    maximumFractionDigits: hasPaise ? 2 : 0,
  })}`;
  return isNegative ? `-${formatted}` : formatted;
}

export function formatRupeesWhole(cents: number): string {
  const roundedRupees = Math.round(cents / 100);
  const absRupees = Math.abs(roundedRupees);
  const formatted = `₹${absRupees.toLocaleString('en-IN')}`;
  return roundedRupees < 0 ? `-${formatted}` : formatted;
}

export const formatDollarsWhole = formatRupeesWhole;

export function computeLineDiscountCents(line: OrderLine): number {
  if (line.voided) return 0;
  const lineTotal = line.unitPriceCentsSnapshot * line.quantity;
  if (line.lineDiscountType === 'comp') {
    return lineTotal;
  }
  if (line.lineDiscountType === 'none' || !line.lineDiscountKind) {
    return 0;
  }
  if (line.lineDiscountKind === 'percent') {
    return Math.round((lineTotal * line.lineDiscountValue) / 100);
  }
  return Math.min(lineTotal, line.lineDiscountValue * line.quantity);
}

export function recalculateOrderTotals(
  order: Order,
  settings: RestaurantSettings,
  _menuItemsMap: Map<string, MenuItem>,
  discountRulesMap?: Map<string, DiscountRule>
): Order {
  let subtotalCents = 0;
  let compCents = 0;
  let happyHourCents = 0;
  let lineDiscountCents = 0;

  const updatedLines = order.lines.map((line) => {
    const lineTotalCents = line.unitPriceCentsSnapshot * line.quantity;
    if (line.voided) {
      return {
        ...line,
        lineTotalCents,
        lineDiscountCents: 0,
      };
    }
    const ld = computeLineDiscountCents({ ...line, lineTotalCents });
    subtotalCents += lineTotalCents;
    if (line.lineDiscountType === 'comp') {
      compCents += ld;
    } else if (line.lineDiscountType === 'happy_hour') {
      happyHourCents += ld;
      lineDiscountCents += ld;
    } else if (line.lineDiscountType === 'item') {
      lineDiscountCents += ld;
    }
    return {
      ...line,
      lineTotalCents,
      lineDiscountCents: ld,
    };
  });

  const afterLines = Math.max(0, subtotalCents - compCents - lineDiscountCents);
  let remaining = afterLines;

  const sortedDiscounts = [...(order.orderDiscounts || [])].sort((a, b) =>
    a.appliedAt.localeCompare(b.appliedAt)
  );

  let orderDiscountCents = 0;
  const updatedOrderDiscounts: OrderDiscount[] = sortedDiscounts.map((od) => {
    const rule = od.ruleId && discountRulesMap ? discountRulesMap.get(od.ruleId) : undefined;
    const minSubtotal = rule ? rule.minSubtotalCents : 0;
    if (od.source === 'coupon' && minSubtotal > afterLines) {
      return {
        ...od,
        amountCents: 0,
        note: `Needs ${formatCents(minSubtotal)} before discounts`,
      };
    }
    const amt =
      od.kind === 'percent'
        ? Math.round((remaining * od.value) / 100)
        : Math.min(remaining, od.value);
    remaining = Math.max(0, remaining - amt);
    orderDiscountCents += amt;
    return {
      ...od,
      amountCents: amt,
      note: null,
    };
  });

  const discountCents = compCents + lineDiscountCents + orderDiscountCents;
  const discountedSubtotal = Math.max(0, subtotalCents - discountCents);

  const serviceChargeCents = settings.serviceChargeEnabled
    ? Math.round((discountedSubtotal * settings.serviceChargePercent) / 100)
    : 0;

  // Non-GST POS: tax is always zero regardless of legacy settings.
  const taxCents = 0;

  const totalDueCents = discountedSubtotal + serviceChargeCents;

  const amountPaidCents = order.payments.reduce((sum, p) => sum + p.amountCents, 0);
  const refundedAmountCents = order.refunds.reduce((sum, r) => sum + r.amountCents, 0);
  const netPaid = amountPaidCents - refundedAmountCents;

  let paymentStatus: PaymentStatus = 'unpaid';
  if (refundedAmountCents > 0) {
    paymentStatus = netPaid <= 0 ? 'refunded' : 'partially_refunded';
  } else if (amountPaidCents >= totalDueCents && (totalDueCents > 0 || amountPaidCents > 0)) {
    paymentStatus = 'paid';
  } else if (amountPaidCents > 0) {
    paymentStatus = 'partially_paid';
  }

  return {
    ...order,
    lines: updatedLines,
    orderDiscounts: updatedOrderDiscounts,
    subtotalCents,
    lineDiscountCents,
    compCents,
    happyHourCents,
    orderDiscountCents,
    discountCents,
    serviceChargeCents,
    taxCents,
    totalDueCents,
    amountPaidCents,
    refundedAmountCents,
    paymentStatus,
  };
}
