import React, { useMemo, useState } from 'react';
import { BellRing, Minus, Plus, Users, X } from 'lucide-react';
import { RestaurantTable, WaitlistEntry } from '../../types';
import { formatClock } from '../../lib/time';

interface WaitlistPanelProps {
  isToday: boolean;
  waitlist: WaitlistEntry[];
  tables: RestaurantTable[];
  now: Date;
  onGoToToday: () => void;
  onAdd: (entry: WaitlistEntry) => void;
  onNotify: (entry: WaitlistEntry) => void;
  onSeat: (entry: WaitlistEntry) => void;
  onRemove: (entry: WaitlistEntry) => void;
}

function suggestedQuoteMinutes(
  partySize: number,
  activeEntries: WaitlistEntry[],
  tables: RestaurantTable[]
): number {
  const base =
    partySize <= 2 ? 15 : partySize <= 4 ? 20 : partySize <= 6 ? 30 : 40;
  const similarWaiting = activeEntries.filter(
    (w) => Math.abs(w.partySize - partySize) <= 1
  ).length;
  const availFitting = tables.filter(
    (t) => t.status === 'available' && t.capacity >= partySize
  ).length;
  const raw = base + 5 * similarWaiting - 5 * availFitting;
  const clamped = Math.max(5, Math.min(90, raw));
  return Math.round(clamped / 5) * 5;
}

