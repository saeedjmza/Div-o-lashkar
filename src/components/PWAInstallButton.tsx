import React, { useState } from 'react';
import { Download, Share, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  variant?: 'splash' | 'menu';
  onTriggered?: () => void;
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({
  variant = 'splash',
  onTriggered,
}) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) {
    return null;
  }

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={async () => {
          onTriggered?.();
          await install();
        }}
        className={
          variant === 'menu'
            ? 'w-full min-h-[44px] px-4 py-2 flex items-center gap-2.5 text-sm font-medium text-teal-900 hover:bg-teal-900/6 active:bg-teal-900/10 transition-colors cursor-pointer text-right'
            : 'w-full min-h-[42px] inline-flex items-center justify-center gap-2 px-4 py-2 rounded-xl border border-teal-800/30 bg-teal-900/8 hover:bg-teal-900/14 active:scale-[0.98] text-teal-900 font-semibold text-xs sm:text-sm transition-all cursor-pointer'
        }
      >
        <Download className="w-4 h-4 text-teal-800 shrink-0" />
        <span>نصب نسخه آفلاین روی گوشی</span>
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowIOSGuide(true)}
          className={
            variant === 'menu'
              ? 'w-full min-h-[44px] px-4 py-2 flex items-center gap-2.5 text-sm font-medium text-teal-900 hover:bg-teal-900/6 active:bg-teal-900/10 transition-colors cursor-pointer text-right'
              : 'w-full min-h-[42px] inline-flex items-center justify-center gap-2 px-4 py-2 rounded-xl border border-teal-800/30 bg-teal-900/8 hover:bg-teal-900/14 active:scale-[0.98] text-teal-900 font-semibold text-xs sm:text-sm transition-all cursor-pointer'
          }
        >
          <Share className="w-4 h-4 text-teal-800 shrink-0" />
          <span>نصب نسخه آفلاین در آیفون</span>
        </button>

        {showIOSGuide && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-stone-950/60 backdrop-blur-[2px]"
            role="dialog"
            aria-modal="true"
            aria-label="راهنمای نصب نسخه آفلاین در آیفون"
            onClick={() => setShowIOSGuide(false)}
          >
            <div
              className="animate-panel-enter w-full max-w-sm rounded-3xl bg-[#FAF6EE] border border-stone-900/15 shadow-2xl p-5 text-right"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-stone-900/10">
                <h3 className="font-display-fa text-xl font-bold text-stone-900">
                  نصب نسخه آفلاین روی آیفون و آیپد
                </h3>
                <button
                  type="button"
                  onClick={() => setShowIOSGuide(false)}
                  aria-label="بستن"
                  className="min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-full text-stone-600 hover:bg-stone-200/70 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <ol className="mt-3 space-y-2 text-xs sm:text-sm leading-6 text-stone-700 list-decimal list-inside">
                <li>
                  در مرورگر Safari دکمه <strong>اشتراک‌گذاری (Share)</strong> را لمس کنید.
                </li>
                <li>
                  گزینه <strong>Add to Home Screen</strong> را انتخاب و تایید کنید.
                </li>
              </ol>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="mt-4 w-full min-h-[44px] rounded-xl bg-teal-800 hover:bg-teal-900 text-white font-semibold text-sm cursor-pointer"
              >
                متوجه شدم
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
};
