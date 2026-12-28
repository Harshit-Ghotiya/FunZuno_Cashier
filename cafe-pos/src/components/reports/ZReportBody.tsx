import { RestaurantSettings } from '../../types';
import { ZReportData } from '../../lib/reports';
import { formatClock, formatMonthDay } from '../../lib/time';
import { formatCents } from '../../lib/totals';

interface ZReportBodyProps {
  data: ZReportData;
  settings: RestaurantSettings;
  compact?: boolean;
}

export function ZReportBody({ data, settings, compact = false }: ZReportBodyProps) {
  const r = data.report;
  const nowStr = `${formatMonthDay(new Date())}, ${formatClock(new Date())}`;
  const activeCategories = r.categoryMix.filter(
    (c) => c.itemsSold > 0 || c.netCents > 0
  );

  return (
    <div className="print-root bg-white p-5 font-sans tabular-nums text-[13px] text-[#282824] space-y-3">
      {/* 1. Header */}
      <div className="text-center space-y-0.5 pb-3 border-b border-dashed border-[#DEDFD8]">
        <div className="font-serif font-bold text-[18px] text-[#282824]">
          {settings.name || 'Zuno Star Cafe'}
        </div>
        {settings.address && (
          <div className="text-[12px] text-[#63635D]">{settings.address}</div>
        )}
        {settings.phone && (
          <div className="text-[12px] text-[#63635D]">{settings.phone}</div>
        )}
        <div className="pt-2 font-bold text-[12px] tracking-[0.12em] uppercase text-[#282824]">
          Z-REPORT · END OF DAY
        </div>
        <div className="text-[12px] text-[#63635D]">
          Business date: {data.dateLabel}
        </div>
        {!compact && (
          <>
            <div className="text-[12px] text-[#63635D]">Printed: {nowStr}</div>
            <div className="text-[12px] text-[#63635D]">
              Counter 01 · Report #{data.zNumber}
            </div>
          </>
        )}
      </div>

      {/* 2. Sales */}
      <div className="space-y-1 pb-3 border-b border-dashed border-[#DEDFD8]">
        <div className="flex justify-between">
          <span className="text-[#63635D]">Gross sales</span>
          <span>{formatCents(r.grossCents)}</span>
        </div>

        {compact ? (
          <div className="flex justify-between">
            <span className="text-[#63635D]">Discounts &amp; comps</span>
            <span
              className={
                r.discountsTotalCents > 0 ? 'text-[#AD3030]' : 'text-[#282824]'
              }
            >
              {r.discountsTotalCents > 0
                ? `−${formatCents(r.discountsTotalCents)}`
                : formatCents(0)}
            </span>
          </div>
        ) : (
          <>
            {[
              { label: '− Scheduled offers', cents: r.happyHourCents },
              { label: '− Item discounts', cents: r.itemDiscountCents },
              { label: '− Comps', cents: r.compCents },
              { label: '− Manual discounts', cents: r.staffDiscountCents },
              { label: '− Coupons', cents: r.couponDiscountCents },
            ].map((row) => (
              <div key={row.label} className="flex justify-between">
                <span className="text-[#63635D]">{row.label}</span>
                <span
                  className={row.cents > 0 ? 'text-[#AD3030]' : 'text-[#282824]'}
                >
                  {row.cents > 0 ? `−${formatCents(row.cents)}` : formatCents(0)}
                </span>
              </div>
            ))}
          </>
        )}

        <div className="flex justify-between font-bold pt-1 border-t border-dashed border-[#DEDFD8]">
          <span>Net sales</span>
          <span>{formatCents(r.netCents)}</span>
        </div>
      </div>

      {/* 3. Payment Methods (Cash vs UPI vs Card) */}
      <div className="space-y-1 pb-3 border-b border-dashed border-[#DEDFD8]">
        <div className="flex justify-between">
          <span className="text-[#63635D]">Cash ({r.cashPaymentsCount})</span>
          <span>{formatCents(r.cashPaymentsCents)}</span>
        </div>
        <div className="flex justify-between">
          <span className="text-[#63635D]">UPI ({r.upiPaymentsCount})</span>
          <span>{formatCents(r.upiPaymentsCents)}</span>
        </div>
        <div className="flex justify-between">
          <span className="text-[#63635D]">Card ({r.cardPaymentsCount})</span>
          <span>{formatCents(r.cardPaymentsCents)}</span>
        </div>
        {!compact && (
          <>
            <div className="flex justify-between">
              <span className="text-[#63635D]">Refunds ({r.refundsCount})</span>
              <span
                className={r.refundsCents > 0 ? 'text-[#AD3030]' : 'text-[#282824]'}
              >
                {r.refundsCents > 0
                  ? `−${formatCents(r.refundsCents)}`
                  : formatCents(0)}
              </span>
            </div>
            <div className="flex justify-between font-bold pt-1 border-t border-dashed border-[#DEDFD8]">
              <span>Net collected</span>
              <span>{formatCents(r.netTendersCents)}</span>
            </div>
          </>
        )}
      </div>

      {/* 4. Orders */}
      <div className="space-y-1 pb-3 border-b border-dashed border-[#DEDFD8]">
        <div className="flex justify-between">
          <span className="text-[#63635D]">Total orders</span>
          <span>{r.checks}</span>
        </div>
        <div className="flex justify-between">
          <span className="text-[#63635D]">Counter / Takeaway</span>
          <span>{r.takeawayChecks}</span>
        </div>
        <div className="flex justify-between">
          <span className="text-[#63635D]">Dine-in tables</span>
          <span>{r.dineInChecks}</span>
        </div>
        {!compact && (
          <div className="flex justify-between">
            <span className="text-[#63635D]">Average order</span>
            <span>{formatCents(r.avgCheckCents)}</span>
          </div>
        )}
      </div>

      {/* 5, 6, 7 (full only) */}
      {!compact && (
        <>
          <div className="space-y-1 pb-3 border-b border-dashed border-[#DEDFD8]">
            <div className="text-[11px] font-bold uppercase tracking-[0.08em] text-[#63635D] mb-1">
              Categories Sold
            </div>
            {activeCategories.length === 0 ? (
              <div className="text-[#63635D] text-[12px]">
                No items sold on this date.
              </div>
            ) : (
              activeCategories.map((c) => (
                <div key={c.categoryId} className="flex justify-between">
                  <span className="text-[#63635D]">
                    {c.categoryName} ({c.itemsSold})
                  </span>
                  <span>{formatCents(c.netCents)}</span>
                </div>
              ))
            )}
          </div>

          <div className="flex justify-between pb-3 border-b border-dashed border-[#DEDFD8]">
            <span className="text-[#63635D]">Voided items: {r.voidsCount}</span>
            <span>{formatCents(r.voidsCents)}</span>
          </div>

          {data.shift && (
            <div className="space-y-1 pb-3 border-b border-dashed border-[#DEDFD8]">
              <div className="text-[11px] font-bold uppercase tracking-[0.08em] text-[#63635D] mb-1">
                Cash drawer
              </div>
              <div className="flex justify-between">
                <span className="text-[#63635D]">Opening float</span>
                <span>{formatCents(data.shift.openingFloatCents)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#63635D]">+ Cash sales</span>
                <span>{formatCents(data.shift.cashSalesCents)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#63635D]">− Cash refunds</span>
                <span>−{formatCents(data.shift.cashRefundsCents)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#63635D]">+ Paid in</span>
                <span>{formatCents(data.shift.paidInCents)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#63635D]">− Paid out</span>
                <span>−{formatCents(data.shift.paidOutCents)}</span>
              </div>
              <div className="flex justify-between font-bold pt-1 border-t border-dashed border-[#DEDFD8]">
                <span>Expected in drawer</span>
                <span>{formatCents(data.shift.expectedCashCents)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#63635D]">Counted</span>
                <span>
                  {data.shift.countedCashCents !== null
                    ? formatCents(data.shift.countedCashCents)
                    : 'Not counted yet'}
                </span>
              </div>
              {data.shift.varianceCents !== null && (
                <div className="flex justify-between font-semibold">
                  <span className="text-[#63635D]">Variance</span>
                  <span
                    className={
                      data.shift.varianceCents < 0
                        ? 'text-[#AD3030]'
                        : data.shift.varianceCents > 0
                        ? 'text-[#256044]'
                        : 'text-[#282824]'
                    }
                  >
                    {data.shift.varianceCents > 0
                      ? `+${formatCents(data.shift.varianceCents)}`
                      : formatCents(data.shift.varianceCents)}
                  </span>
                </div>
              )}
            </div>
          )}
        </>
      )}

      {/* 8. Footer */}
      <div className="pt-1 text-center text-[11px] text-[#63635D] space-y-0.5">
        <div>Includes all paid and closed orders.</div>
        <div>Zuno Star Cafe POS · End of Day Report</div>
      </div>
    </div>
  );
}
