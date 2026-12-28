import {
  MenuItem,
  Order,
  OrderLine,
  RestaurantSettings,
  Station,
} from '../types';

export interface KdsTicket {
  id: string;
  orderId: string;
  orderNumber: string;
  orderType: 'dine_in' | 'takeaway';
  tableNumber: number | null;
  guestCount: number;
  operatorInitials: string;
  station: Station;
  sentAt: string;
  prepNote: string;
  lines: OrderLine[];
  active: boolean;
  latestBumpedAt: string | null;
}

export type KdsTicketState = 'on_time' | 'watch' | 'late';

export interface AllDayItem {
  key: string;
  name: string;
  station: Station;
  count: number;
}

function initialsOf(name: string): string {
  const parts = name.trim().split(/\s+/);
  if (parts.length === 0) return '??';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

export function buildTickets(
  orders: Order[],
  menuItems?: MenuItem[]
): { activeTickets: KdsTicket[]; recallTickets: KdsTicket[] } {
  const menuMap = menuItems ? new Map(menuItems.map((m) => [m.id, m])) : null;
  const activeTickets: KdsTicket[] = [];
  const recallTickets: KdsTicket[] = [];
  const nowMs = Date.now();

  const kdsStatuses = new Set(['sent', 'preparing', 'ready', 'served', 'closed']);

  for (const order of orders) {
    if (!kdsStatuses.has(order.serviceStatus)) continue;

    const groups = new Map<string, OrderLine[]>();
    for (const line of order.lines) {
      if (!line.sent || !line.sentAt) continue;
      const station = line.station || menuMap?.get(line.menuItemId)?.station || 'grill';
      const key = `${station}|${line.sentAt}`;
      const list = groups.get(key) || [];
      list.push(line);
      groups.set(key, list);
    }

    for (const [key, lines] of groups.entries()) {
      const [stationStr, sentAt] = key.split('|');
      const station = stationStr as Station;
      const nonVoided = lines.filter((l) => !l.voided);
      if (nonVoided.length === 0) continue;

      const isActive = nonVoided.some((l) => l.bumpedAt === null);
      let latestBumpedAt: string | null = null;
      for (const l of nonVoided) {
        if (l.bumpedAt && (!latestBumpedAt || l.bumpedAt > latestBumpedAt)) {
          latestBumpedAt = l.bumpedAt;
        }
      }

      const ticket: KdsTicket = {
        id: `${order.id}|${station}|${sentAt}`,
        orderId: order.id,
        orderNumber: order.orderNumber,
        orderType: order.type,
        tableNumber: order.tableNumber,
        guestCount: order.guestCount,
        operatorInitials: initialsOf(order.operatorName),
        station,
        sentAt,
        prepNote: order.prepNote,
        lines,
        active: isActive,
        latestBumpedAt,
      };

      if (isActive) {
        activeTickets.push(ticket);
      } else if (
        latestBumpedAt &&
        nowMs - new Date(latestBumpedAt).getTime() <= 30 * 60 * 1000
      ) {
        recallTickets.push(ticket);
      }
    }
  }

  activeTickets.sort((a, b) => a.sentAt.localeCompare(b.sentAt));
  recallTickets.sort((a, b) =>
    (b.latestBumpedAt || '').localeCompare(a.latestBumpedAt || '')
  );

  return {
    activeTickets,
    recallTickets: recallTickets.slice(0, 10),
  };
}

export function ticketState(
  ticket: Pick<KdsTicket, 'sentAt'>,
  now: Date,
  settings: Pick<RestaurantSettings, 'kdsWarnMinutes' | 'kdsLateMinutes'>
): KdsTicketState {
  const elapsedMin = (now.getTime() - new Date(ticket.sentAt).getTime()) / 60000;
  if (elapsedMin >= settings.kdsLateMinutes) return 'late';
  if (elapsedMin >= settings.kdsWarnMinutes) return 'watch';
  return 'on_time';
}

export function allDayCounts(
  tickets: KdsTicket[],
  modifierGroupsMap?: Map<string, { minRequired: number }>
): AllDayItem[] {
  const map = new Map<string, AllDayItem>();

  for (const ticket of tickets) {
    for (const line of ticket.lines) {
      if (line.voided || line.bumpedAt !== null) continue;
      const reqMods = line.selectedModifiers
        .filter((m) => !modifierGroupsMap || (modifierGroupsMap.get(m.groupId)?.minRequired ?? 0) > 0)
        .map((m) => m.optionName);
      const label = reqMods.length > 0 ? `${line.nameSnapshot} · ${reqMods.join(', ')}` : line.nameSnapshot;
      const key = `${line.menuItemId}|${ticket.station}|${reqMods.join('|')}`;
      const existing = map.get(key);
      if (existing) {
        existing.count += line.quantity;
      } else {
        map.set(key, {
          key,
          name: label,
          station: ticket.station,
          count: line.quantity,
        });
      }
    }
  }

  return Array.from(map.values()).sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
}
