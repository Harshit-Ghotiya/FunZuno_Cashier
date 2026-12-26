import { useEffect, useState } from 'react';
import { Order, RestaurantSettings } from '../types';
import { formatCents, formatDateTime } from '../storage';
import {
  formatPaymentMethodLabel,
  isDesktopPrinterAvailable,
  printOrderReceipt,
} from '../lib/printer';
import { Printer, X, CheckCircle2, AlertTriangle } from 'lucide-react';
import { OrderTotals } from './OrderTotals';

interface ReceiptModalProps {
  order: Order | null;
  settings: RestaurantSettings;
  isOpen: boolean;
  onClose: () => void;
}

export function ReceiptModal({ order, settings, isOpen, onClose }: ReceiptModalProps) {
  const [printing, setPrinting] = useState(false);
  const [printFeedback, setPrintFeedback] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    if (isOpen) {
      setPrinting(false);
      setPrintFeedback(null);
    }
  }, [isOpen, order?.id]);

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

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 overflow-y-auto">
      <div
        className="bg-[#FFFFFF] rounded-lg border border-[#DEDFD8] w-full max-w-[440px] flex flex-col max-h-[90vh] overflow-hidden"
        style={{ boxShadow: '0 8px 24px rgba(35,30,20,0.14)' }}
      >
        {/* Modal Header (Hidden on print) */}
        <div className="px-4 py-3 border-b border-[#DEDFD8] flex items-center justify-between no-print bg-[#F7F6F3]">
          <h3 className="font-semibold text-[16px] text-[#282824]">Receipt Preview</h3>
          <div className="flex items-center gap-2">
            <button
              onClick={handlePrint}
              disabled={printing}
              className="h-[36px] px-3 rounded-md bg-[#282824] text-white text-[13px] font-medium flex items-center gap-1.5 hover:bg-black transition-colors disabled:opacity-50"
            >
              <Printer className="w-4 h-4" />
              {printing
                ? 'Printing...'
                : isDesktopPrinterAvailable()
                ? 'Print (TVS 80mm)'
                : 'Print receipt'}
            </button>
            <button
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
        <div className="p-6 overflow-y-auto font-sans tabular-nums text-[13px] text-[#282824] flex flex-col gap-4 print-root">
          {/* Header */}
          <div className="text-center flex flex-col gap-1 border-b border-dashed border-[#DEDFD8] pb-4">
            <h2 className="font-bold text-[18px] tracking-tight font-serif">{settings.name}</h2>
            {settings.address && <p className="text-[12px] text-[#63635D]">{settings.address}</p>}
            {settings.phone && <p className="text-[12px] text-[#63635D]">{settings.phone}</p>}
          </div>

          {/* Meta */}
          <div className="flex flex-col gap-1 text-[12px] border-b border-dashed border-[#DEDFD8] pb-3">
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
                  : 'Takeaway'}
              </span>
            </div>
            {order.customerName && (
              <div className="flex justify-between">
                <span>Customer:</span>
                <span>{order.customerName}</span>
              </div>
            )}
          </div>

          {/* Items */}
          <div className="flex flex-col gap-2.5 border-b border-dashed border-[#DEDFD8] pb-4">
            {order.lines
              .filter((l) => !l.voided)
              .map((line) => (
                <div key={line.id} className="flex flex-col gap-0.5">
                  <div className="flex justify-between items-start">
                    <span className="font-semibold">
                      {line.quantity}x {line.nameSnapshot}
                    </span>
                    <span className="tabular-nums">{formatCents(line.lineTotalCents)}</span>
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
                    <p className="text-[11px] text-[#63635D] italic pl-4">"{line.lineNote}"</p>
                  )}
                  {line.lineDiscountCents > 0 && (
                    <div className="flex justify-between text-[11px] text-[#AD3030] pl-4">
                      <span>{line.lineDiscountLabel || 'Discount'}</span>
                      <span className="tabular-nums">−{formatCents(line.lineDiscountCents)}</span>
                    </div>
                  )}
                </div>
              ))}
          </div>

          {/* Financial Totals */}
          <div className="border-b border-dashed border-[#DEDFD8] pb-3">
            <OrderTotals order={order} settings={settings} variant="receipt" />
          </div>

          {/* Payments & Refunds */}
          <div className="flex flex-col gap-1 text-[12px] border-b border-dashed border-[#DEDFD8] pb-3">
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
                  {formatCents(order.payments.find((p) => p.tenderedCents)?.tenderedCents || 0)}
                </span>
              </div>
            )}

            {order.payments.some((p) => (p.changeDueCents ?? 0) > 0) && (
              <div className="flex justify-between text-[#63635D] text-[11px]">
                <span>Change Returned:</span>
                <span className="tabular-nums">
                  {formatCents(order.payments.find((p) => p.changeDueCents)?.changeDueCents || 0)}
                </span>
              </div>
            )}

            {order.refunds.map((refund) => (
              <div key={refund.id} className="flex justify-between text-[#AD3030]">
                <span>Refund ({formatPaymentMethodLabel(refund.method)}):</span>
                <span className="tabular-nums">-{formatCents(refund.amountCents)}</span>
              </div>
            ))}

            {Math.max(0, order.totalDueCents - order.amountPaidCents) > 0 && (
              <div className="flex justify-between font-bold pt-1">
                <span>Remaining Balance:</span>
                <span className="tabular-nums">
                  {formatCents(Math.max(0, order.totalDueCents - order.amountPaidCents))}
                </span>
              </div>
            )}
          </div>

          {/* Footer Note */}
          <div className="text-center text-[12px] text-[#63635D] py-2">
            {order.discountCents > 0 && (
              <p className="font-semibold text-[#282824] mb-1.5">
                You saved {formatCents(order.discountCents)}
              </p>
            )}
            <p>{settings.receiptFooter}</p>
          </div>
        </div>

        {/* Action Button (Hidden on print) */}
        <div className="p-3 border-t border-[#DEDFD8] bg-[#F7F6F3] flex justify-end no-print">
          <button
            onClick={onClose}
            className="h-[40px] px-5 rounded-md bg-[#282824] text-white text-[14px] font-medium hover:bg-black transition-colors"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
}
