import { Order, RestaurantSettings } from '../types';
import { formatCents } from '../lib/totals';

interface OrderTotalsProps {
  order: Order;
  settings: Pick<RestaurantSettings, 'taxRatePercent' | 'serviceChargeEnabled' | 'serviceChargePercent'>;
  variant?: 'default' | 'receipt';
  showPaymentRows?: boolean;
}

export function OrderTotals({
  order,
  settings,
  variant = 'default',
  showPaymentRows = false,
}: OrderTotalsProps) {
  const isReceipt = variant === 'receipt';
  const rowCls = isReceipt
    ? 'flex items-center justify-between text-[12px] leading-snug tabular-nums'
    : 'flex items-center justify-between text-[13px] leading-snug tabular-nums';

  const itemDiscountOnlyCents = Math.max(0, order.lineDiscountCents - order.happyHourCents);
  const remainingBalance = Math.max(0, order.totalDueCents - order.amountPaidCents);
  const hasReceiptAdjustments =
    order.happyHourCents > 0 ||
    itemDiscountOnlyCents > 0 ||
    order.compCents > 0 ||
    order.orderDiscounts.length > 0 ||
    order.serviceChargeCents > 0;
  const showSubtotalRow = !isReceipt || hasReceiptAdjustments;

  return (
    <div className={isReceipt ? 'space-y-0.5' : 'space-y-1.5'}>
      {showSubtotalRow && (
        <div className={rowCls}>
          <span className="text-[#63635D]">Subtotal</span>
          <span className="font-medium text-[#282824]">{formatCents(order.subtotalCents)}</span>
        </div>
      )}

      {order.happyHourCents > 0 && (
        <div className={rowCls}>
          <span className="text-[#63635D]">Happy hour</span>
          <span className="font-medium text-[#AD3030]">−{formatCents(order.happyHourCents)}</span>
        </div>
      )}

      {itemDiscountOnlyCents > 0 && (
        <div className={rowCls}>
          <span className="text-[#63635D]">Item discounts</span>
          <span className="font-medium text-[#AD3030]">−{formatCents(itemDiscountOnlyCents)}</span>
        </div>
      )}

      {order.compCents > 0 && (
        <div className={rowCls}>
          <span className="text-[#63635D]">Comps</span>
          <span className="font-medium text-[#AD3030]">−{formatCents(order.compCents)}</span>
        </div>
      )}

      {order.orderDiscounts.map((od) => (
        <div key={od.id} className={rowCls}>
          <span className="text-[#63635D] truncate pr-2">
            {od.name}
            {od.source === 'coupon' && od.couponCode && od.couponCode !== od.name
              ? ` (${od.couponCode})`
              : ''}
            {od.note ? ` · ${od.note}` : ''}
          </span>
          <span className={`font-medium shrink-0 ${od.amountCents > 0 ? 'text-[#AD3030]' : 'text-[#825400]'}`}>
            {od.amountCents > 0 ? `−${formatCents(od.amountCents)}` : formatCents(0)}
          </span>
        </div>
      ))}

      {order.serviceChargeCents > 0 && (
        <div className={rowCls}>
          <span className="text-[#63635D]">
            Service charge ({settings.serviceChargePercent}%)
          </span>
          <span className="font-medium text-[#282824]">
            {formatCents(order.serviceChargeCents)}
          </span>
        </div>
      )}

      <div
        className={`flex items-center justify-between tabular-nums ${
          isReceipt
            ? `${showSubtotalRow ? 'pt-1 mt-0.5 border-t border-dashed border-[#282824]/40 ' : ''}text-[14px] font-bold text-[#111111]`
            : 'pt-2 mt-1.5 border-t border-[#DEDFD8] text-[16px] font-bold text-[#282824]'
        }`}
      >
        <span>{isReceipt ? 'TOTAL' : 'Total due'}</span>
        <span>{formatCents(order.totalDueCents)}</span>
      </div>

      {showPaymentRows && order.amountPaidCents > 0 && (
        <>
          <div className={rowCls}>
            <span className="text-[#63635D]">Amount paid</span>
            <span className="font-medium text-[#256044]">
              {formatCents(order.amountPaidCents)}
            </span>
          </div>
          {remainingBalance > 0 && (
            <div className={rowCls}>
              <span className="font-semibold text-[#282824]">Balance due</span>
              <span className="font-bold text-[#282824]">
                {formatCents(remainingBalance)}
              </span>
            </div>
          )}
        </>
      )}
    </div>
  );
}
