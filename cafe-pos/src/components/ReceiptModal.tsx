import { useEffect, useState } from 'react';
import { Order, RestaurantSettings } from '../types';
import { formatCents, formatDateTime } from '../storage';
import {
  formatPaymentMethodLabel,
  isDesktopPrinterAvailable,
  printKitchenTicket,
  printOrderReceipt,
} from '../lib/printer';
import {
  CAFE_NAME,
  CAFE_RECEIPT_FOOTER,
  CAFE_TAGLINE,
  ZUNO_STAR_HEADER_LOGO_DATA_URL,
} from '../lib/receiptAssets';
import { AlertTriangle, CheckCircle2, ChefHat, Printer, X } from 'lucide-react';
import { OrderTotals } from './OrderTotals';

interface ReceiptModalProps {
  order: Order | null;
  settings: RestaurantSettings;
  isOpen: boolean;
  onClose: () => void;
}

export function ReceiptModal({
  order,
  settings,
  isOpen,
  onClose,
}: ReceiptModalProps) {
  const [printing, setPrinting] = useState(false);
  const [printingKot, setPrintingKot] = useState(false);
  const [printFeedback, setPrintFeedback] = useState<{
    ok: boolean;
    text: string;
  } | null>(null);

  useEffect(() => {
    if (isOpen) {
      setPrinting(false);
      setPrintingKot(false);
      setPrintFeedback(null);
    }
  }, [isOpen, order?.id]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      } else if (e.key === 'Enter') {
        const active = document.activeElement as HTMLElement | null;
        if (active && active.tagName === 'BUTTON') return;
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen || !order) return null;

  const shopName = (settings.name || CAFE_NAME).trim();
  const normalizedShopName = shopName
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
  const showCustomShopHeading =
    normalizedShopName !== '' &&
    normalizedShopName !== 'zuno star cafe' &&
    normalizedShopName !== 'zuno cafe';
  const addressPhoneLine = [
    settings.address?.trim() || '',
    settings.phone?.trim() ? `Ph: ${settings.phone.trim()}` : '',
  ]
    .filter(Boolean)
    .join(' · ');
  const tenderedAmount =
    order.payments.find((p) => (p.tenderedCents ?? 0) > 0)?.tenderedCents ?? 0;
  const changeAmount =
    order.payments.find((p) => (p.changeDueCents ?? 0) > 0)?.changeDueCents ?? 0;
  const receiptFooterText =
    settings.receiptFooter?.trim() || CAFE_RECEIPT_FOOTER;

  const handlePrint = async () => {
    setPrinting(true);
    setPrintFeedback(null);
    try {
      const res = await printOrderReceipt(order, settings);
      setPrintFeedback({ ok: res.ok, text: res.message });
    } catch (err) {
      setPrintFeedback({
        ok: false,
        text: err instanceof Error ? err.message : String(err),
      });
    } finally {
      setPrinting(false);
    }
  };

  const handlePrintKot = async () => {
    setPrintingKot(true);
    setPrintFeedback(null);
    try {
      const res = await printKitchenTicket(order, settings);
      setPrintFeedback({ ok: res.ok, text: res.message });
    } catch (err) {
      setPrintFeedback({
        ok: false,
        text: err instanceof Error ? err.message : String(err),
      });
    } finally {
      setPrintingKot(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 bg-black/50 overflow-y-auto">
      <div
        role="dialog"
        aria-modal="true"
        aria-label={`Receipt ${order.orderNumber}`}
        className="bg-[#FFFFFF] rounded-lg border border-[#DEDFD8] w-full max-w-[432px] flex flex-col max-h-[94vh] overflow-hidden"
        style={{ boxShadow: '0 8px 24px rgba(35,30,20,0.14)' }}
      >
        {/* Modal Header (Hidden on print) */}
        <div className="px-4 py-2.5 border-b border-[#DEDFD8] flex items-center justify-between gap-2 no-print bg-[#F7F6F3]">
          <h3 className="font-semibold text-[15px] text-[#282824] shrink-0">
            Receipt · {order.orderNumber}
          </h3>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => void handlePrint()}
              disabled={printing || printingKot}
              className="h-[36px] px-2.5 rounded-md bg-[#282824] text-white text-[12.5px] font-semibold flex items-center gap-1.5 hover:bg-black transition-colors disabled:opacity-50"
            >
              <Printer className="w-3.5 h-3.5" />
              {printing
                ? 'Printing...'
                : isDesktopPrinterAvailable()
                ? 'Print Receipt'
                : 'Print Receipt'}
            </button>
            <button
              type="button"
              onClick={() => void handlePrintKot()}
              disabled={printing || printingKot}
              className="h-[36px] px-2.5 rounded-md border border-[#DEDFD8] bg-white text-[#282824] text-[12.5px] font-semibold flex items-center gap-1.5 hover:bg-[#ecebe6] transition-colors disabled:opacity-50"
            >
              <ChefHat className="w-3.5 h-3.5 text-[#3D580B]" />
              {printingKot ? 'Sending...' : 'Print KOT'}
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-md text-[#63635D] hover:bg-[#DEDFD8]/50"
              aria-label="Close receipt"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {printFeedback && (
          <div
            className={`px-4 py-2 text-[12px] flex items-center gap-2 border-b border-[#DEDFD8] no-print ${
              printFeedback.ok
                ? 'bg-[#EAF5EE] text-[#256044]'
                : 'bg-[#FDECEC] text-[#AD3030]'
            }`}
          >
            {printFeedback.ok ? (
              <CheckCircle2 className="w-4 h-4 shrink-0" />
            ) : (
              <AlertTriangle className="w-4 h-4 shrink-0" />
            )}
            <span>{printFeedback.text}</span>
          </div>
        )}

        {/* Compact Receipt Content Body */}
        <div className="px-4 py-2.5 overflow-y-auto font-sans tabular-nums text-[12px] text-[#111111] bg-white flex flex-col gap-1.5 print-root">
          {/* Header: Compact Zuno Star Cafe 1-bit Logo & Tagline */}
          <div className="text-center flex flex-col items-center gap-0.5 border-b border-dashed border-[#282824]/40 pb-1.5">
            <img
              src={ZUNO_STAR_HEADER_LOGO_DATA_URL}
              alt="Zuno Star Cafe Logo"
              width={368}
              height={116}
              className="mx-auto w-[176px] max-w-full h-auto [image-rendering:pixelated]"
            />
            {showCustomShopHeading && (
              <h2 className="font-bold text-[15px] tracking-tight font-serif text-[#111111] leading-tight">
                {shopName}
              </h2>
            )}
            <p className="text-[11px] font-medium text-[#282824] leading-tight">
              {settings.receiptHeader?.trim() || CAFE_TAGLINE}
            </p>
            {addressPhoneLine && (
              <p className="text-[10.5px] text-[#63635D] leading-tight">
                {addressPhoneLine}
              </p>
            )}
          </div>

          {/* Compact 2-Line Order Meta */}
          <div className="flex flex-col gap-0.5 text-[11px] leading-snug border-b border-dashed border-[#282824]/40 pb-1.5">
            <div className="flex justify-between gap-2">
              <span>
                Order: <span className="font-bold">{order.orderNumber}</span>
              </span>
              <span className="shrink-0">{formatDateTime(order.openedAt)}</span>
            </div>
            <div className="flex justify-between gap-2">
              <span>
                {order.type === 'dine_in'
                  ? `Table ${order.tableNumber ?? 'N/A'} (${order.guestCount} guests)`
                  : 'Takeaway'}
              </span>
              {order.operatorName && (
                <span className="shrink-0">Cashier: {order.operatorName}</span>
              )}
            </div>
            {order.customerName && (
              <div className="flex justify-between gap-2">
                <span>Customer:</span>
                <span>{order.customerName}</span>
              </div>
            )}
          </div>

          {/* Items */}
          <div className="flex flex-col gap-1 border-b border-dashed border-[#282824]/40 pb-1.5">
            <div className="flex justify-between text-[10px] font-bold uppercase tracking-wider text-[#63635D]">
              <span>Item</span>
              <span>Amount</span>
            </div>
            {order.lines
              .filter((l) => !l.voided)
              .map((line) => (
                <div key={line.id} className="flex flex-col">
                  <div className="flex justify-between items-start gap-2 leading-snug">
                    <span className="font-semibold text-[#111111]">
                      {line.quantity}x {line.nameSnapshot}
                    </span>
                    <span className="tabular-nums font-medium shrink-0">
                      {formatCents(line.lineTotalCents)}
                    </span>
                  </div>
                  {line.selectedModifiers.map((mod, idx) => (
                    <div
                      key={idx}
                      className="flex justify-between text-[10.5px] text-[#63635D] pl-3 leading-tight"
                    >
                      <span>+ {mod.optionName}</span>
                      {mod.priceDeltaCents > 0 && (
                        <span className="tabular-nums">
                          +{formatCents(mod.priceDeltaCents * line.quantity)}
                        </span>
                      )}
                    </div>
                  ))}
                  {line.lineNote && (
                    <p className="text-[10.5px] text-[#63635D] italic pl-3 leading-tight">
                      &ldquo;{line.lineNote}&rdquo;
                    </p>
                  )}
                  {line.lineDiscountCents > 0 && (
                    <div className="flex justify-between text-[10.5px] text-[#AD3030] pl-3 leading-tight">
                      <span>{line.lineDiscountLabel || 'Discount'}</span>
                      <span className="tabular-nums">
                        −{formatCents(line.lineDiscountCents)}
                      </span>
                    </div>
                  )}
                </div>
              ))}
          </div>

          {/* Financial Totals */}
          <div className="border-b border-dashed border-[#282824]/40 pb-1.5">
            <OrderTotals order={order} settings={settings} variant="receipt" />
          </div>

          {/* Compact Payments & Refunds */}
          <div className="flex flex-col gap-0.5 text-[11px] leading-snug border-b border-dashed border-[#282824]/40 pb-1.5">
            {order.payments.map((payment) => (
              <div key={payment.id} className="flex justify-between">
                <span>Paid ({formatPaymentMethodLabel(payment.method)})</span>
                <span className="tabular-nums font-semibold">
                  {formatCents(payment.amountCents)}
                </span>
              </div>
            ))}

            {tenderedAmount > 0 && changeAmount > 0 ? (
              <div className="flex justify-between text-[11px]">
                <span className="text-[#63635D]">
                  Tendered: {formatCents(tenderedAmount)}
                </span>
                <span className="text-[#256044] font-semibold tabular-nums">
                  Change: {formatCents(changeAmount)}
                </span>
              </div>
            ) : (
              <>
                {tenderedAmount > 0 && (
                  <div className="flex justify-between text-[#63635D] text-[11px]">
                    <span>Cash Tendered</span>
                    <span className="tabular-nums">
                      {formatCents(tenderedAmount)}
                    </span>
                  </div>
                )}
                {changeAmount > 0 && (
                  <div className="flex justify-between text-[#256044] font-semibold text-[11px]">
                    <span>Change Returned</span>
                    <span className="tabular-nums">
                      {formatCents(changeAmount)}
                    </span>
                  </div>
                )}
              </>
            )}

            {order.refunds.map((refund) => (
              <div
                key={refund.id}
                className="flex justify-between text-[#AD3030]"
              >
                <span>Refund ({formatPaymentMethodLabel(refund.method)})</span>
                <span className="tabular-nums">
                  -{formatCents(refund.amountCents)}
                </span>
              </div>
            ))}

            {Math.max(0, order.totalDueCents - order.amountPaidCents) > 0 && (
              <div className="flex justify-between font-bold pt-0.5">
                <span>Balance Due</span>
                <span className="tabular-nums">
                  {formatCents(
                    Math.max(0, order.totalDueCents - order.amountPaidCents)
                  )}
                </span>
              </div>
            )}
          </div>

          {/* Compact 1-Line Footer */}
          <div className="text-center flex flex-col items-center gap-0.5 pt-0.5">
            {order.discountCents > 0 && (
              <p className="font-semibold text-[11px] text-[#111111]">
                You saved {formatCents(order.discountCents)}
              </p>
            )}
            <p className="text-[11px] font-medium text-[#282824]">
              {receiptFooterText}
            </p>
          </div>
        </div>

        {/* Action Footer (Hidden on print) */}
        <div className="px-4 py-2.5 border-t border-[#DEDFD8] bg-[#F7F6F3] flex items-center justify-between gap-2 no-print">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => void handlePrint()}
              disabled={printing || printingKot}
              className="h-[36px] px-3 rounded-md border border-[#DEDFD8] bg-white text-[#282824] text-[12.5px] font-semibold hover:bg-[#ecebe6] transition-colors flex items-center gap-1.5 disabled:opacity-50"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>Print Receipt</span>
            </button>
            <button
              type="button"
              onClick={() => void handlePrintKot()}
              disabled={printing || printingKot}
              className="h-[36px] px-3 rounded-md border border-[#DEDFD8] bg-white text-[#282824] text-[12.5px] font-semibold hover:bg-[#ecebe6] transition-colors flex items-center gap-1.5 disabled:opacity-50"
            >
              <ChefHat className="w-3.5 h-3.5 text-[#3D580B]" />
              <span>Print KOT</span>
            </button>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="h-[36px] px-5 rounded-md bg-[#3D580B] text-white text-[13px] font-semibold hover:bg-[#314609] transition-colors"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
}
