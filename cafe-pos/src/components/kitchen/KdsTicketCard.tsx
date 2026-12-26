import { AlarmClock, AlertTriangle, Check, CheckCheck, Clock, StickyNote } from 'lucide-react';
import { RestaurantSettings } from '../../types';
import { KdsTicket, ticketState } from '../../lib/kds';
import { stationMeta } from '../../lib/stations';
import { formatClock, formatElapsed } from '../../lib/time';

interface KdsTicketCardProps {
  ticket: KdsTicket;
  now: Date;
  settings: Pick<RestaurantSettings, 'kdsWarnMinutes' | 'kdsLateMinutes'>;
  showStationChip?: boolean;
  interactive?: boolean;
  onToggleLine?: (orderId: string, lineId: string, currentlyBumped: boolean) => void;
  onBumpTicket?: (ticket: KdsTicket) => void;
}

const STATE_STYLES = {
  on_time: {
    bg: 'bg-[#EAF5EE]',
    stripe: 'bg-[#256044]',
    text: 'text-[#256044]',
    label: 'On time',
    icon: Clock,
  },
  watch: {
    bg: 'bg-[#FFF2D1]',
    stripe: 'bg-[#825400]',
    text: 'text-[#825400]',
    label: 'Watch',
    icon: AlarmClock,
  },
  late: {
    bg: 'bg-[#FDECEC]',
    stripe: 'bg-[#AD3030]',
    text: 'text-[#AD3030]',
    label: 'Late',
    icon: AlertTriangle,
  },
} as const;

