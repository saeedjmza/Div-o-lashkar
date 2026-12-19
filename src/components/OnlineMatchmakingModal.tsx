import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  Flame,
  Globe,
  Loader2,
  RefreshCw,
  Shield,
  WifiOff,
  X,
} from 'lucide-react';
import { PlayerSide } from '../game/types';
import { toPersianNumber } from '../game/engine';
import { formatDuration } from '../game/records';
import { PlayerProfile } from '../services/authProfile';
import { AvatarBadge } from './AvatarBadge';

export type OnlineLobbyPhase =
  | 'idle'
  | 'select-role'
  | 'need-username'
  | 'searching'
  | 'waiting'
  | 'error'
  | 'offline';

interface OnlineMatchmakingModalProps {
  isOpen: boolean;
  phase: OnlineLobbyPhase;
  profile: PlayerProfile;
  selectedSide: PlayerSide;
  assignedSide: PlayerSide | null;
  errorMessage: string | null;
  suggestions?: string[];
  onSelectSide: (side: PlayerSide) => void;
  onStartSearch: (usernameOverride?: string, sideOverride?: PlayerSide) => Promise<void>;
  onCancelSearch: () => Promise<void>;
  onClose: () => void;
}

export const OnlineMatchmakingModal: React.FC<OnlineMatchmakingModalProps> = ({
  isOpen,
  phase,
  profile,
  selectedSide,
  assignedSide,
  errorMessage,
  suggestions,
  onSelectSide,
  onStartSearch,
  onCancelSearch,
  onClose,
}) => {
  const [nickname, setNickname] = useState(profile.username);
  const [waitingSeconds, setWaitingSeconds] = useState(0);

  useEffect(() => {
    if (isOpen) {
      setNickname(profile.username);
    }
  }, [isOpen, profile.username]);

  useEffect(() => {
    if (!isOpen || (phase !== 'searching' && phase !== 'waiting')) {
      setWaitingSeconds(0);
      return;
    }
    const timer = window.setInterval(() => {
      setWaitingSeconds((prev) => prev + 1);
    }, 1000);
    return () => window.clearInterval(timer);
  }, [isOpen, phase]);

  if (!isOpen) return null;

  const isBusy = phase === 'searching' || phase === 'waiting';

  const handleCloseAction = () => {
    if (isBusy) {
      void onCancelSearch();
    } else {
      onClose();
    }
  };

  const handleSubmitUsername = (e: React.FormEvent) => {
    e.preventDefault();
    void onStartSearch(nickname, selectedSide);
  };

  const renderRolePicker = () => (
    <div className="grid grid-cols-2 gap-2">
      <button
        type="button"
        onClick={() => onSelectSide('lashkar')}
        className={`p-3 rounded-2xl border-2 text-right transition-all cursor-pointer active:scale-[0.99] min-w-0 ${
          selectedSide === 'lashkar'
            ? 'border-amber-700 bg-amber-700/10 shadow-sm'
            : 'border-stone-900/12 bg-white/80 hover:border-stone-900/25'
        }`}
      >
        <div className="flex items-center gap-1.5 font-bold text-xs sm:text-sm text-amber-900 min-w-0">
          <Shield className="w-4 h-4 shrink-0" />
          <span className="truncate">لشکر (۲۵ مهره)</span>
        </div>
        <p className="mt-1 text-[11px] leading-4 text-stone-600">
          حریف: دیو (تصادفی)
        </p>
      </button>

      <button
        type="button"
        onClick={() => onSelectSide('div')}
        className={`p-3 rounded-2xl border-2 text-right transition-all cursor-pointer active:scale-[0.99] min-w-0 ${
          selectedSide === 'div'
            ? 'border-red-800 bg-red-800/10 shadow-sm'
            : 'border-stone-900/12 bg-white/80 hover:border-stone-900/25'
        }`}
      >
        <div className="flex items-center gap-1.5 font-bold text-xs sm:text-sm text-red-900 min-w-0">
          <Flame className="w-4 h-4 shrink-0" />
          <span className="truncate">دیو (۳ مهره)</span>
        </div>
        <p className="mt-1 text-[11px] leading-4 text-stone-600">
          حریف: لشکر (تصادفی)
        </p>
      </button>
    </div>
  );

  return (
    <div
      dir="rtl"
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-stone-950/65 backdrop-blur-[2px] sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="بازی آنلاین با حریف تصادفی"
      onClick={handleCloseAction}
    >
      <div
        className="animate-panel-enter w-full max-w-md rounded-t-3xl sm:rounded-3xl bg-[#FAF6EE] border-t sm:border border-amber-900/20 shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header in #24160e Walnut Theme */}
        <div className="bg-gradient-to-l from-[#24160e] via-[#341f14] to-[#1a3f3d] px-4 sm:px-5 pt-3 pb-3.5 text-white border-b border-amber-500/25">
          <div className="flex justify-center sm:hidden mb-2">
            <span className="w-10 h-1 rounded-full bg-white/25" aria-hidden="true" />
          </div>
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-10 h-10 rounded-xl bg-white/10 border border-amber-300/35 flex items-center justify-center shrink-0">
                <Globe className="w-5 h-5 text-amber-300" />
              </div>
              <div className="min-w-0">
                <h2 className="font-display-fa text-lg sm:text-xl font-bold text-amber-50 truncate">
                  بازی آنلاین (حریف تصادفی)
                </h2>
                <p className="text-[11px] sm:text-xs text-amber-100/80 truncate">
                  رقابت نوبتی روی تخته ۵×۵
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={handleCloseAction}
              aria-label="بستن"
              className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-full text-amber-100/80 hover:bg-white/10 active:scale-95 transition-colors cursor-pointer shrink-0"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        <div className="p-5 space-y-4">
          {/* Player Identity Summary */}
          <div className="flex items-center justify-between gap-3 rounded-2xl bg-[#F5EFE4] border border-stone-900/10 px-3.5 py-2.5">
            <div className="flex items-center gap-2.5 min-w-0">
              <AvatarBadge avatarId={profile.avatarId} sizeClass="w-10 h-10" />
              <div className="min-w-0">
                <div className="text-sm font-bold text-stone-900 truncate">
                  {profile.username || 'بازیکن مهمان'}
                </div>
                <div className="text-[11px] text-stone-600 tabular-nums">
                  رتبه فعلی: <strong className="text-amber-900">{toPersianNumber(profile.rating)}</strong> ·{' '}
                  {toPersianNumber(profile.wins)} برد
                </div>
              </div>
            </div>
          </div>

          {/* Offline / Unconfigured State */}
          {phase === 'offline' && (
            <div className="rounded-2xl bg-amber-50/90 border border-amber-300/80 p-4 text-center space-y-3">
              <WifiOff className="w-8 h-8 text-amber-800 mx-auto" />
              <div className="space-y-1">
                <p className="text-sm font-bold text-stone-900">اتصال آنلاین در دسترس نیست</p>
                <p className="text-xs leading-5 text-stone-700">
                  {errorMessage ||
                    'در حال حاضر اتصال اینترنت برقرار نیست. بخش‌های تک‌نفره، دونفره و ۵۰ مرحله به‌صورت آفلاین فعال هستند.'}
                </p>
              </div>
              <div className="grid grid-cols-2 gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => void onStartSearch(nickname, selectedSide)}
                  className="min-h-[44px] inline-flex items-center justify-center gap-1.5 rounded-xl bg-teal-800 hover:bg-teal-900 text-white text-xs font-bold cursor-pointer"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>بررسی دوباره</span>
                </button>
                <button
                  type="button"
                  onClick={onClose}
                  className="min-h-[44px] rounded-xl border border-stone-900/15 bg-white text-stone-800 text-xs font-semibold cursor-pointer"
                >
                  بازگشت به بازی آفلاین
                </button>
              </div>
            </div>
          )}

          {/* Role Selection State (when re-entering online play outside setup wizard) */}
          {phase === 'select-role' && (
            <div className="space-y-3">
              <p className="text-xs sm:text-sm leading-6 text-stone-700">
                نقش خود را برای بازی جدید انتخاب کنید تا حریف به‌صورت تصادفی از نقش مقابل انتخاب شود:
              </p>

              {renderRolePicker()}

              <div className="rounded-xl bg-amber-50 border border-amber-300/70 px-3 py-2 text-[11px] leading-5 text-amber-950">
                قانون بازی دونفره: سه بار تکرار وضعیت و حرکت دو بازیکن باعث پایان بازی با نتیجه مساوی و تقسیم امتیازها می‌شود.
              </div>

              <button
                type="button"
                onClick={() => void onStartSearch(undefined, selectedSide)}
                className="w-full min-h-[48px] inline-flex items-center justify-center gap-2 rounded-xl bg-[#24160e] hover:bg-[#341f14] active:scale-[0.98] border border-amber-500/35 text-amber-100 font-bold text-sm transition-all cursor-pointer"
              >
                <Globe className="w-4 h-4 text-amber-300" />
                <span>
                  ثبت نقش «{selectedSide === 'lashkar' ? 'لشکر' : 'دیو'}» و جستجوی حریف
                </span>
              </button>
            </div>
          )}

          {/* Username Prompt Before Search */}
          {phase === 'need-username' && (
            <form onSubmit={handleSubmitUsername} className="space-y-3">
              <p className="text-xs sm:text-sm leading-6 text-stone-700">
                برای ورود به اتاق حریف‌یابی تصادفی، یک نام نمایشی کوتاه انتخاب کنید و نقش خود را تأیید نمایید:
              </p>

              {errorMessage && (
                <div className="rounded-xl bg-red-50 border border-red-300 px-3 py-2 text-xs text-red-900 space-y-1.5">
                  <p className="font-medium">{errorMessage}</p>
                  {suggestions && suggestions.length > 0 && (
                    <div className="flex flex-wrap items-center gap-1.5">
                      {suggestions.map((s) => (
                        <button
                          key={s}
                          type="button"
                          onClick={() => setNickname(s)}
                          className="px-2 py-0.5 rounded-lg bg-white border border-red-300 text-stone-900 font-semibold cursor-pointer"
                        >
                          {s}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}

              <input
                type="text"
                maxLength={24}
                value={nickname}
                onChange={(e) => setNickname(e.target.value)}
                placeholder="مثلاً سهراب یا رستم_زواره"
                className="w-full min-h-[46px] px-3.5 py-2 rounded-xl bg-white border border-stone-900/18 text-stone-900 text-sm focus:outline-none focus:ring-2 focus:ring-teal-700"
              />

              {renderRolePicker()}

              <button
                type="submit"
                className="w-full min-h-[48px] inline-flex items-center justify-center gap-2 rounded-xl bg-teal-800 hover:bg-teal-900 active:scale-[0.98] text-white font-bold text-sm transition-all cursor-pointer"
              >
                <Globe className="w-4 h-4" />
                <span>
                  ثبت نام، نقش «{selectedSide === 'lashkar' ? 'لشکر' : 'دیو'}» و جستجو
                </span>
              </button>
            </form>
          )}

          {/* Searching / Waiting Room */}
          {(phase === 'searching' || phase === 'waiting') && (
            <div className="py-2 text-center space-y-4">
              <div className="w-16 h-16 mx-auto rounded-full bg-teal-900/10 border border-teal-800/25 flex items-center justify-center text-teal-800">
                <Loader2 className="w-8 h-8 animate-spin" />
              </div>

              <div className="space-y-1.5">
                <h3 className="font-display-fa text-xl font-bold text-stone-900">
                  در حال یافتن حریف...
                </h3>
                <p className="text-xs sm:text-sm text-stone-600 leading-5">
                  {phase === 'searching'
                    ? 'در حال یافتن حریف...'
                    : `به محض پیدا شدن حریف با نقش «${
                        (assignedSide ?? selectedSide) === 'lashkar' ? 'دیو' : 'لشکر'
                      }»، مسابقه آغاز می‌شود.`}
                </p>
              </div>

              <div className="flex items-center justify-center gap-3 text-xs text-stone-700 tabular-nums">
                <span>
                  زمان انتظار:{' '}
                  <strong dir="ltr" className="text-teal-900">
                    {formatDuration(waitingSeconds)}
                  </strong>
                </span>
                <span className="text-stone-300" aria-hidden="true">·</span>
                <span className="inline-flex items-center gap-1 font-bold">
                  {(assignedSide ?? selectedSide) === 'lashkar' ? (
                    <>
                      <Shield className="w-3.5 h-3.5 text-amber-700" />
                      <span className="text-amber-900">نقش شما: لشکر</span>
                    </>
                  ) : (
                    <>
                      <Flame className="w-3.5 h-3.5 text-red-700" />
                      <span className="text-red-900">نقش شما: دیو</span>
                    </>
                  )}
                </span>
              </div>

              <button
                type="button"
                onClick={() => void onCancelSearch()}
                className="w-full min-h-[46px] inline-flex items-center justify-center gap-2 rounded-xl border border-red-300 bg-red-50 hover:bg-red-100 active:scale-[0.98] text-red-900 font-bold text-sm transition-all cursor-pointer"
              >
                <X className="w-4 h-4" />
                <span>انصراف از جستجو</span>
              </button>
            </div>
          )}

          {/* Error State */}
          {phase === 'error' && (
            <div className="rounded-2xl bg-red-50/90 border border-red-300 p-4 text-center space-y-3">
              <AlertCircle className="w-8 h-8 text-red-700 mx-auto" />
              <div className="space-y-1">
                <p className="text-sm font-bold text-red-950">خطا در حریف‌یابی آنلاین</p>
                <p className="text-xs leading-5 text-red-900">
                  {errorMessage || 'اتصال برقرار نشد؛ لطفاً دوباره تلاش کنید.'}
                </p>
              </div>
              <div className="grid grid-cols-2 gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => void onStartSearch(nickname, selectedSide)}
                  className="min-h-[44px] inline-flex items-center justify-center gap-1.5 rounded-xl bg-teal-800 hover:bg-teal-900 text-white text-xs font-bold cursor-pointer"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>تلاش مجدد</span>
                </button>
                <button
                  type="button"
                  onClick={onClose}
                  className="min-h-[44px] rounded-xl border border-stone-900/15 bg-white text-stone-800 text-xs font-semibold cursor-pointer"
                >
                  بستن
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
