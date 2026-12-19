import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Cloud,
  CloudOff,
  LogOut,
  RefreshCw,
  Save,
  WifiOff,
  X,
} from 'lucide-react';
import { PROFILE_AVATARS, getAvatarById } from '../game/avatars';
import { toPersianNumber } from '../game/engine';
import { formatScore } from '../game/records';
import type { RecordsStore } from '../game/types';
import {
  PlayerProfile,
  SyncStatus,
  deriveSyncStatus,
} from '../services/authProfile';
import { AvatarBadge } from './AvatarBadge';

interface ProfileModalProps {
  isOpen: boolean;
  profile: PlayerProfile;
  records: RecordsStore;
  isSyncing: boolean;
  feedback: {
    type: 'success' | 'info' | 'error';
    text: string;
    suggestions?: string[];
  } | null;
  onClose: () => void;
  onSaveProfile: (username: string, avatarId: string) => Promise<void>;
  onSwitchAccount: () => void;
}

const SYNC_STATUS_META: Record<
  SyncStatus,
  { label: string; toneClass: string; Icon: React.ComponentType<{ className?: string }> }
> = {
  synced: {
    label: 'متصل و همگام',
    toneClass: 'text-emerald-200',
    Icon: CheckCircle2,
  },
  syncing: {
    label: 'در حال همگام‌سازی...',
    toneClass: 'text-amber-200',
    Icon: RefreshCw,
  },
  idle: {
    label: 'در صف همگام‌سازی خودکار...',
    toneClass: 'text-teal-200',
    Icon: Cloud,
  },
  offline: {
    label: 'آفلاین · ذخیره محلی',
    toneClass: 'text-amber-200',
    Icon: CloudOff,
  },
  unconfigured: {
    label: 'حالت آفلاین (بدون سرور)',
    toneClass: 'text-stone-300',
    Icon: WifiOff,
  },
  error: {
    label: 'ذخیره محلی · خطای همگام‌سازی',
    toneClass: 'text-red-200',
    Icon: AlertCircle,
  },
};