export function KdsTicketCard({
  ticket,
  now,
  settings,
  showStationChip = false,
  interactive = true,
  onToggleLine,
  onBumpTicket,
}: KdsTicketCardProps) {
  const st = ticketState(ticket, now, settings);
  const style = STATE_STYLES[st];
  const StatusIcon = style.icon;
  const elapsedMs = Math.max(0, now.getTime() - new Date(ticket.sentAt).getTime());
  const elapsedStr = formatElapsed(elapsedMs);
  const sMeta = stationMeta(ticket.station);
  const StationIcon = sMeta.icon;

  const targetLabel =
    ticket.orderType === 'dine_in' && ticket.tableNumber !== null
      ? `T${ticket.tableNumber}`
      : 'Takeaway';

  return (
    <div
      role="group"
      aria-label={`Ticket ${ticket.orderNumber}, ${sMeta.label}, ${elapsedStr} elapsed, ${style.label}`}
      className="bg-[#FFFFFF] border border-[#DEDFD8] rounded-[10px] overflow-hidden flex flex-col"
    >
      {/* Header band 56px */}
      <div className={`relative min-h-[56px] px-3.5 py-2 pl-4 flex items-center justify-between gap-2 ${style.bg}`}>
        <span className={`absolute left-0 top-0 bottom-0 w-1.5 ${style.stripe}`} aria-hidden="true" />
        <div className="min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="font-sans font-bold text-[15px] text-[#282824] leading-tight">
              {ticket.orderNumber} · {targetLabel}
            </span>
            {showStationChip && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-white/90 border border-[#DEDFD8] text-[11px] font-semibold text-[#282824]">
                <StationIcon className="w-3 h-3 text-[#3D580B]" />
                {sMeta.label}
              </span>
            )}
          </div>
          <div className="text-[12px] text-[#63635D] mt-0.5">
            {ticket.guestCount} {ticket.guestCount === 1 ? 'guest' : 'guests'} · {ticket.operatorInitials} · Fired {formatClock(ticket.sentAt)}
          </div>
        </div>

        <div className="text-right shrink-0">
          <div className={`font-sans font-bold text-[22px] leading-none tabular-nums ${style.text}`}>
            {elapsedStr}
          </div>
          <div className={`mt-1 inline-flex items-center justify-end gap-1 text-[11px] font-semibold ${style.text}`}>
            <StatusIcon className="w-3 h-3" />
            <span>{style.label}</span>
          </div>
        </div>
      </div>

      {/* Prep Note */}
      {ticket.prepNote && (
        <div className="px-3.5 py-2 bg-[#FFF2D1] border-t border-[#DEDFD8] flex items-start gap-2 text-[13px] italic text-[#825400]">
          <StickyNote className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{ticket.prepNote}</span>
        </div>
      )}

      {/* Lines */}
      <div className="flex-1 flex flex-col">
        {ticket.lines.map((line) => {
          if (line.voided) {
            return (
              <div
                key={line.id}
                className="min-h-[48px] px-3.5 py-2.5 border-t border-[#DEDFD8] flex items-center justify-between gap-2 text-[#63635D]"
              >
                <div className="flex items-baseline gap-2 min-w-0">
                  <span className="w-8 font-bold text-[18px] tabular-nums shrink-0 line-through">
                    {line.quantity}
                  </span>
                  <span className="font-semibold text-[16px] line-through">
                    {line.nameSnapshot}
                  </span>
                </div>
                <span className="px-1.5 py-0.5 rounded bg-[#FDECEC] text-[#AD3030] text-[11px] font-semibold uppercase shrink-0">
                  VOID
                </span>
              </div>
            );
          }

          const isBumped = line.bumpedAt !== null;

          if (!interactive) {
            return (
              <div
                key={line.id}
                className="min-h-[48px] px-3.5 py-2.5 border-t border-[#DEDFD8] flex items-start justify-between gap-2"
              >
                <div className="flex items-start gap-1 min-w-0">
                  <span className={`w-9 font-bold text-[18px] tabular-nums shrink-0 ${isBumped ? 'text-[#63635D] line-through' : 'text-[#282824]'}`}>
                    {line.quantity}
                  </span>
                  <div className="min-w-0">
                    <div className={`font-semibold text-[16px] leading-snug ${isBumped ? 'text-[#63635D] line-through' : 'text-[#282824]'}`}>
                      {line.nameSnapshot}
                    </div>
                    {line.selectedModifiers.map((m, idx) => (
                      <div key={idx} className="text-[14px] text-[#63635D]">
                        + {m.optionName}
                      </div>
                    ))}
                    {line.lineNote && (
                      <div className="text-[14px] italic text-[#3D580B]">
                        "{line.lineNote}"
                      </div>
                    )}
                  </div>
                </div>
                {isBumped && <Check className="w-[18px] h-[18px] text-[#256044] shrink-0 mt-0.5" />}
              </div>
            );
          }

          return (
            <button
              key={line.id}
              type="button"
              aria-pressed={isBumped}
              onClick={() => onToggleLine?.(ticket.orderId, line.id, isBumped)}
              className="w-full min-h-[48px] px-3.5 py-2.5 border-t border-[#DEDFD8] flex items-start justify-between gap-2 text-left hover:bg-[#F7F6F3] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#3D580B]"
            >
              <div className="flex items-start gap-1 min-w-0">
                <span className={`w-9 font-bold text-[18px] tabular-nums shrink-0 ${isBumped ? 'text-[#63635D] line-through' : 'text-[#282824]'}`}>
                  {line.quantity}
                </span>
                <div className="min-w-0">
                  <div className={`font-semibold text-[16px] leading-snug ${isBumped ? 'text-[#63635D] line-through' : 'text-[#282824]'}`}>
                    {line.nameSnapshot}
                  </div>
                  {line.selectedModifiers.map((m, idx) => (
                    <div key={idx} className="text-[14px] text-[#63635D]">
                      + {m.optionName}
                    </div>
                  ))}
                  {line.lineNote && (
                    <div className="text-[14px] italic text-[#3D580B]">
                      "{line.lineNote}"
                    </div>
                  )}
                </div>
              </div>
              {isBumped && <Check className="w-[18px] h-[18px] text-[#256044] shrink-0 mt-0.5" />}
            </button>
          );
        })}
      </div>

      {/* Footer */}
      {interactive && (
        <div className="p-2.5 border-t border-[#DEDFD8] bg-[#FFFFFF]">
          <button
            type="button"
            onClick={() => onBumpTicket?.(ticket)}
            className="w-full h-12 rounded-lg bg-[#282824] text-white font-sans font-semibold text-[15px] hover:bg-black transition-colors flex items-center justify-center gap-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3D580B] focus-visible:ring-offset-2"
          >
            <CheckCheck className="w-[18px] h-[18px]" />
            <span>Bump ticket</span>
          </button>
        </div>
      )}
    </div>
  );
}
