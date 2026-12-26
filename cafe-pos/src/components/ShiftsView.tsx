import { useState, useMemo } from 'react';
import { Shift, Operator, Order, CashMovement } from '../types';
import { formatCents, formatDateTime, formatTime } from '../storage';
import { 
  Clock, 
  DollarSign, 
  AlertTriangle, 
  CheckCircle2, 
  PlusCircle, 
  MinusCircle, 
  FileText, 
  Printer, 
  Download, 
  Calendar,
  User,
  ExternalLink
} from 'lucide-react';

interface ShiftsViewProps {
  shifts: Shift[];
  currentShift: Shift | undefined;
  activeOperator: Operator;
  orders: Order[];
  onOpenShift: (openingFloatCents: number, notes: string) => void;
  onCloseShift: (countedCashCents: number, closingNotes: string) => void;
  onAddCashMovement: (type: 'paid_in' | 'paid_out', amountCents: number, reason: string) => void;
  onShowToast: (msg: string, type: 'success' | 'warning' | 'error') => void;
}

export function ShiftsView({
  shifts,
  currentShift,
  activeOperator,
  orders,
  onOpenShift,
  onCloseShift,
  onAddCashMovement,
  onShowToast,
}: ShiftsViewProps) {
  // Modal states
  const [isOpenShiftModalOpen, setIsOpenShiftModalOpen] = useState(false);
  const [openingFloatDollars, setOpeningFloatDollars] = useState('200.00');
  const [openingNotes, setOpeningNotes] = useState('');

  const [isCloseShiftModalOpen, setIsCloseShiftModalOpen] = useState(false);
  const [countedCashDollars, setCountedCashDollars] = useState('');
  const [closingNotes, setClosingNotes] = useState('');

  const [isMovementModalOpen, setIsMovementModalOpen] = useState(false);
  const [movementType, setMovementType] = useState<'paid_in' | 'paid_out'>('paid_out');
  const [movementAmountDollars, setMovementAmountDollars] = useState('20.00');
  const [movementReason, setMovementReason] = useState('');

  // Selected archived shift for detail view
  const [selectedShift, setSelectedShift] = useState<Shift | null>(null);

  // Real-time calculations for active shift
  const shiftMetrics = useMemo(() => {
    if (!currentShift || currentShift.status !== 'open') return null;

    // Shift orders
    const shiftOrders = orders.filter((o) => o.shiftId === currentShift.id);

    let cashSalesCents = 0;
    let cardSalesCents = 0;
    let totalDiscountCents = 0;
    let totalTaxCents = 0;
    let totalRefundsCents = 0;

    for (const ord of shiftOrders) {
      totalDiscountCents += ord.discountCents;
      totalTaxCents += ord.taxCents;
      totalRefundsCents += ord.refundedAmountCents;

      for (const p of ord.payments) {
        if (p.method === 'cash') cashSalesCents += p.amountCents;
        else cardSalesCents += p.amountCents;
      }
    }

    // Cash movements
    let paidInCents = 0;
    let paidOutCents = 0;
    const movementsList = currentShift.cashMovements || currentShift.movements || [];
    for (const m of movementsList) {
      if (m.type === 'paid_in') paidInCents += m.amountCents;
      else paidOutCents += m.amountCents;
    }

    const expectedDrawerCashCents =
      currentShift.openingFloatCents + cashSalesCents + paidInCents - paidOutCents;

    return {
      orderCount: shiftOrders.length,
      cashSalesCents,
      cardSalesCents,
      totalSalesCents: cashSalesCents + cardSalesCents,
      totalDiscountCents,
      totalTaxCents,
      totalRefundsCents,
      paidInCents,
      paidOutCents,
      expectedDrawerCashCents,
    };
  }, [currentShift, orders]);

  // Handle Open Shift
  const handleConfirmOpenShift = () => {
    const parsed = Math.round(parseFloat(openingFloatDollars || '0') * 100);
    if (isNaN(parsed) || parsed < 0) {
      onShowToast('Enter a valid starting cash float', 'error');
      return;
    }
    onOpenShift(parsed, openingNotes.trim());
    setIsOpenShiftModalOpen(false);
    onShowToast('Shift opened successfully', 'success');
  };

  // Handle Close Shift
  const handleConfirmCloseShift = () => {
    if (!currentShift || !shiftMetrics) return;
    const parsedCounted = Math.round(parseFloat(countedCashDollars || '0') * 100);
    if (isNaN(parsedCounted) || parsedCounted < 0) {
      onShowToast('Enter valid counted cash amount', 'error');
      return;
    }

    const variance = parsedCounted - shiftMetrics.expectedDrawerCashCents;
    if (variance !== 0 && !closingNotes.trim()) {
      onShowToast('Shift notes explaining the variance are required', 'error');
      return;
    }

    onCloseShift(parsedCounted, closingNotes.trim());
    setIsCloseShiftModalOpen(false);
    onShowToast('Shift closed and reconciled', 'success');
  };

  // Handle Cash Movement
  const handleConfirmCashMovement = () => {
    const parsed = Math.round(parseFloat(movementAmountDollars || '0') * 100);
    if (isNaN(parsed) || parsed <= 0) {
      onShowToast('Enter a valid positive amount', 'error');
      return;
    }
    if (!movementReason.trim()) {
      onShowToast('Mandatory explanation required for cash movements', 'error');
      return;
    }

    onAddCashMovement(movementType, parsed, movementReason.trim());
    setIsMovementModalOpen(false);
    onShowToast(`Cash ${movementType === 'paid_in' ? 'Paid-In' : 'Paid-Out'} recorded`, 'success');
  };

  // Print shift report
  const handlePrintReport = (shift: Shift) => {
    window.print();
  };

  return (
    <div className="flex-1 flex flex-col p-4 lg:p-6 max-w-[1440px] w-full mx-auto overflow-y-auto">
      {/* Header */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3 pb-4 border-b border-[#DEDFD8]">
        <div>
          <h1 className="text-[24px] font-semibold text-[#282824] leading-tight">
            Shifts & Cash Management
          </h1>
          <p className="text-[13px] text-[#63635D] mt-0.5">
            Cash drawer tracking, paid-ins/outs, operator reconciliation, and variance audit
          </p>
        </div>

        {currentShift && currentShift.status === 'open' ? (
          <div className="flex items-center gap-2">
            <button
              onClick={() => {
                setMovementType('paid_out');
                setMovementAmountDollars('20.00');
                setMovementReason('');
                setIsMovementModalOpen(true);
              }}
              className="h-[40px] px-3.5 rounded-md border border-[#DEDFD8] bg-white text-[13px] font-medium text-[#282824] hover:bg-[#F7F6F3] flex items-center gap-1.5"
            >
              <DollarSign className="w-4 h-4 text-[#63635D]" />
              Cash Movement
            </button>
            <button
              onClick={() => {
                setCountedCashDollars(
                  shiftMetrics
                    ? (shiftMetrics.expectedDrawerCashCents / 100).toFixed(2)
                    : '0.00'
                );
                setClosingNotes('');
                setIsCloseShiftModalOpen(true);
              }}
              className="h-[40px] px-4 rounded-md bg-[#AD3030] text-white text-[13px] font-semibold hover:bg-[#902424] transition-colors"
            >
              Close Shift
            </button>
          </div>
        ) : (
          <button
            onClick={() => {
              setOpeningFloatDollars('200.00');
              setOpeningNotes('');
              setIsOpenShiftModalOpen(true);
            }}
            className="h-[40px] px-5 rounded-md bg-[#3D580B] text-white text-[14px] font-semibold hover:bg-[#314609] transition-colors flex items-center gap-1.5"
          >
            <PlusCircle className="w-4 h-4" />
            Open New Shift
          </button>
        )}
      </div>

      {/* Active Shift Card or Banner */}
      {currentShift && currentShift.status === 'open' && shiftMetrics ? (
        <div className="my-5 p-5 rounded-xl border-2 border-[#256044]/40 bg-white flex flex-col gap-4">
          <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3 pb-3 border-b border-[#DEDFD8]">
            <div className="flex items-center gap-2.5">
              <span className="w-3 h-3 rounded-full bg-[#256044] animate-pulse" />
              <h2 className="text-[18px] font-bold text-[#282824]">
                Current Shift Active
              </h2>
              <span className="px-2 py-0.5 rounded text-[12px] font-semibold bg-[#EAF5EE] text-[#256044]">
                Opened {formatTime(currentShift.openedAt)}
              </span>
            </div>
            <div className="flex items-center gap-3 text-[13px] text-[#63635D]">
              <span className="flex items-center gap-1">
                <User className="w-3.5 h-3.5" />
                Operator: <strong className="text-[#282824]">{currentShift.openedByOperatorName || currentShift.operatorName}</strong>
              </span>
            </div>
          </div>

          {/* Key Metrics Grid */}
          <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-5 gap-3">
            <div className="p-3 rounded-lg bg-[#F7F6F3] border border-[#DEDFD8]">
              <span className="text-[11px] font-bold uppercase tracking-wider text-[#63635D] block">
                Opening Float
              </span>
              <span className="text-[18px] font-bold text-[#282824] tabular-nums">
                {formatCents(currentShift.openingFloatCents)}
              </span>
            </div>

            <div className="p-3 rounded-lg bg-[#F7F6F3] border border-[#DEDFD8]">
              <span className="text-[11px] font-bold uppercase tracking-wider text-[#63635D] block">
                Cash Sales
              </span>
              <span className="text-[18px] font-bold text-[#282824] tabular-nums">
                {formatCents(shiftMetrics.cashSalesCents)}
              </span>
            </div>

            <div className="p-3 rounded-lg bg-[#F7F6F3] border border-[#DEDFD8]">
              <span className="text-[11px] font-bold uppercase tracking-wider text-[#63635D] block">
                Card Demo Sales
              </span>
              <span className="text-[18px] font-bold text-[#282824] tabular-nums">
                {formatCents(shiftMetrics.cardSalesCents)}
              </span>
            </div>

            <div className="p-3 rounded-lg bg-[#F7F6F3] border border-[#DEDFD8]">
              <span className="text-[11px] font-bold uppercase tracking-wider text-[#63635D] block">
                Cash In / Out
              </span>
              <span className="text-[18px] font-bold text-[#282824] tabular-nums">
                +{formatCents(shiftMetrics.paidInCents)} / -{formatCents(shiftMetrics.paidOutCents)}
              </span>
            </div>

            <div className="p-3 rounded-lg bg-[#EDF3E4] border border-[#3D580B]/40 col-span-2 sm:col-span-1">
              <span className="text-[11px] font-bold uppercase tracking-wider text-[#3D580B] block">
                Expected Drawer Cash
              </span>
              <span className="text-[20px] font-bold text-[#3D580B] tabular-nums">
                {formatCents(shiftMetrics.expectedDrawerCashCents)}
              </span>
            </div>
          </div>

          {/* Cash movements recorded in this shift */}
          {(currentShift.cashMovements || currentShift.movements || []).length > 0 && (
            <div className="flex flex-col gap-2 pt-2 border-t border-[#DEDFD8]">
              <span className="text-[12px] font-bold text-[#63635D] uppercase tracking-wider">
                Shift Cash Movements ({(currentShift.cashMovements || currentShift.movements || []).length})
              </span>
              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2">
                {(currentShift.cashMovements || currentShift.movements || []).map((m) => (
                  <div
                    key={m.id}
                    className="p-2.5 rounded border border-[#DEDFD8] bg-[#F7F6F3] text-[12px] flex justify-between items-center"
                  >
                    <div>
                      <span className="font-semibold text-[#282824] block">
                        {m.type === 'paid_in' ? '+ Paid-In' : '- Paid-Out'}: {formatCents(m.amountCents)}
                      </span>
                      <span className="text-[11px] text-[#63635D]">{m.reason}</span>
                    </div>
                    <span className="text-[11px] text-[#63635D] tabular-nums">
                      {formatTime(m.timestamp)}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      ) : (
        <div className="my-5 p-6 rounded-xl border border-[#DEDFD8] bg-white flex flex-col items-center justify-center text-center gap-3">
          <div className="w-12 h-12 rounded-full bg-[#FFF2D1] text-[#825400] flex items-center justify-center">
            <Clock className="w-6 h-6" />
          </div>
          <div>
            <h2 className="text-[18px] font-bold text-[#282824]">
              No Active Shift Open
            </h2>
            <p className="text-[13px] text-[#63635D] max-w-md mt-1">
              Cash payments on the Register are blocked until a shift is opened with an initial starting drawer float.
            </p>
          </div>
          <button
            onClick={() => {
              setOpeningFloatDollars('200.00');
              setOpeningNotes('');
              setIsOpenShiftModalOpen(true);
            }}
            className="mt-2 h-[42px] px-6 rounded-md bg-[#3D580B] text-white text-[14px] font-semibold hover:bg-[#314609] transition-colors"
          >
            Open Shift Now
          </button>
        </div>
      )}

      {/* Shifts History Table */}
      <div className="mt-4 flex flex-col gap-3">
        <h2 className="text-[18px] font-bold text-[#282824]">
          Shift History & Audit Archive
        </h2>

        <div className="bg-white rounded-lg border border-[#DEDFD8] overflow-hidden">
          <table className="w-full text-left text-[13px] border-collapse">
            <thead>
              <tr className="border-b border-[#DEDFD8] bg-[#F7F6F3] text-[11px] font-semibold text-[#63635D] uppercase tracking-wider">
                <th className="p-3.5">Opened</th>
                <th className="p-3.5">Closed</th>
                <th className="p-3.5">Operator</th>
                <th className="p-3.5 text-right">Opening Float</th>
                <th className="p-3.5 text-right">Counted Cash</th>
                <th className="p-3.5 text-right">Variance</th>
                <th className="p-3.5 text-right">Total Sales</th>
                <th className="p-3.5 text-center">Status</th>
                <th className="p-3.5 text-right">Report</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#DEDFD8]">
              {shifts.length === 0 ? (
                <tr>
                  <td colSpan={9} className="p-8 text-center text-[#63635D]">
                    No past shifts recorded.
                  </td>
                </tr>
              ) : (
                shifts.map((s) => {
                  const isOpen = s.status === 'open';
                  const variance = s.varianceCents || 0;

                  return (
                    <tr key={s.id} className="hover:bg-[#F7F6F3] h-[52px]">
                      <td className="p-3.5 tabular-nums text-[#282824]">
                        {formatDateTime(s.openedAt)}
                      </td>
                      <td className="p-3.5 tabular-nums text-[#63635D]">
                        {s.closedAt ? formatDateTime(s.closedAt) : 'Currently Open'}
                      </td>
                      <td className="p-3.5 font-medium text-[#282824]">
                        {s.openedByOperatorName || s.operatorName}
                      </td>
                      <td className="p-3.5 text-right tabular-nums">
                        {formatCents(s.openingFloatCents)}
                      </td>
                      <td className="p-3.5 text-right tabular-nums font-semibold">
                        {(s.closingCountedCashCents ?? s.countedCashCents) !== null && (s.closingCountedCashCents ?? s.countedCashCents) !== undefined
                          ? formatCents((s.closingCountedCashCents ?? s.countedCashCents)!)
                          : '-'}
                      </td>
                      <td className="p-3.5 text-right tabular-nums">
                        {s.varianceCents !== null ? (
                          <span
                            className={`font-semibold ${
                              variance === 0
                                ? 'text-[#256044]'
                                : variance > 0
                                ? 'text-[#256044]'
                                : 'text-[#AD3030]'
                            }`}
                          >
                            {variance > 0 ? `+${formatCents(variance)}` : formatCents(variance)}
                          </span>
                        ) : (
                          '-'
                        )}
                      </td>
                      <td className="p-3.5 text-right tabular-nums font-bold text-[#282824]">
                        {formatCents(s.totalSalesCents ?? s.cashSalesCents)}
                      </td>
                      <td className="p-3.5 text-center">
                        {isOpen ? (
                          <span className="px-2 py-0.5 rounded text-[11px] font-semibold bg-[#EAF5EE] text-[#256044]">
                            Open
                          </span>
                        ) : (
                          <span className="px-2 py-0.5 rounded text-[11px] font-semibold bg-[#F7F6F3] text-[#63635D] border border-[#DEDFD8]">
                            Closed
                          </span>
                        )}
                      </td>
                      <td className="p-3.5 text-right">
                        <button
                          onClick={() => setSelectedShift(s)}
                          className="h-[32px] px-2.5 rounded border border-[#DEDFD8] bg-white text-[12px] font-medium hover:bg-[#F7F6F3]"
                        >
                          View Report
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Open Shift Modal */}
      {isOpenShiftModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50">
          <div 
            className="bg-white rounded-lg border border-[#DEDFD8] w-full max-w-md p-6 flex flex-col gap-4"
            style={{ boxShadow: '0 8px 24px rgba(35,30,20,0.14)' }}
          >
            <div className="flex items-center justify-between pb-3 border-b border-[#DEDFD8]">
              <h3 className="font-semibold text-[17px] text-[#282824]">
                Open Shift
              </h3>
              <button
                onClick={() => setIsOpenShiftModalOpen(false)}
                className="text-[#63635D] hover:text-[#282824]"
              >
                ✕
              </button>
            </div>

            <div className="flex flex-col gap-3 text-[13px]">
              <div>
                <label className="font-medium text-[#282824] block mb-1">
                  Active Operator
                </label>
                <div className="p-2.5 rounded bg-[#F7F6F3] border border-[#DEDFD8] font-semibold text-[#282824]">
                  {activeOperator.name} ({activeOperator.role || 'Staff'})
                </div>
              </div>

              <div>
                <label className="font-medium text-[#282824] block mb-1">
                  Starting Cash Float ($) *
                </label>
                <input
                  type="number"
                  step="0.01"
                  value={openingFloatDollars}
                  onChange={(e) => setOpeningFloatDollars(e.target.value)}
                  className="h-[44px] px-3 w-full rounded border border-[#DEDFD8] text-[16px] font-bold tabular-nums"
                />
                <span className="text-[11px] text-[#63635D] mt-1 block">
                  Physically count the cash drawer before opening.
                </span>
              </div>

              <div>
                <label className="font-medium text-[#282824] block mb-1">
                  Opening Notes (optional)
                </label>
                <input
                  type="text"
                  value={openingNotes}
                  onChange={(e) => setOpeningNotes(e.target.value)}
                  placeholder="e.g. Extra rolled coins in drawer"
                  className="h-[40px] px-3 w-full rounded border border-[#DEDFD8] text-[13px]"
                />
              </div>
            </div>

            <div className="pt-3 border-t border-[#DEDFD8] flex justify-end gap-2">
              <button
                onClick={() => setIsOpenShiftModalOpen(false)}
                className="h-[40px] px-4 rounded border border-[#DEDFD8] text-[14px]"
              >
                Cancel
              </button>
              <button
                onClick={handleConfirmOpenShift}
                className="h-[40px] px-5 rounded bg-[#3D580B] text-white text-[14px] font-semibold hover:bg-[#314609]"
              >
                Confirm & Open
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Close Shift Modal */}
      {isCloseShiftModalOpen && currentShift && shiftMetrics && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 overflow-y-auto">
          <div 
            className="bg-white rounded-lg border border-[#DEDFD8] w-full max-w-lg p-6 flex flex-col gap-4 max-h-[90vh] overflow-y-auto"
            style={{ boxShadow: '0 8px 24px rgba(35,30,20,0.14)' }}
          >
            <div className="flex items-center justify-between pb-3 border-b border-[#DEDFD8]">
              <h3 className="font-semibold text-[17px] text-[#282824]">
                Close & Reconcile Shift
              </h3>
              <button
                onClick={() => setIsCloseShiftModalOpen(false)}
                className="text-[#63635D] hover:text-[#282824]"
              >
                ✕
              </button>
            </div>

            {/* Shift Summary Breakdown */}
            <div className="p-4 rounded-lg bg-[#F7F6F3] border border-[#DEDFD8] flex flex-col gap-1.5 text-[13px]">
              <div className="flex justify-between">
                <span className="text-[#63635D]">Opening Float:</span>
                <span className="tabular-nums font-semibold">
                  {formatCents(currentShift.openingFloatCents)}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#63635D]">Cash Sales:</span>
                <span className="tabular-nums font-semibold">
                  +{formatCents(shiftMetrics.cashSalesCents)}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#63635D]">Card Demo Sales:</span>
                <span className="tabular-nums font-semibold">
                  {formatCents(shiftMetrics.cardSalesCents)}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#63635D]">Net Cash In / Out:</span>
                <span className="tabular-nums">
                  {formatCents(shiftMetrics.paidInCents - shiftMetrics.paidOutCents)}
                </span>
              </div>
              <div className="flex justify-between pt-2 border-t border-[#DEDFD8] font-bold text-[15px] text-[#282824]">
                <span>Expected Drawer Cash:</span>
                <span className="tabular-nums text-[#3D580B]">
                  {formatCents(shiftMetrics.expectedDrawerCashCents)}
                </span>
              </div>
            </div>

            {/* Counted Cash Input */}
            <div className="flex flex-col gap-1.5 text-[13px]">
              <label className="font-medium text-[#282824]">
                Actual Counted Cash in Drawer ($) *
              </label>
              <input
                type="number"
                step="0.01"
                value={countedCashDollars}
                onChange={(e) => setCountedCashDollars(e.target.value)}
                className="h-[44px] px-3 w-full rounded border border-[#DEDFD8] text-[16px] font-bold tabular-nums"
              />

              {/* Dynamic Variance calculation */}
              {countedCashDollars && (
                <div className="p-3 rounded-lg border flex justify-between items-center text-[14px]">
                  <span>Variance (Counted vs Expected):</span>
                  {(() => {
                    const parsed = Math.round(parseFloat(countedCashDollars || '0') * 100);
                    const diff = parsed - shiftMetrics.expectedDrawerCashCents;
                    return (
                      <span
                        className={`font-bold tabular-nums ${
                          diff === 0
                            ? 'text-[#256044]'
                            : diff > 0
                            ? 'text-[#256044]'
                            : 'text-[#AD3030]'
                        }`}
                      >
                        {diff === 0
                          ? 'Exact match ($0.00)'
                          : diff > 0
                          ? `+$${(diff / 100).toFixed(2)} (Over)`
                          : `-$${(Math.abs(diff) / 100).toFixed(2)} (Short)`}
                      </span>
                    );
                  })()}
                </div>
              )}
            </div>

            <div>
              <label className="text-[13px] font-medium text-[#282824] block mb-1">
                Closing Notes (Required if variance exists)
              </label>
              <textarea
                rows={2}
                value={closingNotes}
                onChange={(e) => setClosingNotes(e.target.value)}
                placeholder="e.g. Cash drawer balanced; or explain reasons for any over/short variance"
                className="p-2.5 w-full rounded border border-[#DEDFD8] text-[13px]"
              />
            </div>

            <div className="pt-3 border-t border-[#DEDFD8] flex justify-end gap-2">
              <button
                onClick={() => setIsCloseShiftModalOpen(false)}
                className="h-[40px] px-4 rounded border border-[#DEDFD8] text-[14px]"
              >
                Cancel
              </button>
              <button
                onClick={handleConfirmCloseShift}
                className="h-[40px] px-5 rounded bg-[#AD3030] text-white text-[14px] font-semibold hover:bg-[#8f2525]"
              >
                Reconcile & Close Shift
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Cash Movement Modal */}
      {isMovementModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50">
          <div 
            className="bg-white rounded-lg border border-[#DEDFD8] w-full max-w-md p-6 flex flex-col gap-4"
            style={{ boxShadow: '0 8px 24px rgba(35,30,20,0.14)' }}
          >
            <div className="flex items-center justify-between pb-3 border-b border-[#DEDFD8]">
              <h3 className="font-semibold text-[17px] text-[#282824]">
                Record Cash Movement
              </h3>
              <button
                onClick={() => setIsMovementModalOpen(false)}
                className="text-[#63635D] hover:text-[#282824]"
              >
                ✕
              </button>
            </div>

            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setMovementType('paid_out')}
                className={`flex-1 h-[40px] rounded text-[13px] font-semibold border ${
                  movementType === 'paid_out'
                    ? 'bg-[#EDF3E4] border-[#3D580B] text-[#3D580B]'
                    : 'bg-white border-[#DEDFD8]'
                }`}
              >
                - Paid-Out (Expense / Safe)
              </button>
              <button
                type="button"
                onClick={() => setMovementType('paid_in')}
                className={`flex-1 h-[40px] rounded text-[13px] font-semibold border ${
                  movementType === 'paid_in'
                    ? 'bg-[#EAF5EE] border-[#256044] text-[#256044]'
                    : 'bg-white border-[#DEDFD8]'
                }`}
              >
                + Paid-In (Float add)
              </button>
            </div>

            <div className="flex flex-col gap-3 text-[13px]">
              <div>
                <label className="font-medium text-[#282824] block mb-1">
                  Amount ($) *
                </label>
                <input
                  type="number"
                  step="0.01"
                  value={movementAmountDollars}
                  onChange={(e) => setMovementAmountDollars(e.target.value)}
                  className="h-[44px] px-3 w-full rounded border border-[#DEDFD8] text-[16px] font-bold tabular-nums"
                />
              </div>

              <div>
                <label className="font-medium text-[#282824] block mb-1">
                  Mandatory Reason / Description *
                </label>
                <input
                  type="text"
                  value={movementReason}
                  onChange={(e) => setMovementReason(e.target.value)}
                  placeholder="e.g. Bought emergency limes from grocery, milk restock"
                  className="h-[40px] px-3 w-full rounded border border-[#DEDFD8] text-[13px]"
                />
              </div>
            </div>

            <div className="pt-3 border-t border-[#DEDFD8] flex justify-end gap-2">
              <button
                onClick={() => setIsMovementModalOpen(false)}
                className="h-[40px] px-4 rounded border border-[#DEDFD8] text-[14px]"
              >
                Cancel
              </button>
              <button
                onClick={handleConfirmCashMovement}
                className="h-[40px] px-5 rounded bg-[#3D580B] text-white text-[14px] font-semibold hover:bg-[#314609]"
              >
                Save Movement
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Shift Report Detail Modal */}
      {selectedShift && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50">
          <div 
            className="bg-white rounded-lg border border-[#DEDFD8] w-full max-w-lg p-6 flex flex-col gap-4 max-h-[90vh] overflow-y-auto"
            style={{ boxShadow: '0 8px 24px rgba(35,30,20,0.14)' }}
          >
            <div className="flex items-center justify-between pb-3 border-b border-[#DEDFD8]">
              <h3 className="font-semibold text-[17px] text-[#282824]">
                Shift Summary Report
              </h3>
              <button
                onClick={() => setSelectedShift(null)}
                className="text-[#63635D] hover:text-[#282824]"
              >
                ✕
              </button>
            </div>

            <div className="p-4 rounded-lg bg-[#F7F6F3] border border-[#DEDFD8] text-[13px] flex flex-col gap-2">
              <div className="flex justify-between">
                <span className="text-[#63635D]">Shift Status:</span>
                <span className="font-bold capitalize">{selectedShift.status}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#63635D]">Opened:</span>
                <span className="tabular-nums font-medium">{formatDateTime(selectedShift.openedAt)}</span>
              </div>
              {selectedShift.closedAt && (
                <div className="flex justify-between">
                  <span className="text-[#63635D]">Closed:</span>
                  <span className="tabular-nums font-medium">{formatDateTime(selectedShift.closedAt)}</span>
                </div>
              )}
              <div className="flex justify-between">
                <span className="text-[#63635D]">Operator:</span>
                <span className="font-medium">{selectedShift.openedByOperatorName || selectedShift.operatorName}</span>
              </div>
              <div className="flex justify-between pt-2 border-t border-[#DEDFD8]">
                <span className="text-[#63635D]">Opening Float:</span>
                <span className="tabular-nums font-semibold">{formatCents(selectedShift.openingFloatCents)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#63635D]">Cash Sales:</span>
                <span className="tabular-nums">{formatCents(selectedShift.cashSalesCents)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#63635D]">Card Demo Sales:</span>
                <span className="tabular-nums">{formatCents(selectedShift.cardSalesCents || 0)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#63635D]">Total Sales:</span>
                <span className="tabular-nums font-bold text-[#282824]">{formatCents(selectedShift.totalSalesCents ?? selectedShift.cashSalesCents)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#63635D]">Taxes Collected:</span>
                <span className="tabular-nums">{formatCents(selectedShift.totalTaxCents || 0)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#63635D]">Discounts Given:</span>
                <span className="tabular-nums">-{formatCents(selectedShift.totalDiscountCents || 0)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#63635D]">Refunds Issued:</span>
                <span className="tabular-nums text-[#AD3030]">-{formatCents(selectedShift.totalRefundsCents || 0)}</span>
              </div>
              {(selectedShift.closingCountedCashCents ?? selectedShift.countedCashCents) !== null && (
                <>
                  <div className="flex justify-between pt-2 border-t border-[#DEDFD8]">
                    <span className="text-[#63635D]">Counted Cash:</span>
                    <span className="tabular-nums font-bold">{formatCents(selectedShift.closingCountedCashCents)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-[#63635D]">Variance:</span>
                    <span className="tabular-nums font-bold">
                      {formatCents(selectedShift.varianceCents || 0)}
                    </span>
                  </div>
                </>
              )}
              {selectedShift.closingNotes && (
                <div className="pt-2 border-t border-[#DEDFD8] text-[12px] text-[#63635D]">
                  <strong>Closing Notes:</strong> {selectedShift.closingNotes}
                </div>
              )}
            </div>

            <div className="pt-3 border-t border-[#DEDFD8] flex justify-end gap-2">
              <button
                onClick={() => handlePrintReport(selectedShift)}
                className="h-[40px] px-4 rounded border border-[#DEDFD8] bg-white text-[13px] font-medium flex items-center gap-1.5"
              >
                <Printer className="w-4 h-4" />
                Print report
              </button>
              <button
                onClick={() => setSelectedShift(null)}
                className="h-[40px] px-5 rounded bg-[#282824] text-white text-[13px] font-semibold"
              >
                Done
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
