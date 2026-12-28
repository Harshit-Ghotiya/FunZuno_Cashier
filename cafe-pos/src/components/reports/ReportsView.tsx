import { useMemo, useState } from 'react';
import {
  Download,
  FileText,
  Minus,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';
import {
  Category,
  MenuItem,
  Order,
  RestaurantSettings,
  Shift,
} from '../../types';
import {
  closedOrdersInRange,
  computePeriodReport,
  generateReportCSV,
  percentDelta,
} from '../../lib/reports';
import {
  addDaysKey,
  dateKey,
  formatDateShort,
  formatHourLabel,
  formatMonthDay,
} from '../../lib/time';
import { formatCents } from '../../lib/totals';
import { exportCsvContent } from '../../storage';
import { BarChart } from './BarChart';
import { ChartCard } from './ChartCard';
import { HBarChart } from './HBarChart';
import { LineChart } from './LineChart';
import { StackedBar } from './StackedBar';
import { ZReportModal } from './ZReportModal';

interface ReportsViewProps {
  orders: Order[];
  orderHistory: Order[];
  shifts: Shift[];
  menuItems: MenuItem[];
  categories: Category[];
  settings: RestaurantSettings;
  initialZOpen?: boolean;
  onShowToast?: (
    msg: string,
    type?: 'info' | 'success' | 'warning' | 'error'
  ) => void;
}

type RangeKey = 'today' | 'yesterday' | 'last7' | 'last30' | 'custom';

const PALETTE = [
  '#3D580B',
  '#282824',
  '#1F6FEB',
  '#825400',
  '#A4502F',
  '#256044',
  '#7A8F4E',
  '#5C4D7D',
];

function colorForCategory(index: number): string {
  return PALETTE[index % PALETTE.length];
}

export function ReportsView({
  orders,
  orderHistory,
  shifts,
  menuItems,
  categories,
  settings,
  initialZOpen = false,
  onShowToast,
}: ReportsViewProps) {
  const today = dateKey(new Date());
  const yesterday = addDaysKey(today, -1);

  const allOrders = useMemo(() => {
    const byId = new Map<string, Order>();
    for (const o of orderHistory) {
      byId.set(o.id, o);
    }
    for (const o of orders) {
      byId.set(o.id, o);
    }
    return Array.from(byId.values());
  }, [orderHistory, orders]);

  // Always default to Today so opening Reports immediately displays live counter revenue
  const [range, setRange] = useState<RangeKey>('today');
  const [customFrom, setCustomFrom] = useState(addDaysKey(today, -6));
  const [customTo, setCustomTo] = useState(today);
  const [topMetric, setTopMetric] = useState<'qty' | 'rev'>('qty');
  const [zOpen, setZOpen] = useState(initialZOpen);
  const [exportingCsv, setExportingCsv] = useState(false);

  const { fromKey, toKey, prevFromKey, prevToKey, prevLabel, dateError } =
    useMemo(() => {
      if (range === 'today') {
        return {
          fromKey: today,
          toKey: today,
          prevFromKey: yesterday,
          prevToKey: yesterday,
          prevLabel: 'vs yesterday',
          dateError: '',
        };
      }
      if (range === 'yesterday') {
        const prev = addDaysKey(yesterday, -1);
        return {
          fromKey: yesterday,
          toKey: yesterday,
          prevFromKey: prev,
          prevToKey: prev,
          prevLabel: `vs ${formatDateShort(prev)}`,
          dateError: '',
        };
      }
      if (range === 'last7') {
        const f = addDaysKey(today, -6);
        const t = today;
        const pf = addDaysKey(today, -13);
        const pt = addDaysKey(today, -7);
        return {
          fromKey: f,
          toKey: t,
          prevFromKey: pf,
          prevToKey: pt,
          prevLabel: `vs ${formatMonthDay(pf)}–${formatMonthDay(pt)}`,
          dateError: '',
        };
      }
      if (range === 'last30') {
        const f = addDaysKey(today, -29);
        const t = today;
        return {
          fromKey: f,
          toKey: t,
          prevFromKey: addDaysKey(today, -59),
          prevToKey: addDaysKey(today, -30),
          prevLabel: 'vs prior 30 days',
          dateError: '',
        };
      }
      if (customFrom > customTo) {
        return {
          fromKey: customFrom,
          toKey: customFrom,
          prevFromKey: customFrom,
          prevToKey: customFrom,
          prevLabel: '',
          dateError: 'Start date must be on or before the end date.',
        };
      }
      return {
        fromKey: customFrom,
        toKey: customTo,
        prevFromKey: addDaysKey(customFrom, -7),
        prevToKey: addDaysKey(customTo, -7),
        prevLabel: 'vs prior week',
        dateError: '',
      };
    }, [range, today, yesterday, customFrom, customTo]);

  const current = useMemo(
    () => computePeriodReport(allOrders, fromKey, toKey, menuItems, categories),
    [allOrders, fromKey, toKey, menuItems, categories]
  );

  const previous = useMemo(
    () =>
      computePeriodReport(
        allOrders,
        prevFromKey,
        prevToKey,
        menuItems,
        categories
      ),
    [allOrders, prevFromKey, prevToKey, menuItems, categories]
  );

  const rangeOrders = useMemo(
    () => closedOrdersInRange(allOrders, fromKey, toKey),
    [allOrders, fromKey, toKey]
  );

  const unpaidOpenOrders = useMemo(
    () =>
      orders.filter(
        (o) =>
          o.serviceStatus !== 'closed' &&
          o.serviceStatus !== 'canceled' &&
          o.paymentStatus !== 'paid' &&
          o.paymentStatus !== 'partially_refunded' &&
          o.lines.some((l) => !l.voided)
      ),
    [orders]
  );

  const handleExportCSV = async () => {
    setExportingCsv(true);
    try {
      const csv = generateReportCSV(
        allOrders,
        fromKey,
        toKey,
        menuItems,
        categories
      );
      const msg = await exportCsvContent(
        `zuno_cafe_sales_${fromKey}_${toKey}.csv`,
        csv
      );
      onShowToast?.(msg, 'success');
    } catch (err) {
      onShowToast?.(
        err instanceof Error ? err.message : 'Failed to export sales CSV',
        'error'
      );
    } finally {
      setExportingCsv(false);
    }
  };

  const kpis = [
    {
      label: range === 'today' ? "Today's Sales" : 'Net Sales',
      value: formatCents(current.netCents),
      sub: `${current.checks} ${current.checks === 1 ? 'order' : 'orders'}`,
      delta: percentDelta(current.netCents, previous.netCents),
      invertGood: false,
      highlight: true,
    },
    {
      label: 'Orders',
      value: String(current.checks),
      sub: `${current.takeawayChecks} takeaway · ${current.dineInChecks} dine-in`,
      delta: percentDelta(current.checks, previous.checks),
      invertGood: false,
      highlight: false,
    },
    {
      label: 'Cash',
      value: formatCents(current.cashPaymentsCents),
      sub: `${current.cashPaymentsCount} ${current.cashPaymentsCount === 1 ? 'payment' : 'payments'}`,
      delta: percentDelta(current.cashPaymentsCents, previous.cashPaymentsCents),
      invertGood: false,
      highlight: false,
    },
    {
      label: 'UPI',
      value: formatCents(current.upiPaymentsCents),
      sub: `${current.upiPaymentsCount} ${current.upiPaymentsCount === 1 ? 'payment' : 'payments'}`,
      delta: percentDelta(current.upiPaymentsCents, previous.upiPaymentsCents),
      invertGood: false,
      highlight: false,
    },
    {
      label: 'Card',
      value: formatCents(current.cardPaymentsCents),
      sub: `${current.cardPaymentsCount} ${current.cardPaymentsCount === 1 ? 'payment' : 'payments'}`,
      delta: percentDelta(current.cardPaymentsCents, previous.cardPaymentsCents),
      invertGood: false,
      highlight: false,
    },
    {
      label: 'Average Order',
      value: formatCents(current.avgCheckCents),
      sub: 'Per paid order',
      delta: percentDelta(current.avgCheckCents, previous.avgCheckCents),
      invertGood: false,
      highlight: false,
    },
    {
      label: 'Gross Sales',
      value: formatCents(current.grossCents),
      sub: 'Before discounts',
      delta: percentDelta(current.grossCents, previous.grossCents),
      invertGood: false,
      highlight: false,
    },
    {
      label: 'Discounts & Comps',
      value: formatCents(current.discountsTotalCents),
      sub: current.refundsCount > 0 ? `Refunds: ${formatCents(current.refundsCents)}` : 'Offers & comps',
      delta: percentDelta(
        current.discountsTotalCents,
        previous.discountsTotalCents
      ),
      invertGood: true,
      highlight: false,
    },
  ];

  const busiestHour = useMemo(() => {
    let best = current.hourly[0] || { hour: 12, avgNetCents: 0, totalNetCents: 0, checks: 0 };
    for (const h of current.hourly) {
      if (h.avgNetCents > best.avgNetCents) best = h;
    }
    const totalHourly = current.hourly.reduce((s, h) => s + h.avgNetCents, 0);
    const pct =
      totalHourly > 0 ? Math.round((best.avgNetCents * 100) / totalHourly) : 0;
    return { hour: best.hour, avgNetCents: best.avgNetCents, pct };
  }, [current.hourly]);

  const totalPaymentsCount =
    current.cashPaymentsCount +
    current.upiPaymentsCount +
    current.cardPaymentsCount;
  const totalTenders =
    current.cashPaymentsCents +
    current.upiPaymentsCents +
    current.cardPaymentsCents;
  const cashPct =
    totalTenders > 0
      ? Math.round((current.cashPaymentsCents * 100) / totalTenders)
      : 0;
  const upiPct =
    totalTenders > 0
      ? Math.round((current.upiPaymentsCents * 100) / totalTenders)
      : 0;
  const cardPct =
    totalTenders > 0 ? Math.max(0, 100 - cashPct - upiPct) : 0;

  const topSellers =
    topMetric === 'qty' ? current.topSellersByQty : current.topSellersByRev;

  const visibleCategoryMix = useMemo(() => {
    const withSales = current.categoryMix.filter(
      (c) => c.itemsSold > 0 || c.netCents > 0
    );
    return withSales.length > 0 ? withSales : current.categoryMix.slice(0, 6);
  }, [current.categoryMix]);

  const discountRows = [
    {
      label: 'Scheduled offers',
      count: rangeOrders.filter((o) => o.happyHourCents > 0).length,
      amount: current.happyHourCents,
      isDanger: false,
    },
    {
      label: 'Item discounts',
      count: rangeOrders.filter((o) => o.lineDiscountCents - o.happyHourCents > 0).length,
      amount: current.itemDiscountCents,
      isDanger: false,
    },
    {
      label: 'Comps',
      count: current.compReasons.reduce((s, r) => s + r.count, 0),
      amount: current.compCents,
      isDanger: true,
    },
    {
      label: 'Manual discounts',
      count: rangeOrders.filter((o) =>
        o.orderDiscounts.some((d) => d.source === 'manual')
      ).length,
      amount: current.staffDiscountCents,
      isDanger: false,
    },
    {
      label: 'Coupons',
      count: rangeOrders.filter((o) =>
        o.orderDiscounts.some((d) => d.source === 'coupon')
      ).length,
      amount: current.couponDiscountCents,
      isDanger: false,
    },
    {
      label: 'Voided items (after send)',
      count: current.voidsCount,
      amount: current.voidsCents,
      isDanger: true,
    },
  ];

  return (
    <div className="flex-1 flex flex-col p-4 lg:p-6 max-w-[1440px] w-full mx-auto overflow-y-auto">
      {/* Header */}
      <div className="pb-4 border-b border-[#DEDFD8] flex flex-col xl:flex-row xl:items-center xl:justify-between gap-3">
        <div>
          <h1
            id="view-title"
            tabIndex={-1}
            className="font-serif font-semibold text-[24px] leading-tight text-[#282824] focus:outline-none"
          >
            Sales Reports
          </h1>
          <p className="mt-1 text-[13px] text-[#63635D]">
            Live Zuno Star Cafe sales, Cash vs UPI vs Card totals, order volume, and top-selling items.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex flex-wrap rounded-lg border border-[#DEDFD8] bg-white p-0.5 gap-0.5">
            {(
              [
                { id: 'today', label: 'Today' },
                { id: 'yesterday', label: 'Yesterday' },
                { id: 'last7', label: 'Last 7 days' },
                { id: 'last30', label: 'Last 30 days' },
                { id: 'custom', label: 'Custom' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                aria-pressed={range === opt.id}
                onClick={() => setRange(opt.id)}
                className={`h-10 px-3 rounded-md text-[13px] font-semibold transition-colors ${
                  range === opt.id
                    ? 'bg-[#282824] text-white'
                    : 'text-[#282824] hover:bg-[#F7F6F3]'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            disabled={exportingCsv}
            onClick={() => void handleExportCSV()}
            className="h-11 px-3.5 rounded-lg border border-[#DEDFD8] bg-white text-[13px] font-semibold text-[#282824] hover:bg-[#F7F6F3] flex items-center gap-1.5 disabled:opacity-50"
          >
            <Download className="w-4 h-4" />
            <span>{exportingCsv ? 'Saving...' : 'Export CSV'}</span>
          </button>

          <button
            type="button"
            onClick={() => setZOpen(true)}
            className="h-11 px-4 rounded-lg bg-[#3D580B] text-white text-[13px] font-semibold hover:bg-[#314609] flex items-center gap-1.5"
          >
            <FileText className="w-4 h-4" />
            <span>Z-Report</span>
          </button>
        </div>
      </div>

      {range === 'custom' && (
        <div className="mt-3 flex flex-wrap items-center gap-3">
          <label className="text-[13px] font-semibold text-[#282824] flex items-center gap-2">
            From
            <input
              type="date"
              max={today}
              value={customFrom}
              onChange={(e) => setCustomFrom(e.target.value)}
              className="h-11 px-3 rounded-[6px] border border-[#DEDFD8] bg-white text-[13px]"
            />
          </label>
          <label className="text-[13px] font-semibold text-[#282824] flex items-center gap-2">
            To
            <input
              type="date"
              max={today}
              value={customTo}
              onChange={(e) => setCustomTo(e.target.value)}
              className="h-11 px-3 rounded-[6px] border border-[#DEDFD8] bg-white text-[13px]"
            />
          </label>
          {dateError && <p className="text-[12px] text-[#AD3030]">{dateError}</p>}
        </div>
      )}

      <p className="mt-3 text-[13px] text-[#63635D]">
        {fromKey === toKey
          ? formatDateShort(fromKey)
          : `${formatDateShort(fromKey)} – ${formatDateShort(toKey)}`}{' '}
        · {current.checks} paid {current.checks === 1 ? 'order' : 'orders'} · Cash:{' '}
        <strong className="text-[#282824] tabular-nums">
          {formatCents(current.cashPaymentsCents)}
        </strong>{' '}
        · UPI:{' '}
        <strong className="text-[#282824] tabular-nums">
          {formatCents(current.upiPaymentsCents)}
        </strong>
        {current.cardPaymentsCents > 0 && (
          <>
            {' '}
            · Card:{' '}
            <strong className="text-[#282824] tabular-nums">
              {formatCents(current.cardPaymentsCents)}
            </strong>
          </>
        )}
      </p>

      {/* 8 KPI cards */}
      <div className="mt-4 grid grid-cols-2 md:grid-cols-4 gap-3">
        {kpis.map((k) => {
          const isGood = k.invertGood
            ? k.delta.direction === 'down'
            : k.delta.direction === 'up';
          const isBad = k.invertGood
            ? k.delta.direction === 'up'
            : k.delta.direction === 'down';
          const deltaColor = isGood
            ? 'text-[#256044]'
            : isBad
            ? 'text-[#AD3030]'
            : 'text-[#63635D]';
          const DeltaIcon =
            k.delta.direction === 'up'
              ? TrendingUp
              : k.delta.direction === 'down'
              ? TrendingDown
              : Minus;
          return (
            <div
              key={k.label}
              className={`rounded-[10px] p-4 border ${
                k.highlight
                  ? 'bg-[#EDF3E4] border-[#3D580B]/40'
                  : 'bg-white border-[#DEDFD8]'
              }`}
            >
              <div
                className={`text-[11px] font-semibold uppercase tracking-[0.08em] ${
                  k.highlight ? 'text-[#3D580B]' : 'text-[#63635D]'
                }`}
              >
                {k.label}
              </div>
              <div className="mt-1 font-sans font-bold text-[22px] lg:text-[26px] leading-tight text-[#282824] tabular-nums">
                {k.value}
              </div>
              <div className="mt-1 flex items-center justify-between gap-2 text-[12px]">
                <span className="text-[#63635D] truncate">{k.sub}</span>
                {k.delta.label !== '–' && (
                  <span
                    className={`inline-flex items-center gap-0.5 font-semibold tabular-nums shrink-0 ${deltaColor}`}
                  >
                    <DeltaIcon className="w-3.5 h-3.5" />
                    <span>{k.delta.label}</span>
                  </span>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* Chart grid */}
      <div className="mt-4 grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
        {/* Top sellers (6 cols) - surfaced right at the top so owners see top dishes immediately */}
        <ChartCard
          className="lg:col-span-6"
          title="Top-selling items"
          summary={
            topSellers[0]
              ? `${topSellers[0].name} leads with ${topSellers[0].quantity} sold (${formatCents(topSellers[0].netCents)}).`
              : 'No items sold in this period yet.'
          }
          isEmpty={current.checks === 0}
          headerExtra={
            <div className="inline-flex rounded-lg border border-[#DEDFD8] bg-white p-0.5">
              <button
                type="button"
                aria-pressed={topMetric === 'qty'}
                onClick={() => setTopMetric('qty')}
                className={`h-9 px-2.5 rounded-md text-[12px] font-semibold ${
                  topMetric === 'qty' ? 'bg-[#282824] text-white' : 'text-[#282824]'
                }`}
              >
                By quantity
              </button>
              <button
                type="button"
                aria-pressed={topMetric === 'rev'}
                onClick={() => setTopMetric('rev')}
                className={`h-9 px-2.5 rounded-md text-[12px] font-semibold ${
                  topMetric === 'rev' ? 'bg-[#282824] text-white' : 'text-[#282824]'
                }`}
              >
                By revenue
              </button>
            </div>
          }
          tableContent={
            <table className="w-full text-left border-collapse text-[13px] tabular-nums">
              <caption className="sr-only">Top selling items</caption>
              <thead className="bg-[#F7F6F3] border-b border-[#DEDFD8] text-[12px] text-[#63635D]">
                <tr>
                  <th scope="col" className="py-2 px-3">Item</th>
                  <th scope="col" className="py-2 px-3 text-right">Qty sold</th>
                  <th scope="col" className="py-2 px-3 text-right">Revenue</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#DEDFD8]">
                {topSellers.map((it) => (
                  <tr key={it.menuItemId}>
                    <td className="py-2 px-3 font-medium">{it.name}</td>
                    <td className="py-2 px-3 text-right">{it.quantity}</td>
                    <td className="py-2 px-3 text-right font-semibold">
                      {formatCents(it.netCents)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          }
        >
          <HBarChart
            title="Top-selling items"
            desc="Top 10 Zuno Star Cafe items."
            rows={topSellers.map((it) => ({
              label: it.name,
              value: topMetric === 'qty' ? it.quantity : it.netCents,
              valueText: `${it.quantity} sold · ${formatCents(it.netCents)}`,
            }))}
          />
        </ChartCard>

        {/* Cash vs UPI vs Card Breakdown (6 cols) */}
        <ChartCard
          className="lg:col-span-6"
          title="Payment methods (Cash vs UPI vs Card)"
          summary={`Cash ${cashPct}%, UPI ${upiPct}%, Card ${cardPct}% (${totalPaymentsCount} ${
            totalPaymentsCount === 1 ? 'payment' : 'payments'
          }).`}
          isEmpty={current.checks === 0}
          footerContent={
            <div className="space-y-2 text-[13px] tabular-nums">
              <table className="w-full text-left border-collapse">
                <thead className="border-b border-[#DEDFD8] text-[12px] text-[#63635D]">
                  <tr>
                    <th className="py-1.5">Method</th>
                    <th className="py-1.5 text-right">Payments</th>
                    <th className="py-1.5 text-right">Amount</th>
                    <th className="py-1.5 text-right">Share</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#DEDFD8]">
                  <tr>
                    <td className="py-1.5 font-medium flex items-center gap-1.5">
                      <span className="w-2.5 h-2.5 rounded-sm bg-[#3D580B]" />
                      Cash
                    </td>
                    <td className="py-1.5 text-right">{current.cashPaymentsCount}</td>
                    <td className="py-1.5 text-right font-semibold">
                      {formatCents(current.cashPaymentsCents)}
                    </td>
                    <td className="py-1.5 text-right">{cashPct}%</td>
                  </tr>
                  <tr>
                    <td className="py-1.5 font-medium flex items-center gap-1.5">
                      <span className="w-2.5 h-2.5 rounded-sm bg-[#1F6FEB]" />
                      UPI
                    </td>
                    <td className="py-1.5 text-right">{current.upiPaymentsCount}</td>
                    <td className="py-1.5 text-right font-semibold">
                      {formatCents(current.upiPaymentsCents)}
                    </td>
                    <td className="py-1.5 text-right">{upiPct}%</td>
                  </tr>
                  <tr>
                    <td className="py-1.5 font-medium flex items-center gap-1.5">
                      <span className="w-2.5 h-2.5 rounded-sm bg-[#282824]" />
                      Card
                    </td>
                    <td className="py-1.5 text-right">{current.cardPaymentsCount}</td>
                    <td className="py-1.5 text-right font-semibold">
                      {formatCents(current.cardPaymentsCents)}
                    </td>
                    <td className="py-1.5 text-right">{cardPct}%</td>
                  </tr>
                </tbody>
              </table>
              {current.refundsCount > 0 && (
                <div className="text-[12px] text-[#AD3030] pt-1 font-medium">
                  Refunds: {current.refundsCount} · −{formatCents(current.refundsCents)}
                </div>
              )}
            </div>
          }
          tableContent={
            <table className="w-full text-left border-collapse text-[13px] tabular-nums">
              <caption className="sr-only">Payment methods summary</caption>
              <thead className="bg-[#F7F6F3] border-b border-[#DEDFD8] text-[12px] text-[#63635D]">
                <tr>
                  <th scope="col" className="py-2 px-3">Method</th>
                  <th scope="col" className="py-2 px-3 text-right">Payments</th>
                  <th scope="col" className="py-2 px-3 text-right">Amount</th>
                  <th scope="col" className="py-2 px-3 text-right">Share</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#DEDFD8]">
                <tr>
                  <td className="py-2 px-3 font-medium">Cash</td>
                  <td className="py-2 px-3 text-right">{current.cashPaymentsCount}</td>
                  <td className="py-2 px-3 text-right font-semibold">
                    {formatCents(current.cashPaymentsCents)}
                  </td>
                  <td className="py-2 px-3 text-right">{cashPct}%</td>
                </tr>
                <tr>
                  <td className="py-2 px-3 font-medium">UPI</td>
                  <td className="py-2 px-3 text-right">{current.upiPaymentsCount}</td>
                  <td className="py-2 px-3 text-right font-semibold">
                    {formatCents(current.upiPaymentsCents)}
                  </td>
                  <td className="py-2 px-3 text-right">{upiPct}%</td>
                </tr>
                <tr>
                  <td className="py-2 px-3 font-medium">Card</td>
                  <td className="py-2 px-3 text-right">{current.cardPaymentsCount}</td>
                  <td className="py-2 px-3 text-right font-semibold">
                    {formatCents(current.cardPaymentsCents)}
                  </td>
                  <td className="py-2 px-3 text-right">{cardPct}%</td>
                </tr>
              </tbody>
            </table>
          }
        >
          <StackedBar
            height={36}
            title="Payment methods split"
            desc={`Cash ${cashPct}%, UPI ${upiPct}%, Card ${cardPct}%.`}
            segments={[
              {
                label: 'Cash',
                value: current.cashPaymentsCents,
                percent: cashPct,
                color: '#3D580B',
              },
              {
                label: 'UPI',
                value: current.upiPaymentsCents,
                percent: upiPct,
                color: '#1F6FEB',
              },
              {
                label: 'Card',
                value: current.cardPaymentsCents,
                percent: cardPct,
                color: '#282824',
              },
            ]}
          />
        </ChartCard>

        {/* Sales by hour (7 cols) */}
        <ChartCard
          className="lg:col-span-7"
          title="Sales by hour"
          summary={
            current.checks > 0
              ? `Peak hour: ${formatHourLabel(busiestHour.hour)}, ${formatCents(busiestHour.avgNetCents)}${current.daysCount > 1 ? ' / day' : ''} (${busiestHour.pct}% of sales).`
              : 'No sales recorded in this range.'
          }
          isEmpty={current.checks === 0}
          tableContent={
            <table className="w-full text-left border-collapse text-[13px]">
              <caption className="sr-only">Sales by hour</caption>
              <thead className="bg-[#F7F6F3] border-b border-[#DEDFD8] text-[12px] text-[#63635D]">
                <tr>
                  <th scope="col" className="py-2 px-3">Hour</th>
                  <th scope="col" className="py-2 px-3 text-right">Orders</th>
                  <th scope="col" className="py-2 px-3 text-right">
                    {current.daysCount > 1 ? 'Avg sales / day' : 'Sales'}
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#DEDFD8] tabular-nums">
                {current.hourly.map((h) => (
                  <tr key={h.hour}>
                    <td className="py-2 px-3 font-medium">{formatHourLabel(h.hour)}</td>
                    <td className="py-2 px-3 text-right">{h.checks}</td>
                    <td className="py-2 px-3 text-right font-semibold">
                      {formatCents(h.avgNetCents)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          }
        >
          <BarChart
            height={220}
            title="Sales by hour"
            desc={
              current.daysCount > 1
                ? 'Average sales per day by opening hour.'
                : 'Sales by opening hour.'
            }
            data={current.hourly.map((h) => ({
              label: formatHourLabel(h.hour),
              valueCents: h.avgNetCents,
              tooltipTitle: formatHourLabel(h.hour),
              checks: h.checks,
            }))}
          />
        </ChartCard>

        {/* Category mix (5 cols) */}
        <ChartCard
          className="lg:col-span-5"
          title="Category mix"
          summary="Sales breakdown across active Zuno Star Cafe menu categories."
          isEmpty={current.checks === 0}
          footerContent={
            <table className="w-full text-left border-collapse text-[13px] tabular-nums">
              <thead className="border-b border-[#DEDFD8] text-[12px] text-[#63635D]">
                <tr>
                  <th className="py-1.5">Category</th>
                  <th className="py-1.5 text-right">Items</th>
                  <th className="py-1.5 text-right">Sales</th>
                  <th className="py-1.5 text-right">Share</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#DEDFD8]">
                {visibleCategoryMix.map((c, idx) => (
                  <tr key={c.categoryId}>
                    <td className="py-1.5 font-medium flex items-center gap-2">
                      <span
                        className="w-3 h-3 rounded-sm shrink-0"
                        style={{ backgroundColor: colorForCategory(idx) }}
                      />
                      <span>{c.categoryName}</span>
                    </td>
                    <td className="py-1.5 text-right">{c.itemsSold}</td>
                    <td className="py-1.5 text-right font-semibold">
                      {formatCents(c.netCents)}
                    </td>
                    <td className="py-1.5 text-right">{c.sharePercent}%</td>
                  </tr>
                ))}
              </tbody>
            </table>
          }
          tableContent={
            <table className="w-full text-left border-collapse text-[13px] tabular-nums">
              <caption className="sr-only">Category mix</caption>
              <thead className="bg-[#F7F6F3] border-b border-[#DEDFD8] text-[12px] text-[#63635D]">
                <tr>
                  <th scope="col" className="py-2 px-3">Category</th>
                  <th scope="col" className="py-2 px-3 text-right">Items sold</th>
                  <th scope="col" className="py-2 px-3 text-right">Sales</th>
                  <th scope="col" className="py-2 px-3 text-right">Share</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#DEDFD8]">
                {visibleCategoryMix.map((c) => (
                  <tr key={c.categoryId}>
                    <td className="py-2 px-3 font-medium">{c.categoryName}</td>
                    <td className="py-2 px-3 text-right">{c.itemsSold}</td>
                    <td className="py-2 px-3 text-right font-semibold">
                      {formatCents(c.netCents)}
                    </td>
                    <td className="py-2 px-3 text-right">{c.sharePercent}%</td>
                  </tr>
                ))}
              </tbody>
            </table>
          }
        >
          <StackedBar
            height={36}
            title="Category mix"
            desc="Share of sales by menu category."
            segments={visibleCategoryMix.map((c, idx) => ({
              label: c.categoryName,
              value: c.netCents,
              percent: c.sharePercent,
              color: colorForCategory(idx),
            }))}
          />
        </ChartCard>

        {/* Daily net (12 cols, >= 2 days) */}
        {current.daysCount >= 2 && (
          <ChartCard
            className="lg:col-span-12"
            title="Daily sales trend"
            summary={`Across ${current.daysCount} days in this period.`}
            isEmpty={current.checks === 0}
            tableContent={
              <table className="w-full text-left border-collapse text-[13px] tabular-nums">
                <caption className="sr-only">Daily sales</caption>
                <thead className="bg-[#F7F6F3] border-b border-[#DEDFD8] text-[12px] text-[#63635D]">
                  <tr>
                    <th scope="col" className="py-2 px-3">Date</th>
                    <th scope="col" className="py-2 px-3 text-right">Orders</th>
                    <th scope="col" className="py-2 px-3 text-right">Net sales</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#DEDFD8]">
                  {current.dailyNet.map((d) => (
                    <tr key={d.dateKey}>
                      <td className="py-2 px-3 font-medium">{d.dateLabel}</td>
                      <td className="py-2 px-3 text-right">{d.checks}</td>
                      <td className="py-2 px-3 text-right font-semibold">
                        {formatCents(d.netCents)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            }
          >
            <LineChart
              height={220}
              title="Daily sales"
              desc="Daily sales trend."
              data={current.dailyNet.map((d) => ({
                label: formatMonthDay(d.dateKey),
                valueCents: d.netCents,
                checks: d.checks,
              }))}
            />
          </ChartCard>
        )}

        {/* Discounts, comps & voids (12 cols) */}
        <section className="lg:col-span-12 bg-white border border-[#DEDFD8] rounded-[12px] p-5 space-y-4">
          <div>
            <h2 className="font-sans font-semibold text-[17px] text-[#282824]">
              Discounts, comps &amp; voids
            </h2>
            <p className="mt-0.5 text-[13px] text-[#63635D]">
              Promotional discounts, manager comps, and items voided after sending to kitchen.
            </p>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-[13px] tabular-nums min-w-[540px]">
              <thead className="bg-[#F7F6F3] border-b border-[#DEDFD8] text-[12px] text-[#63635D]">
                <tr>
                  <th className="py-2.5 px-3">Type</th>
                  <th className="py-2.5 px-3 text-right">Count</th>
                  <th className="py-2.5 px-3 text-right">Amount</th>
                  <th className="py-2.5 px-3 text-right">% of gross</th>
                  <th className="py-2.5 px-3 w-[140px]">Share</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#DEDFD8]">
                {discountRows.map((row) => {
                  const pct =
                    current.grossCents > 0
                      ? ((row.amount * 100) / current.grossCents).toFixed(1)
                      : '0.0';
                  const barW =
                    current.grossCents > 0
                      ? Math.min(
                          100,
                          Math.round(
                            (row.amount /
                              Math.max(
                                1,
                                current.discountsTotalCents + current.voidsCents
                              )) *
                              100
                          )
                        )
                      : 0;
                  return (
                    <tr key={row.label}>
                      <td className="py-2.5 px-3 font-medium text-[#282824]">
                        {row.label}
                      </td>
                      <td className="py-2.5 px-3 text-right">{row.count}</td>
                      <td
                        className={`py-2.5 px-3 text-right font-semibold ${
                          row.isDanger ? 'text-[#AD3030]' : 'text-[#282824]'
                        }`}
                      >
                        {formatCents(row.amount)}
                      </td>
                      <td className="py-2.5 px-3 text-right text-[#63635D]">
                        {pct}%
                      </td>
                      <td className="py-2.5 px-3">
                        <div className="w-[120px] h-2 rounded bg-[#F7F6F3] overflow-hidden">
                          <div
                            className={`h-full rounded ${
                              row.isDanger ? 'bg-[#AD3030]' : 'bg-[#3D580B]'
                            }`}
                            style={{ width: `${barW}%` }}
                          />
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 pt-2">
            <div className="border border-[#DEDFD8] rounded-lg overflow-hidden">
              <div className="px-3 py-2 bg-[#F7F6F3] border-b border-[#DEDFD8] text-[12px] font-semibold text-[#63635D]">
                Comp reasons
              </div>
              {current.compReasons.length === 0 ? (
                <p className="p-3 text-[13px] text-[#63635D]">
                  No comps in this range.
                </p>
              ) : (
                <table className="w-full text-left border-collapse text-[13px] tabular-nums">
                  <tbody className="divide-y divide-[#DEDFD8]">
                    {current.compReasons.map((r) => (
                      <tr key={r.reason}>
                        <td className="py-2 px-3 font-medium">{r.reason}</td>
                        <td className="py-2 px-3 text-right text-[#63635D]">
                          {r.count}
                        </td>
                        <td className="py-2 px-3 text-right font-semibold text-[#AD3030]">
                          {formatCents(r.amountCents)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>

            <div className="border border-[#DEDFD8] rounded-lg overflow-hidden">
              <div className="px-3 py-2 bg-[#F7F6F3] border-b border-[#DEDFD8] text-[12px] font-semibold text-[#63635D]">
                Void reasons
              </div>
              {current.voidReasons.length === 0 ? (
                <p className="p-3 text-[13px] text-[#63635D]">
                  No voids in this range.
                </p>
              ) : (
                <table className="w-full text-left border-collapse text-[13px] tabular-nums">
                  <tbody className="divide-y divide-[#DEDFD8]">
                    {current.voidReasons.map((r) => (
                      <tr key={r.reason}>
                        <td className="py-2 px-3 font-medium">{r.reason}</td>
                        <td className="py-2 px-3 text-right text-[#63635D]">
                          {r.count}
                        </td>
                        <td className="py-2 px-3 text-right font-semibold text-[#AD3030]">
                          {formatCents(r.amountCents)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </div>
        </section>
      </div>

      <ZReportModal
        open={zOpen}
        initialDateKey={range === 'yesterday' ? yesterday : today}
        allOrders={allOrders}
        openOrders={unpaidOpenOrders}
        shifts={shifts}
        menuItems={menuItems}
        categories={categories}
        settings={settings}
        onClose={() => setZOpen(false)}
      />
    </div>
  );
}
