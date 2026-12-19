import React, { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';

/**
 * Round 15 (D4): every modal renders through a portal to document.body.
 * Ancestor transforms/animations in page layouts otherwise turn
 * `position: fixed` into ancestor-relative positioning, which pushed
 * modal titles off-screen and hid fields behind footers.
 *
 * Structure: overlay (fixed, centered) > panel (max-h-[92dvh], flex
 * column) > header (shrink-0, sticky) + body (flex-1, overflow-y-auto)
 * + footer (shrink-0, sticky). Header and footer always stay visible.
 */
export const ModalShell: React.FC<{
  open: boolean;
  onClose: () => void;
  title?: React.ReactNode;
  subtitle?: React.ReactNode;
  icon?: React.ReactNode;
  maxWidthClass?: string;
  zIndexClass?: string;
  footer?: React.ReactNode;
  children: React.ReactNode;
}> = ({ open, onClose, title, subtitle, icon, maxWidthClass = 'max-w-lg', zIndexClass = 'z-[90]', footer, children }) => {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKey);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = prevOverflow;
    };
  }, [open, onClose]);

  if (!open) return null;

  return createPortal(
    <div
      className={`fixed inset-0 ${zIndexClass} bg-black/75 backdrop-blur-md flex items-center justify-center p-3 sm:p-4`}
      role="dialog"
      aria-modal="true"
      onMouseDown={e => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className={`w-full ${maxWidthClass} rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl flex flex-col max-h-[92dvh] overflow-hidden animate-in fade-in zoom-in-95 duration-150`}
      >
        {(title || icon) && (
          <div className="shrink-0 flex items-center justify-between border-b border-slate-100 dark:border-slate-800 px-5 sm:px-6 pt-5 pb-3.5">
            <div className="flex items-center gap-2.5 min-w-0">
              {icon}
              <div className="min-w-0">
                {title && <h3 className="text-sm lg:text-base font-black text-slate-900 dark:text-white">{title}</h3>}
                {subtitle && <p className="text-[11px] text-slate-500 dark:text-slate-400">{subtitle}</p>}
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close"
              className="shrink-0 p-1.5 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-400 hover:text-slate-900 dark:hover:text-white transition-colors cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}
        <div className="flex-1 min-h-0 overflow-y-auto custom-scrollbar">{children}</div>
        {footer && (
          <div className="shrink-0 border-t border-slate-100 dark:border-slate-800 px-5 sm:px-6 py-3.5 bg-white dark:bg-slate-900">
            {footer}
          </div>
        )}
      </div>
    </div>,
    document.body
  );
};

/**
 * Round 15 (D3): in-app confirmation dialog replacing window.confirm,
 * which is suppressed in some embedded/automated browsers and made
 * Delete/Remove buttons look like no-ops.
 */
export const ConfirmModal: React.FC<{
  open: boolean;
  title: string;
  message: React.ReactNode;
  confirmLabel?: string;
  cancelLabel?: string;
  danger?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}> = ({ open, title, message, confirmLabel = 'Confirm', cancelLabel = 'Cancel', danger = true, onConfirm, onCancel }) => (
  <ModalShell open={open} onClose={onCancel} title={title} maxWidthClass="max-w-md" zIndexClass="z-[120]">
    <div className="px-5 sm:px-6 py-4 space-y-4">
      <div className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">{message}</div>
      <div className="flex items-center justify-end gap-2">
        <button
          type="button"
          onClick={onCancel}
          className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 font-bold text-xs cursor-pointer"
        >
          {cancelLabel}
        </button>
        <button
          type="button"
          onClick={onConfirm}
          className={`px-4 py-2 rounded-xl font-black text-xs cursor-pointer shadow-sm ${
            danger
              ? 'bg-rose-600 hover:bg-rose-500 text-white shadow-rose-600/25'
              : 'bg-emerald-500 hover:bg-emerald-400 text-slate-950 shadow-emerald-500/20'
          }`}
        >
          {confirmLabel}
        </button>
      </div>
    </div>
  </ModalShell>
);
