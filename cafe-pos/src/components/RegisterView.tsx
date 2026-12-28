import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  MenuItem,
  Category,
  ModifierGroup,
  RestaurantTable,
  Customer,
  Order,
  OrderLine,
  OrderDiscount,
  Operator,
  RestaurantSettings,
  Shift,
  PaymentRecord,
  DiscountRule,
} from '../types';
import { formatCents, recalculateOrderTotals } from '../storage';
import { useNow } from '../hooks/useNow';
import {
  activeScheduledRules,
  needsManagerForItemDiscount,
  scheduledRuleBadgeText,
  scheduledRuleForItem,
  scheduledRuleLabel,
} from '../lib/discounts';
import { availableToAdd, canSend, stockStatus } from '../lib/stock';
import { formatHHMM } from '../lib/time';
import { DishImage } from './DishImage';
import { Modal } from './Modal';
import { ManagerPinDialog } from './ManagerPinDialog';
import { OrderTotals } from './OrderTotals';
import { DiscountSheet } from './discounts/DiscountSheet';
import { ModifierDialog } from './ModifierDialog';
import { VoidDialog } from './VoidDialog';
import { PaymentDialog } from './PaymentDialog';
import {
  BadgePercent,
  Check,
  CheckCircle,
  LayoutGrid,
  MoreHorizontal,
  PauseCircle,
  Printer,
  Rows3,
  Search,
  Send,
  Timer,
  User,
  Users as GuestsIcon,
  X,
} from 'lucide-react';

interface RegisterViewProps {
  currentOrder: Order;
  lastCompletedOrder: Order | null;
  menuItems: MenuItem[];
  categories: Category[];
  modifierGroups: ModifierGroup[];
  tables: RestaurantTable[];
  customers: Customer[];
  operators: Operator[];
  activeOperator: Operator;
  settings: RestaurantSettings;
  currentShift: Shift | undefined;
  discountRules: DiscountRule[];
  onSaveSettings: (s: RestaurantSettings) => void;
  onUpdateOrder: (updated: Order) => void;
  onHoldOrder: (order: Order) => void;
  onSendOrder: (order: Order, newlySentLines: OrderLine[]) => boolean;
  onRecordPayment: (order: Order, payments: PaymentRecord[]) => Order;
  onCloseOrder: (order: Order) => void;
  onOpenReceipt: (order: Order) => void;
  onShowToast: (msg: string, type?: 'success' | 'warning' | 'error' | 'info') => void;
}

