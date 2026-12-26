import { useState } from 'react';
import { OrderLine } from '../types';
import { formatCents } from '../storage';
import { AlertTriangle, X } from 'lucide-react';

interface VoidDialogProps {
  isOpen: boolean;
  line: OrderLine | null;
  onClose: () => void;
  onConfirmVoid: (lineId: string, reason: string) => void;
}

const commonReasons = [
  'Guest changed mind',
  'Kitchen out of ingredients',
  'Duplicate item entered',
  'Order modified before cooking',
  'Wrong table entered',
];

export function VoidDialog({ isOpen, line, onClose, onConfirmVoid }: VoidDialogProps) {
  const [selectedReason, setSelectedReason] = useState(commonReasons[0]);
  const [customReason, setCustomReason] = useState('');

  if (!isOpen || !line) return null;

  const handleConfirm = () => {
    const finalReason = customReason.trim() ? customReason.trim() : selectedReason;
    onConfirmVoid(line.id, finalReason);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 overflow-y-auto">
      <div 
        className="bg-[#FFFFFF] rounded-lg border border-[#DEDFD8] w-full max-w-[480px] flex flex-col overflow-hidden"
        style={{ boxShadow: '0 8px 24px rgba(35,30,20,0.14)' }}
      >
        <div className="px-5 py-4 border-b border-[#DEDFD8] flex items-center justify-between bg-[#F7F6F3]">
          <div className="flex items-center gap-2 text-[#AD3030]">
            <AlertTriangle className="w-5 h-5" />
            <h3 className="font-semibold text-[16px] text-[#282824]">Void Sent Item</h3>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-md text-[#63635D] hover:bg-[#DEDFD8]/50"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 flex flex-col gap-4">
          <div className="p-3 rounded-md bg-[#FDECEC] border border-[#AD3030]/20 text-[13px] text-[#AD3030]">
            <p className="font-semibold">
              This item was already sent to the kitchen.
            </p>
            <p className="mt-0.5">
              Voiding records an audit entry and updates the kitchen ticket.
            </p>
          </div>

          <div className="p-3 rounded-md border border-[#DEDFD8] bg-[#F7F6F3] flex justify-between items-center text-[14px]">
            <span className="font-semibold text-[#282824]">
              {line.quantity}x {line.nameSnapshot}
            </span>
            <span className="tabular-nums font-bold text-[#63635D]">
              {formatCents(line.lineTotalCents)}
            </span>
          </div>

          <div className="flex flex-col gap-2">
            <label className="text-[13px] font-medium text-[#282824]">
              Reason for void:
            </label>
            <div className="flex flex-col gap-1.5">
              {commonReasons.map((reason) => (
                <label
                  key={reason}
                  className="flex items-center gap-2 p-2 rounded border border-[#DEDFD8] cursor-pointer hover:bg-[#F7F6F3] text-[13px]"
                >
                  <input
                    type="radio"
                    name="void-reason"
                    checked={selectedReason === reason}
                    onChange={() => setSelectedReason(reason)}
                    className="text-[#3D580B] focus:ring-[#3D580B]"
                  />
                  <span>{reason}</span>
                </label>
              ))}
            </div>
          </div>

          <div className="flex flex-col gap-1">
            <label className="text-[12px] text-[#63635D]">Or custom reason:</label>
            <input
              type="text"
              value={customReason}
              onChange={(e) => setCustomReason(e.target.value)}
              placeholder="Enter specific explanation..."
              className="h-[40px] px-3 rounded-md border border-[#DEDFD8] text-[13px] focus:outline-none focus:ring-2 focus:ring-[#3D580B]"
            />
          </div>
        </div>

        <div className="px-5 py-3 border-t border-[#DEDFD8] bg-[#F7F6F3] flex items-center justify-end gap-3">
          <button
            onClick={onClose}
            className="h-[40px] px-4 rounded-md border border-[#DEDFD8] bg-[#FFFFFF] text-[14px] font-medium text-[#282824] hover:bg-[#F7F6F3]"
          >
            Cancel
          </button>
          <button
            onClick={handleConfirm}
            className="h-[40px] px-5 rounded-md bg-[#AD3030] text-white text-[14px] font-semibold hover:bg-[#922525]"
          >
            Confirm void
          </button>
        </div>
      </div>
    </div>
  );
}
