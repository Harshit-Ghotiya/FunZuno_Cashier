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
  orderBusinessDateKey,
  percentDelta,
} from '../../lib/reports';
import { addDaysKey, dateKey, formatDateShort, formatHourLabel, formatMonthDay } from '../../lib/time';
import { formatCents } from '../../lib/totals';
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
}

type RangeKey = 'today' | 'yesterday' | 'last7' | 'last14' | 'custom';

const CATEGORY_COLORS: Record<string, string> = {
  starters: '#3D580B',
  mains: '#282824',
  sides: '#7A8F4E',
  drinks: '#825400',
  desserts: '#A4502F',
};

export function ReportsView({
  orders,
  orderHistory,
  shifts,
  menuItems,
  categories,
  settings,
  initialZOpen = false,
}: ReportsViewProps) {
  const today = dateKey(new Date());
  const yesterday = addDaysKey(today, -1);
  const minDate = addDaysKey(today, -14);

  const allOrders = useMemo(
    () => [...orderHistory, ...orders],
    [orderHistory, orders]
  );

  const todayClosedCount = useMemo(
    () =>
      orders.filter(
        (o) => o.serviceStatus === 'closed' && orderBusinessDateKey(o) === today
      ).length,
    [orders, today]
  );

  const [range, setRange] = useState<RangeKey>(() =>
    todayClosedCount >= 5 ? 'today' : 'yesterday'
  );
  const [customFrom, setCustomFrom] = useState(addDaysKey(today, -7));
  const [customTo, setCustomTo] = useState(yesterday);
  const [topMetric, setTopMetric] = useState<'qty' | 'rev'>('qty');
  const [zOpen, setZOpen] = useState(initialZOpen);

  const { fromKey, toKey, prevFromKey, prevToKey, prevLabel, dateError } =
    useMemo(() => {
      if (range === 'today') {
        const prev = addDaysKey(today, -7);
        return {
          fromKey: today,
          toKey: today,
          prevFromKey: prev,
          prevToKey: prev,
          prevLabel: `vs ${formatDateShort(prev)}`,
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
        const f = addDaysKey(today, -7);
        const t = yesterday;
        const pf = addDaysKey(today, -14);
        const pt = addDaysKey(today, -8);
        return {
          fromKey: f,
          toKey: t,
          prevFromKey: pf,
          prevToKey: pt,
          prevLabel: `vs ${formatMonthDay(pf)}–${formatMonthDay(pt)}`,
          dateError: '',
        };
      }
      if (range === 'last14') {
        const f = addDaysKey(today, -14);
        const t = yesterday;
        return {
          fromKey: f,
          toKey: t,
          prevFromKey: addDaysKey(today, -28),
          prevToKey: addDaysKey(today, -15),
          prevLabel: 'vs prior 14 days',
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

  const openOrdersToday = useMemo(
    () =>
      orders.filter(
        (o) =>
          o.serviceStatus !== 'closed' &&
          o.serviceStatus !== 'canceled' &&
          o.lines.some((l) => !l.voided)
      ),
    [orders]
  );

  const handleExportCSV = () => {
    const csv = generateReportCSV(allOrders, fromKey, toKey, menuItems, categories);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `counter_report_${fromKey}_${toKey}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const kpis = [
    {
      label: 'Net sales',
      value: formatCents(current.netCents),
      delta: percentDelta(current.netCents, previous.netCents),
      invertGood: false,
    },
    {
      label: 'Checks',
      value: String(current.checks),
      delta: percentDelta(current.checks, previous.checks),
      invertGood: false,
    },
    {
      label: 'Covers',
      value: String(current.covers),
      delta: percentDelta(current.covers, previous.covers),
      invertGood: false,
    },
    {
      label: 'Average check',
      value: formatCents(current.avgCheckCents),
      delta: percentDelta(current.avgCheckCents, previous.avgCheckCents),
      invertGood: false,
    },
    {
      label: 'Gross sales',
      value: formatCents(current.grossCents),
      delta: percentDelta(current.grossCents, previous.grossCents),
      invertGood: false,
    },
    {
      label: 'Discounts & comps',
      value: formatCents(current.discountsTotalCents),
      delta: percentDelta(current.discountsTotalCents, previous.discountsTotalCents),
      invertGood: true,
    },
    {
      label: 'Average per cover',
      value: formatCents(current.avgCoverCents),
      delta: percentDelta(current.avgCoverCents, previous.avgCoverCents),
      invertGood: false,
    },
    {
      label: 'Table turns',
      value: String(current.tableTurns),
      delta: percentDelta(current.tableTurns, previous.tableTurns),
      invertGood: false,
    },
  ];

  const busiestHour = useMemo(() => {
    let best = current.hourly[0];
    for (const h of current.hourly) {
      if (h.avgNetCents > best.avgNetCents) best = h;
    }
    const totalHourly = current.hourly.reduce((s, h) => s + h.avgNetCents, 0);
    const pct = totalHourly > 0 ? Math.round((best.avgNetCents * 100) / totalHourly) : 0;
    return { hour: best.hour, avgNetCents: best.avgNetCents, pct };
  }, [current.hourly]);

  const totalTenders = current.cardPaymentsCents + current.cashPaymentsCents;
  const cardPct = totalTenders > 0 ? Math.round((current.cardPaymentsCents * 100) / totalTenders) : 0;
  const cashPct = totalTenders > 0 ? 100 - cardPct : 0;

  const topSellers =
    topMetric === 'qty' ? current.topSellersByQty : current.topSellersByRev;

  const discountRows = [
    { label: 'Happy hour', count: closedOrdersInRange(allOrders, fromKey, toKey).filter((o) => o.happyHourCents > 0).length, amount: current.happyHourCents, isDanger: false },
    { label: 'Item discounts', count: closedOrdersInRange(allOrders, fromKey, toKey).filter((o) => o.lineDiscountCents - o.happyHourCents > 0).length, amount: current.itemDiscountCents, isDanger: false },
    { label: 'Comps', count: current.compReasons.reduce((s, r) => s + r.count, 0), amount: current.compCents, isDanger: true },
    { label: 'Staff discounts', count: closedOrdersInRange(allOrders, fromKey, toKey).filter((o) => o.orderDiscounts.some((d) => d.source === 'manual')).length, amount: current.staffDiscountCents, isDanger: false },
    { label: 'Coupons', count: closedOrdersInRange(allOrders, fromKey, toKey).filter((o) => o.orderDiscounts.some((d) => d.source === 'coupon')).length, amount: current.couponDiscountCents, isDanger: false },
    { label: 'Voids (after send)', count: current.voidsCount, amount: current.voidsCents, isDanger: true },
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
            Reports
          </h1>
          <p className="mt-1 text-[13px] text-[#63635D]">
            Sales, item mix and tenders from closed checks. Open checks are not counted until they close.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex flex-wrap rounded-lg border border-[#DEDFD8] bg-white p-0.5 gap-0.5">
            {(
              [
                { id: 'today', label: 'Today' },
                { id: 'yesterday', label: 'Yesterday' },
                { id: 'last7', label: 'Last 7 days' },
                { id: 'last14', label: 'Last 14 days' },
                { id: 'custom', label: 'Custom' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                aria-pressed={range === opt.id}
                onClick={() => setRange(opt.id)}
                className={`h-10 px-3 rounded-md text-[13px] font-semibold ${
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
            onClick={handleExportCSV}
            className="h-11 px-3.5 rounded-lg border border-[#DEDFD8] bg-white text-[13px] font-semibold text-[#282824] hover:bg-[#F7F6F3] flex items-center gap-1.5"
          >
            <Download className="w-4 h-4" />
            <span>Export CSV</span>
          </button>

          <button
            type="button"
            onClick={() => setZOpen(true)}
            className="h-11 px-4 rounded-lg bg-[#3D580B] text-white text-[13px] font-semibold hover:bg-[#314609] flex items-center gap-1.5"
          >
            <FileText className="w-4 h-4" />
            <span>Z-report</span>
          </button>
        </div>
      </div>

      {range === 'custom' && (
        <div className="mt-3 flex flex-wrap items-center gap-3">
          <label className="text-[13px] font-semibold text-[#282824] flex items-center gap-2">
            From
            <input
              type="date"
              min={minDate}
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
              min={minDate}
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
        {formatDateShort(fromKey)} – {formatDateShort(toKey)} · {current.checks} closed checks · compared {prevLabel}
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
              className="bg-white border border-[#DEDFD8] rounded-[10px] p-4"
            >
              <div className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[#63635D]">
                {k.label}
              </div>
              <div className="mt-1 font-sans font-bold text-[22px] lg:text-[26px] leading-tight text-[#282824] tabular-nums">
                {k.value}
              </div>
              <div className={`mt-1.5 flex items-center gap-1 text-[12px] font-semibold tabular-nums ${deltaColor}`}>
                <DeltaIcon className="w-3.5 h-3.5" />
                <span>
                  {k.delta.label} {prevLabel}
                </span>
              </div>
            </div>
          );
        })}
      </div>

      {/* Chart grid */}
      <div className="mt-4 grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
        {/* Sales by hour (8 cols) */}
        <ChartCard
          className="lg:col-span-8"
          title="Sales by hour"
          summary={
            current.checks > 0
              ? `Busiest hour: ${formatHourLabel(busiestHour.hour)}, ${formatCents(busiestHour.avgNetCents)}${current.daysCount > 1 ? ' a day' : ''} (${busiestHour.pct}% of sales).`
              : 'No sales recorded in this range.'
          }
          isEmpty={current.checks === 0}
          tableContent={
            <table className="w-full text-left border-collapse text-[13px]">
              <caption className="sr-only">Sales by hour</caption>
              <thead className="bg-[#F7F6F3] border-b border-[#DEDFD8] text-[12px] text-[#63635D]">
                <tr>
                  <th scope="col" className="py-2 px-3">Hour</th>
                  <th scope="col" className="py-2 px-3 text-right">Checks</th>
                  <th scope="col" className="py-2 px-3 text-right">
                    {current.daysCount > 1 ? 'Avg net / day' : 'Net sales'}
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#DEDFD8] tabular-nums">
                {current.hourly.map((h) => (
                  <tr key={h.hour}>
                    <td className="py-2 px-3 font-medium">{formatHourLabel(h.hour)}</td>
                    <td className="py-2 px-3 text-right">{h.checks}</td>
                    <td className="py-2 px-3 text-right font-semibold">{formatCents(h.avgNetCents)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          }
        >
          <BarChart
            height={240}
            title="Sales by hour"
            desc={
              current.daysCount > 1
                ? 'Average net sales per day by opening hour.'
                : 'Net sales by opening hour.'
            }
            data={current.hourly.map((h) => ({
              label: formatHourLabel(h.hour),
              valueCents: h.avgNetCents,
              tooltipTitle: formatHourLabel(h.hour),
              checks: h.checks,
            }))}
          />
        </ChartCard>

        {/* Tenders (4 cols) */}
        <ChartCard
          className="lg:col-span-4"
          title="Tenders"
          summary={`Card ${cardPct}%, Cash ${cashPct}% (${current.cardPaymentsCount + current.cashPaymentsCount} payments).`}
          isEmpty={current.checks === 0}
          footerContent={
            <div className="space-y-2 text-[13px] tabular-nums">
              <table className="w-full text-left border-collapse">
                <thead className="border-b border-[#DEDFD8] text-[12px] text-[#63635D]">
                  <tr>
                    <th className="py-1.5">Method</th>
                    <th className="py-1.5 text-right">Count</th>
                    <th className="py-1.5 text-right">Amount</th>
                    <th className="py-1.5 text-right">Share</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#DEDFD8]">
                  <tr>
                    <td className="py-1.5 font-medium flex items-center gap-1.5">
                      <span className="w-2.5 h-2.5 rounded-sm bg-[#282824]" />
                      Card (demo)
                    </td>
                    <td className="py-1.5 text-right">{current.cardPaymentsCount}</td>
                    <td className="py-1.5 text-right font-semibold">{formatCents(current.cardPaymentsCents)}</td>
                    <td className="py-1.5 text-right">{cardPct}%</td>
                  </tr>
                  <tr>
                    <td className="py-1.5 font-medium flex items-center gap-1.5">
                      <span className="w-2.5 h-2.5 rounded-sm bg-[#3D580B]" />
                      Cash
                    </td>
                    <td className="py-1.5 text-right">{current.cashPaymentsCount}</td>
                    <td className="py-1.5 text-right font-semibold">{formatCents(current.cashPaymentsCents)}</td>
                    <td className="py-1.5 text-right">{cashPct}%</td>
                  </tr>
                  {current.cardTipsCents > 0 && (
                    <tr>
                      <td className="py-1.5 font-medium text-[#63635D]">Tips (card)</td>
                      <td className="py-1.5 text-right">—</td>
                      <td className="py-1.5 text-right font-semibold">{formatCents(current.cardTipsCents)}</td>
                      <td className="py-1.5 text-right">—</td>
                    </tr>
                  )}
                </tbody>
              </table>
              <div className="text-[12px] text-[#63635D] pt-1">
                Refunds: {current.refundsCount} · −{formatCents(current.refundsCents)}
              </div>
            </div>
          }
          tableContent={
            <table className="w-full text-left border-collapse text-[13px] tabular-nums">
              <caption className="sr-only">Tenders summary</caption>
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
                  <td className="py-2 px-3 font-medium">Card (demo)</td>
                  <td className="py-2 px-3 text-right">{current.cardPaymentsCount}</td>
                  <td className="py-2 px-3 text-right font-semibold">{formatCents(current.cardPaymentsCents)}</td>
                  <td className="py-2 px-3 text-right">{cardPct}%</td>
                </tr>
                <tr>
                  <td className="py-2 px-3 font-medium">Cash</td>
                  <td className="py-2 px-3 text-right">{current.cashPaymentsCount}</td>
                  <td className="py-2 px-3 text-right font-semibold">{formatCents(current.cashPaymentsCents)}</td>
                  <td className="py-2 px-3 text-right">{cashPct}%</td>
                </tr>
              </tbody>
            </table>
          }
        >
          <StackedBar
            height={32}
            title="Tenders split"
            desc={`Card ${cardPct}% and Cash ${cashPct}%.`}
            segments={[
              { label: 'Card', value: current.cardPaymentsCents, percent: cardPct, color: '#282824' },
              { label: 'Cash', value: current.cashPaymentsCents, percent: cashPct, color: '#3D580B' },
            ]}
          />
        </ChartCard>

        {/* Top sellers (6 cols) */}
        <ChartCard
          className="lg:col-span-6"
          title="Top sellers"
          summary={
            topSellers[0]
              ? `${topSellers[0].name} leads with ${topSellers[0].quantity} sold (${formatCents(topSellers[0].netCents)}).`
              : 'No items sold.'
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
                  <th scope="col" className="py-2 px-3 text-right">Sold</th>
                  <th scope="col" className="py-2 px-3 text-right">Net revenue</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#DEDFD8]">
                {topSellers.map((it) => (
                  <tr key={it.menuItemId}>
                    <td className="py-2 px-3 font-medium">{it.name}</td>
                    <td className="py-2 px-3 text-right">{it.quantity}</td>
                    <td className="py-2 px-3 text-right font-semibold">{formatCents(it.netCents)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          }
        >
          <HBarChart
            title="Top sellers"
            desc="Top 10 menu items."
            rows={topSellers.map((it) => ({
              label: it.name,
              value: topMetric === 'qty' ? it.quantity : it.netCents,
              valueText: `${it.quantity} sold · ${formatCents(it.netCents)}`,
            }))}
          />
        </ChartCard>

        {/* Category mix (6 cols) */}
        <ChartCard
          className="lg:col-span-6"
          title="Category mix"
          summary="Net line revenue across the five menu categories."
          isEmpty={current.checks === 0}
          footerContent={
            <table className="w-full text-left border-collapse text-[13px] tabular-nums">
              <thead className="border-b border-[#DEDFD8] text-[12px] text-[#63635D]">
                <tr>
                  <th className="py-1.5">Category</th>
                  <th className="py-1.5 text-right">Items</th>
                  <th className="py-1.5 text-right">Net revenue</th>
                  <th className="py-1.5 text-right">Share</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#DEDFD8]">
                {current.categoryMix.map((c) => (
                  <tr key={c.categoryId}>
                    <td className="py-1.5 font-medium flex items-center gap-2">
                      <span
                        className="w-3 h-3 rounded-sm shrink-0"
                        style={{ backgroundColor: CATEGORY_COLORS[c.categoryId] || '#3D580B' }}
                      />
                      <span>{c.categoryName}</span>
                    </td>
                    <td className="py-1.5 text-right">{c.itemsSold}</td>
                    <td className="py-1.5 text-right font-semibold">{formatCents(c.netCents)}</td>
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
                  <th scope="col" className="py-2 px-3 text-right">Net revenue</th>
                  <th scope="col" className="py-2 px-3 text-right">Share</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#DEDFD8]">
                {current.categoryMix.map((c) => (
                  <tr key={c.categoryId}>
                    <td className="py-2 px-3 font-medium">{c.categoryName}</td>
                    <td className="py-2 px-3 text-right">{c.itemsSold}</td>
                    <td className="py-2 px-3 text-right font-semibold">{formatCents(c.netCents)}</td>
                    <td className="py-2 px-3 text-right">{c.sharePercent}%</td>
                  </tr>
                ))}
              </tbody>
            </table>
          }
        >
          <StackedBar
            height={40}
            title="Category mix"
            desc="Share of net sales by category."
            segments={current.categoryMix.map((c) => ({
              label: c.categoryName,
              value: c.netCents,
              percent: c.sharePercent,
              color: CATEGORY_COLORS[c.categoryId] || '#3D580B',
            }))}
          />
        </ChartCard>

        {/* Daily net (12 cols, >= 2 days) */}
        {current.daysCount >= 2 && (
          <ChartCard
            className="lg:col-span-12"
            title="Daily net sales"
            summary={`Across ${current.daysCount} days in this range.`}
            isEmpty={current.checks === 0}
            tableContent={
              <table className="w-full text-left border-collapse text-[13px] tabular-nums">
                <caption className="sr-only">Daily net sales</caption>
                <thead className="bg-[#F7F6F3] border-b border-[#DEDFD8] text-[12px] text-[#63635D]">
                  <tr>
                    <th scope="col" className="py-2 px-3">Date</th>
                    <th scope="col" className="py-2 px-3 text-right">Checks</th>
                    <th scope="col" className="py-2 px-3 text-right">Net sales</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#DEDFD8]">
                  {current.dailyNet.map((d) => (
                    <tr key={d.dateKey}>
                      <td className="py-2 px-3 font-medium">{d.dateLabel}</td>
                      <td className="py-2 px-3 text-right">{d.checks}</td>
                      <td className="py-2 px-3 text-right font-semibold">{formatCents(d.netCents)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            }
          >
            <LineChart
              height={220}
              title="Daily net sales"
              desc="Daily net sales trend."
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
              Discounts, comps & voids
            </h2>
            <p className="mt-0.5 text-[13px] text-[#63635D]">
              Reductions from gross sales and items voided after firing.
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
                      ? Math.min(100, Math.round((row.amount / Math.max(1, current.discountsTotalCents + current.voidsCents)) * 100))
                      : 0;
                  return (
                    <tr key={row.label}>
                      <td className="py-2.5 px-3 font-medium text-[#282824]">{row.label}</td>
                      <td className="py-2.5 px-3 text-right">{row.count}</td>
                      <td className={`py-2.5 px-3 text-right font-semibold ${row.isDanger ? 'text-[#AD3030]' : 'text-[#282824]'}`}>
                        {formatCents(row.amount)}
                      </td>
                      <td className="py-2.5 px-3 text-right text-[#63635D]">{pct}%</td>
                      <td className="py-2.5 px-3">
                        <div className="w-[120px] h-2 rounded bg-[#F7F6F3] overflow-hidden">
                          <div
                            className={`h-full rounded ${row.isDanger ? 'bg-[#AD3030]' : 'bg-[#3D580B]'}`}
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
                <p className="p-3 text-[13px] text-[#63635D]">No comps in this range.</p>
              ) : (
                <table className="w-full text-left border-collapse text-[13px] tabular-nums">
                  <tbody className="divide-y divide-[#DEDFD8]">
                    {current.compReasons.map((r) => (
                      <tr key={r.reason}>
                        <td className="py-2 px-3 font-medium">{r.reason}</td>
                        <td className="py-2 px-3 text-right text-[#63635D]">{r.count}</td>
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
                <p className="p-3 text-[13px] text-[#63635D]">No voids in this range.</p>
              ) : (
                <table className="w-full text-left border-collapse text-[13px] tabular-nums">
                  <tbody className="divide-y divide-[#DEDFD8]">
                    {current.voidReasons.map((r) => (
                      <tr key={r.reason}>
                        <td className="py-2 px-3 font-medium">{r.reason}</td>
                        <td className="py-2 px-3 text-right text-[#63635D]">{r.count}</td>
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
        initialDateKey={initialZOpen ? today : null}
        allOrders={allOrders}
        openOrders={openOrdersToday}
        shifts={shifts}
        menuItems={menuItems}
        categories={categories}
        settings={settings}
        onClose={() => setZOpen(false)}
      />
    </div>
  );
}