export function RegisterView({
  currentOrder,
  lastCompletedOrder,
  menuItems,
  categories,
  modifierGroups,
  tables,
  customers,
  operators,
  activeOperator,
  settings,
  currentShift,
  discountRules,
  onSaveSettings,
  onUpdateOrder,
  onHoldOrder,
  onSendOrder,
  onRecordPayment,
  onCloseOrder,
  onOpenReceipt,
  onShowToast,
}: RegisterViewProps) {
  const now = useNow(30000);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const [mobileView, setMobileView] = useState<'menu' | 'ticket'>('menu');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategoryId, setSelectedCategoryId] = useState<string>('all');
  const [hhBannerDismissed, setHhBannerDismissed] = useState(false);

  // Modals state
  const [selectedMenuItem, setSelectedMenuItem] = useState<MenuItem | null>(null);
  const [editingLine, setEditingLine] = useState<OrderLine | null>(null);
  const [voidingLine, setVoidingLine] = useState<OrderLine | null>(null);
  const [isPaymentOpen, setIsPaymentOpen] = useState(false);
  const [isCustomerPickerOpen, setIsCustomerPickerOpen] = useState(false);
  const [customerSearch, setCustomerSearch] = useState('');
  const [isDiscountSheetOpen, setIsDiscountSheetOpen] = useState(false);
  const [openLineMenuId, setOpenLineMenuId] = useState<string | null>(null);

  // Item Discount Modal state
  const [discountingLine, setDiscountingLine] = useState<OrderLine | null>(null);
  const [itemDiscKind, setItemDiscKind] = useState<'percent' | 'amount'>('percent');
  const [itemDiscVal, setItemDiscVal] = useState('10');
  const [itemDiscReason, setItemDiscReason] = useState('');
  const [itemDiscError, setItemDiscError] = useState('');

  // Comp Item Modal state
  const [compingLine, setCompingLine] = useState<OrderLine | null>(null);
  const [compReasonChoice, setCompReasonChoice] = useState(
    settings.compReasons[0] || 'Kitchen error'
  );
  const [compOtherText, setCompOtherText] = useState('');
  const [compError, setCompError] = useState('');

  // Manager PIN Dialog state
  const [pinRequest, setPinRequest] = useState<{
    summary: string;
    onApprove: (managerName: string) => void;
  } | null>(null);

  const menuItemsMap = useMemo(
    () => new Map(menuItems.map((m) => [m.id, m])),
    [menuItems]
  );
  const discountRulesMap = useMemo(
    () => new Map(discountRules.map((r) => [r.id, r])),
    [discountRules]
  );

  const liveScheduledRules = useMemo(
    () => activeScheduledRules(discountRules, now),
    [discountRules, now]
  );

  // O6: 86'd & Low stock items
  const eightySixedItems = useMemo(
    () => menuItems.filter((m) => !m.archived && !m.available),
    [menuItems]
  );
  const lowStockItems = useMemo(
    () => menuItems.filter((m) => !m.archived && stockStatus(m) === 'low'),
    [menuItems]
  );

  const filteredItems = useMemo(() => {
    return menuItems.filter((item) => {
      if (item.archived) return false;
      const matchesCat =
        selectedCategoryId === 'all' || item.category === selectedCategoryId;
      const q = searchQuery.toLowerCase().trim();
      const matchesSearch =
        !q ||
        item.name.toLowerCase().includes(q) ||
        item.code.toLowerCase().includes(q) ||
        item.description.toLowerCase().includes(q);
      return matchesCat && matchesSearch;
    });
  }, [menuItems, selectedCategoryId, searchQuery]);

  const activeLines = currentOrder.lines.filter((l) => !l.voided);
  const unsentLines = activeLines.filter((l) => !l.sent);
  const unsentCount = unsentLines.length;
  const remainingBalanceCents = Math.max(
    0,
    currentOrder.totalDueCents - currentOrder.amountPaidCents
  );

  // Counter keyboard shortcuts:
  // - `/` focuses dish search when not typing in an input
  // - `F9` or `Ctrl+Enter` / `Cmd+Enter` opens PaymentDialog when ticket has unpaid items
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const anyModalOpen =
        isPaymentOpen ||
        Boolean(selectedMenuItem) ||
        Boolean(voidingLine) ||
        isCustomerPickerOpen ||
        isDiscountSheetOpen ||
        Boolean(discountingLine) ||
        Boolean(compingLine) ||
        Boolean(pinRequest) ||
        Boolean(document.querySelector('dialog[open]'));

      if (anyModalOpen) return;

      if (
        e.key === 'F9' ||
        ((e.ctrlKey || e.metaKey) && e.key === 'Enter')
      ) {
        if (activeLines.length > 0 && remainingBalanceCents > 0) {
          e.preventDefault();
          setIsPaymentOpen(true);
        }
        return;
      }

      if (e.key === '/' && !e.ctrlKey && !e.metaKey && !e.altKey) {
        const target = e.target as HTMLElement | null;
        const tag = target?.tagName;
        const isTyping =
          tag === 'INPUT' ||
          tag === 'TEXTAREA' ||
          tag === 'SELECT' ||
          Boolean(target?.isContentEditable);
        if (!isTyping) {
          e.preventDefault();
          searchInputRef.current?.focus();
          searchInputRef.current?.select();
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    isPaymentOpen,
    selectedMenuItem,
    voidingLine,
    isCustomerPickerOpen,
    isDiscountSheetOpen,
    discountingLine,
    compingLine,
    pinRequest,
    activeLines.length,
    remainingBalanceCents,
  ]);

  const recalcAndUpdate = (draft: Order) => {
    const recalculated = recalculateOrderTotals(
      draft,
      settings,
      menuItemsMap,
      discountRulesMap
    );
    onUpdateOrder(recalculated);
  };

  const buildNewLine = (
    item: MenuItem,
    quantity: number,
    selectedModifiers: OrderLine['selectedModifiers'],
    unitPriceCents: number,
    lineNote: string
  ): OrderLine => {
    const hhRule = scheduledRuleForItem(discountRules, item, now);
    const nowIso = new Date().toISOString();
    return {
      id: `line-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      menuItemId: item.id,
      nameSnapshot: item.name,
      basePriceCentsSnapshot: item.priceCents,
      quantity,
      selectedModifiers,
      unitPriceCentsSnapshot: unitPriceCents,
      lineTotalCents: unitPriceCents * quantity,
      station: item.station,
      addedAt: nowIso,
      sent: false,
      sentAt: null,
      bumpedAt: null,
      voided: false,
      voidReason: null,
      voidedAt: null,
      lineNote,
      lineDiscountType: hhRule ? 'happy_hour' : 'none',
      lineDiscountKind: hhRule ? hhRule.kind : null,
      lineDiscountValue: hhRule ? hhRule.value : 0,
      lineDiscountLabel: hhRule ? scheduledRuleLabel(hhRule) : null,
      lineDiscountRuleId: hhRule ? hhRule.id : null,
      lineDiscountCents: 0,
      compReason: null,
      approvedBy: null,
    };
  };

  const handleItemTileClick = (item: MenuItem) => {
    if (!item.available || (item.trackStock && item.stockOnHand <= 0)) {
      onShowToast(`${item.name} is currently 86'd (Unavailable)`, 'warning');
      return;
    }

    const avail = availableToAdd(item, currentOrder);
    if (avail <= 0) {
      onShowToast(
        `Only ${item.stockOnHand} ${item.name} left, and they're already on this ticket.`,
        'warning'
      );
      return;
    }

    if (item.modifierGroupIds.length > 0) {
      setEditingLine(null);
      setSelectedMenuItem(item);
      return;
    }

    const existingIndex = currentOrder.lines.findIndex(
      (l) =>
        !l.sent &&
        !l.voided &&
        l.menuItemId === item.id &&
        l.selectedModifiers.length === 0 &&
        !l.lineNote
    );

    let nextLines: OrderLine[];
    if (existingIndex >= 0) {
      nextLines = currentOrder.lines.map((l, idx) =>
        idx === existingIndex
          ? {
              ...l,
              quantity: l.quantity + 1,
              lineTotalCents: l.unitPriceCentsSnapshot * (l.quantity + 1),
            }
          : l
      );
    } else {
      nextLines = [
        ...currentOrder.lines,
        buildNewLine(item, 1, [], item.priceCents, ''),
      ];
    }

    recalcAndUpdate({
      ...currentOrder,
      lines: nextLines,
    });
  };

  const handleConfirmModifierDialog = (
    quantity: number,
    selectedModifiers: OrderLine['selectedModifiers'],
    unitPriceCents: number,
    lineNote: string
  ) => {
    if (!selectedMenuItem) return;

    let nextLines: OrderLine[];
    if (editingLine) {
      nextLines = currentOrder.lines.map((l) =>
        l.id === editingLine.id
          ? {
              ...l,
              quantity,
              selectedModifiers,
              unitPriceCentsSnapshot: unitPriceCents,
              lineTotalCents: unitPriceCents * quantity,
              lineNote,
            }
          : l
      );
    } else {
      nextLines = [
        ...currentOrder.lines,
        buildNewLine(selectedMenuItem, quantity, selectedModifiers, unitPriceCents, lineNote),
      ];
    }

    recalcAndUpdate({
      ...currentOrder,
      lines: nextLines,
    });

    setSelectedMenuItem(null);
    setEditingLine(null);
  };

  const handleUpdateLineQuantity = (lineId: string, delta: number) => {
    const line = currentOrder.lines.find((l) => l.id === lineId);
    if (!line || line.sent) return;

    if (delta > 0) {
      const item = menuItemsMap.get(line.menuItemId);
      if (item && availableToAdd(item, currentOrder) <= 0) {
        onShowToast(
          `Only ${item.stockOnHand} ${item.name} left, and they're already on this ticket.`,
          'warning'
        );
        return;
      }
    }

    const nextQty = line.quantity + delta;
    const nextLines =
      nextQty <= 0
        ? currentOrder.lines.filter((l) => l.id !== lineId)
        : currentOrder.lines.map((l) =>
            l.id === lineId
              ? {
                  ...l,
                  quantity: nextQty,
                  lineTotalCents: l.unitPriceCentsSnapshot * nextQty,
                }
              : l
          );

    recalcAndUpdate({
      ...currentOrder,
      lines: nextLines,
    });
  };

  const handleVoidLineConfirm = (reason: string) => {
    if (!voidingLine) return;
    const nowIso = new Date().toISOString();
    const nextLines = currentOrder.lines.map((l) =>
      l.id === voidingLine.id
        ? { ...l, voided: true, voidReason: reason, voidedAt: nowIso }
        : l
    );

    recalcAndUpdate({
      ...currentOrder,
      lines: nextLines,
      timeline: [
        ...currentOrder.timeline,
        {
          timestamp: nowIso,
          description: `Voided ${voidingLine.quantity}x ${voidingLine.nameSnapshot} (${reason})`,
          operatorName: activeOperator.name,
        },
      ],
    });
    setVoidingLine(null);
    onShowToast(`Voided ${voidingLine.nameSnapshot}`, 'info');
  };

  const handleRemoveLineDiscount = (line: OrderLine) => {
    const doRemove = () => {
      const nextLines = currentOrder.lines.map((l) =>
        l.id === line.id
          ? {
              ...l,
              lineDiscountType: 'none' as const,
              lineDiscountKind: null,
              lineDiscountValue: 0,
              lineDiscountLabel: null,
              lineDiscountRuleId: null,
              lineDiscountCents: 0,
              compReason: null,
              approvedBy: null,
            }
          : l
      );
      recalcAndUpdate({ ...currentOrder, lines: nextLines });
    };

    if (line.lineDiscountType === 'comp' && activeOperator.role !== 'manager') {
      setPinRequest({
        summary: `Remove comp on ${line.nameSnapshot}`,
        onApprove: () => {
          setPinRequest(null);
          doRemove();
        },
      });
    } else {
      doRemove();
    }
  };

  const handleSaveItemDiscount = (e: React.FormEvent) => {
    e.preventDefault();
    if (!discountingLine) return;
    setItemDiscError('');
    const num = Number(itemDiscVal);
    if (!Number.isFinite(num) || num <= 0) {
      setItemDiscError('Enter a valid discount value.');
      return;
    }
    if (itemDiscKind === 'percent' && num > 100) {
      setItemDiscError('Percent cannot exceed 100%.');
      return;
    }
    if (!itemDiscReason.trim()) {
      setItemDiscError('Enter a reason.');
      return;
    }

    const valueInt = itemDiscKind === 'percent' ? Math.round(num) : Math.round(num * 100);
    const needsPin = needsManagerForItemDiscount(itemDiscKind, valueInt);
    const labelSuffix =
      itemDiscKind === 'percent' ? `${valueInt}%` : `${formatCents(valueInt)} off`;

    const apply = (approvedBy: string | null) => {
      const nextLines = currentOrder.lines.map((l) =>
        l.id === discountingLine.id
          ? {
              ...l,
              lineDiscountType: 'item' as const,
              lineDiscountKind: itemDiscKind,
              lineDiscountValue: valueInt,
              lineDiscountLabel: `${itemDiscReason.trim()} ${labelSuffix}`,
              lineDiscountRuleId: null,
              compReason: null,
              approvedBy,
            }
          : l
      );
      recalcAndUpdate({ ...currentOrder, lines: nextLines });
      setDiscountingLine(null);
    };

    if (needsPin && activeOperator.role !== 'manager') {
      setPinRequest({
        summary: `Discount ${discountingLine.nameSnapshot} · ${labelSuffix}`,
        onApprove: (mgr) => {
          setPinRequest(null);
          apply(mgr);
        },
      });
    } else {
      apply(needsPin ? activeOperator.name : null);
    }
  };

  const handleSaveComp = (e: React.FormEvent) => {
    e.preventDefault();
    if (!compingLine) return;
    const reason =
      compReasonChoice === 'Other' ? compOtherText.trim() : compReasonChoice;
    if (!reason) {
      setCompError('Enter a comp reason.');
      return;
    }
    setCompError('');

    const apply = (managerName: string) => {
      const nowIso = new Date().toISOString();
      const nextLines = currentOrder.lines.map((l) =>
        l.id === compingLine.id
          ? {
              ...l,
              lineDiscountType: 'comp' as const,
              lineDiscountKind: null,
              lineDiscountValue: 0,
              lineDiscountLabel: `Comp: ${reason}`,
              lineDiscountRuleId: null,
              compReason: reason,
              approvedBy: managerName,
            }
          : l
      );
      recalcAndUpdate({
        ...currentOrder,
        lines: nextLines,
        timeline: [
          ...currentOrder.timeline,
          {
            timestamp: nowIso,
            description: `Comped ${compingLine.quantity}x ${compingLine.nameSnapshot} (${reason}), approved by ${managerName}`,
            operatorName: activeOperator.name,
          },
        ],
      });
      setCompingLine(null);
      onShowToast(`Comped ${compingLine.nameSnapshot}: ${reason}.`, 'info');
    };

    if (activeOperator.role === 'manager') {
      apply(activeOperator.name);
    } else {
      setPinRequest({
        summary: `Comp ${compingLine.nameSnapshot} · −${formatCents(compingLine.lineTotalCents)}`,
        onApprove: (mgr) => {
          setPinRequest(null);
          apply(mgr);
        },
      });
    }
  };

  const handleSendToKitchen = () => {
    if (unsentCount === 0) {
      onShowToast('All items on this order have already been sent.', 'info');
      return;
    }
    const stockCheck = canSend(unsentLines, menuItems);
    if (stockCheck.ok === false) {
      onShowToast(
        `Not enough stock: ${stockCheck.itemName} has ${stockCheck.remaining} left.`,
        'error'
      );
      return;
    }

    const nowIso = new Date().toISOString();
    const newlySentLines = unsentLines;
    const nextLines = currentOrder.lines.map((l) =>
      !l.sent && !l.voided ? { ...l, sent: true, sentAt: nowIso } : l
    );

    const updatedOrder = recalculateOrderTotals(
      {
        ...currentOrder,
        lines: nextLines,
        sentAt: currentOrder.sentAt || nowIso,
        serviceStatus:
          currentOrder.serviceStatus === 'draft' ? 'sent' : currentOrder.serviceStatus,
        timeline: [
          ...currentOrder.timeline,
          {
            timestamp: nowIso,
            description: `Sent ${unsentCount} item(s) to kitchen`,
            operatorName: activeOperator.name,
          },
        ],
      },
      settings,
      menuItemsMap,
      discountRulesMap
    );

    const sentOk = onSendOrder(updatedOrder, newlySentLines);
    if (sentOk) {
      onShowToast(`Sent ${unsentCount} items to kitchen`, 'success');
    }
  };

  const handleRecordPayment = (newPayments: PaymentRecord[]): Order => {
    return onRecordPayment(currentOrder, newPayments);
  };

  const handleTypeChange = (type: 'dine_in' | 'takeaway') => {
    if (type === currentOrder.type) return;
    onUpdateOrder({
      ...currentOrder,
      type,
      tableNumber:
        type === 'takeaway'
          ? null
          : currentOrder.tableNumber ||
            tables.find((t) => t.status === 'available')?.number ||
            1,
      guestCount:
        type === 'takeaway' ? 1 : Math.max(1, currentOrder.guestCount || 2),
    });
  };

  const tileStyle = settings.registerTileStyle ?? 'photo';
  const filteredCustomers = useMemo(() => {
    const q = customerSearch.trim().toLowerCase();
    return customers.filter(
      (c) =>
        !q ||
        c.name.toLowerCase().includes(q) ||
        c.phone.toLowerCase().includes(q)
    );
  }, [customers, customerSearch]);

  return (
    <div className="flex-1 flex flex-col md:flex-row min-h-0 overflow-hidden bg-[#F7F6F3]">
      {/* Mobile View Switcher */}
      <div className="md:hidden flex border-b border-[#DEDFD8] bg-[#FFFFFF] p-1.5 gap-1.5 shrink-0">
        <button
          type="button"
          onClick={() => setMobileView('menu')}
          className={`flex-1 h-11 rounded-md text-[13px] font-semibold transition-colors ${
            mobileView === 'menu'
              ? 'bg-[#EDF3E4] text-[#3D580B] border border-[#3D580B]/30'
              : 'text-[#63635D] hover:bg-[#F7F6F3]'
          }`}
        >
          Menu
        </button>
        <button
          type="button"
          onClick={() => setMobileView('ticket')}
          className={`flex-1 h-11 rounded-md text-[13px] font-semibold transition-colors flex items-center justify-center gap-1.5 ${
            mobileView === 'ticket'
              ? 'bg-[#EDF3E4] text-[#3D580B] border border-[#3D580B]/30'
              : 'text-[#63635D] hover:bg-[#F7F6F3]'
          }`}
        >
          <span>Ticket ({activeLines.reduce((s, l) => s + l.quantity, 0)})</span>
          <span className="tabular-nums font-bold">
            · {formatCents(currentOrder.totalDueCents)}
          </span>
        </button>
      </div>

      {/* LEFT: MENU GRID */}
      <div
        className={`flex-1 flex-col min-w-0 p-3 sm:p-4 overflow-hidden ${
          mobileView === 'menu' ? 'flex' : 'hidden md:flex'
        }`}
      >
        {/* Happy Hour Banner */}
        {liveScheduledRules.length > 0 && !hhBannerDismissed && (
          <div className="mb-2.5 min-h-[40px] px-3 py-1.5 rounded-lg bg-[#EDF3E4] border border-[#3D580B]/30 flex items-center justify-between gap-2 text-[13px] font-semibold text-[#3D580B]">
            <div className="flex items-center gap-2 min-w-0">
              <Timer className="w-4 h-4 shrink-0" />
              <span className="truncate">
                Happy hour until {formatHHMM(liveScheduledRules[0].endTime!)}:{' '}
                {liveScheduledRules.map((r) => r.name).join(', ')}
              </span>
            </div>
            <button
              type="button"
              aria-label="Hide happy hour banner"
              onClick={() => setHhBannerDismissed(true)}
              className="w-11 h-11 -mr-2 rounded-lg flex items-center justify-center text-[#3D580B] hover:bg-white/60 shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* Search + Tile Style Toggle */}
        <div className="flex items-center gap-2 mb-3 shrink-0">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-[#63635D] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              ref={searchInputRef}
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search item name or code (e.g. CC01, Cold Coffee)..."
              className="w-full h-[44px] pl-10 pr-12 rounded-lg border border-[#DEDFD8] bg-[#FFFFFF] text-[14px] text-[#282824] placeholder:text-[#63635D] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3D580B]"
            />
            {searchQuery ? (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="w-11 h-11 absolute right-0 top-0 text-[#63635D] hover:text-[#282824] flex items-center justify-center"
                aria-label="Clear search"
              >
                <X className="w-4 h-4" />
              </button>
            ) : (
              <kbd
                aria-hidden="true"
                className="hidden sm:inline-flex items-center justify-center h-6 px-2 rounded border border-[#DEDFD8] bg-[#F7F6F3] text-[11px] font-mono text-[#63635D] absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none"
              >
                /
              </kbd>
            )}
          </div>

          <div className="inline-flex rounded-lg border border-[#DEDFD8] bg-white p-0.5 shrink-0">
            <button
              type="button"
              aria-label="Photo tiles"
              aria-pressed={tileStyle === 'photo'}
              onClick={() =>
                onSaveSettings({ ...settings, registerTileStyle: 'photo' })
              }
              className={`w-11 h-10 rounded-md flex items-center justify-center ${
                tileStyle === 'photo'
                  ? 'bg-[#282824] text-white'
                  : 'text-[#282824] hover:bg-[#F7F6F3]'
              }`}
            >
              <LayoutGrid className="w-4 h-4" />
            </button>
            <button
              type="button"
              aria-label="Compact tiles"
              aria-pressed={tileStyle === 'compact'}
              onClick={() =>
                onSaveSettings({ ...settings, registerTileStyle: 'compact' })
              }
              className={`w-11 h-10 rounded-md flex items-center justify-center ${
                tileStyle === 'compact'
                  ? 'bg-[#282824] text-white'
                  : 'text-[#282824] hover:bg-[#F7F6F3]'
              }`}
            >
              <Rows3 className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Category Pills */}
        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar md:flex-wrap pb-2.5 shrink-0">
          <button
            type="button"
            onClick={() => setSelectedCategoryId('all')}
            className={`h-[36px] px-3 rounded-lg text-[13px] font-semibold whitespace-nowrap shrink-0 transition-colors border ${
              selectedCategoryId === 'all'
                ? 'bg-[#282824] text-white border-[#282824]'
                : 'bg-[#FFFFFF] text-[#282824] border-[#DEDFD8] hover:bg-[#ecebe6]'
            }`}
          >
            All Items
          </button>
          {categories
            .filter((c) => c.visible)
            .sort((a, b) => a.sortOrder - b.sortOrder)
            .map((cat) => (
              <button
                key={cat.id}
                type="button"
                onClick={() => setSelectedCategoryId(cat.id)}
                className={`h-[36px] px-3 rounded-lg text-[13px] font-semibold whitespace-nowrap shrink-0 transition-colors border ${
                  selectedCategoryId === cat.id
                    ? 'bg-[#282824] text-white border-[#282824]'
                    : 'bg-[#FFFFFF] text-[#282824] border-[#DEDFD8] hover:bg-[#ecebe6]'
                }`}
              >
                {cat.name}
              </button>
            ))}
        </div>

        {/* O6: 86 Board Strip */}
        {(eightySixedItems.length > 0 || lowStockItems.length > 0) && (
          <div className="mb-2.5 px-3 py-1.5 rounded-lg bg-white border border-[#DEDFD8] flex items-center justify-between gap-2 text-[12px]">
            <div className="truncate text-[#63635D]">
              {eightySixedItems.length > 0 && (
                <span>
                  <strong className="text-[#AD3030]">86'd:</strong>{' '}
                  {eightySixedItems.map((m) => m.name).join(', ')}
                </span>
              )}
              {eightySixedItems.length > 0 && lowStockItems.length > 0 && (
                <span> · </span>
              )}
              {lowStockItems.length > 0 && (
                <span>
                  <strong className="text-[#825400]">Low:</strong>{' '}
                  {lowStockItems
                    .map((m) => `${m.name} (${m.stockOnHand})`)
                    .join(', ')}
                </span>
              )}
            </div>
            <a
              href="#/inventory"
              className="text-[#3D580B] font-semibold hover:underline shrink-0"
            >
              Inventory
            </a>
          </div>
        )}

        {/* Item Tile Grid */}
        <div className="flex-1 overflow-y-auto pr-1">
          <div
            className="grid gap-3 pb-6"
            style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(148px, 1fr))' }}
          >
            {filteredItems.map((item, idx) => {
              const st = stockStatus(item);
              const isUnavailable = !item.available || st === 'out';
              const hhRule = scheduledRuleForItem(discountRules, item, now);
              const hasMods = item.modifierGroupIds.length > 0;

              let badgeNode: React.ReactNode = null;
              let badgeAria = '';
              if (isUnavailable) {
                badgeNode = (
                  <span className="px-1.5 py-0.5 rounded bg-[#FDECEC] text-[#AD3030] text-[11px] font-semibold">
                    86'd
                  </span>
                );
                badgeAria = ", 86'd";
              } else if (st === 'low') {
                badgeNode = (
                  <span className="px-1.5 py-0.5 rounded bg-[#FFF2D1] text-[#825400] text-[11px] font-semibold tabular-nums">
                    {item.stockOnHand} left
                  </span>
                );
                badgeAria = `, ${item.stockOnHand} left`;
              } else if (hhRule) {
                badgeNode = (
                  <span className="px-1.5 py-0.5 rounded bg-[#EDF3E4] text-[#3D580B] text-[11px] font-semibold tabular-nums">
                    {scheduledRuleBadgeText(hhRule)}
                  </span>
                );
                badgeAria = ', happy hour price';
              } else if (hasMods) {
                badgeNode = (
                  <span className="px-1.5 py-0.5 rounded bg-[#EDF3E4] text-[#3D580B] text-[11px] font-semibold">
                    Options
                  </span>
                );
              }

              const ariaName = `${item.name}, ${formatCents(item.priceCents)}${badgeAria}`;

              if (tileStyle === 'compact') {
                return (
                  <button
                    key={item.id}
                    type="button"
                    disabled={isUnavailable}
                    aria-disabled={isUnavailable}
                    aria-label={ariaName}
                    onClick={() => handleItemTileClick(item)}
                    className={`h-[104px] p-3 rounded-[10px] border text-left flex flex-col justify-between transition-all ${
                      isUnavailable
                        ? 'bg-[#F7F6F3] border-[#DEDFD8] cursor-not-allowed'
                        : 'bg-[#FFFFFF] border-[#DEDFD8] hover:border-[#3D580B] active:bg-[#EDF3E4] active:scale-[0.98]'
                    } focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3D580B]`}
                  >
                    <div>
                      <span className="font-serif font-semibold text-[15px] leading-[19px] text-[#282824] line-clamp-2 block">
                        {item.name}
                      </span>
                      <span className="text-[11px] text-[#63635D] block mt-0.5">
                        {item.code}
                      </span>
                    </div>
                    <div className="flex items-center justify-between w-full">
                      <span className="font-bold text-[15px] text-[#282824] tabular-nums">
                        {formatCents(item.priceCents)}
                      </span>
                      {badgeNode}
                    </div>
                  </button>
                );
              }

              return (
                <button
                  key={item.id}
                  type="button"
                  disabled={isUnavailable}
                  aria-disabled={isUnavailable}
                  aria-label={ariaName}
                  onClick={() => handleItemTileClick(item)}
                  className={`rounded-[10px] border text-left flex flex-col overflow-hidden transition-all ${
                    isUnavailable
                      ? 'bg-[#FFFFFF] border-[#DEDFD8] cursor-not-allowed'
                      : 'bg-[#FFFFFF] border-[#DEDFD8] hover:border-[#3D580B] active:bg-[#EDF3E4] active:scale-[0.98]'
                  } focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3D580B]`}
                >
                  <div
                    className={`w-full aspect-[3/2] ${
                      isUnavailable ? 'opacity-45 grayscale-[60%]' : ''
                    }`}
                  >
                    <DishImage
                      item={item}
                      variant="tile"
                      priority={idx < 8 ? 'high' : 'auto'}
                      sizes="(min-width: 1280px) 180px, (min-width: 768px) 200px, 48vw"
                      className="w-full h-full"
                    />
                  </div>
                  <div className="p-[10px_12px_12px] flex-1 flex flex-col justify-between w-full">
                    <span className="font-serif font-semibold text-[15px] leading-[19px] text-[#282824] line-clamp-2 min-h-[38px] block">
                      {item.name}
                    </span>
                    <div className="mt-1.5 flex items-center justify-between w-full gap-1">
                      <span className="font-bold text-[15px] leading-none text-[#282824] tabular-nums">
                        {formatCents(item.priceCents)}
                      </span>
                      {badgeNode}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* RIGHT: ORDER TICKET PANEL */}
      <div
        className={`w-full md:w-[360px] lg:w-[400px] bg-[#FFFFFF] border-l border-[#DEDFD8] flex-col h-full shrink-0 ${
          mobileView === 'ticket' ? 'flex' : 'hidden md:flex'
        }`}
      >
        {/* Ticket Header */}
        <div className="p-3.5 border-b border-[#DEDFD8] flex flex-col gap-2.5 bg-[#FFFFFF] shrink-0">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <span className="font-bold text-[16px] text-[#282824] tracking-tight tabular-nums shrink-0">
                {currentOrder.orderNumber}
              </span>
              {lastCompletedOrder && (
                <button
                  type="button"
                  onClick={() => onOpenReceipt(lastCompletedOrder)}
                  title={`Reprint or preview last paid receipt (${lastCompletedOrder.orderNumber})`}
                  className="h-8 px-2.5 rounded-md border border-[#DEDFD8] bg-[#F7F6F3] text-[#282824] text-[11.5px] font-semibold hover:bg-[#ecebe6] transition-colors flex items-center gap-1.5 truncate"
                >
                  <Printer className="w-3.5 h-3.5 text-[#3D580B] shrink-0" />
                  <span className="truncate">
                    Reprint Last ({lastCompletedOrder.orderNumber})
                  </span>
                </button>
              )}
            </div>

            <div className="inline-flex rounded-md border border-[#DEDFD8] p-0.5 bg-[#F7F6F3] shrink-0">
              <button
                type="button"
                onClick={() => handleTypeChange('takeaway')}
                className={`h-9 px-2.5 rounded text-[12px] font-semibold transition-colors ${
                  currentOrder.type === 'takeaway'
                    ? 'bg-[#3D580B] text-white'
                    : 'text-[#63635D] hover:text-[#282824]'
                }`}
              >
                Takeaway
              </button>
              <button
                type="button"
                onClick={() => handleTypeChange('dine_in')}
                className={`h-9 px-2.5 rounded text-[12px] font-semibold transition-colors ${
                  currentOrder.type === 'dine_in'
                    ? 'bg-[#3D580B] text-white'
                    : 'text-[#63635D] hover:text-[#282824]'
                }`}
              >
                Dine-in
              </button>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-[12px]">
            {currentOrder.type === 'dine_in' && (
              <div className="flex items-center gap-1.5 flex-1 min-w-0">
                <select
                  aria-label="Select table"
                  value={currentOrder.tableNumber || ''}
                  onChange={(e) =>
                    onUpdateOrder({
                      ...currentOrder,
                      tableNumber: Number(e.target.value) || null,
                    })
                  }
                  className="h-11 min-w-0 flex-1 px-2 rounded border border-[#DEDFD8] bg-[#F7F6F3] text-[#282824] font-medium truncate"
                >
                  <option value="">No table</option>
                  {tables.map((t) => {
                    const occupiedByOther =
                      t.status === 'seated' &&
                      t.currentOrderId !== currentOrder.id;
                    return (
                      <option key={t.id} value={t.number} disabled={occupiedByOther}>
                        T{t.number} · {t.capacity}-top · {t.area}
                        {occupiedByOther ? ' (seated)' : ''}
                      </option>
                    );
                  })}
                </select>

                <div className="flex items-center border border-[#DEDFD8] rounded bg-[#F7F6F3] h-11 px-2 gap-1">
                  <GuestsIcon className="w-3.5 h-3.5 text-[#63635D]" />
                  <input
                    type="number"
                    aria-label="Guest count"
                    min={1}
                    max={20}
                    value={currentOrder.guestCount}
                    onChange={(e) =>
                      onUpdateOrder({
                        ...currentOrder,
                        guestCount: Math.max(1, parseInt(e.target.value, 10) || 1),
                      })
                    }
                    className="w-10 text-center bg-transparent font-medium tabular-nums focus:outline-none"
                  />
                </div>
              </div>
            )}

            <button
              type="button"
              onClick={() => {
                setCustomerSearch('');
                setIsCustomerPickerOpen(true);
              }}
              className="h-11 px-3 rounded border border-[#DEDFD8] bg-[#F7F6F3] text-[#282824] font-medium hover:bg-[#ecebe6] flex items-center gap-1.5 truncate max-w-[180px]"
            >
              <User className="w-3.5 h-3.5 text-[#63635D] shrink-0" />
              <span className="truncate">
                {currentOrder.customerName || 'Guest'}
              </span>
            </button>
          </div>
        </div>

        {/* Ticket Lines */}
        <div className="flex-1 overflow-y-auto no-scrollbar p-3 flex flex-col gap-2">
          {currentOrder.lines.length === 0 ? (
            <div className="flex-1 flex flex-col items-center justify-center text-center p-6 text-[#63635D]">
              <p className="font-medium text-[15px] text-[#282824]">Ticket is empty</p>
              <p className="text-[13px] mt-1">Tap any dish to add it to this check.</p>
            </div>
          ) : (
            currentOrder.lines.map((line) => {
              const item = menuItemsMap.get(line.menuItemId);
              return (
                <div
                  key={line.id}
                  className={`p-3 rounded-lg border transition-colors ${
                    line.voided
                      ? 'bg-[#FDECEC]/40 border-[#AD3030]/20 opacity-75'
                      : line.sent
                      ? 'bg-[#F7F6F3] border-[#DEDFD8]'
                      : 'bg-[#FFFFFF] border-[#3D580B]/40'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2.5">
                    {/* O4: 36x36 DishImage thumb */}
                    {item && (
                      <DishImage
                        item={item}
                        variant="thumb"
                        sizes="36px"
                        rounded="rounded-[6px]"
                        className="w-9 h-9 shrink-0"
                      />
                    )}

                    <div className="flex-1 min-w-0">
                      <div className="flex items-baseline gap-1.5">
                        <span className="font-bold text-[14px] text-[#282824] tabular-nums">
                          {line.quantity}x
                        </span>
                        <span
                          className={`font-semibold text-[14px] text-[#282824] leading-snug ${
                            line.voided ? 'line-through' : ''
                          }`}
                        >
                          {line.nameSnapshot}
                        </span>
                      </div>

                      {line.selectedModifiers.map((mod, i) => (
                        <span key={i} className="block text-[12px] text-[#63635D] pl-3">
                          + {mod.optionName}{' '}
                          {mod.priceDeltaCents > 0 &&
                            `(${formatCents(mod.priceDeltaCents * line.quantity)})`}
                        </span>
                      ))}

                      {line.lineNote && (
                        <span className="block text-[12px] text-[#3D580B] italic pl-3 mt-0.5">
                          "{line.lineNote}"
                        </span>
                      )}

                      {line.lineDiscountCents > 0 && !line.voided && (
                        <div className="mt-1 flex items-center justify-between gap-2 text-[12px]">
                          <span
                            className={`font-medium ${
                              line.lineDiscountType === 'comp'
                                ? 'text-[#AD3030]'
                                : 'text-[#3D580B]'
                            }`}
                          >
                            {line.lineDiscountLabel || 'Discount'}
                          </span>
                          <div className="flex items-center gap-2">
                            <span
                              className={`font-semibold tabular-nums ${
                                line.lineDiscountType === 'comp'
                                  ? 'text-[#AD3030]'
                                  : 'text-[#3D580B]'
                              }`}
                            >
                              −{formatCents(line.lineDiscountCents)}
                            </span>
                            <button
                              type="button"
                              onClick={() => handleRemoveLineDiscount(line)}
                              className="min-h-[44px] px-1 text-[11px] font-semibold text-[#63635D] hover:text-[#AD3030]"
                            >
                              Remove
                            </button>
                          </div>
                        </div>
                      )}

                      {line.voided && (
                        <span className="block text-[11px] text-[#AD3030] font-semibold mt-1">
                          VOIDED ({line.voidReason})
                        </span>
                      )}
                    </div>

                    <span className="font-bold text-[14px] text-[#282824] tabular-nums shrink-0">
                      {formatCents(line.lineTotalCents)}
                    </span>
                  </div>

                  {!line.voided && (
                    <div className="flex items-center justify-between mt-2 pt-2 border-t border-[#DEDFD8]/60 relative">
                      <div className="flex items-center gap-2">
                        <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold">
                          <span
                            className={`w-2 h-2 rounded-full ${
                              line.sent ? 'bg-[#63635D]' : 'bg-[#3D580B]'
                            }`}
                          />
                          <span className={line.sent ? 'text-[#63635D]' : 'text-[#3D580B]'}>
                            {line.sent ? 'SENT' : 'UNSENT'}
                          </span>
                        </span>
                      </div>

                      <div className="flex items-center gap-1">
                        {!line.sent && (
                          <div className="flex items-center border border-[#DEDFD8] rounded bg-[#FFFFFF] mr-1">
                            <button
                              type="button"
                              aria-label="Decrease quantity"
                              onClick={() => handleUpdateLineQuantity(line.id, -1)}
                              className="w-11 h-11 flex items-center justify-center text-[#282824] hover:bg-[#F7F6F3] font-bold"
                            >
                              -
                            </button>
                            <span className="px-1 text-[12px] font-bold tabular-nums">
                              {line.quantity}
                            </span>
                            <button
                              type="button"
                              aria-label="Increase quantity"
                              onClick={() => handleUpdateLineQuantity(line.id, 1)}
                              className="w-11 h-11 flex items-center justify-center text-[#282824] hover:bg-[#F7F6F3] font-bold"
                            >
                              +
                            </button>
                          </div>
                        )}

                        {!line.sent && item && (
                          <button
                            type="button"
                            onClick={() => {
                              setEditingLine(line);
                              setSelectedMenuItem(item);
                            }}
                            className="h-11 px-2.5 rounded text-[12px] font-semibold text-[#63635D] hover:text-[#282824] hover:bg-[#F7F6F3]"
                          >
                            Edit
                          </button>
                        )}

                        <button
                          type="button"
                          aria-label={`More actions for ${line.nameSnapshot}`}
                          aria-expanded={openLineMenuId === line.id}
                          onClick={() =>
                            setOpenLineMenuId(openLineMenuId === line.id ? null : line.id)
                          }
                          className="w-11 h-11 rounded flex items-center justify-center text-[#63635D] hover:text-[#282824] hover:bg-[#F7F6F3]"
                        >
                          <MoreHorizontal className="w-4 h-4" />
                        </button>

                        {openLineMenuId === line.id && (
                          <div
                            role="menu"
                            className="absolute right-0 bottom-12 z-20 w-44 rounded-lg border border-[#DEDFD8] bg-white py-1"
                            style={{ boxShadow: '0 8px 24px rgba(35,30,20,0.14)' }}
                          >
                            {!line.sent && item && (
                              <button
                                type="button"
                                role="menuitem"
                                onClick={() => {
                                  setOpenLineMenuId(null);
                                  setEditingLine(line);
                                  setSelectedMenuItem(item);
                                }}
                                className="w-full h-11 px-3 text-left text-[13px] font-medium hover:bg-[#F7F6F3]"
                              >
                                Edit
                              </button>
                            )}
                            <button
                              type="button"
                              role="menuitem"
                              onClick={() => {
                                setOpenLineMenuId(null);
                                setItemDiscKind('percent');
                                setItemDiscVal('10');
                                setItemDiscReason('');
                                setItemDiscError('');
                                setDiscountingLine(line);
                              }}
                              className="w-full h-11 px-3 text-left text-[13px] font-medium hover:bg-[#F7F6F3]"
                            >
                              Discount item…
                            </button>
                            <button
                              type="button"
                              role="menuitem"
                              onClick={() => {
                                setOpenLineMenuId(null);
                                setCompReasonChoice(settings.compReasons[0] || 'Kitchen error');
                                setCompOtherText('');
                                setCompError('');
                                setCompingLine(line);
                              }}
                              className="w-full h-11 px-3 text-left text-[13px] font-medium hover:bg-[#F7F6F3]"
                            >
                              Comp item…
                            </button>
                            <button
                              type="button"
                              role="menuitem"
                              onClick={() => {
                                setOpenLineMenuId(null);
                                if (line.sent) {
                                  setVoidingLine(line);
                                } else {
                                  handleUpdateLineQuantity(line.id, -line.quantity);
                                }
                              }}
                              className="w-full h-11 px-3 text-left text-[13px] font-medium text-[#AD3030] hover:bg-[#FDECEC]"
                            >
                              {line.sent ? 'Void item…' : 'Remove'}
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>

        {/* Footer Totals & Actions */}
        <div className="p-3.5 border-t border-[#DEDFD8] bg-[#F7F6F3] flex flex-col gap-3 shrink-0">
          <div>
            <label className="text-[11px] font-semibold text-[#63635D] uppercase tracking-wider block mb-1">
              Preparation note (Kitchen / Allergens)
            </label>
            <input
              type="text"
              value={currentOrder.prepNote}
              onChange={(e) =>
                onUpdateOrder({ ...currentOrder, prepNote: e.target.value })
              }
              placeholder="e.g. Less ice, extra cheese, pack separately..."
              className="w-full h-11 px-2.5 rounded border border-[#DEDFD8] bg-[#FFFFFF] text-[13px]"
            />
          </div>

          <button
            type="button"
            onClick={() => setIsDiscountSheetOpen(true)}
            className="w-full h-11 px-3 rounded-lg border border-[#DEDFD8] bg-white text-[13px] font-semibold text-[#282824] hover:bg-[#F7F6F3] flex items-center justify-center gap-2"
          >
            <BadgePercent className="w-3.5 h-3.5 text-[#3D580B]" />
            <span>Discounts & coupons</span>
          </button>

          <OrderTotals order={currentOrder} settings={settings} showPaymentRows />

          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => onHoldOrder(currentOrder)}
              disabled={activeLines.length === 0}
              className="h-11 rounded-md border border-[#DEDFD8] bg-[#FFFFFF] text-[#282824] text-[13px] font-semibold hover:bg-[#ecebe6] flex items-center justify-center gap-1.5 disabled:opacity-50"
            >
              <PauseCircle className="w-4 h-4 text-[#63635D]" />
              Hold draft
            </button>

            <button
              type="button"
              onClick={handleSendToKitchen}
              disabled={unsentCount === 0}
              className="h-12 rounded-md bg-[#282824] text-white text-[13px] font-semibold hover:bg-black flex items-center justify-center gap-1.5 disabled:opacity-40"
            >
              <Send className="w-4 h-4" />
              {unsentCount > 0 ? `Send order (${unsentCount})` : 'Order sent'}
            </button>
          </div>

          {remainingBalanceCents === 0 && currentOrder.amountPaidCents > 0 ? (
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => onOpenReceipt(currentOrder)}
                className="h-[48px] px-4 rounded-md border border-[#DEDFD8] bg-white text-[#282824] text-[14px] font-semibold hover:bg-[#F7F6F3] flex items-center justify-center gap-1.5"
              >
                <Printer className="w-4 h-4" />
                Receipt
              </button>
              <button
                type="button"
                onClick={() => onCloseOrder(currentOrder)}
                className="flex-1 h-[48px] rounded-md bg-[#256044] text-white text-[15px] font-semibold hover:bg-[#1f5039] flex items-center justify-center gap-2"
              >
                <CheckCircle className="w-5 h-5" />
                Close order & Clear
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setIsPaymentOpen(true)}
              disabled={activeLines.length === 0}
              className="h-[48px] rounded-md bg-[#3D580B] text-white text-[15px] font-semibold hover:bg-[#314609] flex items-center justify-center gap-2 disabled:opacity-50"
            >
              <span>Take payment</span>
              <span className="tabular-nums font-bold">
                ({formatCents(remainingBalanceCents)})
              </span>
              {activeLines.length > 0 && (
                <kbd
                  aria-hidden="true"
                  className="hidden sm:inline-block px-1.5 py-0.5 rounded bg-white/20 text-[11px] font-mono"
                >
                  F9
                </kbd>
              )}
            </button>
          )}
        </div>
      </div>

      {/* Modals */}
      <ModifierDialog
        isOpen={Boolean(selectedMenuItem)}
        item={selectedMenuItem}
        editingLine={editingLine}
        maxQuantity={
          selectedMenuItem
            ? availableToAdd(selectedMenuItem, currentOrder) +
              (editingLine ? editingLine.quantity : 0)
            : Infinity
        }
        modifierGroups={modifierGroups}
        onClose={() => {
          setSelectedMenuItem(null);
          setEditingLine(null);
        }}
        onConfirm={handleConfirmModifierDialog}
      />

      <VoidDialog
        isOpen={Boolean(voidingLine)}
        line={voidingLine}
        onClose={() => setVoidingLine(null)}
        onConfirmVoid={(_lineId, reason) => handleVoidLineConfirm(reason)}
      />

      <PaymentDialog
        isOpen={isPaymentOpen}
        order={currentOrder}
        currentShift={currentShift}
        activeOperator={activeOperator}
        settings={settings}
        onClose={() => setIsPaymentOpen(false)}
        onRecordPayment={handleRecordPayment}
        onOpenReceipt={onOpenReceipt}
      />

      <DiscountSheet
        open={isDiscountSheetOpen}
        order={currentOrder}
        discountRules={discountRules}
        operators={operators}
        activeOperator={activeOperator}
        onAddOrderDiscount={(od: OrderDiscount) => {
          const nowIso = new Date().toISOString();
          recalcAndUpdate({
            ...currentOrder,
            orderDiscounts: [...currentOrder.orderDiscounts, od],
            timeline: [
              ...currentOrder.timeline,
              {
                timestamp: nowIso,
                description: `Applied ${od.name} (−${formatCents(od.amountCents)}), reason: ${od.reason}${od.approvedBy ? `, approved by ${od.approvedBy}` : ''}`,
                operatorName: activeOperator.name,
              },
            ],
          });
        }}
        onRemoveOrderDiscount={(id) => {
          recalcAndUpdate({
            ...currentOrder,
            orderDiscounts: currentOrder.orderDiscounts.filter((d) => d.id !== id),
          });
        }}
        onShowToast={onShowToast}
        onClose={() => setIsDiscountSheetOpen(false)}
      />

      {/* Customer Picker Modal */}
      <Modal
        open={isCustomerPickerOpen}
        onClose={() => setIsCustomerPickerOpen(false)}
        titleId="cust-picker-title"
        maxWidthClass="max-w-[440px]"
      >
        <div className="p-4 border-b border-[#DEDFD8] flex items-center justify-between">
          <h2 id="cust-picker-title" className="font-serif font-semibold text-[18px]">
            Select Guest
          </h2>
          <button
            type="button"
            onClick={() => setIsCustomerPickerOpen(false)}
            aria-label="Close guest picker"
            className="w-11 h-11 -mr-2 rounded-lg flex items-center justify-center text-[#63635D]"
          >
            <X className="w-5 h-5" />
          </button>
        </div>
        <div className="p-4 space-y-3 overflow-y-auto">
          <input
            type="text"
            value={customerSearch}
            onChange={(e) => setCustomerSearch(e.target.value)}
            placeholder="Search by name or phone..."
            className="w-full h-11 px-3 rounded-[6px] border border-[#DEDFD8] text-[14px]"
          />
          <div className="divide-y divide-[#DEDFD8] border border-[#DEDFD8] rounded-lg max-h-72 overflow-y-auto">
            {currentOrder.customerId && (
              <button
                type="button"
                onClick={() => {
                  onUpdateOrder({ ...currentOrder, customerId: null, customerName: null });
                  setIsCustomerPickerOpen(false);
                }}
                className="w-full h-11 px-3 text-left text-[13px] font-semibold text-[#AD3030] hover:bg-[#FDECEC]"
              >
                Clear guest link
              </button>
            )}
            {filteredCustomers.map((c) => (
              <button
                key={c.id}
                type="button"
                onClick={() => {
                  onUpdateOrder({ ...currentOrder, customerId: c.id, customerName: c.name });
                  setIsCustomerPickerOpen(false);
                }}
                className="w-full min-h-[48px] px-3 py-2 text-left hover:bg-[#F7F6F3] flex items-center justify-between"
              >
                <div>
                  <div className="text-[14px] font-semibold text-[#282824]">{c.name}</div>
                  <div className="text-[12px] text-[#63635D]">{c.phone}</div>
                </div>
                {currentOrder.customerId === c.id && <Check className="w-4 h-4 text-[#3D580B]" />}
              </button>
            ))}
          </div>
        </div>
      </Modal>

      {/* Item Discount Modal */}
      <Modal
        open={Boolean(discountingLine)}
        onClose={() => setDiscountingLine(null)}
        titleId="item-disc-title"
        maxWidthClass="max-w-[420px]"
      >
        <div className="p-4 border-b border-[#DEDFD8] flex items-center justify-between">
          <h2 id="item-disc-title" className="font-serif font-semibold text-[18px]">
            Discount {discountingLine?.nameSnapshot}
          </h2>
          <button
            type="button"
            onClick={() => setDiscountingLine(null)}
            aria-label="Close item discount"
            className="w-11 h-11 -mr-2 rounded-lg flex items-center justify-center text-[#63635D]"
          >
            <X className="w-5 h-5" />
          </button>
        </div>
        <form onSubmit={handleSaveItemDiscount} className="p-5 space-y-4">
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              aria-pressed={itemDiscKind === 'percent'}
              onClick={() => setItemDiscKind('percent')}
              className={`h-11 rounded-lg border text-[13px] font-semibold ${
                itemDiscKind === 'percent' ? 'bg-[#282824] text-white' : 'border-[#DEDFD8]'
              }`}
            >
              Percent
            </button>
            <button
              type="button"
              aria-pressed={itemDiscKind === 'amount'}
              onClick={() => setItemDiscKind('amount')}
              className={`h-11 rounded-lg border text-[13px] font-semibold ${
                itemDiscKind === 'amount' ? 'bg-[#282824] text-white' : 'border-[#DEDFD8]'
              }`}
            >
              Fixed ₹ per item
            </button>
          </div>
          {itemDiscKind === 'percent' && (
            <div className="grid grid-cols-3 gap-2">
              {['10', '20', '50'].map((pct) => (
                <button
                  key={pct}
                  type="button"
                  onClick={() => setItemDiscVal(pct)}
                  className="h-11 rounded-lg border border-[#DEDFD8] text-[13px] font-semibold hover:bg-[#F7F6F3]"
                >
                  {pct}%
                </button>
              ))}
            </div>
          )}
          <input
            type="number"
            step="1"
            value={itemDiscVal}
            onChange={(e) => setItemDiscVal(e.target.value)}
            className="w-full h-11 px-3 rounded-[6px] border border-[#DEDFD8] text-[14px] tabular-nums"
          />
          <input
            type="text"
            maxLength={60}
            value={itemDiscReason}
            onChange={(e) => setItemDiscReason(e.target.value)}
            placeholder="e.g. Small portion"
            className="w-full h-11 px-3 rounded-[6px] border border-[#DEDFD8] text-[14px]"
          />
          {itemDiscError && <p className="text-[12px] text-[#AD3030]">{itemDiscError}</p>}
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setDiscountingLine(null)}
              className="h-11 px-4 rounded-lg border border-[#DEDFD8] text-[14px] font-semibold"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="h-11 px-5 rounded-lg bg-[#3D580B] text-white text-[14px] font-semibold"
            >
              Apply
            </button>
          </div>
        </form>
      </Modal>

      {/* Comp Item Modal */}
      <Modal
        open={Boolean(compingLine)}
        onClose={() => setCompingLine(null)}
        titleId="comp-item-title"
        maxWidthClass="max-w-[420px]"
      >
        <div className="p-4 border-b border-[#DEDFD8] flex items-center justify-between">
          <h2 id="comp-item-title" className="font-serif font-semibold text-[18px]">
            Comp {compingLine?.nameSnapshot}
          </h2>
          <button
            type="button"
            onClick={() => setCompingLine(null)}
            aria-label="Close comp item"
            className="w-11 h-11 -mr-2 rounded-lg flex items-center justify-center text-[#63635D]"
          >
            <X className="w-5 h-5" />
          </button>
        </div>
        <form onSubmit={handleSaveComp} className="p-5 space-y-3 overflow-y-auto">
          <div className="divide-y divide-[#DEDFD8] border border-[#DEDFD8] rounded-lg">
            {[...settings.compReasons, 'Other'].map((r) => (
              <label
                key={r}
                className="min-h-[44px] px-3 flex items-center gap-2.5 text-[14px] cursor-pointer hover:bg-[#F7F6F3]"
              >
                <input
                  type="radio"
                  name="comp-reason"
                  checked={compReasonChoice === r}
                  onChange={() => setCompReasonChoice(r)}
                  className="accent-[#3D580B]"
                />
                <span>{r}</span>
              </label>
            ))}
          </div>
          {compReasonChoice === 'Other' && (
            <input
              type="text"
              value={compOtherText}
              onChange={(e) => setCompOtherText(e.target.value)}
              placeholder="Enter comp reason..."
              className="w-full h-11 px-3 rounded-[6px] border border-[#DEDFD8] text-[14px]"
            />
          )}
          <p className="text-[12px] text-[#63635D]">
            Comps take the full line price off and need a manager PIN.
            {activeOperator.role === 'manager' && ` Approved as ${activeOperator.name}.`}
          </p>
          {compError && <p className="text-[12px] text-[#AD3030]">{compError}</p>}
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setCompingLine(null)}
              className="h-11 px-4 rounded-lg border border-[#DEDFD8] text-[14px] font-semibold"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="h-11 px-5 rounded-lg bg-[#AD3030] text-white text-[14px] font-semibold"
            >
              Comp item
            </button>
          </div>
        </form>
      </Modal>

      <ManagerPinDialog
        open={Boolean(pinRequest)}
        actionSummary={pinRequest?.summary || ''}
        operators={operators}
        onApprove={(mgr) => pinRequest?.onApprove(mgr)}
        onCancel={() => setPinRequest(null)}
      />
    </div>
  );
}
