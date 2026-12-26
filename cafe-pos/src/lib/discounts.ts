import { DiscountRule, MenuItem, Order } from '../types';
import { dateKey, formatHHMM, formatMonthDay, parseHHMM } from './time';
import { formatCents } from './totals';

const DAY_NAMES_FULL = [
  'Sunday',
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
];

const DAY_NAMES_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export function formatDaysShort(days: number[]): string {
  if (days.length === 0 || days.length === 7) return 'Every day';
  const sorted = [...days].sort((a, b) => a - b);
  if (sorted.join(',') === '1,2,3,4,5') return 'Mon–Fri';
  if (sorted.join(',') === '0,6') return 'Sat–Sun';
  if (sorted.join(',') === '4,5,6') return 'Thu–Sat';
  return sorted.map((d) => DAY_NAMES_SHORT[d]).join(', ');
}

function formatDaysFull(days: number[]): string {
  const sorted = [...days].sort((a, b) => a - b);
  // Put Saturday before Sunday if weekend
  const ordered =
    sorted.join(',') === '0,6' ? [6, 0] : sorted;
  const names = ordered.map((d) => DAY_NAMES_FULL[d]);
  if (names.length === 1) return names[0];
  if (names.length === 2) return `${names[0]} and ${names[1]}`;
  return `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
}

export function activeScheduledRules(rules: DiscountRule[], now: Date): DiscountRule[] {
  const day = now.getDay();
  const nowMin = now.getHours() * 60 + now.getMinutes();

  return rules.filter((r) => {
    if (!r.active || r.trigger !== 'scheduled') return false;
    if (r.days.length > 0 && !r.days.includes(day)) return false;
    if (!r.startTime || !r.endTime) return false;
    const startMin = parseHHMM(r.startTime);
    const endMin = parseHHMM(r.endTime);
    return nowMin >= startMin && nowMin < endMin;
  });
}

export function scheduledRuleMatchesItem(rule: DiscountRule, item: MenuItem): boolean {
  if (rule.scope === 'category') {
    return rule.categoryIds.includes(item.category);
  }
  if (rule.scope === 'item') {
    return rule.itemIds.includes(item.id);
  }
  return false;
}

export function scheduledRuleForItem(
  rules: DiscountRule[],
  item: MenuItem,
  now: Date
): DiscountRule | null {
  const active = activeScheduledRules(rules, now).filter((r) =>
    scheduledRuleMatchesItem(r, item)
  );
  if (active.length === 0) return null;

  const saving = (r: DiscountRule) =>
    r.kind === 'percent'
      ? Math.round((item.priceCents * r.value) / 100)
      : Math.min(item.priceCents, r.value);

  active.sort((a, b) => {
    const diff = saving(b) - saving(a);
    if (diff !== 0) return diff;
    return a.createdAt.localeCompare(b.createdAt);
  });
  return active[0];
}

export function scheduledRuleLabel(rule: DiscountRule): string {
  if (rule.id === 'hh-drinks') return `Happy hour ${rule.value}%`;
  if (rule.id === 'hh-bites') {
    return rule.kind === 'amount'
      ? `Happy hour $${Math.round(rule.value / 100)} off`
      : `Happy hour ${rule.value}%`;
  }
  return rule.kind === 'percent'
    ? `${rule.name} ${rule.value}%`
    : `${rule.name} ${formatCents(rule.value)} off`;
}

export function scheduledRuleBadgeText(rule: DiscountRule): string {
  if (rule.kind === 'percent') return `−${rule.value}%`;
  const dollars = rule.value / 100;
  return Number.isInteger(dollars) ? `−$${dollars}` : `−${formatCents(rule.value)}`;
}

export function nextHappyHour(
  rules: DiscountRule[],
  now: Date
): { dayLabel: string; startTimeFormatted: string; ruleName: string } | null {
  const scheduled = rules.filter(
    (r) => r.active && r.trigger === 'scheduled' && r.startTime && r.endTime
  );
  if (scheduled.length === 0) return null;

  const nowMin = now.getHours() * 60 + now.getMinutes();
  for (let offset = 0; offset < 7; offset++) {
    const day = (now.getDay() + offset) % 7;
    const candidates = scheduled
      .filter((r) => r.days.length === 0 || r.days.includes(day))
      .filter((r) => offset > 0 || parseHHMM(r.startTime!) > nowMin)
      .sort((a, b) => parseHHMM(a.startTime!) - parseHHMM(b.startTime!));

    if (candidates.length > 0) {
      const first = candidates[0];
      return {
        dayLabel: offset === 0 ? 'Today' : DAY_NAMES_SHORT[day],
        startTimeFormatted: formatHHMM(first.startTime!),
        ruleName: first.name,
      };
    }
  }
  return null;
}

export function validateCoupon(
  rawCode: string,
  rules: DiscountRule[],
  order: Order,
  now: Date
): { ok: true; rule: DiscountRule } | { ok: false; error: string } {
  const code = rawCode.trim().toUpperCase();
  if (!code) {
    return { ok: false, error: "We don't recognise that code." };
  }

  const rule = rules.find(
    (r) => r.trigger === 'coupon' && r.couponCode?.toUpperCase() === code && r.active
  );
  if (!rule) {
    return { ok: false, error: "We don't recognise that code." };
  }

  const todayKey = dateKey(now);
  if (rule.expiresOn && todayKey > rule.expiresOn) {
    return {
      ok: false,
      error: `${code} expired on ${formatMonthDay(rule.expiresOn)}.`,
    };
  }

  if (rule.days.length > 0 && !rule.days.includes(now.getDay())) {
    return {
      ok: false,
      error: `${code} works on ${formatDaysFull(rule.days)} only.`,
    };
  }

  const existingCoupons = order.orderDiscounts.filter((d) => d.source === 'coupon');
  if (existingCoupons.some((d) => d.couponCode?.toUpperCase() === code)) {
    return { ok: false, error: `${code} is already on this check.` };
  }
  if (existingCoupons.length > 0) {
    return { ok: false, error: 'Only one coupon per check.' };
  }

  const afterLines = Math.max(
    0,
    order.subtotalCents - order.compCents - order.lineDiscountCents
  );
  if (rule.minSubtotalCents > 0 && afterLines < rule.minSubtotalCents) {
    return {
      ok: false,
      error: `This check needs ${formatCents(rule.minSubtotalCents)} before discounts to use ${code}.`,
    };
  }

  return { ok: true, rule };
}

export function needsManagerForOrderDiscount(
  kind: 'percent' | 'amount',
  value: number,
  ruleRequiresManager: boolean
): boolean {
  if (ruleRequiresManager) return true;
  return kind === 'percent' ? value > 20 : value > 2000;
}

export function needsManagerForItemDiscount(
  kind: 'percent' | 'amount',
  value: number
): boolean {
  return kind === 'percent' ? value > 20 : value > 1000;
}
