import { useEffect, useMemo, useState } from 'react';
import { Printer, X } from 'lucide-react';
import {
  Category,
  MenuItem,
  Order,
  RestaurantSettings,
  Shift,
} from '../../types';
import {
  buildZReport,
  isReportableOrder,
  orderBusinessDateKey,
} from '../../lib/reports';
import { addDaysKey, dateKey, formatDateShort } from '../../lib/time';
import { formatCents } from '../../lib/totals';
import { Modal } from '../Modal';
import { ZReportBody } from './ZReportBody';

interface ZReportModalProps {
  open: boolean;
  initialDateKey?: string | null;
  allOrders: Order[];
  openOrders: Order[];
  shifts: Shift[];
  menuItems: MenuItem[];
  categories: Category[];
  settings: RestaurantSettings;
  onClose: () => void;
}

export function ZReportModal({
  open,
  initialDateKey,
  allOrders,
  openOrders,
  shifts,
  menuItems,
  categories,
  settings,
  onClose,
}: ZReportModalProps) {
  const today = dateKey(new Date());
  const yesterday = addDaysKey(today, -1);

  const availableDates = useMemo(() => {
    const set = new Set<string>([today, yesterday]);
    for (const o of allOrders) {
      if (isReportableOrder(o)) {
        set.add(orderBusinessDateKey(o));
      }
    }
    return Array.from(set).sort((a, b) => b.localeCompare(a));
  }, [allOrders, today, yesterday]);

  const defaultDate = useMemo(() => {
    if (initialDateKey && availableDates.includes(initialDateKey)) {
      return initialDateKey;
    }
    return today;
  }, [initialDateKey, availableDates, today]);

  const [selectedDate, setSelectedDate] = useState(defaultDate);

  useEffect(() => {
    if (open) {
      setSelectedDate(defaultDate);
    }
  }, [open, defaultDate]);

  const zData = useMemo(
    () =>
      buildZReport(
        selectedDate,
        allOrders,
        shifts,
        menuItems,
        categories,
        settings
      ),
    [selectedDate, allOrders, shifts, menuItems, categories, settings]
  );

  const openAmount = openOrders.reduce((s, o) => s + o.totalDueCents, 0);

  return (
    <Modal
      open={open}
      onClose={onClose}
      titleId="zreport-modal-title"
      maxWidthClass="max-w-[440px]"
    >
      <div className="p-4 border-b border-[#DEDFD8] flex items-center justify-between gap-2 no-print">
        <h2
          id="zreport-modal-title"
          className="font-serif font-semibold text-[20px] text-[#282824]"
        >
          Z-Report
        </h2>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => window.print()}
            className="h-11 px-3.5 rounded-lg border border-[#DEDFD8] bg-white text-[13px] font-semibold text-[#282824] hover:bg-[#F7F6F3] flex items-center gap-1.5"
          >
            <Printer className="w-4 h-4" />
            <span>Print Z-Report</span>
          </button>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Z-report"
            className="w-11 h-11 -mr-1 rounded-lg flex items-center justify-center text-[#63635D] hover:bg-[#F7F6F3]"
          >
            <X className="w-5 h-5" />
          </button>
        </div>
      </div>

      <div className="p-4 border-b border-[#DEDFD8] bg-[#F7F6F3] space-y-2.5 no-print">
        <div>
          <label
            htmlFor="zreport-date-select"
            className="block text-[12px] font-semibold text-[#63635D] mb-1"
          >
            Business date
          </label>
          <select
            id="zreport-date-select"
            value={selectedDate}
            onChange={(e) => setSelectedDate(e.target.value)}
            className="w-full h-11 px-3 rounded-[6px] border border-[#DEDFD8] bg-white text-[14px] font-medium"
          >
            {availableDates.map((dk) => (
              <option key={dk} value={dk}>
                {formatDateShort(dk)}
                {dk === today
                  ? ' (today)'
                  : dk === yesterday
                  ? ' (yesterday)'
                  : ''}
              </option>
            ))}
          </select>
        </div>

        {selectedDate === today && openOrders.length > 0 && (
          <div className="p-3 rounded-lg bg-[#FFF2D1] border border-[#825400]/30 text-[12px] font-medium text-[#825400]">
            {openOrders.length} unpaid{' '}
            {openOrders.length === 1 ? 'order is' : 'orders are'} still open (
            {formatCents(openAmount)}). They will appear once paid.
          </div>
        )}
      </div>

      <div className="flex-1 overflow-y-auto bg-[#F7F6F3] p-4">
        <div className="border border-[#DEDFD8] rounded-lg overflow-hidden">
          <ZReportBody data={zData} settings={settings} />
        </div>
      </div>

      <div className="p-4 border-t border-[#DEDFD8] flex justify-end no-print">
        <button
          type="button"
          onClick={onClose}
          className="h-11 px-5 rounded-lg bg-[#282824] text-white text-[14px] font-semibold hover:bg-black"
        >
          Done
        </button>
      </div>
    </Modal>
  );
}
