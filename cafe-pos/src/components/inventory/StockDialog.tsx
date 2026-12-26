import React, { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import { MenuItem, StockChange } from '../../types';
import { DishImage } from '../DishImage';
import { Modal } from '../Modal';

export type StockDialogMode = 'restock' | 'count' | 'waste' | 'bulk_count';

interface StockDialogProps {
  open: boolean;
  mode: StockDialogMode;
  item: MenuItem | null;
  trackedItems: MenuItem[];
  onApply: (changes: StockChange[], toastMsg: string) => void;
  onClose: () => void;
}

export function StockDialog({
  open,
  mode,
  item,
  trackedItems,
  onApply,
  onClose,
}: StockDialogProps) {
  const [amount, setAmount] = useState(1);
  const [note, setNote] = useState('');
  const [reason, setReason] = useState('Physical count');
  const [bulkCounts, setBulkCounts] = useState<Record<string, number>>({});
  const [error, setError] = useState('');

  useEffect(() => {
    if (!open) return;
    setError('');
    setNote('');
    if (mode === 'restock' && item) {
      setAmount(Math.max(1, item.parLevel - item.stockOnHand));
    } else if (mode === 'count' && item) {
      setAmount(item.stockOnHand);
      setReason('Physical count');
    } else if (mode === 'waste' && item) {
      setAmount(Math.min(1, item.stockOnHand));
      setReason('Dropped');
    } else if (mode === 'bulk_count') {
      const map: Record<string, number> = {};
      for (const it of trackedItems) {
        map[it.id] = it.stockOnHand;
      }
      setBulkCounts(map);
    }
  }, [open, mode, item, trackedItems]);

  const title =
    mode === 'restock'
      ? 'Restock item'
      : mode === 'count'
      ? 'Set stock count'
      : mode === 'waste'
      ? 'Log waste'
      : 'Count stock';

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    if (mode === 'bulk_count') {
      const changes: StockChange[] = [];
      for (const it of trackedItems) {
        const nextVal = Math.max(0, Math.round(bulkCounts[it.id] ?? it.stockOnHand));
        if (nextVal !== it.stockOnHand) {
          changes.push({
            menuItemId: it.id,
            setTo: nextVal,
            reason: 'count',
            note: 'Bulk stock count',
          });
        }
      }
      onApply(
        changes,
        changes.length > 0
          ? `Updated counts for ${changes.length} ${changes.length === 1 ? 'item' : 'items'}.`
          : 'No counts changed.'
      );
      return;
    }

    if (!item) return;

    if (mode === 'restock') {
      if (amount < 1) {
        setError('Enter at least 1 portion.');
        return;
      }
      const nextOnHand = item.stockOnHand + amount;
      onApply(
        [
          {
            menuItemId: item.id,
            change: amount,
            reason: 'restock',
            note: note.trim() || 'Restocked',
          },
        ],
        `Added ${amount} ${item.name}. On hand: ${nextOnHand}.`
      );
      return;
    }

    if (mode === 'count') {
      if (amount < 0) {
        setError('Count cannot be negative.');
        return;
      }
      onApply(
        [
          {
            menuItemId: item.id,
            setTo: amount,
            reason: 'count',
            note: note.trim() ? `${reason}: ${note.trim()}` : reason,
          },
        ],
        `Updated ${item.name} count to ${amount}.`
      );
      return;
    }

    if (mode === 'waste') {
      if (amount < 1 || amount > item.stockOnHand) {
        setError(`Enter between 1 and ${item.stockOnHand} portions.`);
        return;
      }
      onApply(
        [
          {
            menuItemId: item.id,
            change: -amount,
            reason: 'waste',
            note: note.trim() ? `${reason}: ${note.trim()}` : reason,
          },
        ],
        `Logged ${amount} wasted ${item.name}.`
      );
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      titleId="stock-dialog-title"
      maxWidthClass={mode === 'bulk_count' ? 'max-w-[560px]' : 'max-w-[440px]'}
    >
      <div className="p-4 border-b border-[#DEDFD8] flex items-center justify-between">
        <h2 id="stock-dialog-title" className="font-serif font-semibold text-[20px] text-[#282824]">
          {title}
        </h2>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close stock dialog"
          className="w-11 h-11 -mr-2 rounded-lg flex items-center justify-center text-[#63635D] hover:bg-[#F7F6F3]"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      <form onSubmit={handleSubmit} className="p-5 overflow-y-auto space-y-4">
        {mode !== 'bulk_count' && item && (
          <div className="flex items-center gap-3 p-3 rounded-lg bg-[#F7F6F3] border border-[#DEDFD8]">
            <DishImage
              item={item}
              variant="thumb"
              sizes="60px"
              rounded="rounded-[4px]"
              className="w-[60px] h-[40px] shrink-0"
            />
            <div className="min-w-0">
              <div className="font-serif font-semibold text-[15px] text-[#282824] truncate">
                {item.name}
              </div>
              <div className="text-[12px] text-[#63635D] tabular-nums">
                Current on hand: {item.stockOnHand} · Par: {item.parLevel}
              </div>
            </div>
          </div>
        )}

        {mode === 'restock' && item && (
          <>
            <div>
              <label htmlFor="stock-amount" className="block text-[13px] font-semibold text-[#282824] mb-1">
                Add portions
              </label>
              <div className="flex items-center gap-2">
                <input
                  id="stock-amount"
                  type="number"
                  min={1}
                  value={amount}
                  onChange={(e) => setAmount(Math.max(0, Number(e.target.value)))}
                  className="w-28 h-11 px-3 rounded-[6px] border border-[#DEDFD8] font-semibold text-[15px] tabular-nums"
                />
                {[1, 5, 10].map((inc) => (
                  <button
                    key={inc}
                    type="button"
                    onClick={() => setAmount((a) => a + inc)}
                    className="h-11 px-3 rounded-lg border border-[#DEDFD8] bg-white text-[13px] font-semibold text-[#282824] hover:bg-[#F7F6F3]"
                  >
                    +{inc}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label htmlFor="stock-note" className="block text-[13px] font-semibold text-[#282824] mb-1">
                Note (optional)
              </label>
              <input
                id="stock-note"
                type="text"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="e.g. Delivery from Harlow Farms"
                className="w-full h-11 px-3 rounded-[6px] border border-[#DEDFD8] text-[14px]"
              />
            </div>

            <div className="text-[13px] font-semibold text-[#256044] tabular-nums">
              On hand after: {item.stockOnHand + Math.max(0, amount)}
            </div>
          </>
        )}

        {mode === 'count' && item && (
          <>
            <div>
              <label htmlFor="stock-count" className="block text-[13px] font-semibold text-[#282824] mb-1">
                Counted on hand
              </label>
              <input
                id="stock-count"
                type="number"
                min={0}
                value={amount}
                onChange={(e) => setAmount(Math.max(0, Number(e.target.value)))}
                className="w-full h-11 px-3 rounded-[6px] border border-[#DEDFD8] font-semibold text-[15px] tabular-nums"
              />
            </div>

            <div>
              <label htmlFor="count-reason" className="block text-[13px] font-semibold text-[#282824] mb-1">
                Reason
              </label>
              <select
                id="count-reason"
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                className="w-full h-11 px-3 rounded-[6px] border border-[#DEDFD8] bg-white text-[14px]"
              >
                <option value="Physical count">Physical count</option>
                <option value="Correction">Correction</option>
              </select>
            </div>

            <div className="text-[13px] font-semibold text-[#282824] tabular-nums">
              Change: {amount - item.stockOnHand >= 0 ? `+${amount - item.stockOnHand}` : `−${Math.abs(amount - item.stockOnHand)}`}
            </div>
          </>
        )}

        {mode === 'waste' && item && (
          <>
            <div>
              <label htmlFor="waste-amount" className="block text-[13px] font-semibold text-[#282824] mb-1">
                Portions wasted
              </label>
              <input
                id="waste-amount"
                type="number"
                min={1}
                max={Math.max(1, item.stockOnHand)}
                value={amount}
                onChange={(e) => setAmount(Math.max(0, Number(e.target.value)))}
                className="w-full h-11 px-3 rounded-[6px] border border-[#DEDFD8] font-semibold text-[15px] tabular-nums"
              />
            </div>

            <div>
              <label htmlFor="waste-reason" className="block text-[13px] font-semibold text-[#282824] mb-1">
                Reason
              </label>
              <select
                id="waste-reason"
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                className="w-full h-11 px-3 rounded-[6px] border border-[#DEDFD8] bg-white text-[14px]"
              >
                <option value="Dropped">Dropped</option>
                <option value="Spoiled">Spoiled</option>
                <option value="Overcooked">Overcooked</option>
                <option value="Staff meal">Staff meal</option>
              </select>
            </div>
          </>
        )}

        {mode === 'bulk_count' && (
          <div className="border border-[#DEDFD8] rounded-lg overflow-hidden">
            <table className="w-full text-left border-collapse">
              <thead className="bg-[#F7F6F3] border-b border-[#DEDFD8] text-[12px] font-semibold text-[#63635D]">
                <tr>
                  <th className="py-2.5 px-3">Item</th>
                  <th className="py-2.5 px-3 text-right">Current</th>
                  <th className="py-2.5 px-3 text-right">Counted</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#DEDFD8] text-[13px]">
                {trackedItems.map((it) => (
                  <tr key={it.id}>
                    <td className="py-2 px-3 font-medium text-[#282824]">{it.name}</td>
                    <td className="py-2 px-3 text-right text-[#63635D] tabular-nums">{it.stockOnHand}</td>
                    <td className="py-2 px-3 text-right">
                      <input
                        type="number"
                        min={0}
                        aria-label={`Counted on hand for ${it.name}`}
                        value={bulkCounts[it.id] ?? it.stockOnHand}
                        onChange={(e) =>
                          setBulkCounts((prev) => ({
                            ...prev,
                            [it.id]: Math.max(0, Number(e.target.value)),
                          }))
                        }
                        className="w-20 h-11 px-2 rounded-[6px] border border-[#DEDFD8] text-right font-semibold tabular-nums"
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {error && <p className="text-[12px] text-[#AD3030]">{error}</p>}

        <div className="pt-2 flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="h-11 px-4 rounded-lg border border-[#DEDFD8] bg-white text-[14px] font-semibold text-[#282824] hover:bg-[#F7F6F3]"
          >
            Cancel
          </button>
          <button
            type="submit"
            className={`h-11 px-5 rounded-lg text-white text-[14px] font-semibold ${
              mode === 'waste'
                ? 'bg-[#AD3030] hover:bg-[#8f2626]'
                : 'bg-[#3D580B] hover:bg-[#314609]'
            }`}
          >
            {mode === 'restock'
              ? 'Add stock'
              : mode === 'count'
              ? 'Save count'
              : mode === 'waste'
              ? 'Log waste'
              : 'Save counts'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
