import { Order, RestaurantSettings } from '../types';
import { formatDateTime } from '../storage';

export interface PrinterInfo {
  name: string;
  isDefault: boolean;
  status: string;
  isReady: boolean;
  warning: string | null;
}

export interface PrintResult {
  ok: boolean;
  printerName: string;
  bytesWritten: number;
  message: string;
}

type TauriInvoke = <T = unknown>(cmd: string, args?: Record<string, unknown>) => Promise<T>;

function getTauriInvoke(): TauriInvoke | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as {
    __TAURI__?: { core?: { invoke?: TauriInvoke } };
    __TAURI_INTERNALS__?: { invoke?: TauriInvoke };
  };
  return w.__TAURI__?.core?.invoke ?? w.__TAURI_INTERNALS__?.invoke ?? null;
}

export function isDesktopPrinterAvailable(): boolean {
  return getTauriInvoke() !== null;
}

export function formatPaymentMethodLabel(method: string): string {
  switch (method) {
    case 'cash':
      return 'Cash';
    case 'upi':
      return 'UPI';
    case 'card':
    case 'card_demo':
      return 'Card';
    default:
      return method;
  }
}

export async function listPrinters(): Promise<PrinterInfo[]> {
  const invoke = getTauriInvoke();
  if (!invoke) return [];
  return invoke<PrinterInfo[]>('printer_list');
}

export async function printOrderReceipt(
  order: Order,
  settings: RestaurantSettings,
  overridePrinterName?: string
): Promise<PrintResult> {
  const invoke = getTauriInvoke();
  if (!invoke) {
    window.print();
    return {
      ok: true,
      printerName: 'Browser Print',
      bytesWritten: 0,
      message: 'Opened browser print dialog',
    };
  }

  const printerName = (overridePrinterName ?? settings.printerName ?? '').trim() || null;

  const activeLines = order.lines.filter((l) => !l.voided);
  const serviceLabel =
    order.type === 'dine_in'
      ? `Table ${order.tableNumber ?? 'N/A'} (${order.guestCount} guests)`
      : 'Takeaway';

  const tenderedPayment = order.payments.find((p) => (p.tenderedCents ?? 0) > 0);
  const changePayment = order.payments.find((p) => (p.changeDueCents ?? 0) > 0);

  const payload = {
    shopName: settings.name || 'Cafe POS',
    address: settings.address || '',
    phone: settings.phone || '',
    footer: settings.receiptFooter || 'Thank you! Please visit again.',
    orderNumber: order.orderNumber,
    dateText: formatDateTime(order.openedAt),
    serviceLabel,
    customerName: order.customerName || null,
    operatorName: order.operatorName || 'Counter',
    lines: activeLines.map((line) => ({
      qty: line.quantity,
      name: line.nameSnapshot,
      lineTotalPaise: line.lineTotalCents,
      modifiers: line.selectedModifiers.map((m) =>
        m.priceDeltaCents > 0
          ? `${m.optionName} (+Rs.${((m.priceDeltaCents * line.quantity) / 100).toFixed(2)})`
          : m.optionName
      ),
      note: line.lineNote || null,
      discountLabel: line.lineDiscountCents > 0 ? line.lineDiscountLabel || 'Discount' : null,
      discountPaise: line.lineDiscountCents,
    })),
    subtotalPaise: order.subtotalCents,
    discountPaise: order.discountCents,
    serviceChargePaise: order.serviceChargeCents,
    serviceChargePercent: settings.serviceChargePercent,
    taxPaise: order.taxCents,
    taxRatePercent: settings.taxRatePercent,
    totalDuePaise: order.totalDueCents,
    payments: order.payments.map((p) => ({
      methodLabel: formatPaymentMethodLabel(p.method),
      amountPaise: p.amountCents,
    })),
    cashTenderedPaise: tenderedPayment?.tenderedCents ?? null,
    changeDuePaise: changePayment?.changeDueCents ?? null,
    remainingBalancePaise: Math.max(0, order.totalDueCents - order.amountPaidCents),
  };

  return invoke<PrintResult>('printer_print_receipt', {
    printerName,
    payload,
  });
}

export async function testPrintReceipt(
  settings: RestaurantSettings,
  overridePrinterName?: string
): Promise<PrintResult> {
  const invoke = getTauriInvoke();
  if (!invoke) {
    return {
      ok: false,
      printerName: 'Browser Print',
      bytesWritten: 0,
      message: 'Silent ESC/POS test print requires the desktop Cafe POS app. In browser mode, print any receipt via Ctrl+P / kiosk printing.',
    };
  }

  const printerName = (overridePrinterName ?? settings.printerName ?? '').trim() || null;
  return invoke<PrintResult>('printer_test_print', {
    printerName,
    shopName: settings.name || 'CAFE POS',
  });
}
