import React, { useMemo, useState } from 'react';
import { Lock, Plus, Timer } from 'lucide-react';
import {
  Category,
  DiscountRule,
  DiscountTrigger,
  MenuItem,
  Order,
  RestaurantSettings,
} from '../../types';
import { useNow } from '../../hooks/useNow';
import {
  activeScheduledRules,
  formatDaysShort,
  nextHappyHour,
} from '../../lib/discounts';
import { dateKey, formatClock, formatHHMM, formatMonthDay, parseHHMM } from '../../lib/time';
import { formatCents } from '../../lib/totals';
import { DiscountRuleDialog } from './DiscountRuleDialog';

interface DiscountsViewProps {
  discountRules: DiscountRule[];
  categories: Category[];
  menuItems: MenuItem[];
  orders: Order[];
  orderHistory: Order[];
  settings: RestaurantSettings;
  onSaveRule: (rule: DiscountRule) => void;
  onDeleteRule: (id: string) => void;
  onSaveSettings: (s: RestaurantSettings) => void;
  onShowToast: (msg: string, type?: 'info' | 'success' | 'warning' | 'error') => void;
}

const WEEKDAYS_MON_FIRST = [
  { dayIdx: 1, label: 'Mon' },
  { dayIdx: 2, label: 'Tue' },
  { dayIdx: 3, label: 'Wed' },
  { dayIdx: 4, label: 'Thu' },
  { dayIdx: 5, label: 'Fri' },
  { dayIdx: 6, label: 'Sat' },
  { dayIdx: 0, label: 'Sun' },
];

