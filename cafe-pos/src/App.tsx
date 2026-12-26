import { lazy, Suspense, useEffect, useMemo, useState } from 'react';
import {
  ActiveNav,
  Customer,
  MenuItem,
  Order,
  OrderLine,
  Route,
  StockChange,
} from './types';
import { registerQuotaErrorHandler, useStorage } from './storage';
import { buildTickets } from './lib/kds';
import { activeScheduledRules } from './lib/discounts';
import { canSend, stockStatus } from './lib/stock';
import { useNow } from './hooks/useNow';
import { useAppUpdater } from './hooks/useAppUpdater';
import { Navigation } from './components/Navigation';
import { RegisterView } from './components/RegisterView';
import { OrdersView } from './components/OrdersView';
import { KitchenView } from './components/kitchen/KitchenView';
import { TablesView } from './components/TablesView';
import { ReservationsView } from './components/reservations/ReservationsView';
import { MenuView } from './components/MenuView';
import { InventoryView } from './components/inventory/InventoryView';
import { DiscountsView } from './components/discounts/DiscountsView';
import { CustomersView } from './components/CustomersView';
import { ShiftsView } from './components/ShiftsView';
import { SettingsView } from './components/SettingsView';
import { ReceiptModal } from './components/ReceiptModal';
import { UpdatesModal } from './components/UpdatesModal';
import { Toast, ToastMessage } from './components/Toast';

const Landing = lazy(() =>
  import('./components/landing/Landing').then((m) => ({ default: m.Landing }))
);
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
  reservations: 'Reservations',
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

