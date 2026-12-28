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
  CAFE_TAGLINE,
  FIRM_NAME,
  FUNZUNO_HEADER_LOGO_DATA_URL,
  HOPS_BUNNY_BANNER_DATA_URL,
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

        {/* Receipt Content Body */}
        <div className="px-5 py-3.5 overflow-y-auto font-sans tabular-nums text-[12.5px] text-[#111111] bg-white flex flex-col gap-2.5 print-root">
          {/* Header: FunZuno Logo, Zuno Café & Firm Name */}
          <div className="text-center flex flex-col items-center gap-0.5 border-b border-dashed border-[#282824]/40 pb-2.5">
            <img
              src={FUNZUNO_HEADER_LOGO_DATA_URL}
              alt="FunZuno Logo"
              width={384}
              height={184}
              className="mx-auto w-[136px] max-w-full h-auto [image-rendering:pixelated]"
            />
            <div
              aria-hidden="true"
              className="text-[10px] tracking-[0.2em] text-[#282824] select-none leading-none"
            >
              ✦ ★ ─── ★ ✦
            </div>
            <h2 className="font-bold text-[17px] tracking-tight font-serif text-[#111111] leading-tight">
              {settings.name || 'Zuno Café'}
            </h2>
            <p className="text-[11.5px] font-medium text-[#282824] leading-tight">
              {settings.receiptHeader || CAFE_TAGLINE}
            </p>
            <p className="text-[11px] font-semibold text-[#111111] leading-tight">
              {FIRM_NAME}
            </p>
            {settings.address && (
              <p className="text-[11px] text-[#63635D] leading-tight">
                {settings.address}
              </p>
            )}
            {settings.phone && (
              <p className="text-[11px] text-[#63635D] leading-tight">
                {settings.phone}
              </p>
            )}
          </div>

          {/* Meta */}
          <div className="flex flex-col gap-0.5 text-[11.5px] leading-snug border-b border-dashed border-[#282824]/40 pb-2">
            <div className="flex justify-between">
              <span>Order:</span>
              <span className="font-bold">{order.orderNumber}</span>
            </div>
            <div className="flex justify-between">
              <span>Date:</span>
              <span>{formatDateTime(order.openedAt)}</span>
            </div>
            <div className="flex justify-between">
              <span>Service:</span>
              <span>
                {order.type === 'dine_in'
                  ? `Table ${order.tableNumber ?? 'N/A'} (${order.guestCount} guests)`
                  : 'Counter / Takeaway'}
              </span>
            </div>
            {order.operatorName && (
              <div className="flex justify-between">
                <span>Cashier:</span>
                <span>{order.operatorName}</span>
              </div>
            )}
            {order.customerName && (
              <div className="flex justify-between">
                <span>Customer:</span>
                <span>{order.customerName}</span>
              </div>
            )}
          </div>

          {/* Items */}
          <div className="flex flex-col gap-1.5 border-b border-dashed border-[#282824]/40 pb-2.5">
            <div className="flex justify-between text-[10.5px] font-bold uppercase tracking-wider text-[#63635D] pb-1 border-b border-[#DEDFD8]">
              <span>Item</span>
              <span>Amount (INR)</span>
            </div>
            {order.lines
              .filter((l) => !l.voided)
              .map((line) => (
                <div key={line.id} className="flex flex-col gap-0.5">
                  <div className="flex justify-between items-start gap-2">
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
                      className="flex justify-between text-[11px] text-[#63635D] pl-4"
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
                    <p className="text-[11px] text-[#63635D] italic pl-4">
                      &ldquo;{line.lineNote}&rdquo;
                    </p>
                  )}
                  {line.lineDiscountCents > 0 && (
                    <div className="flex justify-between text-[11px] text-[#AD3030] pl-4">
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
          <div className="border-b border-dashed border-[#282824]/40 pb-2">
            <OrderTotals order={order} settings={settings} variant="receipt" />
          </div>

          {/* Payments & Refunds */}
          <div className="flex flex-col gap-0.5 text-[11.5px] leading-snug border-b border-dashed border-[#282824]/40 pb-2">
            {order.payments.map((payment) => (
              <div key={payment.id} className="space-y-0.5">
                <div className="flex justify-between">
                  <span>Paid ({formatPaymentMethodLabel(payment.method)}):</span>
                  <span className="tabular-nums font-semibold">
                    {formatCents(payment.amountCents)}
                  </span>
                </div>
              </div>
            ))}

            {order.payments.some((p) => p.tenderedCents) && (
              <div className="flex justify-between text-[#63635D] text-[11px]">
                <span>Cash Tendered:</span>
                <span className="tabular-nums">
                  {formatCents(
                    order.payments.find((p) => p.tenderedCents)
                      ?.tenderedCents || 0
                  )}
                </span>
              </div>
            )}

            {order.payments.some((p) => (p.changeDueCents ?? 0) > 0) && (
              <div className="flex justify-between text-[#256044] font-semibold text-[11.5px]">
                <span>Change Returned:</span>
                <span className="tabular-nums">
                  {formatCents(
                    order.payments.find((p) => p.changeDueCents)
                      ?.changeDueCents || 0
                  )}
                </span>
              </div>
            )}

            {order.refunds.map((refund) => (
              <div
                key={refund.id}
                className="flex justify-between text-[#AD3030]"
              >
                <span>Refund ({formatPaymentMethodLabel(refund.method)}):</span>
                <span className="tabular-nums">
                  -{formatCents(refund.amountCents)}
                </span>
              </div>
            ))}

            {Math.max(0, order.totalDueCents - order.amountPaidCents) > 0 && (
              <div className="flex justify-between font-bold pt-1">
                <span>Remaining Balance:</span>
                <span className="tabular-nums">
                  {formatCents(
                    Math.max(0, order.totalDueCents - order.amountPaidCents)
                  )}
                </span>
              </div>
            )}
          </div>

          {/* Footer: Savings, Hops Bunny Thank You Mascot Banner & Footer Note */}
          <div className="text-center flex flex-col items-center gap-1 pt-0.5">
            {order.discountCents > 0 && (
              <p className="font-semibold text-[11.5px] text-[#111111]">
                You saved {formatCents(order.discountCents)}
              </p>
            )}
            <img
              src={HOPS_BUNNY_BANNER_DATA_URL}
              alt="Hops Bunny — Thank You for Visiting"
              width={540}
              height={146}
              className="mx-auto w-full max-w-[244px] h-auto [image-rendering:pixelated]"
            />
            {settings.receiptFooter && (
              <p className="text-[11.5px] font-medium text-[#282824]">
                {settings.receiptFooter}
              </p>
            )}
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
