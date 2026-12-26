import { useState, useEffect } from 'react';
import { Order, Shift, Operator, RestaurantSettings, PaymentRecord } from '../types';
import { formatCents } from '../storage';
import {
  formatPaymentMethodLabel,
  isDesktopPrinterAvailable,
  printOrderReceipt,
} from '../lib/printer';
import {
  Banknote,
  CreditCard,
  Smartphone,
  Split,
  CheckCircle2,
  AlertTriangle,
  Printer,
  X,
} from 'lucide-react';

interface PaymentDialogProps {
  isOpen: boolean;
  order: Order | null;
  currentShift: Shift | undefined;
  activeOperator: Operator;
  settings: RestaurantSettings;
  onClose: () => void;
  onRecordPayment: (payments: PaymentRecord[]) => void;
  onOpenReceipt: (order: Order) => void;
}

type PaymentTab = 'cash' | 'upi' | 'card' | 'split';
type SingleMethod = 'cash' | 'upi' | 'card';

function formatPaiseInput(cents: number): string {
  const rounded = Math.round(cents);
  return rounded % 100 === 0 ? String(rounded / 100) : (rounded / 100).toFixed(2);
}

export function PaymentDialog({
  isOpen,
  order,
  currentShift,
  activeOperator,
  settings,
  onClose,
  onRecordPayment,
  onOpenReceipt,
}: PaymentDialogProps) {
  const [activeTab, setActiveTab] = useState<PaymentTab>('cash');
  const [tenderedCents, setTenderedCents] = useState<number>(0);
  const [tenderedInput, setTenderedInput] = useState<string>('');
  const [splitMethod, setSplitMethod] = useState<SingleMethod>('upi');
  const [splitAmountInput, setSplitAmountInput] = useState<string>('');
  const [pendingPayments, setPendingPayments] = useState<PaymentRecord[]>([]);
  const [isCompleted, setIsCompleted] = useState(false);
  const [completedOrder, setCompletedOrder] = useState<Order | null>(null);
  const [printing, setPrinting] = useState(false);
  const [printStatus, setPrintStatus] = useState<{ ok: boolean; text: string } | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const remainingBalanceCents = order
    ? Math.max(0, order.totalDueCents - order.amountPaidCents)
    : 0;

  const pendingPaidCents = pendingPayments.reduce((acc, p) => acc + p.amountCents, 0);
  const currentRemainingCents = Math.max(0, remainingBalanceCents - pendingPaidCents);

  useEffect(() => {
    if (isOpen && order) {
      setActiveTab('cash');
      setTenderedCents(remainingBalanceCents);
      setTenderedInput(formatPaiseInput(remainingBalanceCents));
      setSplitAmountInput(formatPaiseInput(remainingBalanceCents));
      setPendingPayments([]);
      setIsCompleted(false);
      setCompletedOrder(null);
      setPrinting(false);
      setPrintStatus(null);
      setErrorMessage(null);
    }
  }, [isOpen, order?.id]);

  if (!isOpen || !order) return null;

  const quickAmounts = [
    { label: 'Exact', value: currentRemainingCents },
    { label: '₹50', value: 5000 },
    { label: '₹100', value: 10000 },
    { label: '₹200', value: 20000 },
    { label: '₹500', value: 50000 },
    { label: '₹1,000', value: 100000 },
  ].filter((a, idx) => idx === 0 || a.value > currentRemainingCents);

  const triggerSilentPrint = async (targetOrder: Order) => {
    setPrinting(true);
    setPrintStatus(null);
    try {
      const res = await printOrderReceipt(targetOrder, settings);
      setPrintStatus({ ok: res.ok, text: res.message });
    } catch (err) {
      setPrintStatus({
        ok: false,
        text: err instanceof Error ? err.message : String(err),
      });
    } finally {
      setPrinting(false);
    }
  };

  const finalizePayments = (payments: PaymentRecord[]) => {
    const addedPaid = payments.reduce((sum, p) => sum + p.amountCents, 0);
    const snapshot: Order = {
      ...order,
      payments: [...order.payments, ...payments],
      amountPaidCents: order.amountPaidCents + addedPaid,
      paymentStatus:
        order.amountPaidCents + addedPaid >= order.totalDueCents ? 'paid' : 'partially_paid',
    };
    onRecordPayment(payments);
    setCompletedOrder(snapshot);
    setIsCompleted(true);

    if (settings.autoPrintOnPay && isDesktopPrinterAvailable()) {
      void triggerSilentPrint(snapshot);
    }
  };

  const handleProcessCash = () => {
    setErrorMessage(null);
    if (tenderedCents < currentRemainingCents) {
      setErrorMessage(
        `Tendered amount must be at least ${formatCents(currentRemainingCents)}`
      );
      return;
    }

    const changeDue = tenderedCents - currentRemainingCents;
    const payment: PaymentRecord = {
      id: `pay-${Date.now()}`,
      timestamp: new Date().toISOString(),
      shiftId: currentShift?.id || null,
      method: 'cash',
      amountCents: currentRemainingCents,
      tenderedCents,
      changeDueCents: changeDue,
      operatorId: activeOperator.id,
      operatorName: activeOperator.name,
    };

    finalizePayments([payment]);
  };

  const handleProcessInstant = (method: 'upi' | 'card') => {
    setErrorMessage(null);
    const payment: PaymentRecord = {
      id: `pay-${Date.now()}`,
      timestamp: new Date().toISOString(),
      shiftId: currentShift?.id || null,
      method,
      amountCents: currentRemainingCents,
      operatorId: activeOperator.id,
      operatorName: activeOperator.name,
    };

    finalizePayments([payment]);
  };

  const handleAddSplitPayment = () => {
    setErrorMessage(null);
    const parsedAmount = Math.round(parseFloat(splitAmountInput || '0') * 100);
    if (isNaN(parsedAmount) || parsedAmount <= 0) {
      setErrorMessage('Please enter a valid positive payment amount.');
      return;
    }

    if (parsedAmount > currentRemainingCents) {
      setErrorMessage(
        `Split amount cannot exceed remaining balance of ${formatCents(currentRemainingCents)}`
      );
      return;
    }

    const newPayment: PaymentRecord = {
      id: `pay-${Date.now()}-${pendingPayments.length}`,
      timestamp: new Date().toISOString(),
      shiftId: currentShift?.id || null,
      method: splitMethod,
      amountCents: parsedAmount,
      operatorId: activeOperator.id,
      operatorName: activeOperator.name,
    };

    const updated = [...pendingPayments, newPayment];
    setPendingPayments(updated);

    const nextRemaining = currentRemainingCents - parsedAmount;
    setSplitAmountInput(formatPaiseInput(nextRemaining));
  };

  const handleCommitSplitPayments = () => {
    setErrorMessage(null);
    if (currentRemainingCents > 0) {
      setErrorMessage(
        `Cannot complete: ${formatCents(currentRemainingCents)} remaining to be allocated.`
      );
      return;
    }
    finalizePayments(pendingPayments);
  };

  const receiptTarget = completedOrder || order;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 overflow-y-auto">
      <div
        className="bg-[#FFFFFF] rounded-lg border border-[#DEDFD8] w-full max-w-[600px] flex flex-col overflow-hidden"
        style={{ boxShadow: '0 8px 24px rgba(35,30,20,0.14)' }}
      >
        {/* Header */}
        <div className="px-6 py-4 border-b border-[#DEDFD8] flex items-center justify-between bg-[#F7F6F3]">
          <div>
            <h3 className="font-semibold text-[17px] text-[#282824]">
              {isCompleted ? 'Payment Complete' : 'Take Payment'}
            </h3>
            <p className="text-[13px] text-[#63635D]">
              Order {order.orderNumber} •{' '}
              {order.type === 'dine_in' ? `Table ${order.tableNumber ?? 'N/A'}` : 'Takeaway'}
            </p>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-md text-[#63635D] hover:bg-[#DEDFD8]/50"
            aria-label="Close payment dialog"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {isCompleted ? (
          <div className="p-8 flex flex-col items-center text-center gap-5">
            <div className="w-14 h-14 rounded-full bg-[#EAF5EE] text-[#256044] flex items-center justify-center">
              <CheckCircle2 className="w-8 h-8" />
            </div>
            <div>
              <h4 className="text-[20px] font-bold text-[#282824]">Payment Recorded</h4>
              <p className="text-[14px] text-[#63635D] mt-1">
                Total paid: {formatCents(receiptTarget.totalDueCents)}
              </p>
            </div>

            {printStatus && (
              <div
                className={`p-3 rounded-md w-full max-w-sm text-[13px] flex items-center gap-2 ${
                  printStatus.ok
                    ? 'bg-[#EAF5EE] text-[#256044]'
                    : 'bg-[#FDECEC] text-[#AD3030]'
                }`}
              >
                {printStatus.ok ? (
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                ) : (
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                )}
                <span>{printStatus.text}</span>
              </div>
            )}

            <div className="p-4 rounded-lg bg-[#F7F6F3] border border-[#DEDFD8] w-full max-w-sm text-left text-[13px] flex flex-col gap-1.5">
              <div className="flex justify-between">
                <span className="text-[#63635D]">Order:</span>
                <span className="font-semibold">{receiptTarget.orderNumber}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#63635D]">Payment:</span>
                <span>
                  {receiptTarget.payments
                    .map((p) => formatPaymentMethodLabel(p.method))
                    .join(' + ')}
                </span>
              </div>
              {receiptTarget.payments.some((p) => (p.changeDueCents ?? 0) > 0) && (
                <div className="flex justify-between text-[#256044] font-semibold">
                  <span>Change to Return:</span>
                  <span>
                    {formatCents(
                      receiptTarget.payments.find((p) => (p.changeDueCents ?? 0) > 0)
                        ?.changeDueCents || 0
                    )}
                  </span>
                </div>
              )}
            </div>

            <div className="flex items-center gap-2.5 w-full max-w-sm">
              {isDesktopPrinterAvailable() ? (
                <>
                  <button
                    onClick={() => triggerSilentPrint(receiptTarget)}
                    disabled={printing}
                    className="flex-1 h-[44px] rounded-md bg-[#282824] text-white text-[14px] font-semibold flex items-center justify-center gap-2 hover:bg-black transition-colors disabled:opacity-50"
                  >
                    <Printer className="w-4 h-4" />
                    {printing ? 'Printing...' : 'Print Receipt'}
                  </button>
                  <button
                    onClick={() => {
                      onClose();
                      onOpenReceipt(receiptTarget);
                    }}
                    className="h-[44px] px-3 rounded-md border border-[#DEDFD8] bg-[#FFFFFF] text-[13px] font-medium text-[#282824] hover:bg-[#F7F6F3]"
                  >
                    Preview
                  </button>
                </>
              ) : (
                <button
                  onClick={() => {
                    onClose();
                    onOpenReceipt(receiptTarget);
                  }}
                  className="flex-1 h-[44px] rounded-md border border-[#DEDFD8] bg-[#FFFFFF] text-[14px] font-medium text-[#282824] flex items-center justify-center gap-2 hover:bg-[#F7F6F3] transition-colors"
                >
                  <Printer className="w-4 h-4" />
                  Print Receipt
                </button>
              )}
              <button
                onClick={onClose}
                className="flex-1 h-[44px] rounded-md bg-[#3D580B] text-white text-[14px] font-semibold hover:bg-[#314609] transition-colors"
              >
                Done
              </button>
            </div>
          </div>
        ) : (
          <div className="p-6 flex flex-col gap-5">
            {/* Balance Card */}
            <div className="p-4 rounded-lg bg-[#F7F6F3] border border-[#DEDFD8] flex items-center justify-between">
              <div>
                <span className="text-[12px] text-[#63635D] block uppercase tracking-wider font-semibold">
                  Amount Due
                </span>
                <span className="text-[24px] font-bold text-[#282824] tabular-nums">
                  {formatCents(currentRemainingCents)}
                </span>
              </div>
              {order.amountPaidCents > 0 && (
                <div className="text-right text-[12px] text-[#63635D]">
                  <span>Prior payments: {formatCents(order.amountPaidCents)}</span>
                </div>
              )}
            </div>

            {errorMessage && (
              <div className="p-3 rounded-md bg-[#FDECEC] border border-[#AD3030]/30 text-[#AD3030] text-[13px] flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{errorMessage}</span>
              </div>
            )}

            {/* Payment Method Tabs */}
            <div className="grid grid-cols-4 gap-2 border-b border-[#DEDFD8] pb-3">
              <button
                onClick={() => setActiveTab('cash')}
                className={`h-[44px] rounded-md border flex items-center justify-center gap-1.5 text-[14px] font-semibold transition-colors ${
                  activeTab === 'cash'
                    ? 'bg-[#EDF3E4] border-[#3D580B] text-[#3D580B]'
                    : 'bg-[#FFFFFF] border-[#DEDFD8] text-[#282824] hover:bg-[#F7F6F3]'
                }`}
              >
                <Banknote className="w-4 h-4" />
                Cash
              </button>
              <button
                onClick={() => setActiveTab('upi')}
                className={`h-[44px] rounded-md border flex items-center justify-center gap-1.5 text-[14px] font-semibold transition-colors ${
                  activeTab === 'upi'
                    ? 'bg-[#EDF3E4] border-[#3D580B] text-[#3D580B]'
                    : 'bg-[#FFFFFF] border-[#DEDFD8] text-[#282824] hover:bg-[#F7F6F3]'
                }`}
              >
                <Smartphone className="w-4 h-4" />
                UPI
              </button>
              <button
                onClick={() => setActiveTab('card')}
                className={`h-[44px] rounded-md border flex items-center justify-center gap-1.5 text-[14px] font-semibold transition-colors ${
                  activeTab === 'card'
                    ? 'bg-[#EDF3E4] border-[#3D580B] text-[#3D580B]'
                    : 'bg-[#FFFFFF] border-[#DEDFD8] text-[#282824] hover:bg-[#F7F6F3]'
                }`}
              >
                <CreditCard className="w-4 h-4" />
                Card
              </button>
              <button
                onClick={() => setActiveTab('split')}
                className={`h-[44px] rounded-md border flex items-center justify-center gap-1.5 text-[14px] font-semibold transition-colors ${
                  activeTab === 'split'
                    ? 'bg-[#EDF3E4] border-[#3D580B] text-[#3D580B]'
                    : 'bg-[#FFFFFF] border-[#DEDFD8] text-[#282824] hover:bg-[#F7F6F3]'
                }`}
              >
                <Split className="w-4 h-4" />
                Split
              </button>
            </div>

            {/* Cash */}
            {activeTab === 'cash' && (
              <div className="flex flex-col gap-4">
                <div className="flex flex-col gap-1.5">
                  <label className="text-[13px] font-medium text-[#282824]">
                    Tendered Cash Amount
                  </label>
                  <div className="relative">
                    <span className="absolute left-3 top-3 text-[#63635D] text-[16px]">₹</span>
                    <input
                      type="number"
                      step="1"
                      min="0"
                      value={tenderedInput}
                      onChange={(e) => {
                        setTenderedInput(e.target.value);
                        const val = Math.round(parseFloat(e.target.value || '0') * 100);
                        setTenderedCents(isNaN(val) ? 0 : val);
                      }}
                      className="h-[44px] pl-7 pr-3 w-full rounded-md border border-[#DEDFD8] text-[16px] font-bold tabular-nums focus:outline-none focus:ring-2 focus:ring-[#3D580B]"
                    />
                  </div>
                </div>

                <div className="flex flex-wrap gap-2">
                  {quickAmounts.map((q, idx) => (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => {
                        setTenderedCents(q.value);
                        setTenderedInput(formatPaiseInput(q.value));
                      }}
                      className="h-[36px] px-3 rounded border border-[#DEDFD8] bg-[#F7F6F3] text-[13px] font-medium hover:bg-[#e8e7e1] transition-colors"
                    >
                      {q.label}
                    </button>
                  ))}
                </div>

                <div className="p-3 rounded-lg border border-[#DEDFD8] bg-[#F7F6F3] flex justify-between items-center">
                  <span className="text-[14px] font-medium text-[#282824]">Change Due:</span>
                  <span className="text-[18px] font-bold text-[#256044] tabular-nums">
                    {formatCents(Math.max(0, tenderedCents - currentRemainingCents))}
                  </span>
                </div>

                <button
                  onClick={handleProcessCash}
                  disabled={tenderedCents < currentRemainingCents}
                  className="h-[48px] rounded-md bg-[#3D580B] disabled:opacity-50 text-white text-[15px] font-semibold hover:bg-[#314609] transition-colors flex items-center justify-center gap-2"
                >
                  <Banknote className="w-5 h-5" />
                  Record Cash Payment ({formatCents(currentRemainingCents)})
                </button>
              </div>
            )}

            {/* UPI */}
            {activeTab === 'upi' && (
              <div className="flex flex-col gap-4 py-2">
                <div className="flex justify-between items-center py-2 text-[15px]">
                  <span className="text-[#63635D]">UPI Payment Amount:</span>
                  <span className="font-bold text-[#282824] tabular-nums text-[20px]">
                    {formatCents(currentRemainingCents)}
                  </span>
                </div>

                <button
                  onClick={() => handleProcessInstant('upi')}
                  className="h-[48px] rounded-md bg-[#3D580B] text-white text-[15px] font-semibold hover:bg-[#314609] transition-colors flex items-center justify-center gap-2"
                >
                  <Smartphone className="w-5 h-5" />
                  Confirm UPI Payment ({formatCents(currentRemainingCents)})
                </button>
              </div>
            )}

            {/* Card */}
            {activeTab === 'card' && (
              <div className="flex flex-col gap-4 py-2">
                <div className="flex justify-between items-center py-2 text-[15px]">
                  <span className="text-[#63635D]">Card Payment Amount:</span>
                  <span className="font-bold text-[#282824] tabular-nums text-[20px]">
                    {formatCents(currentRemainingCents)}
                  </span>
                </div>

                <button
                  onClick={() => handleProcessInstant('card')}
                  className="h-[48px] rounded-md bg-[#3D580B] text-white text-[15px] font-semibold hover:bg-[#314609] transition-colors flex items-center justify-center gap-2"
                >
                  <CreditCard className="w-5 h-5" />
                  Confirm Card Payment ({formatCents(currentRemainingCents)})
                </button>
              </div>
            )}

            {/* Split */}
            {activeTab === 'split' && (
              <div className="flex flex-col gap-4">
                <div className="text-[13px] text-[#63635D]">
                  Split across Cash, UPI, or Card until balance reaches zero.
                </div>

                {pendingPayments.length > 0 && (
                  <div className="flex flex-col gap-1.5 p-3 rounded-md border border-[#DEDFD8] bg-[#F7F6F3]">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-[#63635D]">
                      Allocated Payments
                    </span>
                    {pendingPayments.map((p, i) => (
                      <div key={p.id} className="flex justify-between items-center text-[13px]">
                        <span>
                          {i + 1}. {formatPaymentMethodLabel(p.method)}
                        </span>
                        <div className="flex items-center gap-2">
                          <span className="font-semibold tabular-nums">
                            {formatCents(p.amountCents)}
                          </span>
                          <button
                            onClick={() => {
                              const filtered = pendingPayments.filter((_, idx) => idx !== i);
                              setPendingPayments(filtered);
                            }}
                            className="text-[#AD3030] hover:underline text-[12px]"
                          >
                            Remove
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                {currentRemainingCents > 0 && (
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    <div>
                      <label className="text-[12px] text-[#63635D] block mb-1">Method</label>
                      <select
                        value={splitMethod}
                        onChange={(e) => setSplitMethod(e.target.value as SingleMethod)}
                        className="h-[44px] px-3 w-full rounded-md border border-[#DEDFD8] text-[13px] bg-white focus:outline-none focus:ring-2 focus:ring-[#3D580B]"
                      >
                        <option value="upi">UPI</option>
                        <option value="cash">Cash</option>
                        <option value="card">Card</option>
                      </select>
                    </div>

                    <div>
                      <label className="text-[12px] text-[#63635D] block mb-1">Amount (₹)</label>
                      <input
                        type="number"
                        step="1"
                        value={splitAmountInput}
                        onChange={(e) => setSplitAmountInput(e.target.value)}
                        className="h-[44px] px-3 w-full rounded-md border border-[#DEDFD8] text-[14px] font-bold tabular-nums focus:outline-none focus:ring-2 focus:ring-[#3D580B]"
                      />
                    </div>

                    <div className="flex items-end">
                      <button
                        onClick={handleAddSplitPayment}
                        className="h-[44px] w-full rounded-md border border-[#3D580B] text-[#3D580B] font-semibold text-[13px] hover:bg-[#EDF3E4]"
                      >
                        + Add slice
                      </button>
                    </div>
                  </div>
                )}

                {currentRemainingCents === 0 && (
                  <div className="p-3 rounded-md bg-[#EAF5EE] text-[#256044] text-[13px] font-medium flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4 shrink-0" />
                    <span>Balance fully allocated across split payments.</span>
                  </div>
                )}

                <button
                  onClick={handleCommitSplitPayments}
                  disabled={currentRemainingCents > 0 || pendingPayments.length === 0}
                  className="h-[48px] rounded-md bg-[#3D580B] disabled:opacity-50 text-white text-[15px] font-semibold hover:bg-[#314609] transition-colors"
                >
                  Complete Split Payment
                </button>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