export function App() {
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
    reservations,
    waitlist,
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
    saveReservation,
    saveWaitlistEntry,
    saveDiscountRule,
    deleteDiscountRule,
    applyStockChanges,
    bumpLines,
    unbumpLines,
    exportCSV,
    syncBundledMenu,
    resetAllData,
  } = useStorage();

  const [route, setRoute] = useState<Route>(() => parseHashRoute());
  const now = useNow(30000);

  const [currentOrder, setCurrentOrder] = useState<Order>(() => {
    const byId = currentRegisterOrderId
      ? orders.find((o) => o.id === currentRegisterOrderId)
      : undefined;
    if (byId && byId.serviceStatus !== 'closed' && byId.serviceStatus !== 'canceled') {
      return byId;
    }
    const existingDraft = orders.find((o) => o.serviceStatus === 'draft');
    if (existingDraft) return existingDraft;
    return createDraftOrder('dine_in', 1, 2, null, null, false);
  });

  useEffect(() => {
    if (currentOrder.orderNumber === `${settings.receiptPrefix}${settings.nextReceiptNumber}`) {
      saveSettings({
        ...settings,
        nextReceiptNumber: settings.nextReceiptNumber + 1,
      });
    }
  }, [currentOrder.orderNumber, settings, saveSettings]);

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
        'Local storage is full. Export your CSVs from Settings, then reset data.',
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
    if (route.kind === 'landing') {
      document.title = 'Zuno Café POS';
    } else {
      document.title = `${NAV_TITLES[route.nav]} · Zuno Café POS`;
    }
    window.scrollTo(0, 0);
    const timer = window.setTimeout(() => {
      document.getElementById('view-title')?.focus({ preventScroll: true });
    }, 20);
    return () => window.clearTimeout(timer);
  }, [route]);

  const navigateTo = (nav: ActiveNav) => {
    window.location.hash = `#/${nav}`;
  };

  // Keep current order in step with storage
  useEffect(() => {
    if (currentOrder) {
      const match = orders.find((o) => o.id === currentOrder.id);
      if (match) {
        setCurrentOrder(match);
      }
    }
  }, [orders]); // eslint-disable-line react-hooks/exhaustive-deps

  const handleUpdateCurrentOrder = (updated: Order) => {
    const saved = saveOrder(updated);
    setCurrentOrder(saved);
    setCurrentRegisterOrderId(saved.id);
  };

  const handleHoldOrder = (order: Order) => {
    saveOrder(order);
    showToast(`Order ${order.orderNumber} saved as draft`, 'info');
    const newDraft = createDraftOrder('dine_in', null, 2);
    setCurrentOrder(newDraft);
    setCurrentRegisterOrderId(newDraft.id);
  };

  const handleSendOrder = (order: Order, newlySentLines: OrderLine[]): boolean => {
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
        note: order.orderNumber,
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
        } else if (nextQty > 0 && nextQty <= m.lowStockAt && m.stockOnHand > m.lowStockAt) {
          showToast(`${m.name} is running low: ${nextQty} left.`, 'warning');
        }
      }
    }

    return true;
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
    saveOrder(closedOrder);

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
    }

    showToast(`Order ${order.orderNumber} closed. Table set to Needs cleaning.`, 'success');
    const newDraft = createDraftOrder('dine_in', null, 2);
    setCurrentOrder(newDraft);
    setCurrentRegisterOrderId(newDraft.id);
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
    reservationId?: string;
    waitlistId?: string;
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
      params.reservationId || null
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

    if (params.reservationId) {
      const res = reservations.find((r) => r.id === params.reservationId);
      if (res) {
        saveReservation({
          ...res,
          status: 'seated',
          seatedAt: nowIso,
          tableId: table.id,
          orderId: savedOrder.id,
        });
      }
    }

    if (params.waitlistId) {
      const wl = waitlist.find((w) => w.id === params.waitlistId);
      if (wl) {
        saveWaitlistEntry({
          ...wl,
          status: 'seated',
          seatedAt: nowIso,
          tableId: table.id,
        });
      }
    }

    setCurrentOrder(savedOrder);
    setCurrentRegisterOrderId(savedOrder.id);
    navigateTo('register');
    showToast(
      `Seated ${params.customerName || 'Walk-in'}, party of ${params.guestCount}, at Table ${params.tableNumber}.`,
      'success'
    );
  };

  const handleStartOrderForCustomer = (customer: Customer) => {
    const newDraft = createDraftOrder('dine_in', null, 2, customer, null);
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
      showToast(`${readyOrder.orderNumber} · ${target} is ready for the pass.`, 'success');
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

  const waitlistCount = useMemo(
    () => waitlist.filter((w) => w.status === 'waiting' || w.status === 'notified').length,
    [waitlist]
  );

  const inventoryAlertCount = useMemo(
    () =>
      menuItems.filter(
        (m) => !m.archived && m.trackStock && (stockStatus(m) === 'low' || stockStatus(m) === 'out')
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
        (m) => !m.archived && typeof m.image === 'string' && m.image.trim().length > 0
      ).length,
    [menuItems]
  );

  const handleSyncBundledMenu = () => {
    const summary = syncBundledMenu();
    const parts: string[] = [];
    if (summary.addedItems > 0) parts.push(`${summary.addedItems} added`);
    if (summary.updatedItems > 0) parts.push(`${summary.updatedItems} updated`);
    if (summary.archivedItems > 0) parts.push(`${summary.archivedItems} archived`);
    const detail = parts.length > 0 ? parts.join(', ') : 'already up to date';
    showToast(
      `Bundled menu synced: ${detail}${summary.photosCount > 0 ? ` (${summary.photosCount} photos)` : ''}.`,
      'success'
    );
  };

  if (route.kind === 'landing') {
    return (
      <Suspense fallback={null}>
        <Landing
          orderHistory={orderHistory}
          orders={orders}
          menuItems={menuItems}
          categories={categories}
          shifts={shifts}
          settings={settings}
          onNavigate={navigateTo}
        />
      </Suspense>
    );
  }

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
        waitlistCount={waitlistCount}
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
              onSaveSettings={saveSettings}
              onUpdateOrder={handleUpdateCurrentOrder}
              onHoldOrder={handleHoldOrder}
              onSendOrder={handleSendOrder}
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
              reservations={reservations}
              activeOperator={activeOperator}
              settings={settings}
              onUpdateTable={(t) => saveTable(t)}
              onUpdateTablesBatch={(batch) => saveTablesBatch(batch)}
              onUpdateOrder={(ord) => saveOrder(ord)}
              onSeatParty={handleSeatParty}
              onOpenOrderInRegister={handleSelectOrderForRegister}
              onShowToast={showToast}
            />
          )}

          {route.nav === 'reservations' && (
            <ReservationsView
              reservations={reservations}
              waitlist={waitlist}
              tables={tables}
              customers={customers}
              orders={orders}
              onSaveReservation={saveReservation}
              onSaveWaitlistEntry={saveWaitlistEntry}
              onSeatParty={handleSeatParty}
              onOpenOrder={handleSelectOrderForRegister}
              onOpenCustomer={() => navigateTo('customers')}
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
              onSaveSettings={saveSettings}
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
              />
            </Suspense>
          )}

          {route.nav === 'shifts' && (
            <ShiftsView
              shifts={shifts}
              currentShift={currentShift}
              activeOperator={activeOperator}
              orders={orders}
              onOpenShift={(float, notes) => openShift(float, notes)}
              onCloseShift={(counted, notes) => closeShift(counted, notes)}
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
              onSaveSettings={(s) => saveSettings(s)}
              onSaveOperators={(ops) => saveOperators(ops)}
              onExportCSV={(type) => exportCSV(type)}
              onResetDemoData={() => {
                const seed = resetAllData();
                const l6 = seed.orders.find((o) => o.id === seed.currentRegisterOrderId);
                if (l6) {
                  setCurrentOrder(l6);
                } else {
                  setCurrentOrder(createDraftOrder('dine_in', null, 2));
                }
                showToast('Zuno Café menu restored and orders cleared', 'success');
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

export default App;
