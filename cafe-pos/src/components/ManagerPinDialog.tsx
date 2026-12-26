import { useEffect, useState } from 'react';
import { Delete, X } from 'lucide-react';
import { motion, useReducedMotion } from 'motion/react';
import { Operator } from '../types';
import { Modal } from './Modal';

interface ManagerPinDialogProps {
  open: boolean;
  actionSummary: string;
  operators: Operator[];
  onApprove: (managerName: string) => void;
  onCancel: () => void;
}

export function ManagerPinDialog({
  open,
  actionSummary,
  operators,
  onApprove,
  onCancel,
}: ManagerPinDialogProps) {
  const [pin, setPin] = useState('');
  const [error, setError] = useState('');
  const [shakeKey, setShakeKey] = useState(0);
  const shouldReduceMotion = useReducedMotion();

  useEffect(() => {
    if (open) {
      setPin('');
      setError('');
      setShakeKey(0);
    }
  }, [open]);

  const trySubmit = (nextPin: string) => {
    if (nextPin.length < 4) return;
    const match = operators.find(
      (op) => op.active && op.role === 'manager' && op.pin === nextPin
    );
    if (match) {
      onApprove(match.name);
      return;
    }
    setError("That PIN isn't a manager PIN.");
    setPin('');
    setShakeKey((k) => k + 1);
  };

  const appendDigit = (digit: string) => {
    if (pin.length >= 4) return;
    setError('');
    const next = pin + digit;
    setPin(next);
    if (next.length === 4) {
      trySubmit(next);
    }
  };

  const backspace = () => {
    setError('');
    setPin((p) => p.slice(0, -1));
  };

  const clear = () => {
    setError('');
    setPin('');
  };

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (/^[0-9]$/.test(e.key)) {
        e.preventDefault();
        appendDigit(e.key);
      } else if (e.key === 'Backspace') {
        e.preventDefault();
        backspace();
      } else if (e.key === 'Enter' && pin.length === 4) {
        e.preventDefault();
        trySubmit(pin);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  });

  const keys = ['1', '2', '3', '4', '5', '6', '7', '8', '9', 'Clear', '0', 'Back'];

  return (
    <Modal
      open={open}
      onClose={onCancel}
      titleId="manager-pin-title"
      maxWidthClass="max-w-[360px]"
    >
      <div className="p-5 flex flex-col">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 id="manager-pin-title" className="font-serif font-semibold text-[20px] text-[#282824]">
              Manager approval
            </h2>
            <p className="mt-1 text-[13px] text-[#63635D]">{actionSummary}</p>
          </div>
          <button
            type="button"
            onClick={onCancel}
            aria-label="Close manager approval"
            className="w-11 h-11 -mr-2 -mt-2 rounded-lg flex items-center justify-center text-[#63635D] hover:bg-[#F7F6F3] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3D580B] focus-visible:ring-offset-2"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* 4 PIN dots */}
        <motion.div
          key={shakeKey}
          animate={
            shakeKey > 0 && !shouldReduceMotion
              ? { x: [0, -6, 6, -6, 6, -3, 0] }
              : { x: 0 }
          }
          transition={{ duration: 0.3 }}
          className="mt-6 mb-2 flex items-center justify-center gap-4"
        >
          {[0, 1, 2, 3].map((idx) => (
            <span
              key={idx}
              className={`w-4 h-4 rounded-full border transition-colors ${
                idx < pin.length
                  ? 'bg-[#282824] border-[#282824]'
                  : 'bg-white border-[#DEDFD8]'
              }`}
            />
          ))}
        </motion.div>

        <div className="min-h-[20px] text-center mb-3">
          {error && (
            <p role="alert" className="text-[12px] font-medium text-[#AD3030]">
              {error}
            </p>
          )}
        </div>

        {/* 3x4 64x64 keypad */}
        <div className="grid grid-cols-3 gap-2.5 mx-auto">
          {keys.map((k) => {
            if (k === 'Clear') {
              return (
                <button
                  key={k}
                  type="button"
                  onClick={clear}
                  className="w-16 h-16 rounded-[10px] border border-[#DEDFD8] bg-[#F7F6F3] text-[13px] font-semibold text-[#282824] hover:bg-[#ecebe6] active:bg-[#DEDFD8] flex items-center justify-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3D580B] focus-visible:ring-offset-2"
                >
                  Clear
                </button>
              );
            }
            if (k === 'Back') {
              return (
                <button
                  key={k}
                  type="button"
                  onClick={backspace}
                  aria-label="Backspace"
                  className="w-16 h-16 rounded-[10px] border border-[#DEDFD8] bg-[#F7F6F3] text-[#282824] hover:bg-[#ecebe6] active:bg-[#DEDFD8] flex items-center justify-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3D580B] focus-visible:ring-offset-2"
                >
                  <Delete className="w-5 h-5" />
                </button>
              );
            }
            return (
              <button
                key={k}
                type="button"
                onClick={() => appendDigit(k)}
                className="w-16 h-16 rounded-[10px] border border-[#DEDFD8] bg-[#FFFFFF] font-sans font-semibold text-[22px] text-[#282824] hover:bg-[#F7F6F3] active:bg-[#EDF3E4] flex items-center justify-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3D580B] focus-visible:ring-offset-2"
              >
                {k}
              </button>
            );
          })}
        </div>

        <p className="mt-4 text-center text-[12px] text-[#63635D]">
          Demo PINs: Elena 1234, Marcus 5678
        </p>
      </div>
    </Modal>
  );
}
