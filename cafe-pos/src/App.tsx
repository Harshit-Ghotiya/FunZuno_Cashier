import { lazy, Suspense, useEffect, useMemo, useState } from 'react';
import {
  ActiveNav,
  Customer,
  DiscountRule,
  MenuItem,
  Order,
  OrderLine,
  PaymentRecord,
  RestaurantSettings,
  Route,
  StockChange,
} from './types';
import {
  formatCents,
  recalculateOrderTotals,
  registerQuotaErrorHandler,
  useStorage,
} from './storage';
import { buildTickets } from './lib/kds';
import { activeScheduledRules } from './lib/discounts';
import { formatPaymentMethodLabel } from './lib/printer';
import { canSend, stockStatus } from './lib/stock';
import { useNow } from './hooks/useNow';
import { useAppUpdater } from './hooks/useAppUpdater';
import { ErrorBoundary } from './components/ErrorBoundary';
import { Navigation } from './components/Navigation';
import { RegisterView } from './components/RegisterView';
import { OrdersView } from './components/OrdersView';
import { KitchenView } from './components/kitchen/KitchenView';
import { TablesView } from './components/TablesView';
import { MenuView } from './components/MenuView';
import { InventoryView } from './components/inventory/InventoryView';
import { DiscountsView } from './components/discounts/DiscountsView';
import { CustomersView } from './components/CustomersView';
import { ShiftsView } from './components/ShiftsView';
import { SettingsView } from './components/SettingsView';
import { ReceiptModal } from './components/ReceiptModal';
import { UpdatesModal } from './components/UpdatesModal';
import { Toast, ToastMessage } from './components/Toast';

const ReportsView = lazy(() =>
  import('./components/reports/ReportsView').then((m) => ({
    default: m.ReportsView,
  }))
);

const NAV_TITLES: Record<ActiveNav, string> = {
  register: 'Register',
  orders: 'Orders',
  kitchen: 'Kitchen display',
  tables: 'Tables',
  menu: 'Menu',
  inventory: 'Inventory',
  discounts: 'Discounts',
  customers: 'Customers',
  reports: 'Reports',
  shifts: 'Shifts',
  settings: 'Settings',
};

const VALID_NAVS = new Set<ActiveNav>(Object.keys(NAV_TITLES) as ActiveNav[]);

