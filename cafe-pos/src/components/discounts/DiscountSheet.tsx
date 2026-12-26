import React, { useState } from 'react';
import { Lock, X } from 'lucide-react';
import { DiscountRule, Operator, Order, OrderDiscount } from '../../types';
import {
  needsManagerForOrderDiscount,
  validateCoupon,
} from '../../lib/discounts';
import { formatCents } from '../../lib/totals';
import { Modal } from '../Modal';
import { ManagerPinDialog } from '../ManagerPinDialog';

interface DiscountSheetProps {
  open: boolean;
  order: Order;
  discountRules: DiscountRule[];
  operators: Operator[];
  activeOperator: Operator;
  onAddOrderDiscount: (discount: OrderDiscount) => void;
  onRemoveOrderDiscount: (discountId: string) => void;
  onShowToast: (msg: string, type?: 'info' | 'success' | 'warning' | 'error') => void;
  onClose: () => void;
}

export function DiscountSheet({
  open,
  order,
  discountRules,
  operators,
  activeOperator,
  onAddOrderDiscount,
  onRemoveOrderDiscount,
  onShowToast,
  onClose,
}: DiscountSheetProps) {
  const [tab, setTab] = useState<'staff' | 'coupon'>('staff');
  const [customKind, setCustomKind] = useState<'percent' | 'amount'>('percent');
  const [customVal, setCustomVal] = useState('');
  const [customReason, setCustomReason] = useState('');
  const [customError, setCustomError] = useState('');
  const [couponInput, setCouponInput] = useState('');
  const [couponError, setCouponError] = useState('');
  const [staffError, setStaffError] = useState('');
  const [pendingPinAction, setPendingPinAction] = useState<{
    summary: string;
    onApprove: (managerName: string) => void;
  } | null>(null);

  const manualRules = discountRules.filter((r) => r.trigger === 'manual' && r.active);
  const nonCompLineDiscounts = order.lineDiscountCents;

  const requestApprovalOrRun = (
    needsPin: boolean,
    summary: string,
    fn: (approvedBy: string | null) => void
  ) => {
    if (!needsPin) {
      fn(null);
      return;
    }
    if (activeOperator.role === 'manager') {
      fn(activeOperator.name);
      return;
    }
    setPendingPinAction({
      summary,
      onApprove: (managerName) => {
        setPendingPinAction(null);
        fn(managerName);
      },
    });
  };

  const handleApplyRule = (rule: DiscountRule) => {
    setStaffError('');
    if (order.orderDiscounts.some((d) => d.ruleId === rule.id)) {
      setStaffError(`${rule.name} is already on this check.`);
      return;
    }
    const label =
      rule.kind === 'percent' ? `${rule.value}% off` : `${formatCents(rule.value)} off`;
    requestApprovalOrRun(
      rule.requiresManager,
      `${rule.name} · ${label}`,
      (approvedBy) => {
        onAddOrderDiscount({
          id: `od-${Date.now()}`,
          ruleId: rule.id,
          name: rule.name,
          kind: rule.kind,
          value: rule.value,
          source: 'manual',
          couponCode: null,
          reason: rule.name,
          approvedBy,
          appliedAt: new Date().toISOString(),
          amountCents: 0,
          note: null,
        });
        onShowToast(`${rule.name} applied.`, 'success');
      }
    );
  };

  const handleApplyCustom = (e: React.FormEvent) => {
    e.preventDefault();
    setCustomError('');
    const num = Number(customVal);
    if (!Number.isFinite(num) || num <= 0) {
      setCustomError('Enter a valid discount value.');
      return;
    }
    if (customKind === 'percent' && num > 100) {
      setCustomError('Percent cannot exceed 100%.');
      return;
    }
    if (!customReason.trim()) {
      setCustomError('Enter a reason for this discount.');
      return;
    }
    const valueInt = customKind === 'percent' ? Math.round(num) : Math.round(num * 100);
    const needsPin = needsManagerForOrderDiscount(customKind, valueInt, false);
    const label =
      customKind === 'percent' ? `${valueInt}% off` : `${formatCents(valueInt)} off`;

    requestApprovalOrRun(
      needsPin,
      `Custom discount · ${label} (${customReason.trim()})`,
      (approvedBy) => {
        onAddOrderDiscount({
          id: `od-${Date.now()}`,
          ruleId: null,
          name: customReason.trim(),
          kind: customKind,
          value: valueInt,
          source: 'manual',
          couponCode: null,
          reason: customReason.trim(),
          approvedBy,
          appliedAt: new Date().toISOString(),
          amountCents: 0,
          note: null,
        });
        setCustomVal('');
        setCustomReason('');
        onShowToast('Custom discount applied.', 'success');
      }
    );
  };

  const handleApplyCoupon = (e: React.FormEvent) => {
    e.preventDefault();
    setCouponError('');
    const res = validateCoupon(couponInput, discountRules, order, new Date());
    if (res.ok === false) {
      setCouponError(res.error);
      return;
    }
    const rule = res.rule;
    const afterLines = Math.max(
      0,
      order.subtotalCents - order.compCents - order.lineDiscountCents
    );
    const estAmt =
      rule.kind === 'percent'
        ? Math.round((afterLines * rule.value) / 100)
        : Math.min(afterLines, rule.value);

    onAddOrderDiscount({
      id: `od-${Date.now()}`,
      ruleId: rule.id,
      name: rule.name,
      kind: rule.kind,
      value: rule.value,
      source: 'coupon',
      couponCode: rule.couponCode,
      reason: `Coupon ${rule.couponCode}`,
      approvedBy: null,
      appliedAt: new Date().toISOString(),
      amountCents: estAmt,
      note: null,
    });
    setCouponInput('');
    onShowToast(`${rule.couponCode} applied: −${formatCents(estAmt)}.`, 'success');
  };

  return (
    <>
      <Modal
        open={open}
        onClose={onClose}
        titleId="discount-sheet-title"
        maxWidthClass="max-w-[480px]"
      >
        <div className="p-4 border-b border-[#DEDFD8] flex items-center justify-between">
          <h2 id="discount-sheet-title" className="font-serif font-semibold text-[20px] text-[#282824]">
            Discounts & coupons
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close discounts"
            className="w-11 h-11 -mr-2 rounded-lg flex items-center justify-center text-[#63635D] hover:bg-[#F7F6F3]"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 overflow-y-auto space-y-5">
          {/* Applied */}
          {(order.orderDiscounts.length > 0 ||
            nonCompLineDiscounts > 0 ||
            order.compCents > 0) && (
            <div className="space-y-2">
              <div className="text-[12px] font-semibold uppercase tracking-[0.06em] text-[#63635D]">
                Applied on this check
              </div>

              {order.orderDiscounts.map((od) => (
                <div
                  key={od.id}
                  className="p-3 rounded-lg border border-[#DEDFD8] bg-[#F7F6F3] flex items-center justify-between gap-2"
                >
                  <div className="min-w-0">
                    <div className="text-[13px] font-semibold text-[#282824]">{od.name}</div>
                    <div className="text-[12px] text-[#63635D]">
                      {od.note ? (
                        <span className="text-[#825400] font-medium">{od.note}</span>
                      ) : (
                        <>
                          {od.reason} · −{formatCents(od.amountCents)}
                        </>
                      )}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => onRemoveOrderDiscount(od.id)}
                    className="h-11 px-3 rounded-lg border border-[#DEDFD8] bg-white text-[12px] font-semibold text-[#AD3030] hover:bg-[#FDECEC]"
                  >
                    Remove
                  </button>
                </div>
              ))}

              {nonCompLineDiscounts > 0 && (
                <div className="px-3 py-2 rounded-lg border border-[#DEDFD8] bg-white flex items-center justify-between text-[13px]">
                  <span className="text-[#3D580B] font-medium">
                    Line discounts (happy hour / item) · −{formatCents(nonCompLineDiscounts)}
                  </span>
                  <span className="text-[11px] text-[#63635D]">Edit on the line</span>
                </div>
              )}

              {order.compCents > 0 && (
                <div className="px-3 py-2 rounded-lg border border-[#DEDFD8] bg-white flex items-center justify-between text-[13px]">
                  <span className="text-[#AD3030] font-medium">
                    Comps · −{formatCents(order.compCents)}
                  </span>
                  <span className="text-[11px] text-[#63635D]">Edit on the line</span>
                </div>
              )}
            </div>
          )}

          {/* Tabs */}
          <div role="tablist" className="flex border-b border-[#DEDFD8] gap-2">
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'staff'}
              onClick={() => setTab('staff')}
              className={`h-11 px-4 text-[14px] font-semibold border-b-2 -mb-px ${
                tab === 'staff'
                  ? 'border-[#3D580B] text-[#3D580B]'
                  : 'border-transparent text-[#63635D]'
              }`}
            >
              Staff discount
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'coupon'}
              onClick={() => setTab('coupon')}
              className={`h-11 px-4 text-[14px] font-semibold border-b-2 -mb-px ${
                tab === 'coupon'
                  ? 'border-[#3D580B] text-[#3D580B]'
                  : 'border-transparent text-[#63635D]'
              }`}
            >
              Coupon
            </button>
          </div>

          {tab === 'staff' ? (
            <div className="space-y-4">
              {staffError && (
                <p role="alert" className="text-[12px] font-medium text-[#AD3030]">
                  {staffError}
                </p>
              )}

              <div className="grid grid-cols-2 gap-2.5">
                {manualRules.map((rule) => (
                  <button
                    key={rule.id}
                    type="button"
                    onClick={() => handleApplyRule(rule)}
                    className="h-16 px-3.5 rounded-[10px] border border-[#DEDFD8] bg-white hover:border-[#3D580B] text-left flex flex-col justify-center"
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span className="font-semibold text-[14px] text-[#282824] truncate">
                        {rule.name}
                      </span>
                      {rule.requiresManager && (
                        <Lock className="w-3.5 h-3.5 text-[#63635D] shrink-0" />
                      )}
                    </div>
                    <span className="text-[12px] text-[#63635D]">
                      {rule.kind === 'percent'
                        ? `${rule.value}% off`
                        : `${formatCents(rule.value)} off`}
                    </span>
                  </button>
                ))}
              </div>

              {/* Custom */}
              <form onSubmit={handleApplyCustom} className="pt-3 border-t border-[#DEDFD8] space-y-3">
                <div className="text-[13px] font-semibold text-[#282824]">Custom discount</div>
                <div className="grid grid-cols-2 gap-2">
                  <div className="grid grid-cols-2 gap-1">
                    <button
                      type="button"
                      aria-pressed={customKind === 'percent'}
                      onClick={() => setCustomKind('percent')}
                      className={`h-11 rounded-[6px] border text-[13px] font-semibold ${
                        customKind === 'percent'
                          ? 'bg-[#282824] border-[#282824] text-white'
                          : 'bg-white border-[#DEDFD8]'
                      }`}
                    >
                      Percent
                    </button>
                    <button
                      type="button"
                      aria-pressed={customKind === 'amount'}
                      onClick={() => setCustomKind('amount')}
                      className={`h-11 rounded-[6px] border text-[13px] font-semibold ${
                        customKind === 'amount'
                          ? 'bg-[#282824] border-[#282824] text-white'
                          : 'bg-white border-[#DEDFD8]'
                      }`}
                    >
                      Fixed $
                    </button>
                  </div>
                  <input
                    type="number"
                    step={customKind === 'percent' ? '1' : '0.50'}
                    aria-label="Custom discount value"
                    value={customVal}
                    onChange={(e) => setCustomVal(e.target.value)}
                    placeholder={customKind === 'percent' ? 'e.g. 15' : 'e.g. 10.00'}
                    className="h-11 px-3 rounded-[6px] border border-[#DEDFD8] text-[14px] tabular-nums"
                  />
                </div>
                <div className="flex gap-2">
                  <input
                    type="text"
                    aria-label="Reason for custom discount"
                    value={customReason}
                    onChange={(e) => setCustomReason(e.target.value)}
                    placeholder="Reason (required)"
                    className="flex-1 h-11 px-3 rounded-[6px] border border-[#DEDFD8] text-[14px]"
                  />
                  <button
                    type="submit"
                    className="h-11 px-4 rounded-lg bg-[#3D580B] text-white text-[13px] font-semibold hover:bg-[#314609]"
                  >
                    Apply
                  </button>
                </div>
                {customError && (
                  <p className="text-[12px] text-[#AD3030]">{customError}</p>
                )}
              </form>
            </div>
          ) : (
            <form onSubmit={handleApplyCoupon} className="space-y-3">
              <label htmlFor="coupon-code-input" className="block text-[13px] font-semibold text-[#282824]">
                Enter coupon code
              </label>
              <div className="flex gap-2">
                <input
                  id="coupon-code-input"
                  type="text"
                  value={couponInput}
                  onChange={(e) => {
                    setCouponInput(e.target.value.toUpperCase());
                    if (couponError) setCouponError('');
                  }}
                  placeholder="WELCOME10"
                  className="flex-1 h-12 px-3.5 rounded-[6px] border border-[#DEDFD8] font-semibold tracking-[0.06em] uppercase text-[15px]"
                />
                <button
                  type="submit"
                  className="h-12 px-5 rounded-lg bg-[#3D580B] text-white text-[14px] font-semibold hover:bg-[#314609]"
                >
                  Apply code
                </button>
              </div>
              {couponError && (
                <p role="alert" className="text-[13px] font-medium text-[#AD3030]">
                  {couponError}
                </p>
              )}
              <p className="text-[12px] text-[#63635D]">
                Try WELCOME10 ($40+ check) or BRUNCH5 (weekends, $25+ check).
              </p>
            </form>
          )}
        </div>
      </Modal>

      <ManagerPinDialog
        open={Boolean(pendingPinAction)}
        actionSummary={pendingPinAction?.summary || ''}
        operators={operators}
        onApprove={(mgr) => pendingPinAction?.onApprove(mgr)}
        onCancel={() => setPendingPinAction(null)}
      />
    </>
  );
}
