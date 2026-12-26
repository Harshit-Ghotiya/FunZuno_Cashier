import React, { useEffect, useMemo, useState } from 'react';
import { Search, X } from 'lucide-react';
import { Category, DiscountRule, DiscountTrigger, MenuItem } from '../../types';
import { formatHHMM, parseHHMM } from '../../lib/time';
import { Modal } from '../Modal';

interface DiscountRuleDialogProps {
  open: boolean;
  initialTrigger: DiscountTrigger;
  editing: DiscountRule | null;
  categories: Category[];
  menuItems: MenuItem[];
  existingRules: DiscountRule[];
  onSave: (rule: DiscountRule) => void;
  onClose: () => void;
}

const TIME_OPTIONS: string[] = [];
for (let m = 11 * 60; m <= 23 * 60; m += 15) {
  TIME_OPTIONS.push(
    `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`
  );
}

const DAY_LABELS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export function DiscountRuleDialog({
  open,
  initialTrigger,
  editing,
  categories,
  menuItems,
  existingRules,
  onSave,
  onClose,
}: DiscountRuleDialogProps) {
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [trigger, setTrigger] = useState<DiscountTrigger>(initialTrigger);
  const [kind, setKind] = useState<'percent' | 'amount'>('percent');
  const [valueInput, setValueInput] = useState('10');
  const [scope, setScope] = useState<'order' | 'category' | 'item'>('category');
  const [categoryIds, setCategoryIds] = useState<string[]>([]);
  const [itemIds, setItemIds] = useState<string[]>([]);
  const [itemSearch, setItemSearch] = useState('');
  const [days, setDays] = useState<number[]>([1, 2, 3, 4, 5]);
  const [startTime, setStartTime] = useState('15:00');
  const [endTime, setEndTime] = useState('18:00');
  const [requiresManager, setRequiresManager] = useState(false);
  const [couponCode, setCouponCode] = useState('');
  const [minDollars, setMinDollars] = useState('');
  const [expiresOn, setExpiresOn] = useState('');
  const [active, setActive] = useState(true);

  const [errors, setErrors] = useState<Record<string, string>>({});

  useEffect(() => {
    if (!open) return;
    setErrors({});
    setItemSearch('');
    if (editing) {
      setName(editing.name);
      setDescription(editing.description);
      setTrigger(editing.trigger);
      setKind(editing.kind);
      setValueInput(
        editing.kind === 'percent'
          ? String(editing.value)
          : (editing.value / 100).toFixed(2)
      );
      setScope(editing.scope);
      setCategoryIds(editing.categoryIds);
      setItemIds(editing.itemIds);
      setDays(editing.days);
      setStartTime(editing.startTime || '15:00');
      setEndTime(editing.endTime || '18:00');
      setRequiresManager(editing.requiresManager);
      setCouponCode(editing.couponCode || '');
      setMinDollars(
        editing.minSubtotalCents > 0
          ? (editing.minSubtotalCents / 100).toFixed(2)
          : ''
      );
      setExpiresOn(editing.expiresOn || '');
      setActive(editing.active);
    } else {
      setName('');
      setDescription('');
      setTrigger(initialTrigger);
      setKind('percent');
      setValueInput('15');
      setScope(initialTrigger === 'scheduled' ? 'category' : 'order');
      setCategoryIds([]);
      setItemIds([]);
      setDays(initialTrigger === 'scheduled' ? [1, 2, 3, 4, 5] : []);
      setStartTime('15:00');
      setEndTime('18:00');
      setRequiresManager(false);
      setCouponCode('');
      setMinDollars('');
      setExpiresOn('');
      setActive(true);
    }
  }, [open, editing, initialTrigger]);

  const filteredMenu = useMemo(() => {
    const q = itemSearch.trim().toLowerCase();
    return menuItems.filter(
      (m) => !m.archived && (!q || m.name.toLowerCase().includes(q))
    );
  }, [menuItems, itemSearch]);

  const toggleDay = (d: number) => {
    setDays((prev) =>
      prev.includes(d) ? prev.filter((x) => x !== d) : [...prev, d].sort()
    );
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const nextErrs: Record<string, string> = {};

    if (!name.trim()) {
      nextErrs.name = 'Enter a rule name.';
    }

    const numVal = Number(valueInput);
    if (kind === 'percent') {
      if (!Number.isFinite(numVal) || numVal < 1 || numVal > 100) {
        nextErrs.value = 'Enter a percent between 1 and 100.';
      }
    } else {
      if (!Number.isFinite(numVal) || numVal < 0.5 || numVal > 500) {
        nextErrs.value = 'Enter an amount between $0.50 and $500.00.';
      }
    }

    if (trigger === 'scheduled') {
      if (parseHHMM(endTime) <= parseHHMM(startTime)) {
        nextErrs.endTime = 'End time must be after start time.';
      }
      if (scope === 'category' && categoryIds.length === 0) {
        nextErrs.targets = 'Select at least one category.';
      }
      if (scope === 'item' && itemIds.length === 0) {
        nextErrs.targets = 'Select at least one item.';
      }
    }

    const normCode = couponCode.trim().toUpperCase();
    if (trigger === 'coupon') {
      if (!/^[A-Z0-9]{4,16}$/.test(normCode)) {
        nextErrs.couponCode = 'Use 4 to 16 letters or numbers.';
      } else {
        const dup = existingRules.find(
          (r) =>
            r.trigger === 'coupon' &&
            r.couponCode?.toUpperCase() === normCode &&
            r.id !== editing?.id
        );
        if (dup) {
          nextErrs.couponCode = 'That code is already in use.';
        }
      }
    }

    if (Object.keys(nextErrs).length > 0) {
      setErrors(nextErrs);
      const firstKey = Object.keys(nextErrs)[0];
      document.getElementById(`rule-field-${firstKey}`)?.focus();
      return;
    }

    const valueInt =
      kind === 'percent' ? Math.round(numVal) : Math.round(numVal * 100);
    const minCents = minDollars.trim()
      ? Math.max(0, Math.round(Number(minDollars) * 100))
      : 0;

    const rule: DiscountRule = {
      id: editing ? editing.id : `rule-${Date.now()}`,
      name: name.trim(),
      description: description.trim(),
      trigger,
      scope: trigger === 'scheduled' ? (scope === 'item' ? 'item' : 'category') : 'order',
      kind,
      value: valueInt,
      categoryIds: trigger === 'scheduled' && scope === 'category' ? categoryIds : [],
      itemIds: trigger === 'scheduled' && scope === 'item' ? itemIds : [],
      days: trigger === 'manual' ? [] : days,
      startTime: trigger === 'scheduled' ? startTime : null,
      endTime: trigger === 'scheduled' ? endTime : null,
      couponCode: trigger === 'coupon' ? normCode : null,
      minSubtotalCents: trigger === 'coupon' ? minCents : 0,
      expiresOn: trigger === 'coupon' && expiresOn ? expiresOn : null,
      requiresManager: trigger === 'manual' ? requiresManager : false,
      active,
      createdAt: editing ? editing.createdAt : new Date().toISOString(),
    };

    onSave(rule);
  };

  return (
    <Modal open={open} onClose={onClose} titleId="rule-dialog-title" maxWidthClass="max-w-[540px]">
      <div className="p-4 border-b border-[#DEDFD8] flex items-center justify-between">
        <h2 id="rule-dialog-title" className="font-serif font-semibold text-[20px] text-[#282824]">
          {editing ? 'Edit discount rule' : 'New discount rule'}
        </h2>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close rule dialog"
          className="w-11 h-11 -mr-2 rounded-lg flex items-center justify-center text-[#63635D] hover:bg-[#F7F6F3]"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      <form onSubmit={handleSubmit} className="p-5 overflow-y-auto space-y-4">
        {/* Type segmented */}
        <div>
          <span className="block text-[13px] font-semibold text-[#282824] mb-1">Type</span>
          <div className="grid grid-cols-3 gap-1.5">
            {(
              [
                { id: 'scheduled', label: 'Happy hour' },
                { id: 'manual', label: 'Staff discount' },
                { id: 'coupon', label: 'Coupon' },
              ] as const
            ).map((t) => (
              <button
                key={t.id}
                type="button"
                aria-pressed={trigger === t.id}
                onClick={() => {
                  setTrigger(t.id);
                  if (t.id === 'scheduled' && scope === 'order') setScope('category');
                }}
                className={`h-11 rounded-[6px] border text-[13px] font-semibold ${
                  trigger === t.id
                    ? 'bg-[#282824] border-[#282824] text-white'
                    : 'bg-white border-[#DEDFD8] text-[#282824] hover:bg-[#F7F6F3]'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>
        </div>

        {/* Name & Description */}
        <div>
          <label htmlFor="rule-field-name" className="block text-[13px] font-semibold text-[#282824] mb-1">
            Name
          </label>
          <input
            id="rule-field-name"
            type="text"
            maxLength={40}
            value={name}
            onChange={(e) => {
              setName(e.target.value);
              setErrors((er) => ({ ...er, name: '' }));
            }}
            aria-describedby={errors.name ? 'err-rule-name' : undefined}
            className="w-full h-11 px-3 rounded-[6px] border border-[#DEDFD8] text-[14px]"
          />
          {errors.name && (
            <p id="err-rule-name" className="mt-1 text-[12px] text-[#AD3030]">
              {errors.name}
            </p>
          )}
        </div>

        <div>
          <label htmlFor="rule-desc" className="block text-[13px] font-semibold text-[#282824] mb-1">
            Description (optional)
          </label>
          <input
            id="rule-desc"
            type="text"
            maxLength={120}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            className="w-full h-11 px-3 rounded-[6px] border border-[#DEDFD8] text-[14px]"
          />
        </div>

        {/* Amount */}
        <div className="grid grid-cols-2 gap-3">
          <div>
            <span className="block text-[13px] font-semibold text-[#282824] mb-1">Discount kind</span>
            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                aria-pressed={kind === 'percent'}
                onClick={() => setKind('percent')}
                className={`h-11 rounded-[6px] border text-[13px] font-semibold ${
                  kind === 'percent'
                    ? 'bg-[#282824] border-[#282824] text-white'
                    : 'bg-white border-[#DEDFD8] text-[#282824]'
                }`}
              >
                Percent
              </button>
              <button
                type="button"
                aria-pressed={kind === 'amount'}
                onClick={() => setKind('amount')}
                className={`h-11 rounded-[6px] border text-[13px] font-semibold ${
                  kind === 'amount'
                    ? 'bg-[#282824] border-[#282824] text-white'
                    : 'bg-white border-[#DEDFD8] text-[#282824]'
                }`}
              >
                Fixed $
              </button>
            </div>
          </div>

          <div>
            <label htmlFor="rule-field-value" className="block text-[13px] font-semibold text-[#282824] mb-1">
              {kind === 'percent' ? 'Percent (1–100)' : 'Dollars ($0.50–$500)'}
            </label>
            <input
              id="rule-field-value"
              type="number"
              step={kind === 'percent' ? '1' : '0.50'}
              value={valueInput}
              onChange={(e) => {
                setValueInput(e.target.value);
                setErrors((er) => ({ ...er, value: '' }));
              }}
              aria-describedby={errors.value ? 'err-rule-value' : undefined}
              className="w-full h-11 px-3 rounded-[6px] border border-[#DEDFD8] text-[14px] tabular-nums"
            />
            {errors.value && (
              <p id="err-rule-value" className="mt-1 text-[12px] text-[#AD3030]">
                {errors.value}
              </p>
            )}
          </div>
        </div>

        {/* Scheduled fields */}
        {trigger === 'scheduled' && (
          <>
            <div>
              <span className="block text-[13px] font-semibold text-[#282824] mb-1">Applies to</span>
              <div className="grid grid-cols-2 gap-1.5 mb-2">
                <button
                  type="button"
                  aria-pressed={scope === 'category'}
                  onClick={() => setScope('category')}
                  className={`h-11 rounded-[6px] border text-[13px] font-semibold ${
                    scope === 'category'
                      ? 'bg-[#282824] border-[#282824] text-white'
                      : 'bg-white border-[#DEDFD8] text-[#282824]'
                  }`}
                >
                  Categories
                </button>
                <button
                  type="button"
                  aria-pressed={scope === 'item'}
                  onClick={() => setScope('item')}
                  className={`h-11 rounded-[6px] border text-[13px] font-semibold ${
                    scope === 'item'
                      ? 'bg-[#282824] border-[#282824] text-white'
                      : 'bg-white border-[#DEDFD8] text-[#282824]'
                  }`}
                >
                  Items
                </button>
              </div>

              {scope === 'category' ? (
                <div className="border border-[#DEDFD8] rounded-lg divide-y divide-[#DEDFD8]">
                  {categories.map((c) => {
                    const checked = categoryIds.includes(c.id);
                    return (
                      <label
                        key={c.id}
                        className="min-h-[44px] px-3 flex items-center gap-2.5 text-[14px] cursor-pointer hover:bg-[#F7F6F3]"
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() =>
                            setCategoryIds((prev) =>
                              checked ? prev.filter((x) => x !== c.id) : [...prev, c.id]
                            )
                          }
                          className="w-4 h-4 accent-[#3D580B]"
                        />
                        <span>{c.name}</span>
                      </label>
                    );
                  })}
                </div>
              ) : (
                <div className="border border-[#DEDFD8] rounded-lg overflow-hidden">
                  <div className="p-2 border-b border-[#DEDFD8] relative">
                    <Search className="w-4 h-4 text-[#63635D] absolute left-4 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={itemSearch}
                      onChange={(e) => setItemSearch(e.target.value)}
                      placeholder="Filter items..."
                      className="w-full h-10 pl-8 pr-3 rounded-[6px] border border-[#DEDFD8] text-[13px]"
                    />
                  </div>
                  <div className="max-h-44 overflow-y-auto divide-y divide-[#DEDFD8]">
                    {filteredMenu.map((m) => {
                      const checked = itemIds.includes(m.id);
                      return (
                        <label
                          key={m.id}
                          className="min-h-[44px] px-3 flex items-center gap-2.5 text-[13px] cursor-pointer hover:bg-[#F7F6F3]"
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() =>
                              setItemIds((prev) =>
                                checked ? prev.filter((x) => x !== m.id) : [...prev, m.id]
                              )
                            }
                            className="w-4 h-4 accent-[#3D580B]"
                          />
                          <span>{m.name}</span>
                        </label>
                      );
                    })}
                  </div>
                </div>
              )}
              {errors.targets && (
                <p className="mt-1 text-[12px] text-[#AD3030]">{errors.targets}</p>
              )}
            </div>

            <div>
              <div className="flex items-center justify-between mb-1">
                <span className="text-[13px] font-semibold text-[#282824]">Days</span>
                <div className="flex gap-1.5 text-[12px]">
                  <button
                    type="button"
                    onClick={() => setDays([0, 1, 2, 3, 4, 5, 6])}
                    className="px-2 py-1 rounded hover:bg-[#F7F6F3] text-[#3D580B] font-semibold"
                  >
                    Every day
                  </button>
                  <button
                    type="button"
                    onClick={() => setDays([1, 2, 3, 4, 5])}
                    className="px-2 py-1 rounded hover:bg-[#F7F6F3] text-[#3D580B] font-semibold"
                  >
                    Weekdays
                  </button>
                  <button
                    type="button"
                    onClick={() => setDays([0, 6])}
                    className="px-2 py-1 rounded hover:bg-[#F7F6F3] text-[#3D580B] font-semibold"
                  >
                    Weekends
                  </button>
                </div>
              </div>
              <div className="grid grid-cols-7 gap-1">
                {DAY_LABELS.map((lbl, dIdx) => {
                  const activeDay = days.includes(dIdx);
                  return (
                    <button
                      key={lbl}
                      type="button"
                      aria-pressed={activeDay}
                      onClick={() => toggleDay(dIdx)}
                      className={`h-11 rounded-[6px] border text-[12px] font-semibold ${
                        activeDay
                          ? 'bg-[#EDF3E4] border-[#3D580B] text-[#3D580B]'
                          : 'bg-white border-[#DEDFD8] text-[#63635D]'
                      }`}
                    >
                      {lbl}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="rule-start" className="block text-[13px] font-semibold text-[#282824] mb-1">
                  Start time
                </label>
                <select
                  id="rule-start"
                  value={startTime}
                  onChange={(e) => setStartTime(e.target.value)}
                  className="w-full h-11 px-3 rounded-[6px] border border-[#DEDFD8] bg-white text-[14px]"
                >
                  {TIME_OPTIONS.map((t) => (
                    <option key={t} value={t}>
                      {formatHHMM(t)}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="rule-field-endTime" className="block text-[13px] font-semibold text-[#282824] mb-1">
                  End time
                </label>
                <select
                  id="rule-field-endTime"
                  value={endTime}
                  onChange={(e) => {
                    setEndTime(e.target.value);
                    setErrors((er) => ({ ...er, endTime: '' }));
                  }}
                  aria-describedby={errors.endTime ? 'err-rule-end' : undefined}
                  className="w-full h-11 px-3 rounded-[6px] border border-[#DEDFD8] bg-white text-[14px]"
                >
                  {TIME_OPTIONS.map((t) => (
                    <option key={t} value={t}>
                      {formatHHMM(t)}
                    </option>
                  ))}
                </select>
                {errors.endTime && (
                  <p id="err-rule-end" className="mt-1 text-[12px] text-[#AD3030]">
                    {errors.endTime}
                  </p>
                )}
              </div>
            </div>
          </>
        )}

        {/* Staff discount */}
        {trigger === 'manual' && (
          <div className="flex items-center justify-between py-2">
            <span className="text-[14px] font-medium text-[#282824]">Needs manager PIN</span>
            <button
              type="button"
              role="switch"
              aria-checked={requiresManager}
              onClick={() => setRequiresManager((v) => !v)}
              className={`w-12 h-7 rounded-full transition-colors p-0.5 ${
                requiresManager ? 'bg-[#3D580B]' : 'bg-[#DEDFD8]'
              }`}
            >
              <span
                className={`block w-6 h-6 rounded-full bg-white transition-transform ${
                  requiresManager ? 'translate-x-5' : 'translate-x-0'
                }`}
              />
            </button>
          </div>
        )}

        {/* Coupon fields */}
        {trigger === 'coupon' && (
          <>
            <div>
              <label htmlFor="rule-field-couponCode" className="block text-[13px] font-semibold text-[#282824] mb-1">
                Code
              </label>
              <input
                id="rule-field-couponCode"
                type="text"
                maxLength={16}
                value={couponCode}
                onChange={(e) => {
                  setCouponCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''));
                  setErrors((er) => ({ ...er, couponCode: '' }));
                }}
                placeholder="e.g. SUMMER15"
                aria-describedby={errors.couponCode ? 'err-rule-code' : undefined}
                className="w-full h-11 px-3 rounded-[6px] border border-[#DEDFD8] font-semibold tracking-[0.06em] uppercase text-[14px]"
              />
              {errors.couponCode && (
                <p id="err-rule-code" className="mt-1 text-[12px] text-[#AD3030]">
                  {errors.couponCode}
                </p>
              )}
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="rule-min" className="block text-[13px] font-semibold text-[#282824] mb-1">
                  Minimum check ($, optional)
                </label>
                <input
                  id="rule-min"
                  type="number"
                  min={0}
                  step="1"
                  value={minDollars}
                  onChange={(e) => setMinDollars(e.target.value)}
                  placeholder="0"
                  className="w-full h-11 px-3 rounded-[6px] border border-[#DEDFD8] text-[14px] tabular-nums"
                />
              </div>
              <div>
                <label htmlFor="rule-exp" className="block text-[13px] font-semibold text-[#282824] mb-1">
                  Expires on (optional)
                </label>
                <input
                  id="rule-exp"
                  type="date"
                  value={expiresOn}
                  onChange={(e) => setExpiresOn(e.target.value)}
                  className="w-full h-11 px-3 rounded-[6px] border border-[#DEDFD8] text-[14px]"
                />
              </div>
            </div>

            <div>
              <span className="block text-[13px] font-semibold text-[#282824] mb-1">
                Valid days (leave empty for every day)
              </span>
              <div className="grid grid-cols-7 gap-1">
                {DAY_LABELS.map((lbl, dIdx) => {
                  const activeDay = days.includes(dIdx);
                  return (
                    <button
                      key={lbl}
                      type="button"
                      aria-pressed={activeDay}
                      onClick={() => toggleDay(dIdx)}
                      className={`h-11 rounded-[6px] border text-[12px] font-semibold ${
                        activeDay
                          ? 'bg-[#EDF3E4] border-[#3D580B] text-[#3D580B]'
                          : 'bg-white border-[#DEDFD8] text-[#63635D]'
                      }`}
                    >
                      {lbl}
                    </button>
                  );
                })}
              </div>
            </div>
          </>
        )}

        {/* Active switch */}
        <div className="flex items-center justify-between pt-1">
          <span className="text-[14px] font-medium text-[#282824]">Active</span>
          <button
            type="button"
            role="switch"
            aria-checked={active}
            onClick={() => setActive((v) => !v)}
            className={`w-12 h-7 rounded-full transition-colors p-0.5 ${
              active ? 'bg-[#3D580B]' : 'bg-[#DEDFD8]'
            }`}
          >
            <span
              className={`block w-6 h-6 rounded-full bg-white transition-transform ${
                active ? 'translate-x-5' : 'translate-x-0'
              }`}
            />
          </button>
        </div>

        <div className="pt-2 flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="h-11 px-4 rounded-lg border border-[#DEDFD8] bg-white text-[14px] font-semibold"
          >
            Cancel
          </button>
          <button
            type="submit"
            className="h-11 px-5 rounded-lg bg-[#3D580B] text-white text-[14px] font-semibold hover:bg-[#314609]"
          >
            Save rule
          </button>
        </div>
      </form>
    </Modal>
  );
}
