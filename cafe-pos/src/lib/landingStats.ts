import { Category, MenuItem, Order, RestaurantSettings, Shift } from '../types';
import { buildZReport, computePeriodReport } from './reports';
import { addDaysKey, dateKey, formatHourLabel } from './time';

export interface LandingStats {
  last7NetCents: number;
  last7Covers: number;
  last7Checks: number;
  last7AvgCheckCents: number;
  busiestHourLabel: string;
  topSellerName: string;
  yesterdayZ: {
    dateKey: string;
    dateLabel: string;
    zNumber: number;
    grossCents: number;
    discountsCents: number;
    netCents: number;
    taxCents: number;
    checks: number;
    covers: number;
    cashCents: number;
    cardCents: number;
    cardTipsCents: number;
  };
  hourly7: Array<{ hour: number; avgNetCents: number; checks: number }>;
  photoItems: MenuItem[];
}

export function getLandingStats(
  orderHistory: Order[],
  orders: Order[],
  menuItems: MenuItem[],
  categories: Category[],
  shifts: Shift[],
  settings: RestaurantSettings,
  now: Date = new Date()
): LandingStats {
  const today = dateKey(now);
  const yesterday = addDaysKey(today, -1);
  const sevenDaysAgo = addDaysKey(today, -7);

  const allOrders = [...orderHistory, ...orders];
  const r7 = computePeriodReport(allOrders, sevenDaysAgo, yesterday, menuItems, categories, 12);

  let busiest = r7.hourly[0] || { hour: 19, avgNetCents: 0, checks: 0 };
  for (const b of r7.hourly) {
    if (b.avgNetCents > busiest.avgNetCents) {
      busiest = b;
    }
  }

  const z = buildZReport(yesterday, allOrders, shifts, menuItems, categories, settings);

  return {
    last7NetCents: r7.netCents,
    last7Covers: r7.covers,
    last7Checks: r7.checks,
    last7AvgCheckCents: r7.avgCheckCents,
    busiestHourLabel: formatHourLabel(busiest.hour),
    topSellerName: r7.topSellersByQty[0]?.name || 'Counter Smash Burger',
    yesterdayZ: {
      dateKey: z.dateKey,
      dateLabel: z.dateLabel,
      zNumber: z.zNumber,
      grossCents: z.report.grossCents,
      discountsCents: z.report.discountsTotalCents,
      netCents: z.report.netCents,
      taxCents: z.report.taxCents,
      checks: z.report.checks,
      covers: z.report.covers,
      cashCents: z.report.cashPaymentsCents,
      cardCents: z.report.cardPaymentsCents,
      cardTipsCents: z.report.cardTipsCents,
    },
    hourly7: [
      ...r7.hourly.map((h) => ({ hour: h.hour, avgNetCents: h.avgNetCents, checks: h.checks })),
      { hour: 23, avgNetCents: 0, checks: 0 },
    ],
    photoItems: menuItems.filter((m) => m.image !== null),
  };
}