export function WaitlistPanel({
  isToday,
  waitlist,
  tables,
  now,
  onGoToToday,
  onAdd,
  onNotify,
  onSeat,
  onRemove,
}: WaitlistPanelProps) {
  const activeEntries = useMemo(
    () =>
      waitlist
        .filter((w) => w.status === 'waiting' || w.status === 'notified')
        .sort((a, b) => a.addedAt.localeCompare(b.addedAt)),
    [waitlist]
  );

  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [partySize, setPartySize] = useState(2);
  const suggested = useMemo(
    () => suggestedQuoteMinutes(partySize, activeEntries, tables),
    [partySize, activeEntries, tables]
  );
  const [quote, setQuote] = useState<number>(suggested);
  const [quoteEdited, setQuoteEdited] = useState(false);
  const [nameError, setNameError] = useState('');

  const displayQuote = quoteEdited ? quote : suggested;

  const handleAdd = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      setNameError("Enter the guest's name.");
      return;
    }
    setNameError('');
    onAdd({
      id: `wl-${Date.now()}`,
      guestName: name.trim(),
      phone: phone.trim(),
      partySize,
      addedAt: new Date().toISOString(),
      quotedMinutes: displayQuote,
      status: 'waiting',
      notifiedAt: null,
      seatedAt: null,
      tableId: null,
      notes: '',
    });
    setName('');
    setPhone('');
    setPartySize(2);
    setQuoteEdited(false);
  };

  if (!isToday) {
    return (
      <div className="bg-[#FFFFFF] border border-[#DEDFD8] rounded-[10px] p-5 flex flex-col items-start justify-center gap-3">
        <h2 className="font-sans font-semibold text-[17px] text-[#282824]">Waitlist</h2>
        <p className="text-[13px] text-[#63635D]">The waitlist is for today only.</p>
        <button
          type="button"
          onClick={onGoToToday}
          className="h-11 px-4 rounded-lg border border-[#DEDFD8] bg-white text-[13px] font-semibold text-[#282824] hover:bg-[#F7F6F3]"
        >
          Go to today
        </button>
      </div>
    );
  }

  return (
    <div className="bg-[#FFFFFF] border border-[#DEDFD8] rounded-[10px] flex flex-col overflow-hidden">
      <div className="p-4 border-b border-[#DEDFD8] flex items-center justify-between">
        <h2 className="font-sans font-semibold text-[17px] text-[#282824]">Waitlist</h2>
        <span className="px-2 py-0.5 rounded-full bg-[#F7F6F3] border border-[#DEDFD8] text-[12px] font-semibold text-[#282824] tabular-nums">
          {activeEntries.length}
        </span>
      </div>

      {/* Add form */}
      <form onSubmit={handleAdd} className="p-4 border-b border-[#DEDFD8] bg-[#F7F6F3]/60 space-y-3">
        <div>
          <label htmlFor="wl-name" className="block text-[12px] font-semibold text-[#282824] mb-1">
            Guest name
          </label>
          <input
            id="wl-name"
            type="text"
            value={name}
            onChange={(e) => {
              setName(e.target.value);
              if (nameError) setNameError('');
            }}
            placeholder="Walk-in name"
            className="w-full h-11 px-3 rounded-[6px] border border-[#DEDFD8] bg-white text-[14px] text-[#282824] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3D580B]"
          />
          {nameError && <p className="mt-1 text-[12px] text-[#AD3030]">{nameError}</p>}
        </div>

        <div className="grid grid-cols-2 gap-2.5">
          <div>
            <span className="block text-[12px] font-semibold text-[#282824] mb-1">Party</span>
            <div className="flex items-center border border-[#DEDFD8] rounded-[6px] bg-white">
              <button
                type="button"
                aria-label="Decrease waitlist party"
                disabled={partySize <= 1}
                onClick={() => setPartySize((p) => Math.max(1, p - 1))}
                className="w-11 h-11 flex items-center justify-center text-[#282824] hover:bg-[#F7F6F3] disabled:opacity-40"
              >
                <Minus className="w-3.5 h-3.5" />
              </button>
              <span className="flex-1 text-center font-semibold text-[14px] tabular-nums">{partySize}</span>
              <button
                type="button"
                aria-label="Increase waitlist party"
                disabled={partySize >= 12}
                onClick={() => setPartySize((p) => Math.min(12, p + 1))}
                className="w-11 h-11 flex items-center justify-center text-[#282824] hover:bg-[#F7F6F3] disabled:opacity-40"
              >
                <Plus className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          <div>
            <span className="block text-[12px] font-semibold text-[#282824] mb-1">Quote (min)</span>
            <div className="flex items-center border border-[#DEDFD8] rounded-[6px] bg-white">
              <button
                type="button"
                aria-label="Decrease quote"
                disabled={displayQuote <= 5}
                onClick={() => {
                  setQuoteEdited(true);
                  setQuote(Math.max(5, displayQuote - 5));
                }}
                className="w-11 h-11 flex items-center justify-center text-[#282824] hover:bg-[#F7F6F3] disabled:opacity-40"
              >
                <Minus className="w-3.5 h-3.5" />
              </button>
              <span className="flex-1 text-center font-semibold text-[14px] tabular-nums">{displayQuote}</span>
              <button
                type="button"
                aria-label="Increase quote"
                disabled={displayQuote >= 90}
                onClick={() => {
                  setQuoteEdited(true);
                  setQuote(Math.min(90, displayQuote + 5));
                }}
                className="w-11 h-11 flex items-center justify-center text-[#282824] hover:bg-[#F7F6F3] disabled:opacity-40"
              >
                <Plus className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </div>

        <div className="flex items-center justify-between text-[12px] text-[#63635D]">
          <span>Suggested: {suggested} min</span>
          <input
            type="tel"
            aria-label="Guest phone (optional)"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            placeholder="Phone (optional)"
            className="w-36 h-9 px-2.5 rounded-[6px] border border-[#DEDFD8] bg-white text-[13px]"
          />
        </div>

        <button
          type="submit"
          className="w-full h-11 rounded-lg bg-[#3D580B] text-white text-[14px] font-semibold hover:bg-[#314609] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3D580B] focus-visible:ring-offset-2"
        >
          Add to waitlist
        </button>
      </form>

      {/* Entries */}
      <div className="flex-1 overflow-y-auto divide-y divide-[#DEDFD8]">
        {activeEntries.length === 0 ? (
          <p className="p-6 text-center text-[13px] text-[#63635D]">
            No one is waiting. Add a walk-in above.
          </p>
        ) : (
          activeEntries.map((entry) => {
            const waitedMin = Math.max(
              0,
              Math.round((now.getTime() - new Date(entry.addedAt).getTime()) / 60000)
            );
            const ratio = entry.quotedMinutes > 0 ? waitedMin / entry.quotedMinutes : 1;
            const overMin = waitedMin - entry.quotedMinutes;
            const isOver = overMin > 0;
            const barColor = isOver
              ? 'bg-[#AD3030]'
              : ratio >= 0.8
              ? 'bg-[#825400]'
              : 'bg-[#3D580B]';

            return (
              <div key={entry.id} className="p-3.5 space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-semibold text-[15px] text-[#282824]">
                        {entry.guestName}
                      </span>
                      <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-[#F7F6F3] text-[12px] font-medium text-[#282824] tabular-nums">
                        <Users className="w-3 h-3 text-[#63635D]" />
                        {entry.partySize}
                      </span>
                    </div>
                    <div className="text-[12px] text-[#63635D] tabular-nums mt-0.5">
                      Waiting {waitedMin} min · quoted {entry.quotedMinutes} min
                    </div>
                  </div>
                  {entry.status === 'notified' && entry.notifiedAt && (
                    <span className="px-2 py-0.5 rounded-full bg-[#EDF3E4] text-[#3D580B] text-[11px] font-semibold shrink-0">
                      Notified {formatClock(entry.notifiedAt)}
                    </span>
                  )}
                </div>

                {/* Progress bar */}
                <div className="w-full h-1 rounded-full bg-[#DEDFD8] overflow-hidden">
                  <div
                    className={`h-full rounded-full ${barColor}`}
                    style={{ width: `${Math.min(100, Math.round(ratio * 100))}%` }}
                  />
                </div>

                {isOver && (
                  <div className="text-[12px] font-semibold text-[#AD3030] tabular-nums">
                    {overMin} min over quote
                  </div>
                )}

                {entry.notes && (
                  <div className="text-[12px] text-[#63635D] italic">{entry.notes}</div>
                )}

                <div className="flex items-center gap-2 pt-1">
                  <button
                    type="button"
                    disabled={entry.status === 'notified'}
                    onClick={() => onNotify(entry)}
                    className="flex-1 h-11 px-3 rounded-lg border border-[#DEDFD8] bg-white text-[13px] font-semibold text-[#282824] hover:bg-[#F7F6F3] disabled:opacity-50 flex items-center justify-center gap-1.5"
                  >
                    <BellRing className="w-3.5 h-3.5" />
                    <span>{entry.status === 'notified' ? 'Notified' : 'Notify'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onSeat(entry)}
                    className="flex-1 h-11 px-3 rounded-lg bg-[#3D580B] text-white text-[13px] font-semibold hover:bg-[#314609]"
                  >
                    Seat
                  </button>
                  <button
                    type="button"
                    aria-label={`Remove ${entry.guestName} from the waitlist`}
                    onClick={() => onRemove(entry)}
                    className="w-11 h-11 rounded-lg border border-[#DEDFD8] bg-white text-[#63635D] hover:text-[#AD3030] hover:bg-[#FDECEC] flex items-center justify-center"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