function parseHashRoute(): Route {
  const raw = window.location.hash || '';
  if (raw === '' || raw === '#' || raw === '#/') {
    return { kind: 'app', nav: 'register' };
  }
  const clean = raw.replace(/^#\/?/, '');
  const [pathPart, queryPart] = clean.split('?');
  const seg = pathPart.split('/')[0] as ActiveNav;
  if (VALID_NAVS.has(seg)) {
    const params = new URLSearchParams(queryPart || '');
    return {
      kind: 'app',
      nav: seg,
      zReportToday: seg === 'reports' && params.get('z') === 'today',
    };
  }
  return { kind: 'app', nav: 'register' };
}

function AppContent() {
  const {
    settings,
    operators,
    activeOperator,
    menuItems,
    categories,
    modifierGroups,
    tables,
    customers,
    orders,
    orderHistory,
    shifts,
    discountRules,
    stockLog,
    currentShift,
    currentRegisterOrderId,
    storageBytesUsed,
    initialCatalogSyncSummary,
    saveSettings,
    saveOperators,
    setActiveOperatorId,
    setCurrentRegisterOrderId,
    saveMenuItem,
    saveCategory,
    saveCategoriesBatch,
    saveModifierGroup,
    saveTable,
    saveTablesBatch,
    saveOrder,
    createDraftOrder,
    openShift,
    closeShift,
    addCashMovement,
    saveCustomer,
    saveDiscountRule,
    deleteDiscountRule,
    applyStockChanges,
    bumpLines,
    unbumpLines,
    exportCSV,
    exportFullBackup,
    importFullBackup,
    syncBundledMenu,
    resetAllData,
  } = useStorage();

  const [route, setRoute] = useState<Route>(() => parseHashRoute());
  const now = useNow(30000);

  const createFreshRegisterDraft = (
    overrideSettings: RestaurantSettings = settings
  ): Order => {
    const mode = overrideSettings.defaultOrderType || 'takeaway';
    if (mode === 'dine_in') {
      const availTable =
        tables.find((t) => t.status === 'available')?.number ?? 1;
      return createDraftOrder('dine_in', availTable, 2, null, null, false);
    }
    return createDraftOrder('takeaway', null, 1, null, null, false);
  };

  const [currentOrder, setCurrentOrder] = useState<Order>(() => {
    const byId = currentRegisterOrderId
      ? orders.find((o) => o.id === currentRegisterOrderId)
      : undefined;
    if (
      byId &&
      byId.serviceStatus !== 'closed' &&
      byId.serviceStatus !== 'canceled' &&
      !(byId.type === 'takeaway' && byId.paymentStatus === 'paid')
    ) {
      return byId;
    }
    const existingEmptyDraft = orders.find(
      (o) =>
        o.serviceStatus === 'draft' &&
        o.lines.length === 0 &&
        o.amountPaidCents === 0
    );
    if (existingEmptyDraft) return existingEmptyDraft;
    return createFreshRegisterDraft(settings);
  });

  const [lastCompletedOrder, setLastCompletedOrder] = useState<Order | null>(
    () =>
      orders.find(
        (o) =>
          o.paymentStatus === 'paid' || o.paymentStatus === 'partially_refunded'
      ) || null
  );

  const [receiptOrder, setReceiptOrder] = useState<Order | null>(null);
  const [isUpdatesModalOpen, setIsUpdatesModalOpen] = useState(false);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  const showToast = (
    message: string,
    type: 'info' | 'success' | 'warning' | 'error' = 'info'
  ) => {
    const id = `toast-${Date.now()}-${Math.random()}`;
    setToasts((prev) => [...prev, { id, message, type }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4500);
  };

  const updater = useAppUpdater(showToast);

  useEffect(() => {
    if (!initialCatalogSyncSummary) return;
    const parts: string[] = [];
    if (initialCatalogSyncSummary.addedItems > 0) {
      parts.push(`${initialCatalogSyncSummary.addedItems} added`);
    }
    if (initialCatalogSyncSummary.updatedItems > 0) {
      parts.push(`${initialCatalogSyncSummary.updatedItems} updated`);
    }
    if (initialCatalogSyncSummary.archivedItems > 0) {
      parts.push(`${initialCatalogSyncSummary.archivedItems} archived`);
    }
    const detail = parts.length > 0 ? parts.join(', ') : 'catalog refreshed';
    const photoNote =
      initialCatalogSyncSummary.photosCount > 0
        ? ` (${initialCatalogSyncSummary.photosCount} photos)`
        : '';
    showToast(`Menu synced from update: ${detail}${photoNote}.`, 'success');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const removeToast = (id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  };

  useEffect(() => {
    registerQuotaErrorHandler(() => {
      showToast(
        'Browser storage is full. Download a Full Backup (.json) or CSVs from Settings, then reset data.',
        'error'
      );
    });
    return () => registerQuotaErrorHandler(null);
  }, []);

  useEffect(() => {
    const onHashChange = () => {
      setRoute(parseHashRoute());
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  useEffect(() => {
    document.title = `${NAV_TITLES[route.nav]} · Zuno Star Cafe POS`;
    window.scrollTo(0, 0);
    const timer = window.setTimeout(() => {
      document.getElementById('view-title')?.focus({ preventScroll: true });
    }, 20);
    return () => window.clearTimeout(timer);
  }, [route]);

  const navigateTo = (nav: ActiveNav) => {
    window.location.hash = `#/${nav}`;
  };

  // Keep current order in step with storage when persisted
  useEffect(() => {
    if (currentOrder) {
      const match = orders.find((o) => o.id === currentOrder.id);
      if (match) {
        setCurrentOrder(match);
      }
    }
  }, [orders]); // eslint-disable-line react-hooks/exhaustive-deps

  const deductStockForLines = (
    orderNumber: string,
    newlySentLines: OrderLine[]
  ) => {
    if (newlySentLines.length === 0) return;
    const menuMap = new Map<string, MenuItem>(menuItems.map((m) => [m.id, m]));
    const stockChanges: StockChange[] = [];
    const deductedByItem = new Map<string, number>();

    for (const line of newlySentLines) {
      const m = menuMap.get(line.menuItemId);
      if (!m || !m.trackStock) continue;
      deductedByItem.set(m.id, (deductedByItem.get(m.id) || 0) + line.quantity);
      stockChanges.push({
        menuItemId: m.id,
        change: -line.quantity,
        reason: 'sale',
        note: orderNumber,
      });
    }

    if (stockChanges.length > 0) {
      applyStockChanges(stockChanges);
      for (const [itemId, qty] of deductedByItem.entries()) {
        const m = menuMap.get(itemId);
        if (!m) continue;
        const nextQty = Math.max(0, m.stockOnHand - qty);
        if (nextQty === 0 && m.stockOnHand > 0) {
          showToast(`${m.name} is now 86'd.`, 'warning');
        } else if (
          nextQty > 0 &&
          nextQty <= m.lowStockAt &&
          m.stockOnHand > m.lowStockAt
        ) {
          showToast(`${m.name} is running low: ${nextQty} left.`, 'warning');
        }
      }
    }
  };

  const handleSaveSettings = (nextSettings: RestaurantSettings) => {
    saveSettings(nextSettings);
    // If currentOrder is still an untouched empty draft, sync its default mode & receipt prefix/number
    if (
      currentOrder.serviceStatus === 'draft' &&
      currentOrder.lines.length === 0 &&
      currentOrder.amountPaidCents === 0 &&
      !orders.some((o) => o.id === currentOrder.id)
    ) {
      const mode = nextSettings.defaultOrderType || 'takeaway';
      const availTable =
        tables.find((t) => t.status === 'available')?.number ?? 1;
      setCurrentOrder((prev) => ({
        ...prev,
        orderNumber: `${nextSettings.receiptPrefix}${nextSettings.nextReceiptNumber}`,
        type: mode,
        tableNumber: mode === 'dine_in' ? prev.tableNumber ?? availTable : null,
        guestCount: mode === 'dine_in' ? Math.max(2, prev.guestCount) : 1,
      }));
    }
  };

  const handleUpdateCurrentOrder = (updated: Order) => {
    // Only persist an order to storage once it actually has lines, customer, notes, or discounts,
    // or if it already exists in storage — so switching Takeaway/Dine-in on an empty ticket
    // never burns a receipt number on reload!
    const alreadySaved = orders.some((o) => o.id === updated.id);
    const hasContent =
      updated.lines.length > 0 ||
      Boolean(updated.customerId) ||
      Boolean(updated.customerName) ||
      Boolean(updated.prepNote.trim()) ||
      updated.orderDiscounts.length > 0 ||
      updated.payments.length > 0;

    if (!alreadySaved && !hasContent) {
      const menuMap = new Map<string, MenuItem>(
        menuItems.map((m) => [m.id, m])
      );
      const ruleMap = new Map<string, DiscountRule>(
        discountRules.map((r) => [r.id, r])
      );
      setCurrentOrder(
        recalculateOrderTotals(updated, settings, menuMap, ruleMap)
      );
      return;
    }

    const saved = saveOrder(updated);
    setCurrentOrder(saved);
    setCurrentRegisterOrderId(saved.id);
  };

  const handleHoldOrder = (order: Order) => {
    saveOrder(order);
    showToast(`Order ${order.orderNumber} held as draft`, 'info');
    const newDraft = createFreshRegisterDraft();
    setCurrentOrder(newDraft);
    setCurrentRegisterOrderId('');
  };

  const handleSendOrder = (
    order: Order,
    newlySentLines: OrderLine[]
  ): boolean => {
    const check = canSend(
      newlySentLines.map((l) => ({ ...l, sent: false })),
      menuItems
    );
    if (check.ok === false) {
      showToast(
        `Not enough stock: ${check.itemName} has ${check.remaining} left.`,
        'error'
      );
      return false;
    }

    const saved = saveOrder(order);
    setCurrentOrder(saved);
    setCurrentRegisterOrderId(saved.id);

    if (order.type === 'dine_in' && order.tableNumber !== null) {
      const table = tables.find((t) => t.number === order.tableNumber);
      if (table && table.status !== 'seated') {
        saveTable({
          ...table,
          status: 'seated',
          currentOrderId: order.id,
          currentGuestCount: order.guestCount,
          seatedAt: table.seatedAt || new Date().toISOString(),
        });
      }
    }

    deductStockForLines(order.orderNumber, newlySentLines);
    return true;
  };

  const handleRecordOrderPayment = (
    order: Order,
    newPayments: PaymentRecord[]
  ): Order => {
    const nowIso = new Date().toISOString();
    const updatedPayments = [...order.payments, ...newPayments];
    const addedPaidCents = newPayments.reduce((s, p) => s + p.amountCents, 0);
    const totalPaidCents = order.amountPaidCents + addedPaidCents;
    const isNowFullyPaid = totalPaidCents >= order.totalDueCents;

    const desc = newPayments
      .map(
        (p) =>
          `${formatPaymentMethodLabel(p.method)} payment of ${formatCents(p.amountCents)}`
      )
      .join(', ');

    const nextTimeline = [
      ...order.timeline,
      {
        timestamp: nowIso,
        description: `Recorded ${desc}`,
        operatorName: activeOperator.name,
      },
    ];

    let nextLines = order.lines;
    let newlyAutoSentLines: OrderLine[] = [];
    let nextSentAt = order.sentAt;
    let nextServiceStatus = order.serviceStatus;
    let nextClosedAt = order.closedAt;

    if (isNowFullyPaid) {
      newlyAutoSentLines = order.lines.filter((l) => !l.sent && !l.voided);
      if (newlyAutoSentLines.length > 0) {
        nextLines = order.lines.map((l) =>
          !l.sent && !l.voided ? { ...l, sent: true, sentAt: nowIso } : l
        );
        nextSentAt = order.sentAt || nowIso;
        nextTimeline.push({
          timestamp: nowIso,
          description: `Auto-sent ${newlyAutoSentLines.length} item(s) to kitchen on payment`,
          operatorName: activeOperator.name,
        });
      }

      if (order.type === 'takeaway') {
        const hasUnbumpedItems = nextLines.some(
          (l) => l.sent && !l.voided && l.bumpedAt === null
        );
        if (hasUnbumpedItems) {
          nextServiceStatus =
            order.serviceStatus === 'draft' ? 'sent' : order.serviceStatus;
        } else {
          nextServiceStatus = 'closed';
          nextClosedAt = order.closedAt || nowIso;
        }
      } else if (order.serviceStatus === 'draft') {
        nextServiceStatus = 'sent';
      }
    }

    const saved = saveOrder({
      ...order,
      lines: nextLines,
      sentAt: nextSentAt,
      closedAt: nextClosedAt,
      serviceStatus: nextServiceStatus,
      payments: updatedPayments,
      timeline: nextTimeline,
    });

    if (newlyAutoSentLines.length > 0) {
      deductStockForLines(saved.orderNumber, newlyAutoSentLines);
    }

    if (isNowFullyPaid) {
      setLastCompletedOrder(saved);

      if (saved.type === 'takeaway') {
        // Immediately prepare a fresh blank ticket in the background for the next walk-up customer!
        const freshDraft = createFreshRegisterDraft();
        setCurrentOrder(freshDraft);
        setCurrentRegisterOrderId('');
        showToast(
          `Paid ${saved.orderNumber} (${formatCents(saved.totalDueCents)}) — ready for next customer`,
          'success'
        );
        return saved;
      }

      if (saved.type === 'dine_in' && saved.tableNumber !== null) {
        const table = tables.find((t) => t.number === saved.tableNumber);
        if (table && table.status !== 'seated') {
          saveTable({
            ...table,
            status: 'seated',
            currentOrderId: saved.id,
            currentGuestCount: saved.guestCount,
            seatedAt: table.seatedAt || nowIso,
          });
        }
      }
    }

    setCurrentOrder(saved);
    setCurrentRegisterOrderId(saved.id);
    showToast('Payment recorded successfully', 'success');
    return saved;
  };

  const handleCloseOrder = (order: Order) => {
    const nowIso = new Date().toISOString();
    const closedOrder: Order = {
      ...order,
      serviceStatus: 'closed',
      closedAt: nowIso,
      timeline: [
        ...order.timeline,
        {
          timestamp: nowIso,
          description: 'Order closed and finalized',
          operatorName: activeOperator.name,
        },
      ],
    };
    const saved = saveOrder(closedOrder);
    if (saved.paymentStatus === 'paid') {
      setLastCompletedOrder(saved);
    }

    if (order.type === 'dine_in' && order.tableNumber !== null) {
      const table = tables.find((t) => t.number === order.tableNumber);
      if (table) {
        saveTable({
          ...table,
          status: 'needs_cleaning',
          currentOrderId: null,
          currentGuestCount: null,
          seatedAt: null,
        });
      }
      showToast(
        `Order ${order.orderNumber} closed. Table ${order.tableNumber} set to Needs cleaning.`,
        'success'
      );
    } else {
      showToast(`Order ${order.orderNumber} closed.`, 'success');
    }

    const newDraft = createFreshRegisterDraft();
    setCurrentOrder(newDraft);
    setCurrentRegisterOrderId('');
  };

  const handleSelectOrderForRegister = (order: Order) => {
    setCurrentOrder(order);
    setCurrentRegisterOrderId(order.id);
    navigateTo('register');
  };

  const handleSeatParty = (params: {
    tableNumber: number;
    guestCount: number;
    customerId: string | null;
    customerName: string | null;
  }) => {
    const table = tables.find((t) => t.number === params.tableNumber);
    if (!table || table.status !== 'available') {
      showToast(`Table ${params.tableNumber} is already occupied.`, 'error');
      return;
    }

    const customer = params.customerId
      ? customers.find((c) => c.id === params.customerId) || null
      : null;

    const draft = createDraftOrder(
      'dine_in',
      params.tableNumber,
      params.guestCount,
      customer,
      null,
      false
    );
    if (!customer && params.customerName) {
      draft.customerName = params.customerName;
    }
    const savedOrder = saveOrder(draft);
    const nowIso = new Date().toISOString();

    saveTable({
      ...table,
      status: 'seated',
      currentOrderId: savedOrder.id,
      currentGuestCount: params.guestCount,
      seatedAt: nowIso,
    });

    setCurrentOrder(savedOrder);
    setCurrentRegisterOrderId(savedOrder.id);
    navigateTo('register');
    showToast(
      `Seated ${params.customerName || 'Walk-in'}, party of ${params.guestCount}, at Table ${params.tableNumber}.`,
      'success'
    );
  };

  const handleStartOrderForCustomer = (customer: Customer) => {
    const mode = settings.defaultOrderType || 'takeaway';
    const availTable =
      mode === 'dine_in'
        ? tables.find((t) => t.status === 'available')?.number ?? 1
        : null;
    const newDraft = createDraftOrder(
      mode,
      availTable,
      mode === 'dine_in' ? 2 : 1,
      customer,
      null,
      false
    );
    const saved = saveOrder(newDraft);
    setCurrentOrder(saved);
    setCurrentRegisterOrderId(saved.id);
    navigateTo('register');
    showToast(`Started new order for ${customer.name}`, 'info');
  };

  const handleBumpLines = (orderId: string, lineIds: string[]) => {
    const readyOrder = bumpLines(orderId, lineIds);
    if (readyOrder) {
      const target =
        readyOrder.type === 'dine_in' && readyOrder.tableNumber !== null
          ? `T${readyOrder.tableNumber}`
          : 'Takeaway';
      showToast(
        `${readyOrder.orderNumber} · ${target} is ready for pickup.`,
        'success'
      );
    }
  };

  const activeTicketsCount = useMemo(
    () => buildTickets(orders, menuItems).activeTickets.length,
    [orders, menuItems]
  );

  const openOrdersCount = useMemo(
    () =>
      orders.filter(
        (o) =>
          o.serviceStatus !== 'closed' &&
          o.serviceStatus !== 'canceled' &&
          o.serviceStatus !== 'draft'
      ).length,
    [orders]
  );

  const inventoryAlertCount = useMemo(
    () =>
      menuItems.filter(
        (m) =>
          !m.archived &&
          m.trackStock &&
          (stockStatus(m) === 'low' || stockStatus(m) === 'out')
      ).length,
    [menuItems]
  );

  const happyHourLive = useMemo(
    () => activeScheduledRules(discountRules, now).length > 0,
    [discountRules, now]
  );

  const activeMenuCount = useMemo(
    () => menuItems.filter((m) => !m.archived).length,
    [menuItems]
  );

  const activePhotoCount = useMemo(
    () =>
      menuItems.filter(
        (m) =>
          !m.archived && typeof m.image === 'string' && m.image.trim().length > 0
      ).length,
    [menuItems]
  );

  const handleSyncBundledMenu = () => {
    const summary = syncBundledMenu();
    const parts: string[] = [];
    if (summary.addedItems > 0) parts.push(`${summary.addedItems} added`);
    if (summary.updatedItems > 0) parts.push(`${summary.updatedItems} updated`);
    if (summary.archivedItems > 0)
      parts.push(`${summary.archivedItems} archived`);
    const detail = parts.length > 0 ? parts.join(', ') : 'already up to date';
    showToast(
      `Bundled menu synced: ${detail}${
        summary.photosCount > 0 ? ` (${summary.photosCount} photos)` : ''
      }.`,
      'success'
    );
  };

  const handleImportBackup = (rawJson: string) => {
    const res = importFullBackup(rawJson);
    if (res.ok) {
      const fresh = createFreshRegisterDraft();
      setCurrentOrder(fresh);
      setCurrentRegisterOrderId('');
    }
    return res;
  };

  return (
    <div className="min-h-screen flex bg-[#F7F6F3] text-[#282824] font-sans antialiased selection:bg-[#EDF3E4] selection:text-[#3D580B]">
      <Navigation
        activeNav={route.nav}
        onSelectNav={navigateTo}
        restaurantName={settings.name}
        operators={operators}
        activeOperator={activeOperator}
        onSelectOperator={(opId) => setActiveOperatorId(opId)}
        currentShift={currentShift}
        openOrdersCount={openOrdersCount}
        activeTicketsCount={activeTicketsCount}
        inventoryAlertCount={inventoryAlertCount}
        happyHourLive={happyHourLive}
        onOpenUpdates={() => setIsUpdatesModalOpen(true)}
        hasUpdateAvailable={Boolean(updater.pendingUpdate?.available)}
        isUpdating={updater.isBusy}
      >
        <div className="flex-1 flex flex-col h-[calc(100vh-56px)] overflow-hidden">
          {route.nav === 'register' && (
            <RegisterView
              currentOrder={currentOrder}
              lastCompletedOrder={lastCompletedOrder}
              menuItems={menuItems}
              categories={categories}
              modifierGroups={modifierGroups}
              tables={tables}
              customers={customers}
              operators={operators}
              activeOperator={activeOperator}
              settings={settings}
              currentShift={currentShift}
              discountRules={discountRules}
              onSaveSettings={handleSaveSettings}
              onUpdateOrder={handleUpdateCurrentOrder}
              onHoldOrder={handleHoldOrder}
              onSendOrder={handleSendOrder}
              onRecordPayment={handleRecordOrderPayment}
              onCloseOrder={handleCloseOrder}
              onOpenReceipt={(ord) => setReceiptOrder(ord)}
              onShowToast={showToast}
            />
          )}

          {route.nav === 'orders' && (
            <OrdersView
              orders={orders}
              operators={operators}
              settings={settings}
              activeOperator={activeOperator}
              currentShift={currentShift}
              onSelectOrderForRegister={handleSelectOrderForRegister}
              onUpdateOrder={(ord) => saveOrder(ord)}
              onOpenReceipt={(ord) => setReceiptOrder(ord)}
              onShowToast={showToast}
            />
          )}

          {route.nav === 'kitchen' && (
            <KitchenView
              orders={orders}
              menuItems={menuItems}
              modifierGroups={modifierGroups}
              settings={settings}
              onBumpLines={handleBumpLines}
              onUnbumpLines={unbumpLines}
              onShowToast={showToast}
              onNavigateRegister={() => navigateTo('register')}
            />
          )}

          {route.nav === 'tables' && (
            <TablesView
              tables={tables}
              orders={orders}
              activeOperator={activeOperator}
              onUpdateTable={(t) => saveTable(t)}
              onUpdateTablesBatch={(batch) => saveTablesBatch(batch)}
              onUpdateOrder={(ord) => saveOrder(ord)}
              onSeatParty={handleSeatParty}
              onOpenOrderInRegister={handleSelectOrderForRegister}
              onShowToast={showToast}
            />
          )}

          {route.nav === 'menu' && (
            <MenuView
              menuItems={menuItems}
              categories={categories}
              modifierGroups={modifierGroups}
              onSaveMenuItem={(item) => saveMenuItem(item)}
              onSaveCategory={(cat) => saveCategory(cat)}
              onSaveCategoriesBatch={(batch) => saveCategoriesBatch(batch)}
              onSaveModifierGroup={(group) => saveModifierGroup(group)}
              onApplyStockChanges={applyStockChanges}
              onShowToast={showToast}
            />
          )}

          {route.nav === 'inventory' && (
            <InventoryView
              menuItems={menuItems}
              stockLog={stockLog}
              onApplyStockChanges={applyStockChanges}
              onSaveMenuItem={saveMenuItem}
              onShowToast={showToast}
            />
          )}

          {route.nav === 'discounts' && (
            <DiscountsView
              discountRules={discountRules}
              categories={categories}
              menuItems={menuItems}
              orders={orders}
              orderHistory={orderHistory}
              settings={settings}
              onSaveRule={saveDiscountRule}
              onDeleteRule={deleteDiscountRule}
              onSaveSettings={handleSaveSettings}
              onShowToast={showToast}
            />
          )}

          {route.nav === 'customers' && (
            <CustomersView
              customers={customers}
              orders={orders}
              onSaveCustomer={(c) => saveCustomer(c)}
              onStartOrderForCustomer={handleStartOrderForCustomer}
              onViewOrderDetail={(ord) => setReceiptOrder(ord)}
              onShowToast={showToast}
            />
          )}

          {route.nav === 'reports' && (
            <Suspense fallback={null}>
              <ReportsView
                orders={orders}
                orderHistory={orderHistory}
                shifts={shifts}
                menuItems={menuItems}
                categories={categories}
                settings={settings}
                initialZOpen={Boolean(route.zReportToday)}
                onShowToast={showToast}
              />
            </Suspense>
          )}

          {route.nav === 'shifts' && (
            <ShiftsView
              shifts={shifts}
              currentShift={currentShift}
              activeOperator={activeOperator}
              orders={orders}
              orderHistory={orderHistory}
              onOpenShift={(float, notes) => openShift(float, notes)}
              onCloseShift={(counted, notes, expectedOverride) =>
                closeShift(counted, notes, expectedOverride)
              }
              onAddCashMovement={(type, amount, reason) =>
                addCashMovement(type, amount, reason)
              }
              onShowToast={showToast}
            />
          )}

          {route.nav === 'settings' && (
            <SettingsView
              settings={settings}
              operators={operators}
              storageBytesUsed={storageBytesUsed}
              updater={updater}
              menuItemCount={activeMenuCount}
              photoCount={activePhotoCount}
              onSyncBundledMenu={handleSyncBundledMenu}
              onSaveSettings={handleSaveSettings}
              onSaveOperators={(ops) => saveOperators(ops)}
              onExportCSV={(type) => exportCSV(type)}
              onExportFullBackup={exportFullBackup}
              onImportFullBackup={handleImportBackup}
              onResetDemoData={() => {
                const seed = resetAllData();
                const seededReg = seed.orders.find(
                  (o) => o.id === seed.currentRegisterOrderId
                );
                if (seededReg) {
                  setCurrentOrder(seededReg);
                } else {
                  setCurrentOrder(createFreshRegisterDraft(seed.settings));
                }
                setLastCompletedOrder(null);
                showToast(
                  'Zuno Star Cafe menu restored and orders cleared',
                  'success'
                );
              }}
              onShowToast={showToast}
            />
          )}
        </div>
      </Navigation>

      <ReceiptModal
        isOpen={receiptOrder !== null}
        order={receiptOrder}
        settings={settings}
        onClose={() => setReceiptOrder(null)}
      />

      <UpdatesModal
        open={isUpdatesModalOpen}
        onClose={() => setIsUpdatesModalOpen(false)}
        updater={updater}
        menuItemCount={activeMenuCount}
        photoCount={activePhotoCount}
        onSyncBundledMenu={handleSyncBundledMenu}
      />

      <Toast toasts={toasts} onDismiss={removeToast} />
    </div>
  );
}

export function App() {
  return (
    <ErrorBoundary>
      <AppContent />
    </ErrorBoundary>
  );
}

export default App;