export const ProfileModal: React.FC<ProfileModalProps> = ({
  isOpen,
  profile,
  records,
  isSyncing,
  feedback,
  onClose,
  onSaveProfile,
  onSwitchAccount,
}) => {
  const [usernameInput, setUsernameInput] = useState(profile.username);
  const [selectedAvatarId, setSelectedAvatarId] = useState(profile.avatarId);
  const [confirmReset, setConfirmReset] = useState(false);

  useEffect(() => {
    if (isOpen) {
      setUsernameInput(profile.username);
      setSelectedAvatarId(profile.avatarId);
      setConfirmReset(false);
    }
  }, [isOpen, profile.username, profile.avatarId]);

  if (!isOpen) return null;

  const syncStatus = deriveSyncStatus(profile, isSyncing);
  const statusMeta = SYNC_STATUS_META[syncStatus];
  const StatusIcon = statusMeta.Icon;
  const activeAvatar = getAvatarById(selectedAvatarId);
  const localStagesSolved = Object.keys(records.stageBest).length;
  const displayedPuzzlesSolved = Math.max(profile.puzzlesSolved, localStagesSolved);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await onSaveProfile(usernameInput, selectedAvatarId);
  };

  return (
    <div
      dir="rtl"
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-stone-950/60 backdrop-blur-[2px] sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="پروفایل و حساب آنلاین"
      onClick={onClose}
    >
      <div
        className="animate-panel-enter w-full max-w-lg max-h-[92dvh] rounded-t-3xl sm:rounded-3xl bg-[#FAF6EE] border-t sm:border border-amber-900/20 shadow-2xl flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Dark Walnut Header (#24160e) matching Zavareh theme */}
        <div className="bg-gradient-to-l from-[#24160e] via-[#341f14] to-[#1a3f3d] px-4 sm:px-5 pt-3 pb-3.5 text-white border-b border-amber-500/25 shrink-0">
          <div className="flex justify-center sm:hidden mb-2">
            <span className="w-10 h-1 rounded-full bg-white/25" aria-hidden="true" />
          </div>

          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <AvatarBadge
                avatarId={selectedAvatarId}
                sizeClass="w-13 h-13 sm:w-14 sm:h-14"
                alt={activeAvatar.label}
              />
              <div className="min-w-0">
                <h2 className="font-display-fa text-lg sm:text-xl font-bold text-amber-50 truncate">
                  {profile.username ? profile.username : 'بازیکن مهمان'}
                </h2>
                <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] sm:text-xs">
                  <span className={`inline-flex items-center gap-1 font-medium ${statusMeta.toneClass}`}>
                    <StatusIcon
                      className={`w-3.5 h-3.5 shrink-0 ${
                        syncStatus === 'syncing' ? 'animate-spin' : ''
                      }`}
                    />
                    <span>{statusMeta.label}</span>
                  </span>
                  <span className="text-white/35" aria-hidden="true">·</span>
                  <span className="text-amber-100/75 font-mono text-[10px] sm:text-[11px]" dir="ltr">
                    ID: {profile.id.slice(0, 8)}
                  </span>
                </div>
              </div>
            </div>

            <button
              type="button"
              onClick={onClose}
              aria-label="بستن پروفایل"
              className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-full text-amber-100/80 hover:bg-white/10 active:scale-95 transition-colors cursor-pointer shrink-0"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Scrollable Body */}
        <div className="overflow-y-auto p-4 sm:p-5 space-y-4">
          {/* Compact 4-Metric Stats Strip */}
          <div className="grid grid-cols-4 gap-2 text-center border-b border-stone-900/10 pb-3.5">
            <div className="rounded-xl bg-[#F5EFE4] px-1.5 py-2">
              <div className="text-[11px] text-stone-500">رتبه</div>
              <div className="mt-0.5 text-sm sm:text-base font-extrabold text-amber-900 tabular-nums">
                {formatScore(profile.rating)}
              </div>
            </div>
            <div className="rounded-xl bg-[#F5EFE4] px-1.5 py-2">
              <div className="text-[11px] text-stone-500">برد</div>
              <div className="mt-0.5 text-sm sm:text-base font-extrabold text-teal-900 tabular-nums">
                {toPersianNumber(profile.wins)}
              </div>
            </div>
            <div className="rounded-xl bg-[#F5EFE4] px-1.5 py-2">
              <div className="text-[11px] text-stone-500">باخت</div>
              <div className="mt-0.5 text-sm sm:text-base font-extrabold text-red-900 tabular-nums">
                {toPersianNumber(profile.losses)}
              </div>
            </div>
            <div className="rounded-xl bg-[#F5EFE4] px-1.5 py-2">
              <div className="text-[11px] text-stone-500">معماها</div>
              <div className="mt-0.5 text-sm sm:text-base font-extrabold text-stone-900 tabular-nums">
                {toPersianNumber(displayedPuzzlesSolved)}/۵۰
              </div>
            </div>
          </div>

          {/* Feedback / Error Alert */}
          {feedback && (
            <div
              role="status"
              className={`rounded-xl px-3.5 py-2.5 text-xs sm:text-sm border ${
                feedback.type === 'error'
                  ? 'bg-red-50 border-red-300 text-red-900'
                  : feedback.type === 'success'
                  ? 'bg-teal-50 border-teal-300 text-teal-950'
                  : 'bg-amber-50/90 border-amber-300/80 text-amber-950'
              }`}
            >
              <p className="leading-5 font-medium">{feedback.text}</p>
              {feedback.suggestions && feedback.suggestions.length > 0 && (
                <div className="mt-2 flex flex-wrap items-center gap-1.5">
                  <span className="text-[11px] text-stone-600">نام‌های پیشنهادی:</span>
                  {feedback.suggestions.map((suggestion) => (
                    <button
                      key={suggestion}
                      type="button"
                      onClick={() => setUsernameInput(suggestion)}
                      className="px-2.5 py-1 rounded-lg bg-white border border-red-300 hover:bg-red-100/60 text-xs font-semibold text-stone-900 transition-colors cursor-pointer"
                    >
                      {suggestion}
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Username & Guest Login Form */}
          <form onSubmit={handleSubmit} className="space-y-3">
            <div>
              <div className="flex items-center justify-between mb-1">
                <label
                  htmlFor="profile-username-input"
                  className="text-xs sm:text-sm font-bold text-stone-800"
                >
                  نام نمایشی / نام کاربری (حساب مهمان)
                </label>
                <span className="text-[11px] text-stone-500">بدون نیاز به ایمیل</span>
              </div>
              <div className="flex items-center gap-2">
                <input
                  id="profile-username-input"
                  type="text"
                  maxLength={24}
                  value={usernameInput}
                  onChange={(e) => setUsernameInput(e.target.value)}
                  placeholder="مثلاً سهراب یا رستم_زواره"
                  className="flex-1 min-w-0 min-h-[44px] px-3.5 py-2 rounded-xl bg-white border border-stone-900/18 text-stone-900 text-sm focus:outline-none focus:ring-2 focus:ring-teal-700"
                />
                <button
                  type="submit"
                  disabled={isSyncing}
                  className="min-h-[44px] inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-teal-800 hover:bg-teal-900 active:scale-[0.98] disabled:opacity-60 text-white font-bold text-xs sm:text-sm transition-all cursor-pointer whitespace-nowrap shrink-0"
                >
                  <Save className="w-4 h-4 shrink-0" />
                  <span>ذخیره</span>
                </button>
              </div>
            </div>

            {/* 15 Local Avatar Selector */}
            <div className="pt-1 border-t border-stone-900/10">
              <div className="flex items-center justify-between mb-2">
                <span className="text-xs sm:text-sm font-bold text-stone-800">
                  انتخاب آواتار محلی (۱۵ نشان سنتی)
                </span>
                <span className="text-xs font-medium text-teal-900">{activeAvatar.label}</span>
              </div>

              <div className="grid grid-cols-5 gap-2">
                {PROFILE_AVATARS.map((item) => {
                  const isSelected = selectedAvatarId === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setSelectedAvatarId(item.id)}
                      aria-label={item.label}
                      aria-pressed={isSelected}
                      title={item.label}
                      className={`group relative aspect-square min-h-[46px] p-1 rounded-2xl border-2 transition-all cursor-pointer active:scale-95 flex items-center justify-center ${
                        isSelected
                          ? 'border-teal-800 bg-teal-900/10 ring-2 ring-amber-500/60 shadow-sm'
                          : 'border-stone-900/12 bg-white/75 hover:border-amber-700/50'
                      }`}
                    >
                      <AvatarBadge
                        avatarId={item.id}
                        sizeClass="w-full h-full"
                        alt={item.label}
                        className="rounded-xl border-none shadow-none"
                      />
                    </button>
                  );
                })}
              </div>
            </div>
          </form>

          {/* Automatic Sync Notice & Switch Account Action */}
          <div className="pt-2 border-t border-stone-900/10 space-y-2.5">
            <div className="rounded-xl bg-[#F5EFE4] border border-stone-900/10 px-3.5 py-2.5 flex items-center gap-2 text-xs text-stone-700">
              {syncStatus === 'syncing' ? (
                <RefreshCw className="w-4 h-4 text-teal-800 animate-spin shrink-0" />
              ) : syncStatus === 'synced' ? (
                <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
              ) : syncStatus === 'offline' || syncStatus === 'unconfigured' ? (
                <CloudOff className="w-4 h-4 text-amber-800 shrink-0" />
              ) : (
                <Cloud className="w-4 h-4 text-teal-800 shrink-0" />
              )}
              <span className="leading-5">
                {syncStatus === 'syncing'
                  ? 'امتیازات و رکوردهای محلی شما به‌صورت خودکار در حال همگام‌سازی با سرور هستند...'
                  : syncStatus === 'offline'
                  ? 'در حال حاضر آفلاین هستید؛ به محض اتصال اینترنت، امتیازات محلی به‌صورت خودکار همگام‌سازی می‌شوند.'
                  : 'همگام‌سازی امتیازات و رکوردهای محلی (مرحله‌ای، تک‌نفره و آنلاین) به‌صورت خودکار انجام می‌شود.'}
              </span>
            </div>

            {!confirmReset ? (
              <button
                type="button"
                disabled={isSyncing}
                onClick={() => setConfirmReset(true)}
                className="w-full min-h-[42px] inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl border border-stone-900/15 bg-[#F5EFE4] hover:bg-stone-200/70 active:scale-[0.98] text-stone-700 font-semibold text-xs transition-all cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5 shrink-0" />
                <span>خروج / تغییر حساب کاربری</span>
              </button>
            ) : (
              <div className="rounded-xl border border-red-300 bg-red-50/90 p-3 space-y-2">
                <p className="text-xs text-red-950 font-medium leading-5">
                  با تغییر حساب، یک شناسه مهمان جدید برای شما ساخته می‌شود (مراحل آفلاین ذخیره شده روی دستگاه باقی می‌مانند). ادامه می‌دهید؟
                </p>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setConfirmReset(false);
                      onSwitchAccount();
                    }}
                    className="min-h-[40px] rounded-xl bg-red-800 hover:bg-red-900 text-white text-xs font-bold cursor-pointer"
                  >
                    بله، حساب جدید بساز
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmReset(false)}
                    className="min-h-[40px] rounded-xl border border-stone-900/15 bg-white text-stone-800 text-xs font-semibold cursor-pointer"
                  >
                    انصراف
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
