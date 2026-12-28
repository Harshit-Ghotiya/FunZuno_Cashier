export type ActiveNav =
  | 'register'
  | 'orders'
  | 'kitchen'
  | 'tables'
  | 'menu'
  | 'inventory'
  | 'discounts'
  | 'customers'
  | 'reports'
  | 'shifts'
  | 'settings';

export type NavTab = ActiveNav;

export type Route = { kind: 'app'; nav: ActiveNav; zReportToday?: boolean };

export type ServiceStatus =
  | 'draft'
  | 'sent'
  | 'preparing'
  | 'ready'
  | 'served'
  | 'closed'
  | 'canceled';

export type PaymentStatus =
  | 'unpaid'
  | 'partially_paid'
  | 'paid'
  | 'partially_refunded'
  | 'refunded';

export type TableStatus = 'available' | 'seated' | 'needs_cleaning';

export type TableArea = 'Dining room' | 'Patio';

export type Station = 'grill' | 'fry' | 'cold' | 'bar' | 'pastry';

export const DEFAULT_STATION_BY_CATEGORY: Record<string, Station> = {
  'cold-coffee': 'bar',
  mojito: 'bar',
  'chocolate-shake': 'bar',
  shake: 'bar',
  'ice-cream': 'pastry',
  'hot-chocolate-ice-cream': 'pastry',
  sundaes: 'pastry',
  burger: 'grill',
  pasta: 'grill',
  maggie: 'grill',
  fries: 'fry',
  wrap: 'grill',
  sandwich: 'grill',
  'kids-special': 'fry',
  'pizza-special': 'grill',
  starters: 'cold',
  mains: 'grill',
  sides: 'grill',
  drinks: 'bar',
  desserts: 'pastry',
};

export interface Operator {
  id: string;
  name: string;
  initials: string;
  active: boolean;
  role: 'manager' | 'server' | 'cashier';
  pin: string;
}

export interface RestaurantSettings {
  name: string;
  restaurantName?: string;
  address: string;
  phone: string;
  receiptHeader?: string;
  receiptFooter: string;
  receiptTaxId?: string;
  timezone: string;
  currency: string;
  taxRatePercent: number;
  serviceChargeEnabled: boolean;
  serviceChargePercent: number;
  receiptPrefix: string;
  nextReceiptNumber: number;
  kdsWarnMinutes: number;
  kdsLateMinutes: number;
  registerTileStyle: 'photo' | 'compact';
  defaultOrderType?: 'takeaway' | 'dine_in';
  compReasons: string[];
  printerName?: string;
  autoPrintOnPay?: boolean;
  autoPrintKotOnPay?: boolean;
}

export interface Category {
  id: string;
  name: string;
  sortOrder: number;
  visible: boolean;
}

export interface ModifierOption {
  id: string;
  name: string;
  priceDeltaCents: number;
}

export interface ModifierGroup {
  id: string;
  name: string;
  selectionType: 'single' | 'multiple';
  minRequired: number;
  maxAllowed: number;
  options: ModifierOption[];
}

export interface MenuItem {
  id: string;
  code: string;
  name: string;
  category: string;
  description: string;
  priceCents: number;
  taxCategory: 'standard' | 'exempt';
  station: Station;
  available: boolean;
  archived: boolean;
  ingredientsAllergens: string;
  modifierGroupIds: string[];
  image: string | null;
  imageAlt: string;
  trackStock: boolean;
  stockOnHand: number;
  parLevel: number;
  lowStockAt: number;
  autoEightySixed: boolean;
}

export interface RestaurantTable {
  id: string;
  number: number;
  area: TableArea;
  capacity: number;
  shape: 'round' | 'square' | 'booth';
  status: TableStatus;
  currentOrderId: string | null;
  currentGuestCount?: number | null;
  seatedAt?: string | null;
}

export interface OrderLineModifier {
  groupId: string;
  groupName: string;
  optionId: string;
  optionName: string;
  priceDeltaCents: number;
}

export interface OrderLine {
  id: string;
  menuItemId: string;
  nameSnapshot: string;
  basePriceCentsSnapshot: number;
  quantity: number;
  selectedModifiers: OrderLineModifier[];
  unitPriceCentsSnapshot: number;
  lineTotalCents: number;
  station: Station;
  addedAt: string;
  sent: boolean;
  sentAt: string | null;
  bumpedAt: string | null;
  voided: boolean;
  voidReason: string | null;
  voidedAt: string | null;
  lineNote: string;
  lineDiscountType: 'none' | 'happy_hour' | 'item' | 'comp';
  lineDiscountKind: 'percent' | 'amount' | null;
  lineDiscountValue: number;
  lineDiscountLabel: string | null;
  lineDiscountRuleId: string | null;
  lineDiscountCents: number;
  compReason: string | null;
  approvedBy: string | null;
}

export interface OrderDiscount {
  id: string;
  ruleId: string | null;
  name: string;
  kind: 'percent' | 'amount';
  value: number;
  source: 'manual' | 'coupon';
  couponCode: string | null;
  reason: string;
  approvedBy: string | null;
  appliedAt: string;
  amountCents: number;
  note: string | null;
}

