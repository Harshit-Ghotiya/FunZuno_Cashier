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

  return (
    <div className="print-root bg-white p-5 font-sans tabular-nums text-[13px] text-[#282824] space-y-3">
      {/* 1. Header */}
      <div className="text-center space-y-0.5 pb-3 border-b border-dashed border-[#DEDFD8]">
        <div className="font-serif font-bold text-[18px] text-[#282824]">
          {settings.name}
        </div>
        <div className="text-[12px] text-[#63635D]">{settings.address}</div>
        <div className="text-[12px] text-[#63635D]">{settings.phone}</div>
        <div className="pt-2 font-bold text-[12px] tracking-[0.12em] uppercase text-[#282824]">
          Z-REPORT · END OF DAY
        </div>
        <div className="text-[12px] text-[#63635D]">Business date: {data.dateLabel}</div>
        {!compact && (
          <>
            <div className="text-[12px] text-[#63635D]">Printed: {nowStr}</div>
            <div className="text-[12px] text-[#63635D]">
              Register: Counter 01 · Report #{data.zNumber}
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
            <span className="text-[#63635D]">Discounts & comps</span>
            <span className={r.discountsTotalCents > 0 ? 'text-[#AD3030]' : 'text-[#282824]'}>
              {r.discountsTotalCents > 0 ? `−${formatCents(r.discountsTotalCents)}` : '$0.00'}
            </span>
          </div>
        ) : (
          <>
            {[
              { label: '− Happy hour', cents: r.happyHourCents },
              { label: '− Item discounts', cents: r.itemDiscountCents },
              { label: '− Comps', cents: r.compCents },
              { label: '− Staff discounts', cents: r.staffDiscountCents },
              { label: '− Coupons', cents: r.couponDiscountCents },
            ].map((row) => (
              <div key={row.label} className="flex justify-between">
                <span className="text-[#63635D]">{row.label}</span>
                <span className={row.cents > 0 ? 'text-[#AD3030]' : 'text-[#282824]'}>
                  {row.cents > 0 ? `−${formatCents(row.cents)}` : '$0.00'}
                </span>
              </div>
            ))}
          </>
        )}

        <div className="flex justify-between font-bold pt-1 border-t border-dashed border-[#DEDFD8]">
          <span>Net sales</span>
          <span>{formatCents(r.netCents)}</span>
        </div>

        {!compact && r.serviceChargeCents > 0 && (
          <div className="flex justify-between">
            <span className="text-[#63635D]">Service charge</span>
            <span>{formatCents(r.serviceChargeCents)}</span>
          </div>
        )}

        <div className="flex justify-between">
          <span className="text-[#63635D]">Tax ({settings.taxRatePercent}%)</span>
          <span>{formatCents(r.taxCents)}</span>
        </div>

        {!compact && (
          <div className="flex justify-between font-bold pt-1 border-t border-dashed border-[#DEDFD8]">
            <span>Total collected</span>
            <span>{formatCents(r.totalCollectedCents)}</span>
          </div>
        )}
      </div>

      {/* 3. Tenders */}
      <div className="space-y-1 pb-3 border-b border-dashed border-[#DEDFD8]">
        <div className="flex justify-between">
          <span className="text-[#63635D]">Card (demo): {r.cardPaymentsCount}</span>
          <span>{formatCents(r.cardPaymentsCents)}</span>
        </div>
        {r.cardTipsCents > 0 && (
          <div className="flex justify-between">
            <span className="text-[#63635D]">Card tips</span>
            <span>{formatCents(r.cardTipsCents)}</span>
          </div>
        )}
        <div className="flex justify-between">
          <span className="text-[#63635D]">Cash: {r.cashPaymentsCount}</span>
          <span>{formatCents(r.cashPaymentsCents)}</span>
        </div>
        {!compact && (
          <>
            <div className="flex justify-between">
              <span className="text-[#63635D]">Refunds: {r.refundsCount}</span>
              <span className={r.refundsCents > 0 ? 'text-[#AD3030]' : 'text-[#282824]'}>
                {r.refundsCents > 0 ? `−${formatCents(r.refundsCents)}` : '$0.00'}
              </span>
            </div>
            <div className="flex justify-between font-bold pt-1 border-t border-dashed border-[#DEDFD8]">
              <span>Net tenders</span>
              <span>{formatCents(r.netTendersCents)}</span>
            </div>
          </>
        )}
      </div>

      {/* 4. Checks */}
      <div className="space-y-1 pb-3 border-b border-dashed border-[#DEDFD8]">
        <div className="flex justify-between">
          <span className="text-[#63635D]">Checks</span>
          <span>{r.checks}</span>
        </div>
        <div className="flex justify-between">
          <span className="text-[#63635D]">Covers</span>
          <span>{r.covers}</span>
        </div>
        {!compact && (
          <>
            <div className="flex justify-between">
              <span className="text-[#63635D]">Average check</span>
              <span>{formatCents(r.avgCheckCents)}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-[#63635D]">Average per cover</span>
              <span>{formatCents(r.avgCoverCents)}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-[#63635D]">Dine-in / Takeaway</span>
              <span>
                {r.dineInChecks} / {r.takeawayChecks}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-[#63635D]">Table turns</span>
              <span>{r.tableTurns}</span>
            </div>
          </>
        )}
      </div>

      {/* 5, 6, 7 (full only) */}
      {!compact && (
        <>
          <div className="space-y-1 pb-3 border-b border-dashed border-[#DEDFD8]">
            <div className="text-[11px] font-bold uppercase tracking-[0.08em] text-[#63635D] mb-1">
              Categories
            </div>
            {r.categoryMix.map((c) => (
              <div key={c.categoryId} className="flex justify-between">
                <span className="text-[#63635D]">
                  {c.categoryName} ({c.itemsSold})
                </span>
                <span>{formatCents(c.netCents)}</span>
              </div>
            ))}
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
        <div>Totals include closed checks only.</div>
        <div>[ Simulated POS report ]</div>
      </div>
    </div>
  );
}
