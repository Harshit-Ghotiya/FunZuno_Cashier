import { MenuItem, Order, OrderLine } from '../types';

export type StockStatus = 'untracked' | 'ok' | 'low' | 'out';

export function stockStatus(item: Pick<MenuItem, 'trackStock' | 'stockOnHand' | 'lowStockAt'>): StockStatus {
  if (!item.trackStock) return 'untracked';
  if (item.stockOnHand <= 0) return 'out';
  if (item.stockOnHand <= item.lowStockAt) return 'low';
  return 'ok';
}

export function availableToAdd(item: MenuItem, currentOrder: Order | null): number {
  if (!item.trackStock) return Infinity;
  const onUnsent = currentOrder
    ? currentOrder.lines
        .filter((l) => !l.sent && !l.voided && l.menuItemId === item.id)
        .reduce((sum, l) => sum + l.quantity, 0)
    : 0;
  return Math.max(0, item.stockOnHand - onUnsent);
}

export function canSend(
  linesToSend: OrderLine[],
  menuItems: MenuItem[]
): { ok: true } | { ok: false; itemName: string; remaining: number } {
  const menuMap = new Map(menuItems.map((m) => [m.id, m]));
  const neededByItem = new Map<string, number>();

  for (const line of linesToSend) {
    if (line.voided || line.sent) continue;
    const prev = neededByItem.get(line.menuItemId) || 0;
    neededByItem.set(line.menuItemId, prev + line.quantity);
  }

  for (const [menuItemId, needed] of neededByItem.entries()) {
    const item = menuMap.get(menuItemId);
    if (!item || !item.trackStock) continue;
    if (needed > item.stockOnHand) {
      return { ok: false, itemName: item.name, remaining: item.stockOnHand };
    }
  }

  return { ok: true };
}