export interface PaymentRecord {
  id: string;
  timestamp: string;
  shiftId: string | null;
  method: 'cash' | 'upi' | 'card' | 'card_demo';
  amountCents: number;
  tipCents?: number;
  tenderedCents?: number;
  changeDueCents?: number;
  operatorId: string;
  operatorName: string;
}

export interface RefundRecord {
  id: string;
  timestamp: string;
  shiftId: string | null;
  amountCents: number;
  method: 'cash' | 'upi' | 'card' | 'card_demo';
  reason: string;
  operatorId: string;
  operatorName: string;
}

export interface OrderEvent {
  timestamp: string;
  description: string;
  operatorName: string;
}

export interface Order {
  id: string;
  orderNumber: string;
  type: 'dine_in' | 'takeaway';
  tableNumber: number | null;
  guestCount: number;
  customerId: string | null;
  customerName: string | null;
  operatorId: string;
  operatorName: string;
  shiftId: string | null;
  serviceStatus: ServiceStatus;
  paymentStatus: PaymentStatus;
  openedAt: string;
  sentAt: string | null;
  closedAt: string | null;
  lines: OrderLine[];
  prepNote: string;
  internalNote: string;
  orderDiscounts: OrderDiscount[];
  subtotalCents: number;
  lineDiscountCents: number;
  compCents: number;
  happyHourCents: number;
  orderDiscountCents: number;
  discountCents: number;
  serviceChargeCents: number;
  taxCents: number;
  totalDueCents: number;
  amountPaidCents: number;
  refundedAmountCents: number;
  payments: PaymentRecord[];
  refunds: RefundRecord[];
  timeline: OrderEvent[];
  reservationId: string | null;
}

export interface CashMovement {
  id: string;
  timestamp: string;
  type: 'paid_in' | 'paid_out';
  amountCents: number;
  reason: string;
  operatorId: string;
  operatorName: string;
}

export interface Shift {
  id: string;
  operatorId: string;
  operatorName: string;
  openedByOperatorName?: string;
  openedAt: string;
  closedAt: string | null;
  openingFloatCents: number;
  status: 'open' | 'closed';
  cashSalesCents: number;
  cardSalesCents?: number;
  totalSalesCents?: number;
  totalTaxCents?: number;
  totalDiscountCents?: number;
  totalRefundsCents?: number;
  cashRefundsCents: number;
  paidInCents: number;
  paidOutCents: number;
  expectedCashCents: number;
  countedCashCents: number | null;
  closingCountedCashCents?: number | null;
  varianceCents: number | null;
  varianceNote: string | null;
  closingNotes?: string | null;
  movements: CashMovement[];
  cashMovements?: CashMovement[];
}

export interface Customer {
  id: string;
  name: string;
  phone: string;
  email: string;
  serviceNotes: string;
  orderCount: number;
  totalOrdersCount?: number;
  lastVisit: string | null;
  lastVisitAt?: string | null;
  netPaidCents: number;
  totalSpendCents?: number;
  createdAt?: string;
}

export type ReservationStatus = 'booked' | 'arrived' | 'seated' | 'no_show' | 'cancelled';

export interface Reservation {
  id: string;
  guestName: string;
  phone: string;
  partySize: number;
  date: string;
  time: string;
  durationMin: 60 | 90 | 120;
  tableId: string | null;
  status: ReservationStatus;
  notes: string;
  customerId: string | null;
  createdAt: string;
  arrivedAt: string | null;
  seatedAt: string | null;
  orderId: string | null;
}

export type WaitlistStatus = 'waiting' | 'notified' | 'seated' | 'left';

export interface WaitlistEntry {
  id: string;
  guestName: string;
  phone: string;
  partySize: number;
  addedAt: string;
  quotedMinutes: number;
  status: WaitlistStatus;
  notifiedAt: string | null;
  seatedAt: string | null;
  tableId: string | null;
  notes: string;
}

export type DiscountTrigger = 'manual' | 'scheduled' | 'coupon';

export interface DiscountRule {
  id: string;
  name: string;
  description: string;
  trigger: DiscountTrigger;
  scope: 'order' | 'category' | 'item';
  kind: 'percent' | 'amount';
  value: number;
  categoryIds: string[];
  itemIds: string[];
  days: number[];
  startTime: string | null;
  endTime: string | null;
  couponCode: string | null;
  minSubtotalCents: number;
  expiresOn: string | null;
  requiresManager: boolean;
  active: boolean;
  createdAt: string;
}

export type StockReason =
  | 'sale'
  | 'restock'
  | 'count'
  | 'waste'
  | 'opening'
  | 'auto_86'
  | 'back_in_stock';

export interface StockLogEntry {
  id: string;
  timestamp: string;
  menuItemId: string;
  itemName: string;
  change: number;
  balanceAfter: number;
  reason: StockReason;
  note: string;
  operatorName: string;
}

export interface StockChange {
  menuItemId: string;
  change?: number;
  setTo?: number;
  reason: StockReason;
  note: string;
}