export function DiscountsView({
  discountRules,
  categories,
  menuItems,
  orders,
  orderHistory,
  settings,
  onSaveRule,
  onDeleteRule,
  onSaveSettings,
  onShowToast,
}: DiscountsViewProps) {
  const now = useNow(30000);
  const todayKey = dateKey(now);
  const [tab, setTab] = useState<'scheduled' | 'manual' | 'coupon' | 'reasons' | 'activity'>('scheduled');
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingRule, setEditingRule] = useState<DiscountRule | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [newReason, setNewReason] = useState('');
  const [reasonError, setReasonError] = useState('');

  const liveRules = useMemo(() => activeScheduledRules(discountRules, now), [discountRules, now]);
  const upcomingHH = useMemo(() => nextHappyHour(discountRules, now), [discountRules, now]);

  const scheduledRules = discountRules.filter((r) => r.trigger === 'scheduled');
  const manualRules = discountRules.filter((r) => r.trigger === 'manual');
  const couponRules = discountRules.filter((r) => r.trigger === 'coupon');

  const couponUsageMap = useMemo(() => {
    const map = new Map<string, number>();
    for (const o of [...orderHistory, ...orders]) {
      for (const od of o.orderDiscounts) {
        if (od.couponCode) {
          const c = od.couponCode.toUpperCase();
          map.set(c, (map.get(c) || 0) + 1);
        }
      }
    }
    return map;
  }, [orderHistory, orders]);

  const todayActivity = useMemo(() => {
    const rows: Array<{
      id: string;
      time: string;
      orderNumber: string;
      table: string;
      type: string;
      name: string;
      amountCents: number;
      operatorName: string;
      approvedBy: string;
    }> = [];

    for (const o of orders) {
      const tbl = o.tableNumber ? `T${o.tableNumber}` : 'Takeaway';
      for (const l of o.lines) {
        if (l.voided || l.lineDiscountCents <= 0) continue;
        rows.push({
          id: `${o.id}-${l.id}`,
          time: l.addedAt,
          orderNumber: o.orderNumber,
          table: tbl,
          type:
            l.lineDiscountType === 'happy_hour'
              ? 'Happy hour'
              : l.lineDiscountType === 'comp'
              ? 'Comp'
              : 'Item',
          name: l.lineDiscountLabel || l.nameSnapshot,
          amountCents: l.lineDiscountCents,
          operatorName: o.operatorName,
          approvedBy: l.approvedBy || '—',
        });
      }
      for (const od of o.orderDiscounts) {
        if (od.amountCents <= 0) continue;
        rows.push({
          id: `${o.id}-${od.id}`,
          time: od.appliedAt,
          orderNumber: o.orderNumber,
          table: tbl,
          type: od.source === 'coupon' ? 'Coupon' : 'Staff',
          name: od.name,
          amountCents: od.amountCents,
          operatorName: o.operatorName,
          approvedBy: od.approvedBy || '—',
        });
      }
    }
    return rows.sort((a, b) => b.time.localeCompare(a.time));
  }, [orders]);

  const activitySum = todayActivity.reduce((s, r) => s + r.amountCents, 0);

  const defaultTriggerForTab: DiscountTrigger =
    tab === 'manual' ? 'manual' : tab === 'coupon' ? 'coupon' : 'scheduled';

  const handleAddReason = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newReason.trim();
    if (!trimmed) {
      setReasonError('Enter a comp reason.');
      return;
    }
    if (settings.compReasons.some((r) => r.toLowerCase() === trimmed.toLowerCase())) {
      setReasonError('That reason already exists.');
      return;
    }
    setReasonError('');
    onSaveSettings({
      ...settings,
      compReasons: [...settings.compReasons, trimmed],
    });
    setNewReason('');
    onShowToast(`Added comp reason "${trimmed}".`, 'success');
  };

  const renderRuleCard = (rule: DiscountRule) => {
    const isLive = liveRules.some((lr) => lr.id === rule.id);
    const catNames = rule.categoryIds
      .map((cid) => categories.find((c) => c.id === cid)?.name || cid)
      .join(', ');
    const targetLabel =
      rule.scope === 'category'
        ? catNames
        : rule.scope === 'item'
        ? `${rule.itemIds.length} items`
        : 'Whole check';

    return (
      <div
        key={rule.id}
        className="bg-white border border-[#DEDFD8] rounded-[10px] p-4 flex flex-col justify-between gap-3"
      >
        <div>
          <div className="flex items-start justify-between gap-2">
            <h3 className="font-serif font-semibold text-[18px] text-[#282824]">
              {rule.name}
            </h3>
            {isLive ? (
              <span className="px-2.5 py-0.5 rounded-full bg-[#EDF3E4] text-[#3D580B] text-[11px] font-semibold shrink-0">
                Live now
              </span>
            ) : rule.active ? (
              <span className="px-2.5 py-0.5 rounded-full bg-[#F7F6F3] text-[#63635D] text-[11px] font-semibold shrink-0">
                Scheduled
              </span>
            ) : (
              <span className="px-2.5 py-0.5 rounded-full border border-dashed border-[#DEDFD8] text-[#63635D] text-[11px] font-semibold shrink-0">
                Paused
              </span>
            )}
          </div>
          {rule.description && (
            <p className="mt-1 text-[13px] text-[#63635D]">{rule.description}</p>
          )}

          <div className="mt-3 flex flex-wrap gap-1.5 text-[12px]">
            {rule.trigger === 'scheduled' && (
              <>
                <span className="px-2 py-0.5 rounded bg-[#F7F6F3] text-[#282824] font-medium">
                  {formatDaysShort(rule.days)}
                </span>
                {rule.startTime && rule.endTime && (
                  <span className="px-2 py-0.5 rounded bg-[#F7F6F3] text-[#282824] font-medium">
                    {formatHHMM(rule.startTime)}–{formatHHMM(rule.endTime)}
                  </span>
                )}
              </>
            )}
            <span className="px-2 py-0.5 rounded bg-[#F7F6F3] text-[#282824] font-medium">
              {targetLabel}
            </span>
            <span className="px-2 py-0.5 rounded bg-[#EDF3E4] text-[#3D580B] font-semibold">
              {rule.kind === 'percent' ? `${rule.value}% off` : `${formatCents(rule.value)} off`}
            </span>
            {rule.requiresManager && (
              <span className="px-2 py-0.5 rounded bg-[#FFF2D1] text-[#825400] font-semibold inline-flex items-center gap-1">
                <Lock className="w-3 h-3" /> Manager PIN
              </span>
            )}
          </div>
        </div>

        <div className="pt-2 border-t border-[#DEDFD8] flex items-center justify-between gap-2">
          <button
            type="button"
            role="switch"
            aria-checked={rule.active}
            aria-label={`Toggle ${rule.name}`}
            onClick={() => onSaveRule({ ...rule, active: !rule.active })}
            className={`w-12 h-7 rounded-full transition-colors p-0.5 ${
              rule.active ? 'bg-[#3D580B]' : 'bg-[#DEDFD8]'
            }`}
          >
            <span
              className={`block w-6 h-6 rounded-full bg-white transition-transform ${
                rule.active ? 'translate-x-5' : 'translate-x-0'
              }`}
            />
          </button>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setEditingRule(rule);
                setDialogOpen(true);
              }}
              className="h-11 px-3.5 rounded-lg border border-[#DEDFD8] bg-white text-[13px] font-semibold text-[#282824] hover:bg-[#F7F6F3]"
            >
              Edit
            </button>
            {confirmDeleteId === rule.id ? (
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    onDeleteRule(rule.id);
                    setConfirmDeleteId(null);
                    onShowToast(`Deleted "${rule.name}".`, 'info');
                  }}
                  className="h-11 px-3 rounded-lg bg-[#AD3030] text-white text-[12px] font-semibold"
                >
                  Confirm
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmDeleteId(null)}
                  className="h-11 px-3 rounded-lg border border-[#DEDFD8] text-[12px] font-semibold"
                >
                  Keep
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmDeleteId(rule.id)}
                className="h-11 px-3.5 rounded-lg border border-[#DEDFD8] bg-white text-[13px] font-semibold text-[#AD3030] hover:bg-[#FDECEC]"
              >
                Delete
              </button>
            )}
          </div>
        </div>
      </div>
    );
  };

  const nowMin = now.getHours() * 60 + now.getMinutes();
  const nowPct = Math.max(0, Math.min(100, ((nowMin - 11 * 60) / (12 * 60)) * 100));

  return (
    <div className="flex-1 flex flex-col p-4 lg:p-6 max-w-[1440px] w-full mx-auto overflow-y-auto">
      {/* Header */}
      <div className="pb-4 border-b border-[#DEDFD8] flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1
            id="view-title"
            tabIndex={-1}
            className="font-serif font-semibold text-[24px] leading-tight text-[#282824] focus:outline-none"
          >
            Discounts & happy hour
          </h1>
          <p className="mt-1 text-[13px] text-[#63635D]">
            Rules the register applies for you, discounts staff can choose, coupon codes, and comps.
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            setEditingRule(null);
            setDialogOpen(true);
          }}
          className="h-11 px-4 rounded-lg bg-[#3D580B] text-white text-[14px] font-semibold hover:bg-[#314609] flex items-center gap-2 self-start sm:self-auto"
        >
          <Plus className="w-4 h-4" />
          <span>New rule</span>
        </button>
      </div>

      {/* Live banner */}
      <div
        className={`my-4 min-h-[56px] px-4 py-3 rounded-[10px] border flex items-center gap-3 ${
          liveRules.length > 0
            ? 'bg-[#EDF3E4] border-[#3D580B]/30 text-[#3D580B]'
            : 'bg-[#F7F6F3] border-[#DEDFD8] text-[#63635D]'
        }`}
      >
        <Timer className="w-[18px] h-[18px] shrink-0" />
        <span className="text-[14px] font-semibold">
          {liveRules.length > 0
            ? `Happy hour is on until ${formatHHMM(liveRules[0].endTime!)}: ${liveRules
                .map((r) => r.name)
                .join(' · ')}.`
            : upcomingHH
            ? `No happy hour right now. Next: ${upcomingHH.dayLabel} ${upcomingHH.startTimeFormatted}, ${upcomingHH.ruleName}.`
            : 'No happy hour scheduled.'}
        </span>
      </div>

      {/* Tabs */}
      <div role="tablist" className="flex items-center gap-1 border-b border-[#DEDFD8] overflow-x-auto">
        {(
          [
            { id: 'scheduled', label: 'Happy hour' },
            { id: 'manual', label: 'Staff discounts' },
            { id: 'coupon', label: 'Coupons' },
            { id: 'reasons', label: 'Comp reasons' },
            { id: 'activity', label: 'Activity' },
          ] as const
        ).map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={tab === t.id}
            onClick={() => setTab(t.id)}
            className={`h-11 px-4 text-[14px] font-semibold border-b-2 -mb-px shrink-0 ${
              tab === t.id
                ? 'border-[#3D580B] text-[#3D580B]'
                : 'border-transparent text-[#63635D] hover:text-[#282824]'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* Tab panels */}
      <div className="mt-4">
        {tab === 'scheduled' && (
          <div className="space-y-5">
            {/* Week grid >= 768 */}
            <div className="hidden md:block bg-white border border-[#DEDFD8] rounded-[10px] overflow-hidden">
              <div className="flex h-9 bg-[#F7F6F3] border-b border-[#DEDFD8] text-[11px] font-semibold text-[#63635D]">
                <div className="w-[56px] shrink-0 border-r border-[#DEDFD8]" />
                <div className="flex-1 grid grid-cols-12">
                  {Array.from({ length: 12 }).map((_, i) => {
                    const h = 11 + i;
                    const lbl = h === 12 ? '12p' : h > 12 ? `${h - 12}p` : `${h}a`;
                    return (
                      <div key={h} className="px-1.5 flex items-center border-l border-[#DEDFD8]">
                        {lbl}
                      </div>
                    );
                  })}
                </div>
              </div>

              <div className="divide-y divide-[#DEDFD8]">
                {WEEKDAYS_MON_FIRST.map(({ dayIdx, label }) => {
                  const dayRules = scheduledRules.filter(
                    (r) => r.days.length === 0 || r.days.includes(dayIdx)
                  );
                  const isTodayRow = now.getDay() === dayIdx;
                  return (
                    <div key={dayIdx} className="flex h-10">
                      <div className="w-[56px] shrink-0 border-r border-[#DEDFD8] px-3 flex items-center text-[12px] font-semibold text-[#282824]">
                        {label}
                      </div>
                      <div className="flex-1 relative grid grid-cols-12">
                        {Array.from({ length: 12 }).map((_, i) => (
                          <div key={i} className="border-l border-[#DEDFD8]" />
                        ))}

                        {isTodayRow && nowMin >= 11 * 60 && nowMin <= 23 * 60 && (
                          <div
                            style={{ left: `${nowPct}%` }}
                            className="absolute top-0 bottom-0 w-0.5 bg-[#3D580B] z-20"
                          />
                        )}

                        {dayRules.map((r, laneIdx) => {
                          if (!r.startTime || !r.endTime) return null;
                          const s = Math.max(11 * 60, parseHHMM(r.startTime));
                          const e = Math.min(23 * 60, parseHHMM(r.endTime));
                          if (e <= s) return null;
                          const leftPct = ((s - 11 * 60) / (12 * 60)) * 100;
                          const widthPct = ((e - s) / (12 * 60)) * 100;
                          const topPx = 6;
                          const heightPx = 28;

                          return (
                            <div
                              key={r.id}
                              style={{
                                left: `${leftPct}%`,
                                width: `${widthPct}%`,
                                top: `${topPx}px`,
                                height: `${heightPx}px`,
                              }}
                              title={r.name}
                              className={`absolute rounded px-1.5 flex items-center text-[11px] font-semibold truncate z-10 ${
                                r.active
                                  ? 'bg-[#EDF3E4] border border-[#3D580B] text-[#3D580B]'
                                  : 'bg-[#F7F6F3] border border-dashed border-[#DEDFD8] text-[#63635D]'
                              }`}
                            >
                              <span className="truncate">{r.name}</span>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              {scheduledRules.map(renderRuleCard)}
            </div>
          </div>
        )}

        {tab === 'manual' && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {manualRules.map(renderRuleCard)}
          </div>
        )}

        {tab === 'coupon' && (
          <div className="space-y-3">
            <div className="bg-white border border-[#DEDFD8] rounded-[10px] overflow-x-auto">
              <table className="w-full text-left border-collapse min-w-[700px]">
                <thead className="bg-[#F7F6F3] border-b border-[#DEDFD8] text-[12px] font-semibold text-[#63635D]">
                  <tr>
                    <th className="py-3 px-4">Code</th>
                    <th className="py-3 px-3">Discount</th>
                    <th className="py-3 px-3">Minimum</th>
                    <th className="py-3 px-3">Days</th>
                    <th className="py-3 px-3">Expires</th>
                    <th className="py-3 px-3">Status</th>
                    <th className="py-3 px-3 text-right">Times used</th>
                    <th className="py-3 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#DEDFD8] text-[13px]">
                  {couponRules.map((c) => {
                    const expired = Boolean(c.expiresOn && todayKey > c.expiresOn);
                    const uses = c.couponCode ? couponUsageMap.get(c.couponCode.toUpperCase()) || 0 : 0;
                    return (
                      <tr key={c.id}>
                        <td className="py-3 px-4 font-semibold tracking-[0.06em] text-[#282824]">
                          {c.couponCode}
                        </td>
                        <td className="py-3 px-3 text-[#282824]">
                          {c.kind === 'percent' ? `${c.value}% off` : `${formatCents(c.value)} off`}
                        </td>
                        <td className="py-3 px-3 text-[#63635D]">
                          {c.minSubtotalCents > 0 ? `Over ${formatCents(c.minSubtotalCents)}` : 'None'}
                        </td>
                        <td className="py-3 px-3 text-[#63635D]">{formatDaysShort(c.days)}</td>
                        <td className="py-3 px-3 text-[#63635D]">
                          {c.expiresOn ? formatMonthDay(c.expiresOn) : 'Never'}
                        </td>
                        <td className="py-3 px-3">
                          {expired ? (
                            <span className="px-2 py-0.5 rounded-full bg-[#FDECEC] text-[#AD3030] text-[11px] font-semibold">
                              Expired
                            </span>
                          ) : c.active ? (
                            <span className="px-2 py-0.5 rounded-full bg-[#EAF5EE] text-[#256044] text-[11px] font-semibold">
                              Active
                            </span>
                          ) : (
                            <span className="px-2 py-0.5 rounded-full bg-[#F7F6F3] text-[#63635D] text-[11px] font-semibold">
                              Paused
                            </span>
                          )}
                        </td>
                        <td className="py-3 px-3 text-right font-semibold tabular-nums">{uses}</td>
                        <td className="py-3 px-4 text-right">
                          <button
                            type="button"
                            onClick={() => {
                              setEditingRule(c);
                              setDialogOpen(true);
                            }}
                            className="h-11 px-3 rounded-lg border border-[#DEDFD8] bg-white text-[12px] font-semibold hover:bg-[#F7F6F3]"
                          >
                            Edit
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <p className="text-[13px] text-[#63635D]">
              Guests give the code to the server, who enters it on the check under Discounts.
            </p>
          </div>
        )}

        {tab === 'reasons' && (
          <div className="max-w-xl space-y-4">
            <div className="bg-white border border-[#DEDFD8] rounded-[10px] divide-y divide-[#DEDFD8]">
              {settings.compReasons.map((reason) => (
                <div key={reason} className="px-4 py-2.5 flex items-center justify-between gap-2">
                  <span className="text-[14px] font-medium text-[#282824]">{reason}</span>
                  <button
                    type="button"
                    onClick={() =>
                      onSaveSettings({
                        ...settings,
                        compReasons: settings.compReasons.filter((r) => r !== reason),
                      })
                    }
                    className="h-11 px-3 rounded-lg border border-[#DEDFD8] text-[13px] font-semibold text-[#AD3030] hover:bg-[#FDECEC]"
                  >
                    Remove
                  </button>
                </div>
              ))}
            </div>

            <form onSubmit={handleAddReason} className="flex gap-2">
              <input
                type="text"
                maxLength={40}
                value={newReason}
                onChange={(e) => {
                  setNewReason(e.target.value);
                  setReasonError('');
                }}
                placeholder="New comp reason..."
                className="flex-1 h-11 px-3 rounded-[6px] border border-[#DEDFD8] bg-white text-[14px]"
              />
              <button
                type="submit"
                className="h-11 px-4 rounded-lg bg-[#3D580B] text-white text-[14px] font-semibold hover:bg-[#314609]"
              >
                Add reason
              </button>
            </form>
            {reasonError && <p className="text-[12px] text-[#AD3030]">{reasonError}</p>}
            <p className="text-[13px] text-[#63635D]">
              Every comp needs one of these reasons and a manager PIN.
            </p>
          </div>
        )}

        {tab === 'activity' && (
          <div className="bg-white border border-[#DEDFD8] rounded-[10px] overflow-x-auto">
            {todayActivity.length === 0 ? (
              <p className="p-8 text-center text-[14px] text-[#63635D]">No discounts yet today.</p>
            ) : (
              <table className="w-full text-left border-collapse min-w-[680px]">
                <thead className="bg-[#F7F6F3] border-b border-[#DEDFD8] text-[12px] font-semibold text-[#63635D]">
                  <tr>
                    <th className="py-3 px-4">Time</th>
                    <th className="py-3 px-3">Order</th>
                    <th className="py-3 px-3">Table</th>
                    <th className="py-3 px-3">Type</th>
                    <th className="py-3 px-3">Name / Reason</th>
                    <th className="py-3 px-3 text-right">Amount</th>
                    <th className="py-3 px-3">Rung by</th>
                    <th className="py-3 px-4">Approved by</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#DEDFD8] text-[13px]">
                  {todayActivity.map((row) => (
                    <tr key={row.id}>
                      <td className="py-2.5 px-4 text-[#63635D] tabular-nums">{formatClock(row.time)}</td>
                      <td className="py-2.5 px-3 font-semibold text-[#282824]">{row.orderNumber}</td>
                      <td className="py-2.5 px-3 text-[#63635D]">{row.table}</td>
                      <td className="py-2.5 px-3">
                        <span className="px-2 py-0.5 rounded bg-[#F7F6F3] text-[11px] font-semibold text-[#282824]">
                          {row.type}
                        </span>
                      </td>
                      <td className="py-2.5 px-3 text-[#282824]">{row.name}</td>
                      <td className="py-2.5 px-3 text-right font-semibold text-[#AD3030] tabular-nums">
                        −{formatCents(row.amountCents)}
                      </td>
                      <td className="py-2.5 px-3 text-[#63635D]">{row.operatorName}</td>
                      <td className="py-2.5 px-4 text-[#63635D]">{row.approvedBy}</td>
                    </tr>
                  ))}
                </tbody>
                <tfoot className="bg-[#F7F6F3] border-t border-[#DEDFD8] text-[13px] font-semibold">
                  <tr>
                    <td colSpan={5} className="py-2.5 px-4 text-[#282824]">
                      Today: {todayActivity.length} discounts
                    </td>
                    <td className="py-2.5 px-3 text-right text-[#AD3030] tabular-nums">
                      −{formatCents(activitySum)}
                    </td>
                    <td colSpan={2} />
                  </tr>
                </tfoot>
              </table>
            )}
          </div>
        )}
      </div>

      <DiscountRuleDialog
        open={dialogOpen}
        initialTrigger={defaultTriggerForTab}
        editing={editingRule}
        categories={categories}
        menuItems={menuItems}
        existingRules={discountRules}
        onSave={(rule) => {
          onSaveRule(rule);
          setDialogOpen(false);
          onShowToast(`Saved "${rule.name}".`, 'success');
        }}
        onClose={() => setDialogOpen(false)}
      />
    </div>
  );
}
