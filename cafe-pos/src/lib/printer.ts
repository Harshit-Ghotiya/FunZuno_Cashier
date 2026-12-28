import { Order, RestaurantSettings } from '../types';
import {
  CAFE_TAGLINE,
  FIRM_NAME,
  FUNZUNO_HEADER_LOGO_RASTER,
  HOPS_BUNNY_BANNER_RASTER,
} from './receiptAssets';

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

function formatSlipDateTime(isoString: string): string {
  try {
    const d = new Date(isoString);
    if (Number.isNaN(d.getTime())) return isoString;
    return d.toLocaleString('en-US', {
      month: 'short',
      day: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
    });
  } catch {
    return isoString;
  }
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

function formatReceiptPaiseAscii(paise: number): string {
  const abs = Math.abs(Math.round(paise));
  const rupees = Math.floor(abs / 100);
  const rem = abs % 100;
  const grouped = rupees.toLocaleString('en-IN');
  const sign = paise < 0 && abs > 0 ? '-' : '';
  return rem === 0
    ? `${sign}Rs. ${grouped}`
    : `${sign}Rs. ${grouped}.${String(rem).padStart(2, '0')}`;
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
    shopName: settings.name || 'Zuno Café',
    subtitle: settings.receiptHeader?.trim() || CAFE_TAGLINE,
    firmName: FIRM_NAME,
    address: settings.address || '',
    phone: settings.phone || '',
    footer: settings.receiptFooter || 'Thank you! Please visit again.',
    headerLogoRaster: FUNZUNO_HEADER_LOGO_RASTER,
    footerBannerRaster: HOPS_BUNNY_BANNER_RASTER,
    includeDefaultBranding: true,
    orderNumber: order.orderNumber,
    dateText: formatSlipDateTime(order.openedAt),
    serviceLabel,
    customerName: order.customerName || null,
    operatorName: order.operatorName || 'Counter',
    lines: activeLines.map((line) => ({
      qty: line.quantity,
      name: line.nameSnapshot,
      lineTotalPaise: line.lineTotalCents,
      modifiers: line.selectedModifiers.map((m) =>
        m.priceDeltaCents > 0
          ? `${m.optionName} (+${formatReceiptPaiseAscii(m.priceDeltaCents * line.quantity)})`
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
    // Cafe POS is strictly non-GST: never send tax/GST to thermal receipts
    taxPaise: 0,
    taxRatePercent: 0,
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

export async function printKitchenTicket(
  order: Order,
  settings: RestaurantSettings,
  overridePrinterName?: string
): Promise<PrintResult> {
  const invoke = getTauriInvoke();
  if (!invoke) {
    return {
      ok: false,
      printerName: 'Browser Mode',
      bytesWritten: 0,
      message: 'Silent KOT slip printing requires the installed Zuno Café POS desktop app.',
    };
  }

  const printerName = (overridePrinterName ?? settings.printerName ?? '').trim() || null;
  const activeLines = order.lines.filter((l) => !l.voided);
  const serviceLabel =
    order.type === 'dine_in'
      ? `TABLE ${order.tableNumber ?? 'N/A'}`
      : 'COUNTER / TAKEAWAY';

  const payload = {
    orderNumber: order.orderNumber,
    serviceLabel,
    dateText: formatSlipDateTime(order.sentAt || order.closedAt || order.openedAt),
    operatorName: order.operatorName || 'Counter',
    customerName: order.customerName || null,
    prepNote: order.prepNote?.trim() || null,
    lines: activeLines.map((line) => ({
      qty: line.quantity,
      name: line.nameSnapshot,
      modifiers: line.selectedModifiers.map((m) => m.optionName),
      note: line.lineNote?.trim() || null,
    })),
  };

  return invoke<PrintResult>('printer_print_kot', {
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
      message:
        'Silent ESC/POS test print requires the desktop Zuno Café POS app. In browser mode, print any receipt via Ctrl+P / kiosk printing.',
    };
  }

  const printerName = (overridePrinterName ?? settings.printerName ?? '').trim() || null;
  return invoke<PrintResult>('printer_test_print', {
    printerName,
    shopName: settings.name || 'Zuno Café',
  });
}
