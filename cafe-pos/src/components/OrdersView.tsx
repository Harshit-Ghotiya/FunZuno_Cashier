import { useState, useMemo } from 'react';
import { 
  Order, 
  Operator, 
  RestaurantSettings, 
  ServiceStatus, 
  PaymentStatus, 
  Shift,
  RefundRecord
} from '../types';
import { formatCents, formatDateTime, formatTime } from '../storage';
import { formatPaymentMethodLabel, printKitchenTicket } from '../lib/printer';
import { OrderTotals } from './OrderTotals';
import {
  Search,
  ExternalLink,
  Printer,
  RotateCcw,
  XCircle,
  ChefHat,
  ChevronLeft,
  ChevronRight,
  AlertTriangle,
  Clock,
} from 'lucide-react';

interface OrdersViewProps {
  orders: Order[];
  operators: Operator[];
  settings: RestaurantSettings;
  activeOperator: Operator;
  currentShift: Shift | undefined;
  onSelectOrderForRegister: (order: Order) => void;
  onUpdateOrder: (updated: Order) => void;
  onOpenReceipt: (order: Order) => void;
  onShowToast: (
    msg: string,
    type?: 'success' | 'warning' | 'error' | 'info'
  ) => void;
}

type OrderTab = 'open' | 'held' | 'closed';

