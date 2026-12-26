import React, { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { motion, useReducedMotion } from 'motion/react';

interface ModalProps {
  open: boolean;
  onClose: () => void;
  titleId: string;
  variant?: 'dialog' | 'sheet';
  maxWidthClass?: string;
  dismissible?: boolean;
  children: React.ReactNode;
}

const FOCUSABLE_SELECTOR =
  'a[href], button:not([disabled]), textarea:not([disabled]), input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])';

export function Modal({
  open,
  onClose,
  titleId,
  variant = 'dialog',
  maxWidthClass = 'max-w-[480px]',
  dismissible = true,
  children,
}: ModalProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);
  const shouldReduceMotion = useReducedMotion();

  useEffect(() => {
    if (!open) return;
    previousFocusRef.current = document.activeElement as HTMLElement | null;

    const timer = window.setTimeout(() => {
      const el = containerRef.current;
      if (!el) return;
      const focusables = el.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR);
      if (focusables.length > 0) {
        focusables[0].focus();
      } else {
        el.focus();
      }
    }, 10);

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && dismissible) {
        e.stopPropagation();
        onClose();
        return;
      }
      if (e.key === 'Tab') {
        const el = containerRef.current;
        if (!el) return;
        const focusables = (Array.from(
          el.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)
        ) as HTMLElement[]).filter((node) => node.offsetParent !== null);
        if (focusables.length === 0) return;
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        if (e.shiftKey) {
          if (document.activeElement === first || !el.contains(document.activeElement)) {
            e.preventDefault();
            last.focus();
          }
        } else {
          if (document.activeElement === last || !el.contains(document.activeElement)) {
            e.preventDefault();
            first.focus();
          }
        }
      }
    };

    document.addEventListener('keydown', handleKeyDown);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener('keydown', handleKeyDown);
      if (previousFocusRef.current && typeof previousFocusRef.current.focus === 'function') {
        previousFocusRef.current.focus();
      }
    };
  }, [open, dismissible, onClose]);

  if (!open) return null;

  const content =
    variant === 'sheet' ? (
      <div className="fixed inset-0 z-50 flex justify-end no-print">
        <div
          className="fixed inset-0 bg-black/40"
          onClick={() => dismissible && onClose()}
          aria-hidden="true"
        />
        <motion.div
          ref={containerRef}
          role="dialog"
          aria-modal="true"
          aria-labelledby={titleId}
          tabIndex={-1}
          initial={shouldReduceMotion ? false : { x: 24, opacity: 0.9 }}
          animate={{ x: 0, opacity: 1 }}
          transition={shouldReduceMotion ? { duration: 0 } : { duration: 0.2, ease: [0.2, 0.7, 0.2, 1] }}
          className="relative z-10 w-full md:w-[400px] h-full bg-[#FFFFFF] border-l border-[#DEDFD8] flex flex-col overflow-hidden focus:outline-none"
          style={{ boxShadow: '0 8px 24px rgba(35,30,20,0.14)' }}
        >
          {children}
        </motion.div>
      </div>
    ) : (
      <div className="fixed inset-0 z-50 flex items-center justify-center p-4 no-print">
        <div
          className="fixed inset-0 bg-black/40"
          onClick={() => dismissible && onClose()}
          aria-hidden="true"
        />
        <div
          ref={containerRef}
          role="dialog"
          aria-modal="true"
          aria-labelledby={titleId}
          tabIndex={-1}
          className={`relative z-10 w-full ${maxWidthClass} max-h-[90vh] bg-[#FFFFFF] rounded-xl border border-[#DEDFD8] flex flex-col overflow-hidden focus:outline-none`}
          style={{ boxShadow: '0 8px 24px rgba(35,30,20,0.14)' }}
        >
          {children}
        </div>
      </div>
    );

  return createPortal(content, document.body);
}
