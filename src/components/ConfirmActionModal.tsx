import React from 'react';
import { AlertTriangle } from 'lucide-react';

export interface ConfirmActionModalProps {
  isOpen: boolean;
  title: string;
  message: string;
  confirmLabel: string;
  cancelLabel?: string;
  variant?: 'warning' | 'danger';
  onConfirm: () => void;
  onCancel: () => void;
}

export const ConfirmActionModal: React.FC<ConfirmActionModalProps> = ({
  isOpen,
  title,
  message,
  confirmLabel,
  cancelLabel = 'انصراف و ادامه بازی',
  variant = 'warning',
  onConfirm,
  onCancel,
}) => {
  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-stone-950/60 backdrop-blur-[2px]"
      role="alertdialog"
      aria-modal="true"
      aria-labelledby="confirm-dialog-title"
      aria-describedby="confirm-dialog-desc"
      onClick={onCancel}
    >
      <div
        className="animate-panel-enter w-full max-w-sm rounded-3xl bg-[#FAF6EE] border border-amber-800/25 shadow-2xl p-5 sm:p-6 text-center"
        onClick={(e) => e.stopPropagation()}
      >
        <div
          className={`w-13 h-13 mx-auto rounded-full flex items-center justify-center mb-3.5 ${
            variant === 'danger'
              ? 'bg-red-100 text-red-800 border border-red-300'
              : 'bg-amber-100 text-amber-800 border border-amber-300'
          }`}
        >
          <AlertTriangle className="w-6 h-6" />
        </div>

        <h2
          id="confirm-dialog-title"
          className="font-display-fa text-2xl font-bold text-stone-900"
        >
          {title}
        </h2>

        <p
          id="confirm-dialog-desc"
          className="mt-2 text-xs sm:text-sm leading-6 text-stone-700"
        >
          {message}
        </p>

        <div className="mt-5 flex flex-col gap-2">
          <button
            type="button"
            onClick={onConfirm}
            className={`w-full min-h-[46px] px-4 py-2.5 rounded-xl font-bold text-sm text-white active:scale-[0.98] transition-all cursor-pointer ${
              variant === 'danger'
                ? 'bg-red-700 hover:bg-red-800'
                : 'bg-amber-700 hover:bg-amber-800'
            }`}
          >
            {confirmLabel}
          </button>

          <button
            type="button"
            onClick={onCancel}
            className="w-full min-h-[46px] px-4 py-2.5 rounded-xl border border-stone-900/15 bg-[#F5EFE4] hover:bg-stone-200/70 active:scale-[0.98] text-stone-800 font-semibold text-sm transition-all cursor-pointer"
          >
            {cancelLabel}
          </button>
        </div>
      </div>
    </div>
  );
};