export function OrdersView({
  orders,
  operators,
  settings,
  activeOperator,
  currentShift,
  onSelectOrderForRegister,
  onUpdateOrder,
  onOpenReceipt,
  onShowToast,
}: OrdersViewProps) {
  // Main view tabs: Open, Held, Closed
  const [activeTab, setActiveTab] = useState<OrderTab>('open');

  // Compact Preparation List toggle for open orders
  const [showPrepList, setShowPrepList] = useState(false);

  // Search & Filters
  const [searchQuery, setSearchQuery] = useState('');
  const [typeFilter, setTypeFilter] = useState<'all' | 'dine_in' | 'takeaway'>('all');
  const [serviceStatusFilter, setServiceStatusFilter] = useState<string>('all');
  const [paymentStatusFilter, setPaymentStatusFilter] = useState<string>('all');
  const [operatorFilter, setOperatorFilter] = useState<string>('all');

  // Pagination (25 rows per page)
  const [currentPage, setCurrentPage] = useState(1);
  const rowsPerPage = 25;

  // Selected order for Detail Drawer
  const [selectedOrder, setSelectedOrder] = useState<Order | null>(null);

  // Refund Modal State
  const [isRefundModalOpen, setIsRefundModalOpen] = useState(false);
  const [refundAmountInput, setRefundAmountInput] = useState('');
  const [refundMethod, setRefundMethod] = useState<'cash' | 'upi' | 'card'>('cash');
  const [refundReason, setRefundReason] = useState('');
  const [printingKotId, setPrintingKotId] = useState<string | null>(null);

  const handlePrintKot = async (order: Order) => {
    setPrintingKotId(order.id);
    try {
      const res = await printKitchenTicket(order, settings);
      onShowToast(res.message, res.ok ? 'success' : 'warning');
    } catch (err) {
      onShowToast(
        err instanceof Error ? err.message : 'Failed to print KOT',
        'error'
      );
    } finally {
      setPrintingKotId(null);
    }
  };

  // Cancel Confirmation Modal State
  const [isCancelConfirmOpen, setIsCancelConfirmOpen] = useState(false);

  // Filter orders by tab
  const tabFilteredOrders = useMemo(() => {
    return orders.filter((order) => {
      if (activeTab === 'open') {
        return (
          order.serviceStatus !== 'closed' &&
          order.serviceStatus !== 'canceled' &&
          order.serviceStatus !== 'draft'
        );
      }
      if (activeTab === 'held') {
        return order.serviceStatus === 'draft';
      }
      if (activeTab === 'closed') {
        return (
          order.serviceStatus === 'closed' ||
          order.serviceStatus === 'canceled'
        );
      }
      return true;
    });
  }, [orders, activeTab]);

  // Apply search & advanced filters
  const filteredOrders = useMemo(() => {
    return tabFilteredOrders.filter((order) => {
      // Search
      const q = searchQuery.toLowerCase().trim();
      const matchesSearch =
        !q ||
        order.orderNumber.toLowerCase().includes(q) ||
        (order.tableNumber !== null && `table ${order.tableNumber}`.includes(q)) ||
        (order.customerName && order.customerName.toLowerCase().includes(q));

      if (!matchesSearch) return false;

      // Type
      if (typeFilter !== 'all' && order.type !== typeFilter) return false;

      // Service status
      if (serviceStatusFilter !== 'all' && order.serviceStatus !== serviceStatusFilter) return false;

      // Payment status
      if (paymentStatusFilter !== 'all' && order.paymentStatus !== paymentStatusFilter) return false;

      // Operator
      if (operatorFilter !== 'all' && order.operatorId !== operatorFilter) return false;

      return true;
    }).sort((a, b) => new Date(b.openedAt).getTime() - new Date(a.openedAt).getTime());
  }, [
    tabFilteredOrders,
    searchQuery,
    typeFilter,
    serviceStatusFilter,
    paymentStatusFilter,
    operatorFilter,
  ]);

  // Paginated slice
  const totalPages = Math.max(1, Math.ceil(filteredOrders.length / rowsPerPage));
  const paginatedOrders = useMemo(() => {
    const start = (currentPage - 1) * rowsPerPage;
    return filteredOrders.slice(start, start + rowsPerPage);
  }, [filteredOrders, currentPage, rowsPerPage]);

  // Prep List Orders (active non-closed orders with sent items)
  const prepOrders = useMemo(() => {
    return orders
      .filter(
        (o) =>
          o.serviceStatus === 'sent' ||
          o.serviceStatus === 'preparing' ||
          o.serviceStatus === 'ready'
      )
      .sort((a, b) => new Date(a.openedAt).getTime() - new Date(b.openedAt).getTime());
  }, [orders]);

  // Advance Service State handler (for prep list)
  const handleAdvanceServiceState = (order: Order, nextState: ServiceStatus) => {
    const now = new Date().toISOString();
    const actionDesc =
      nextState === 'preparing'
        ? 'Kitchen started preparation'
        : nextState === 'ready'
        ? 'Kitchen marked order ready for service'
        : nextState === 'served'
        ? 'Order marked served to table/guest'
        : `Service state set to ${nextState}`;

    const updated: Order = {
      ...order,
      serviceStatus: nextState,
      timeline: [
        ...order.timeline,
        {
          timestamp: now,
          description: actionDesc,
          operatorName: activeOperator.name,
        },
      ],
    };

    onUpdateOrder(updated);
    if (selectedOrder && selectedOrder.id === order.id) {
      setSelectedOrder(updated);
    }
    onShowToast(`Order ${order.orderNumber}: ${nextState}`, 'success');
  };

  // Record Refund
  const handleOpenRefundModal = (order: Order) => {
    const remainingRefundableCents = order.amountPaidCents - order.refundedAmountCents;
    setRefundAmountInput(
      remainingRefundableCents % 100 === 0
        ? String(remainingRefundableCents / 100)
        : (remainingRefundableCents / 100).toFixed(2)
    );
    setRefundReason('');
    setRefundMethod('cash');
    setIsRefundModalOpen(true);
  };

  const handleConfirmRefund = () => {
    if (!selectedOrder) return;
    const remainingRefundableCents = selectedOrder.amountPaidCents - selectedOrder.refundedAmountCents;
    const parsedAmountCents = Math.round(parseFloat(refundAmountInput || '0') * 100);

    if (isNaN(parsedAmountCents) || parsedAmountCents <= 0) {
      onShowToast('Enter a valid positive refund amount', 'error');
      return;
    }

    if (parsedAmountCents > remainingRefundableCents) {
      onShowToast(`Refund cannot exceed paid balance of ${formatCents(remainingRefundableCents)}`, 'error');
      return;
    }

    if (!refundReason.trim()) {
      onShowToast('A specific reason is required for refunds', 'error');
      return;
    }

    const now = new Date().toISOString();
    const refundRec: RefundRecord = {
      id: `ref-${Date.now()}`,
      timestamp: now,
      shiftId: currentShift?.id || null,
      amountCents: parsedAmountCents,
      method: refundMethod,
      reason: refundReason.trim(),
      operatorId: activeOperator.id,
      operatorName: activeOperator.name,
    };

    const newRefundedTotal = selectedOrder.refundedAmountCents + parsedAmountCents;
    const nextPaymentStatus: PaymentStatus =
      newRefundedTotal >= selectedOrder.amountPaidCents
        ? 'refunded'
        : 'partially_refunded';

    const updated: Order = {
      ...selectedOrder,
      refundedAmountCents: newRefundedTotal,
      paymentStatus: nextPaymentStatus,
      refunds: [...selectedOrder.refunds, refundRec],
      timeline: [
        ...selectedOrder.timeline,
        {
          timestamp: now,
          description: `Recorded ${formatPaymentMethodLabel(refundMethod)} refund of ${formatCents(parsedAmountCents)}: ${refundReason.trim()}`,
          operatorName: activeOperator.name,
        },
      ],
    };

    onUpdateOrder(updated);
    setSelectedOrder(updated);
    setIsRefundModalOpen(false);
    onShowToast(`Refund of ${formatCents(parsedAmountCents)} recorded`, 'success');
  };

  // Cancel order (allowed only if unpaid and not closed)
  const handleCancelOrder = () => {
    if (!selectedOrder) return;
    if (selectedOrder.amountPaidCents > 0) {
      onShowToast('Paid orders cannot simply be canceled. Use Record Refund.', 'error');
      return;
    }

    const now = new Date().toISOString();
    const updated: Order = {
      ...selectedOrder,
      serviceStatus: 'canceled',
      closedAt: now,
      timeline: [
        ...selectedOrder.timeline,
        {
          timestamp: now,
          description: 'Order canceled by operator',
          operatorName: activeOperator.name,
        },
      ],
    };

    onUpdateOrder(updated);
    setSelectedOrder(updated);
    setIsCancelConfirmOpen(false);
    onShowToast(`Order ${selectedOrder.orderNumber} canceled`, 'warning');
  };

  // Status Badge helper
  const renderStatusBadge = (status: ServiceStatus) => {
    switch (status) {
      case 'draft':
        return (
          <span className="px-2 py-0.5 rounded text-[12px] font-semibold bg-[#FFF2D1] text-[#825400] border border-[#825400]/20">
            Draft / Held
          </span>
        );
      case 'sent':
        return (
          <span className="px-2 py-0.5 rounded text-[12px] font-semibold bg-[#EDF3E4] text-[#3D580B] border border-[#3D580B]/20">
            Sent
          </span>
        );
      case 'preparing':
        return (
          <span className="px-2 py-0.5 rounded text-[12px] font-semibold bg-[#FFF2D1] text-[#825400] border border-[#825400]/20">
            Preparing
          </span>
        );
      case 'ready':
        return (
          <span className="px-2 py-0.5 rounded text-[12px] font-semibold bg-[#EAF5EE] text-[#256044] border border-[#256044]/20">
            Ready
          </span>
        );
      case 'served':
        return (
          <span className="px-2 py-0.5 rounded text-[12px] font-semibold bg-[#EAF5EE] text-[#256044] border border-[#256044]/20">
            Served
          </span>
        );
      case 'closed':
        return (
          <span className="px-2 py-0.5 rounded text-[12px] font-semibold bg-[#F7F6F3] text-[#63635D] border border-[#DEDFD8]">
            Closed
          </span>
        );
      case 'canceled':
        return (
          <span className="px-2 py-0.5 rounded text-[12px] font-semibold bg-[#FDECEC] text-[#AD3030] border border-[#AD3030]/20">
            Canceled
          </span>
        );
    }
  };

  const renderPaymentBadge = (status: PaymentStatus) => {
    switch (status) {
      case 'unpaid':
        return (
          <span className="px-2 py-0.5 rounded text-[12px] font-semibold bg-[#FDECEC] text-[#AD3030] border border-[#AD3030]/20">
            Unpaid
          </span>
        );
      case 'partially_paid':
        return (
          <span className="px-2 py-0.5 rounded text-[12px] font-semibold bg-[#FFF2D1] text-[#825400] border border-[#825400]/20">
            Partially paid
          </span>
        );
      case 'paid':
        return (
          <span className="px-2 py-0.5 rounded text-[12px] font-semibold bg-[#EAF5EE] text-[#256044] border border-[#256044]/20">
            Paid
          </span>
        );
      case 'partially_refunded':
        return (
          <span className="px-2 py-0.5 rounded text-[12px] font-semibold bg-[#FFF2D1] text-[#825400] border border-[#825400]/20">
            Partially refunded
          </span>
        );
      case 'refunded':
        return (
          <span className="px-2 py-0.5 rounded text-[12px] font-semibold bg-[#FDECEC] text-[#AD3030] border border-[#AD3030]/20">
            Refunded
          </span>
        );
    }
  };

  return (
    <div className="flex-1 flex flex-col p-4 lg:p-6 max-w-[1440px] w-full mx-auto overflow-y-auto">
      {/* Title & Primary Actions Row */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3 pb-4 border-b border-[#DEDFD8]">
        <div>
          <h1 className="text-[24px] font-semibold text-[#282824] leading-tight">
            Orders
          </h1>
          <p className="text-[13px] text-[#63635D] mt-0.5">
            Real-time shift orders, table tickets, and historical records
          </p>
        </div>

        {/* View mode toggle: Standard Table vs Kitchen Preparation List */}
        <div className="flex items-center gap-2">
          {activeTab === 'open' && (
            <button
              onClick={() => setShowPrepList(!showPrepList)}
              className={`h-[40px] px-3.5 rounded-md border text-[13px] font-semibold flex items-center gap-2 transition-colors ${
                showPrepList
                  ? 'bg-[#EDF3E4] border-[#3D580B] text-[#3D580B]'
                  : 'bg-[#FFFFFF] border-[#DEDFD8] text-[#282824] hover:bg-[#F7F6F3]'
              }`}
            >
              <ChefHat className="w-4 h-4" />
              {showPrepList ? 'Hide Prep List' : 'Prep List View'}
            </button>
          )}
        </div>
      </div>

      {/* Preparation List Panel (Optional toggle on Open orders) */}
      {showPrepList && activeTab === 'open' && (
        <div className="my-4 p-4 rounded-lg bg-[#FFFFFF] border border-[#DEDFD8] flex flex-col gap-4">
          <div className="flex items-center justify-between border-b border-[#DEDFD8] pb-3">
            <div className="flex items-center gap-2">
              <ChefHat className="w-5 h-5 text-[#3D580B]" />
              <h2 className="font-semibold text-[17px] text-[#282824]">
                Active Kitchen Preparation Tickets ({prepOrders.length})
              </h2>
            </div>
            <span className="text-[12px] text-[#63635D]">
              Sorted oldest first for timely service
            </span>
          </div>

          {prepOrders.length === 0 ? (
            <p className="text-[14px] text-[#63635D] py-4 text-center">
              No orders currently in the kitchen queue.
            </p>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
              {prepOrders.map((order) => {
                const unvoidedLines = order.lines.filter((l) => !l.voided);
                return (
                  <div
                    key={order.id}
                    className="p-3.5 rounded-lg border border-[#DEDFD8] bg-[#F7F6F3] flex flex-col justify-between gap-3 text-[13px]"
                  >
                    <div>
                      {/* Ticket header */}
                      <div className="flex items-center justify-between pb-2 border-b border-[#DEDFD8]">
                        <span className="font-bold text-[15px] text-[#282824]">
                          {order.orderNumber}
                        </span>
                        <div className="flex items-center gap-1.5">
                          <span className="font-semibold text-[#63635D]">
                            {order.type === 'dine_in' ? `T${order.tableNumber}` : 'Takeaway'}
                          </span>
                          {renderStatusBadge(order.serviceStatus)}
                        </div>
                      </div>

                      {/* Elapsed Age */}
                      <div className="text-[11px] text-[#63635D] flex items-center gap-1 mt-1 mb-2">
                        <Clock className="w-3 h-3" />
                        <span>Opened: {formatTime(order.openedAt)}</span>
                      </div>

                      {/* Items & Modifiers (Never truncated) */}
                      <div className="flex flex-col gap-1.5 pt-1">
                        {unvoidedLines.map((line) => (
                          <div key={line.id} className="leading-tight">
                            <span className="font-bold text-[#282824]">
                              {line.quantity}x {line.nameSnapshot}
                            </span>
                            {line.selectedModifiers.map((m, idx) => (
                              <span key={idx} className="block text-[11px] text-[#63635D] pl-3">
                                • {m.optionName}
                              </span>
                            ))}
                            {line.lineNote && (
                              <span className="block text-[11px] text-[#3D580B] italic pl-3">
                                "{line.lineNote}"
                              </span>
                            )}
                          </div>
                        ))}
                      </div>

                      {/* Kitchen Preparation Note */}
                      {order.prepNote && (
                        <div className="mt-2.5 p-2 rounded bg-[#FFF2D1] border border-[#825400]/20 text-[12px] text-[#825400] font-medium">
                          Note: {order.prepNote}
                        </div>
                      )}
                    </div>

                    {/* Quick State Transition Actions */}
                    <div className="pt-2 border-t border-[#DEDFD8] flex items-center justify-between gap-2">
                      <button
                        onClick={() => setSelectedOrder(order)}
                        className="text-[12px] font-semibold text-[#63635D] hover:underline"
                      >
                        Details
                      </button>

                      {order.serviceStatus === 'sent' && (
                        <button
                          onClick={() => handleAdvanceServiceState(order, 'preparing')}
                          className="h-[34px] px-3 rounded bg-[#282824] text-white text-[12px] font-semibold hover:bg-black transition-colors"
                        >
                          Start preparing
                        </button>
                      )}

                      {order.serviceStatus === 'preparing' && (
                        <button
                          onClick={() => handleAdvanceServiceState(order, 'ready')}
                          className="h-[34px] px-3 rounded bg-[#3D580B] text-white text-[12px] font-semibold hover:bg-[#314609] transition-colors"
                        >
                          Mark ready
                        </button>
                      )}

                      {order.serviceStatus === 'ready' && (
                        <button
                          onClick={() => handleAdvanceServiceState(order, 'served')}
                          className="h-[34px] px-3 rounded bg-[#256044] text-white text-[12px] font-semibold hover:bg-[#1f5039] transition-colors"
                        >
                          Mark served
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Tabs: Open / Held / Closed */}
      <div className="flex items-center gap-2 my-4 border-b border-[#DEDFD8]">
        <button
          onClick={() => {
            setActiveTab('open');
            setCurrentPage(1);
          }}
          className={`h-[40px] px-4 font-semibold text-[14px] border-b-2 transition-colors -mb-[1px] ${
            activeTab === 'open'
              ? 'border-[#3D580B] text-[#3D580B]'
              : 'border-transparent text-[#63635D] hover:text-[#282824]'
          }`}
        >
          Open Orders (
          {orders.filter(
            (o) =>
              o.serviceStatus !== 'closed' &&
              o.serviceStatus !== 'canceled' &&
              o.serviceStatus !== 'draft'
          ).length}
          )
        </button>

        <button
          onClick={() => {
            setActiveTab('held');
            setCurrentPage(1);
          }}
          className={`h-[40px] px-4 font-semibold text-[14px] border-b-2 transition-colors -mb-[1px] ${
            activeTab === 'held'
              ? 'border-[#3D580B] text-[#3D580B]'
              : 'border-transparent text-[#63635D] hover:text-[#282824]'
          }`}
        >
          Held Drafts ({orders.filter((o) => o.serviceStatus === 'draft').length})
        </button>

        <button
          onClick={() => {
            setActiveTab('closed');
            setCurrentPage(1);
          }}
          className={`h-[40px] px-4 font-semibold text-[14px] border-b-2 transition-colors -mb-[1px] ${
            activeTab === 'closed'
              ? 'border-[#3D580B] text-[#3D580B]'
              : 'border-transparent text-[#63635D] hover:text-[#282824]'
          }`}
        >
          Closed / History (
          {orders.filter((o) => o.serviceStatus === 'closed' || o.serviceStatus === 'canceled').length}
          )
        </button>
      </div>

      {/* Filter Toolbar */}
      <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-5 gap-2.5 mb-4">
        {/* Search */}
        <div className="relative md:col-span-2">
          <Search className="w-4 h-4 text-[#63635D] absolute left-3 top-3.5" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => {
              setSearchQuery(e.target.value);
              setCurrentPage(1);
            }}
            placeholder="Search order #, table, customer..."
            className="h-[44px] pl-9 pr-3 w-full rounded-md border border-[#DEDFD8] bg-[#FFFFFF] text-[13px] focus:outline-none focus:ring-2 focus:ring-[#3D580B]"
          />
        </div>

        {/* Type Filter */}
        <select
          value={typeFilter}
          onChange={(e) => {
            setTypeFilter(e.target.value as any);
            setCurrentPage(1);
          }}
          className="h-[44px] px-3 rounded-md border border-[#DEDFD8] bg-[#FFFFFF] text-[13px] text-[#282824]"
        >
          <option value="all">All Service Types</option>
          <option value="dine_in">Dine-in Only</option>
          <option value="takeaway">Takeaway Only</option>
        </select>

        {/* Service Status Filter */}
        <select
          value={serviceStatusFilter}
          onChange={(e) => {
            setServiceStatusFilter(e.target.value);
            setCurrentPage(1);
          }}
          className="h-[44px] px-3 rounded-md border border-[#DEDFD8] bg-[#FFFFFF] text-[13px] text-[#282824]"
        >
          <option value="all">All Service States</option>
          <option value="draft">Draft / Held</option>
          <option value="sent">Sent</option>
          <option value="preparing">Preparing</option>
          <option value="ready">Ready</option>
          <option value="served">Served</option>
          <option value="closed">Closed</option>
          <option value="canceled">Canceled</option>
        </select>

        {/* Payment Status Filter */}
        <select
          value={paymentStatusFilter}
          onChange={(e) => {
            setPaymentStatusFilter(e.target.value);
            setCurrentPage(1);
          }}
          className="h-[44px] px-3 rounded-md border border-[#DEDFD8] bg-[#FFFFFF] text-[13px] text-[#282824]"
        >
          <option value="all">All Payment States</option>
          <option value="unpaid">Unpaid</option>
          <option value="partially_paid">Partially paid</option>
          <option value="paid">Paid</option>
          <option value="partially_refunded">Partially refunded</option>
          <option value="refunded">Refunded</option>
        </select>
      </div>

      {/* Orders Data Table */}
      <div className="bg-[#FFFFFF] rounded-lg border border-[#DEDFD8] overflow-hidden flex flex-col">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-[14px] border-collapse">
            <thead>
              <tr className="border-b border-[#DEDFD8] bg-[#F7F6F3] text-[12px] font-semibold text-[#63635D] uppercase tracking-wider">
                <th className="p-3.5">Order #</th>
                <th className="p-3.5">Opened</th>
                <th className="p-3.5">Type / Table</th>
                <th className="p-3.5">Guest / Customer</th>
                <th className="p-3.5 text-center">Items</th>
                <th className="p-3.5">Service State</th>
                <th className="p-3.5">Payment State</th>
                <th className="p-3.5 text-right">Total Due</th>
                <th className="p-3.5">Operator</th>
                <th className="p-3.5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#DEDFD8]">
              {paginatedOrders.length === 0 ? (
                <tr>
                  <td colSpan={10} className="p-8 text-center text-[#63635D]">
                    No orders matching the active criteria.
                  </td>
                </tr>
              ) : (
                paginatedOrders.map((order) => {
                  const itemCount = order.lines
                    .filter((l) => !l.voided)
                    .reduce((sum, l) => sum + l.quantity, 0);

                  return (
                    <tr
                      key={order.id}
                      className="hover:bg-[#F7F6F3]/80 transition-colors h-[56px]"
                    >
                      <td className="p-3.5 font-bold tabular-nums text-[#282824]">
                        {order.orderNumber}
                      </td>
                      <td className="p-3.5 text-[13px] text-[#63635D] tabular-nums">
                        {formatDateTime(order.openedAt)}
                      </td>
                      <td className="p-3.5 font-medium text-[#282824]">
                        {order.type === 'dine_in'
                          ? `Table ${order.tableNumber ?? 'N/A'}`
                          : 'Takeaway'}
                      </td>
                      <td className="p-3.5 text-[13px]">
                        {order.customerName ? (
                          <span className="font-medium text-[#282824]">
                            {order.customerName}
                          </span>
                        ) : (
                          <span className="text-[#63635D]">
                            {order.guestCount} {order.guestCount === 1 ? 'guest' : 'guests'}
                          </span>
                        )}
                      </td>
                      <td className="p-3.5 text-center tabular-nums font-semibold">
                        {itemCount}
                      </td>
                      <td className="p-3.5">{renderStatusBadge(order.serviceStatus)}</td>
                      <td className="p-3.5">{renderPaymentBadge(order.paymentStatus)}</td>
                      <td className="p-3.5 text-right font-bold tabular-nums text-[#282824]">
                        {formatCents(order.totalDueCents)}
                      </td>
                      <td className="p-3.5 text-[13px] text-[#63635D]">
                        {order.operatorName}
                      </td>
                      <td className="p-3.5 text-right">
                        <div className="flex items-center justify-end gap-1.5">
                          {/* Open in Register (for active orders) */}
                          {order.serviceStatus !== 'closed' &&
                            order.serviceStatus !== 'canceled' && (
                              <button
                                onClick={() => onSelectOrderForRegister(order)}
                                className="h-[32px] px-2.5 rounded border border-[#DEDFD8] bg-[#FFFFFF] text-[12px] font-semibold text-[#3D580B] hover:bg-[#EDF3E4] transition-colors"
                                title="Open order in Register without making a copy"
                              >
                                Open order
                              </button>
                            )}

                          {/* Quick Receipt & KOT */}
                          <button
                            type="button"
                            onClick={() => onOpenReceipt(order)}
                            className="h-[32px] px-2.5 rounded border border-[#DEDFD8] bg-[#FFFFFF] text-[12px] font-medium text-[#282824] hover:bg-[#F7F6F3] flex items-center gap-1"
                            title="Open receipt preview"
                          >
                            <Printer className="w-3.5 h-3.5" />
                            <span>Receipt</span>
                          </button>

                          <button
                            type="button"
                            disabled={printingKotId === order.id}
                            onClick={() => void handlePrintKot(order)}
                            className="h-[32px] px-2.5 rounded border border-[#DEDFD8] bg-[#FFFFFF] text-[12px] font-medium text-[#282824] hover:bg-[#F7F6F3] flex items-center gap-1 disabled:opacity-50"
                            title="Print kitchen token (KOT)"
                          >
                            <ChefHat className="w-3.5 h-3.5 text-[#3D580B]" />
                            <span>KOT</span>
                          </button>

                          {/* Detail View */}
                          <button
                            type="button"
                            onClick={() => setSelectedOrder(order)}
                            className="h-[32px] px-2.5 rounded border border-[#DEDFD8] bg-[#FFFFFF] text-[12px] font-medium text-[#282824] hover:bg-[#F7F6F3]"
                            title="View detailed receipt & audit history"
                          >
                            Details
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination Controls */}
        <div className="p-3 border-t border-[#DEDFD8] bg-[#F7F6F3] flex items-center justify-between text-[13px] text-[#63635D]">
          <span>
            Showing {(currentPage - 1) * rowsPerPage + 1} to{' '}
            {Math.min(currentPage * rowsPerPage, filteredOrders.length)} of{' '}
            {filteredOrders.length} orders
          </span>

          <div className="flex items-center gap-2">
            <button
              onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
              disabled={currentPage === 1}
              className="p-1.5 rounded border border-[#DEDFD8] bg-white disabled:opacity-40 hover:bg-[#F7F6F3]"
              aria-label="Previous page"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <span className="font-semibold tabular-nums text-[#282824]">
              Page {currentPage} of {totalPages}
            </span>
            <button
              onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
              disabled={currentPage === totalPages}
              className="p-1.5 rounded border border-[#DEDFD8] bg-white disabled:opacity-40 hover:bg-[#F7F6F3]"
              aria-label="Next page"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>

      {/* Order Detail Modal / Side Panel */}
      {selectedOrder && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 overflow-y-auto">
          <div 
            className="bg-[#FFFFFF] rounded-lg border border-[#DEDFD8] w-full max-w-4xl max-h-[90vh] flex flex-col overflow-hidden"
            style={{ boxShadow: '0 8px 24px rgba(35,30,20,0.14)' }}
          >
            {/* Header */}
            <div className="px-6 py-4 border-b border-[#DEDFD8] flex items-center justify-between bg-[#F7F6F3]">
              <div className="flex items-center gap-3">
                <span className="text-[20px] font-bold text-[#282824] tabular-nums">
                  Order {selectedOrder.orderNumber}
                </span>
                {renderStatusBadge(selectedOrder.serviceStatus)}
                {renderPaymentBadge(selectedOrder.paymentStatus)}
              </div>
              <button
                onClick={() => setSelectedOrder(null)}
                className="text-[#63635D] hover:text-[#282824] text-[18px] p-1"
              >
                ✕
              </button>
            </div>

            {/* Split Content: Receipt-Style Items Area (Left) + 320px Side Panel (Right) */}
            <div className="flex-1 flex flex-col md:flex-row overflow-hidden">
              {/* Left: Wide receipt-style item area */}
              <div className="flex-1 p-6 overflow-y-auto flex flex-col gap-5 border-b md:border-b-0 md:border-r border-[#DEDFD8]">
                {/* Meta details */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 p-3 rounded-lg bg-[#F7F6F3] border border-[#DEDFD8] text-[13px]">
                  <div>
                    <span className="text-[11px] text-[#63635D] block uppercase">Type</span>
                    <span className="font-semibold text-[#282824]">
                      {selectedOrder.type === 'dine_in'
                        ? `Table ${selectedOrder.tableNumber ?? 'N/A'}`
                        : 'Takeaway'}
                    </span>
                  </div>
                  <div>
                    <span className="text-[11px] text-[#63635D] block uppercase">Guests</span>
                    <span className="font-semibold text-[#282824]">
                      {selectedOrder.guestCount}
                    </span>
                  </div>
                  <div>
                    <span className="text-[11px] text-[#63635D] block uppercase">Opened</span>
                    <span className="font-semibold text-[#282824] tabular-nums">
                      {formatTime(selectedOrder.openedAt)}
                    </span>
                  </div>
                  <div>
                    <span className="text-[11px] text-[#63635D] block uppercase">Operator</span>
                    <span className="font-semibold text-[#282824]">
                      {selectedOrder.operatorName}
                    </span>
                  </div>
                </div>

                {/* Items list */}
                <div className="flex flex-col gap-2">
                  <h3 className="font-semibold text-[15px] text-[#282824]">Order Items</h3>
                  <div className="border border-[#DEDFD8] rounded-lg divide-y divide-[#DEDFD8]">
                    {selectedOrder.lines.map((line) => (
                      <div
                        key={line.id}
                        className={`p-3 text-[13px] flex items-start justify-between gap-3 ${
                          line.voided ? 'bg-[#FDECEC]/30 opacity-60 line-through' : 'bg-white'
                        }`}
                      >
                        <div>
                          <span className="font-semibold text-[#282824]">
                            {line.quantity}x {line.nameSnapshot}
                          </span>
                          {line.selectedModifiers.map((mod, i) => (
                            <span key={i} className="block text-[12px] text-[#63635D] pl-3">
                              + {mod.optionName}{' '}
                              {mod.priceDeltaCents > 0 &&
                                `(${formatCents(mod.priceDeltaCents * line.quantity)})`}
                            </span>
                          ))}
                          {line.lineNote && (
                            <span className="block text-[11px] text-[#3D580B] italic pl-3">
                              "{line.lineNote}"
                            </span>
                          )}
                          {line.lineDiscountCents > 0 && (
                            <span className="block text-[11px] text-[#AD3030] font-medium pl-3">
                              {line.lineDiscountLabel || 'Discount'} (−{formatCents(line.lineDiscountCents)})
                            </span>
                          )}
                          {line.voided && (
                            <span className="block text-[11px] text-[#AD3030] font-bold pl-3">
                              Voided: {line.voidReason}
                            </span>
                          )}
                        </div>
                        <span className="font-bold tabular-nums text-[#282824]">
                          {formatCents(line.lineTotalCents)}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Preparation Note & Internal Note */}
                {(selectedOrder.prepNote || selectedOrder.internalNote) && (
                  <div className="flex flex-col gap-2">
                    {selectedOrder.prepNote && (
                      <div className="p-3 rounded-lg bg-[#FFF2D1] border border-[#825400]/20 text-[13px] text-[#825400]">
                        <span className="font-bold block">Preparation note:</span>
                        <span>{selectedOrder.prepNote}</span>
                      </div>
                    )}
                    {selectedOrder.internalNote && (
                      <div className="p-3 rounded-lg bg-[#F7F6F3] border border-[#DEDFD8] text-[13px] text-[#63635D]">
                        <span className="font-bold block">Internal note:</span>
                        <span>{selectedOrder.internalNote}</span>
                      </div>
                    )}
                  </div>
                )}

                {/* Totals Breakdown */}
                <div className="p-4 rounded-lg bg-[#F7F6F3] border border-[#DEDFD8] flex flex-col gap-1.5 text-[13px]">
                  <OrderTotals order={selectedOrder} settings={settings} showPaymentRows />

                  {selectedOrder.refundedAmountCents > 0 && (
                    <div className="flex justify-between text-[13px] text-[#AD3030] font-semibold">
                      <span>Total Refunded:</span>
                      <span className="tabular-nums">
                        -{formatCents(selectedOrder.refundedAmountCents)}
                      </span>
                    </div>
                  )}
                </div>
              </div>

              {/* Right: 320px Side Panel (Audit Log, Payments & Actions) */}
              <div className="w-full md:w-[320px] p-5 overflow-y-auto bg-[#F7F6F3] flex flex-col justify-between gap-5 shrink-0">
                <div className="flex flex-col gap-4">
                  {/* Action Buttons */}
                  <div className="flex flex-col gap-2">
                    {/* Resume in Register */}
                    {selectedOrder.serviceStatus !== 'closed' &&
                      selectedOrder.serviceStatus !== 'canceled' && (
                        <button
                          onClick={() => {
                            onSelectOrderForRegister(selectedOrder);
                            setSelectedOrder(null);
                          }}
                          className="h-[44px] rounded-md bg-[#3D580B] text-white text-[14px] font-semibold hover:bg-[#314609] transition-colors flex items-center justify-center gap-2"
                        >
                          <ExternalLink className="w-4 h-4" />
                          Resume in Register
                        </button>
                      )}

                    {/* Print Receipt */}
                    <button
                      type="button"
                      onClick={() => onOpenReceipt(selectedOrder)}
                      className="h-[40px] rounded-md border border-[#DEDFD8] bg-white text-[13px] font-semibold text-[#282824] hover:bg-[#ecebe6] transition-colors flex items-center justify-center gap-2"
                    >
                      <Printer className="w-4 h-4" />
                      Print Receipt
                    </button>

                    {/* Print KOT */}
                    <button
                      type="button"
                      disabled={printingKotId === selectedOrder.id}
                      onClick={() => void handlePrintKot(selectedOrder)}
                      className="h-[40px] rounded-md border border-[#DEDFD8] bg-white text-[13px] font-semibold text-[#282824] hover:bg-[#ecebe6] transition-colors flex items-center justify-center gap-2 disabled:opacity-50"
                    >
                      <ChefHat className="w-4 h-4 text-[#3D580B]" />
                      {printingKotId === selectedOrder.id ? 'Printing KOT...' : 'Print KOT'}
                    </button>

                    {/* Record Refund */}
                    {selectedOrder.amountPaidCents > selectedOrder.refundedAmountCents && (
                      <button
                        onClick={() => handleOpenRefundModal(selectedOrder)}
                        className="h-[40px] rounded-md border border-[#AD3030]/30 text-[#AD3030] bg-[#FFFFFF] text-[13px] font-medium hover:bg-[#FDECEC] transition-colors flex items-center justify-center gap-2"
                      >
                        <RotateCcw className="w-4 h-4" />
                        Record refund
                      </button>
                    )}

                    {/* Cancel Order (eligible only if unpaid & not closed) */}
                    {selectedOrder.amountPaidCents === 0 &&
                      selectedOrder.serviceStatus !== 'closed' &&
                      selectedOrder.serviceStatus !== 'canceled' && (
                        <button
                          onClick={() => setIsCancelConfirmOpen(true)}
                          className="h-[40px] rounded-md border border-[#AD3030] bg-[#FFFFFF] text-[#AD3030] text-[13px] font-medium hover:bg-[#FDECEC] transition-colors flex items-center justify-center gap-2"
                        >
                          <XCircle className="w-4 h-4" />
                          Cancel order
                        </button>
                      )}
                  </div>

                  {/* Payments Recorded */}
                  {selectedOrder.payments.length > 0 && (
                    <div className="flex flex-col gap-1.5">
                      <span className="text-[12px] font-bold text-[#63635D] uppercase tracking-wider">
                        Payments
                      </span>
                      {selectedOrder.payments.map((p) => (
                        <div
                          key={p.id}
                          className="p-2.5 rounded border border-[#DEDFD8] bg-white text-[12px] flex flex-col gap-0.5"
                        >
                          <div className="flex justify-between font-semibold">
                            <span>{formatPaymentMethodLabel(p.method)}</span>
                            <span className="tabular-nums">{formatCents(p.amountCents)}</span>
                          </div>
                          <span className="text-[11px] text-[#63635D]">
                            {formatTime(p.timestamp)} • by {p.operatorName}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}

                  {/* Refunds Recorded */}
                  {selectedOrder.refunds.length > 0 && (
                    <div className="flex flex-col gap-1.5">
                      <span className="text-[12px] font-bold text-[#AD3030] uppercase tracking-wider">
                        Refunds
                      </span>
                      {selectedOrder.refunds.map((r) => (
                        <div
                          key={r.id}
                          className="p-2.5 rounded border border-[#AD3030]/20 bg-[#FDECEC] text-[12px] flex flex-col gap-0.5"
                        >
                          <div className="flex justify-between font-semibold text-[#AD3030]">
                            <span>{formatPaymentMethodLabel(r.method)}</span>
                            <span className="tabular-nums">-{formatCents(r.amountCents)}</span>
                          </div>
                          <p className="text-[11px] text-[#63635D] italic">"{r.reason}"</p>
                          <span className="text-[11px] text-[#63635D]">
                            {formatTime(r.timestamp)} • by {r.operatorName}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}

                  {/* Audit Event Timeline */}
                  <div className="flex flex-col gap-1.5">
                    <span className="text-[12px] font-bold text-[#63635D] uppercase tracking-wider">
                      Audit Timeline
                    </span>
                    <div className="flex flex-col gap-2 border-l-2 border-[#DEDFD8] pl-3">
                      {selectedOrder.timeline.map((event, idx) => (
                        <div key={idx} className="text-[12px] leading-tight">
                          <span className="text-[#63635D] text-[11px] block tabular-nums">
                            {formatTime(event.timestamp)} • {event.operatorName}
                          </span>
                          <span className="text-[#282824] font-medium">
                            {event.description}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Record Refund Modal */}
      {isRefundModalOpen && selectedOrder && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50">
          <div 
            className="bg-[#FFFFFF] rounded-lg border border-[#DEDFD8] w-full max-w-md p-6 flex flex-col gap-4"
            style={{ boxShadow: '0 8px 24px rgba(35,30,20,0.14)' }}
          >
            <div className="flex items-center justify-between pb-3 border-b border-[#DEDFD8]">
              <h3 className="font-semibold text-[17px] text-[#282824]">
                Record Refund for {selectedOrder.orderNumber}
              </h3>
              <button
                onClick={() => setIsRefundModalOpen(false)}
                className="text-[#63635D] hover:text-[#282824]"
              >
                ✕
              </button>
            </div>

            <div className="p-3 rounded-md bg-[#F7F6F3] border border-[#DEDFD8] text-[13px] flex justify-between">
              <span className="text-[#63635D]">Max Refundable Amount:</span>
              <span className="font-bold tabular-nums text-[#282824]">
                {formatCents(selectedOrder.amountPaidCents - selectedOrder.refundedAmountCents)}
              </span>
            </div>

            <div className="flex flex-col gap-1.5">
              <label className="text-[13px] font-medium text-[#282824]">
                Refund Amount (₹)
              </label>
              <input
                type="number"
                step="1"
                value={refundAmountInput}
                onChange={(e) => setRefundAmountInput(e.target.value)}
                className="h-[44px] px-3 rounded-md border border-[#DEDFD8] text-[15px] font-bold tabular-nums"
              />
            </div>

            <div className="flex flex-col gap-1.5">
              <label className="text-[13px] font-medium text-[#282824]">
                Refund Method
              </label>
              <select
                value={refundMethod}
                onChange={(e) => setRefundMethod(e.target.value as any)}
                className="h-[44px] px-3 rounded-md border border-[#DEDFD8] text-[13px]"
              >
                <option value="cash">Cash Refund</option>
                <option value="upi">UPI Refund</option>
                <option value="card">Card Refund</option>
              </select>
              <span className="text-[11px] text-[#63635D]">
                Logged locally in Zuno Star Cafe POS order audit history.
              </span>
            </div>

            <div className="flex flex-col gap-1.5">
              <label className="text-[13px] font-medium text-[#282824]">
                Required Reason for Refund
              </label>
              <input
                type="text"
                value={refundReason}
                onChange={(e) => setRefundReason(e.target.value)}
                placeholder="e.g. Guest satisfaction, returned dish, billing correction"
                className="h-[44px] px-3 rounded-md border border-[#DEDFD8] text-[13px]"
              />
            </div>

            <div className="pt-3 border-t border-[#DEDFD8] flex justify-end gap-2">
              <button
                onClick={() => setIsRefundModalOpen(false)}
                className="h-[40px] px-4 rounded-md border border-[#DEDFD8] text-[14px]"
              >
                Cancel
              </button>
              <button
                onClick={handleConfirmRefund}
                className="h-[40px] px-5 rounded-md bg-[#AD3030] text-white text-[14px] font-semibold hover:bg-[#8f2525]"
              >
                Confirm refund
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Cancel Order Confirmation Modal */}
      {isCancelConfirmOpen && selectedOrder && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50">
          <div 
            className="bg-[#FFFFFF] rounded-lg border border-[#DEDFD8] w-full max-w-md p-6 flex flex-col gap-4"
            style={{ boxShadow: '0 8px 24px rgba(35,30,20,0.14)' }}
          >
            <div className="flex items-center gap-2 text-[#AD3030]">
              <AlertTriangle className="w-5 h-5" />
              <h3 className="font-semibold text-[17px] text-[#282824]">
                Cancel Order {selectedOrder.orderNumber}?
              </h3>
            </div>
            <p className="text-[14px] text-[#63635D]">
              Are you sure you want to cancel this unpaid order? This will mark the order as canceled in audit records.
            </p>
            <div className="pt-3 border-t border-[#DEDFD8] flex justify-end gap-2">
              <button
                onClick={() => setIsCancelConfirmOpen(false)}
                className="h-[40px] px-4 rounded-md border border-[#DEDFD8] text-[14px]"
              >
                Go back
              </button>
              <button
                onClick={handleCancelOrder}
                className="h-[40px] px-5 rounded-md bg-[#AD3030] text-white text-[14px] font-semibold hover:bg-[#8f2525]"
              >
                Cancel order
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
