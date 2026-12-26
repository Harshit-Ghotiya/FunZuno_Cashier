import { useEffect, useState } from 'react';
import { Minus, Plus, X } from 'lucide-react';
import { RestaurantTable } from '../../types';
import { Modal } from '../Modal';

interface SeatPartyDialogProps {
  open: boolean;
  guestName: string;
  initialPartySize: number;
  allowPartyEdit?: boolean;
  preferredTableId?: string | null;
  tables: RestaurantTable[];
  onConfirm: (tableNumber: number, partySize: number) => void;
  onClose: () => void;
}

export function SeatPartyDialog({
  open,
  guestName,
  initialPartySize,
  allowPartyEdit = false,
  preferredTableId = null,
  tables,
  onConfirm,
  onClose,
}: SeatPartyDialogProps) {
  const [partySize, setPartySize] = useState(initialPartySize);
  const [selectedTableNum, setSelectedTableNum] = useState<number | null>(null);
  const [occupiedNote, setOccupiedNote] = useState('');

  useEffect(() => {
    if (!open) return;
    setPartySize(initialPartySize);
    setOccupiedNote('');

    const pref = preferredTableId
      ? tables.find((t) => t.id === preferredTableId)
      : null;

    if (pref && pref.status === 'available' && pref.capacity >= initialPartySize) {
      setSelectedTableNum(pref.number);
    } else {
      if (pref && pref.status !== 'available') {
        setOccupiedNote(`T${pref.number} is occupied. Pick another table.`);
      }
      const firstAvail = tables.find(
        (t) => t.status === 'available' && t.capacity >= initialPartySize
      );
      setSelectedTableNum(firstAvail ? firstAvail.number : null);
    }
  }, [open, initialPartySize, preferredTableId, tables]);

  return (
    <Modal open={open} onClose={onClose} titleId="seat-party-title" maxWidthClass="max-w-[540px]">
      <div className="p-4 border-b border-[#DEDFD8] flex items-center justify-between">
        <h2 id="seat-party-title" className="font-serif font-semibold text-[20px] text-[#282824]">
          Seat {guestName || 'walk-in'}, party of {partySize}
        </h2>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close seat party dialog"
          className="w-11 h-11 -mr-2 rounded-lg flex items-center justify-center text-[#63635D] hover:bg-[#F7F6F3] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3D580B]"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      <div className="p-5 overflow-y-auto space-y-4">
        {allowPartyEdit && (
          <div className="flex items-center justify-between">
            <span className="text-[13px] font-semibold text-[#282824]">Party size</span>
            <div className="inline-flex items-center border border-[#DEDFD8] rounded-[6px]">
              <button
                type="button"
                aria-label="Decrease party size"
                disabled={partySize <= 1}
                onClick={() => setPartySize((p) => Math.max(1, p - 1))}
                className="w-11 h-11 flex items-center justify-center text-[#282824] hover:bg-[#F7F6F3] disabled:opacity-40"
              >
                <Minus className="w-4 h-4" />
              </button>
              <span className="w-10 text-center font-semibold text-[15px] tabular-nums">{partySize}</span>
              <button
                type="button"
                aria-label="Increase party size"
                disabled={partySize >= 12}
                onClick={() => setPartySize((p) => Math.min(12, p + 1))}
                className="w-11 h-11 flex items-center justify-center text-[#282824] hover:bg-[#F7F6F3] disabled:opacity-40"
              >
                <Plus className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}

        {occupiedNote && (
          <div className="px-3 py-2 rounded-lg bg-[#FFF2D1] border border-[#825400]/30 text-[13px] font-medium text-[#825400]">
            {occupiedNote}
          </div>
        )}

        <div
          className="grid gap-2.5"
          style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(120px, 1fr))' }}
        >
          {tables.map((t) => {
            const tooSmall = t.capacity < partySize;
            const notAvail = t.status !== 'available';
            const disabled = tooSmall || notAvail;
            const selected = selectedTableNum === t.number && !disabled;

            let reason = 'Available';
            if (t.status === 'seated') reason = 'Seated';
            else if (t.status === 'needs_cleaning') reason = 'Needs cleaning';
            else if (tooSmall) reason = 'Too small';

            return (
              <button
                key={t.id}
                type="button"
                disabled={disabled}
                aria-pressed={selected}
                onClick={() => setSelectedTableNum(t.number)}
                className={`h-[72px] px-3 py-2 rounded-[10px] border text-left flex flex-col justify-between transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3D580B] ${
                  disabled
                    ? 'bg-[#F7F6F3] border-[#DEDFD8] opacity-55 cursor-not-allowed'
                    : selected
                    ? 'bg-[#EDF3E4] border-[#3D580B] ring-1 ring-[#3D580B]'
                    : 'bg-white border-[#DEDFD8] hover:border-[#3D580B]'
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="font-sans font-bold text-[15px] text-[#282824]">
                    T{t.number}
                  </span>
                  <span
                    className={`text-[11px] font-semibold ${
                      disabled ? 'text-[#63635D]' : 'text-[#256044]'
                    }`}
                  >
                    {reason}
                  </span>
                </div>
                <span className="text-[11px] text-[#63635D]">
                  {t.capacity}-top · {t.area}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      <div className="p-4 border-t border-[#DEDFD8] flex items-center justify-end gap-2">
        <button
          type="button"
          onClick={onClose}
          className="h-12 px-4 rounded-lg border border-[#DEDFD8] bg-white text-[14px] font-semibold text-[#282824] hover:bg-[#F7F6F3]"
        >
          Cancel
        </button>
        <button
          type="button"
          disabled={selectedTableNum === null}
          onClick={() => selectedTableNum !== null && onConfirm(selectedTableNum, partySize)}
          className="h-12 px-5 rounded-lg bg-[#3D580B] text-white text-[14px] font-semibold hover:bg-[#314609] disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3D580B] focus-visible:ring-offset-2"
        >
          Seat and open check
        </button>
      </div>
    </Modal>
  );
}
