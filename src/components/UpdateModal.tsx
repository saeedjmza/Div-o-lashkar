import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Download,
  ExternalLink,
  Loader2,
  RefreshCw,
  Settings,
  ShieldAlert,
  WifiOff,
  X,
} from 'lucide-react';
import { toPersianNumber } from '../game/engine';
import {
  DownloadProgressEvent,
  UpdateCheckResult,
  applyWebUpdate,
  cancelAndroidUpdateDownload,
  downloadAndInstallAndroidUpdate,
  formatBytesToMB,
  isNativeAndroidApp,
  openInstallPermissionSettings,
} from '../services/appUpdater';

interface UpdateModalProps {
  isOpen: boolean;
  isChecking: boolean;
  result: UpdateCheckResult | null;
  onCheckAgain: () => void;
  onClose: () => void;
}

type InstallPhase = 'idle' | 'downloading' | 'installing' | 'permission-required' | 'error';

function toPersianVersion(version: string): string {
  return version.replace(/\d/g, (d) => toPersianNumber(Number(d)));
}

function formatReleaseDate(iso?: string): string {
  if (!iso) return '';
  try {
    return new Intl.DateTimeFormat('fa-IR', {
      year: 'numeric',
      month: 'long',
      day: 'numeric',
    }).format(new Date(iso));
  } catch {
    return '';
  }
}

export const UpdateModal: React.FC<UpdateModalProps> = ({
  isOpen,
  isChecking,
  result,
  onCheckAgain,
  onClose,
}) => {
  const [installPhase, setInstallPhase] = useState<InstallPhase>('idle');
  const [progressEvent, setProgressEvent] = useState<DownloadProgressEvent | null>(null);
  const [installError, setInstallError] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) {
      if (installPhase !== 'downloading') {
        setInstallPhase('idle');
        setProgressEvent(null);
        setInstallError(null);
      }
    }
  }, [isOpen, installPhase]);

  if (!isOpen) return null;

  const isAndroid = isNativeAndroidApp();
  const isDownloading = installPhase === 'downloading';

  const handleInstall = async () => {
    if (!result || result.status !== 'update-available') return;

    if (result.channel === 'pwa' && !isAndroid) {
      if (result.release?.apkUrl) {
        // On web with only a GitHub Release notice, link directly instead of SW reload
        return;
      }
      setInstallPhase('installing');
      await applyWebUpdate();
      return;
    }

    if (!result.release?.apkUrl) {
      setInstallPhase('error');
      setInstallError('فایل نصبی APK در این نسخه در دسترس نیست.');
      return;
    }

    setInstallError(null);
    setInstallPhase('downloading');
    setProgressEvent({ status: 'downloading', progress: 0, receivedBytes: 0, totalBytes: result.release.apkSizeBytes ?? 0 });

    try {
      const outcome = await downloadAndInstallAndroidUpdate(result.release, (evt) => {
        setProgressEvent(evt);
        if (evt.status === 'installing') {
          setInstallPhase('installing');
        }
      });

      if (outcome === 'permission-required') {
        setInstallPhase('permission-required');
      } else if (outcome === 'cancelled') {
        setInstallPhase('idle');
        setProgressEvent(null);
      } else {
        setInstallPhase('installing');
      }
    } catch {
      setInstallPhase('error');
      setInstallError('دانلود یا اجرای فایل به‌روزرسانی ناموفق بود. لطفاً اتصال اینترنت را بررسی کرده و دوباره تلاش کنید.');
    }
  };

  const handleOpenSettings = async () => {
    try {
      await openInstallPermissionSettings();
    } catch {
      setInstallError('امکان باز کردن تنظیمات مجوز نصب فراهم نشد.');
    }
  };

  const handleCancelDownload = async () => {
    await cancelAndroidUpdateDownload();
    setInstallPhase('idle');
    setProgressEvent(null);
  };

  const release = result && 'release' in result ? result.release : undefined;
  const currentVersionLabel = result ? toPersianVersion(result.currentVersion) : '—';
  const newVersionLabel = release ? toPersianVersion(release.version) : '';
  const hasWebOnlyReleaseLink =
    !isAndroid && result?.status === 'update-available' && Boolean(release?.apkUrl);

  return (
    <div
      dir="rtl"
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-stone-950/60 backdrop-blur-[2px] sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="بررسی به‌روزرسانی برنامه"
      onClick={() => {
        if (!isDownloading) onClose();
      }}
    >
      <div
        className="animate-panel-enter w-full max-w-md max-h-[90dvh] rounded-t-3xl sm:rounded-3xl bg-[#FAF6EE] border-t sm:border border-amber-900/20 shadow-2xl flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="bg-gradient-to-l from-[#24160e] via-[#341f14] to-[#1a3f3d] px-4 sm:px-5 pt-3 pb-3.5 text-white border-b border-amber-500/25 shrink-0">
          <div className="flex justify-center sm:hidden mb-2">
            <span className="w-10 h-1 rounded-full bg-white/25" aria-hidden="true" />
          </div>
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-10 h-10 rounded-xl bg-white/10 border border-amber-300/35 flex items-center justify-center shrink-0">
                <Download className="w-5 h-5 text-amber-300" />
              </div>
              <div className="min-w-0">
                <h2 className="font-display-fa text-lg sm:text-xl font-bold text-amber-50 truncate">
                  به‌روزرسانی برنامه
                </h2>
                <p className="text-[11px] text-amber-100/80 tabular-nums">
                  نسخه فعلی:{' '}
                  <span dir="ltr" className="inline-block">
                    {currentVersionLabel}
                  </span>
                </p>
              </div>
            </div>

            <button
              type="button"
              disabled={isDownloading}
              onClick={onClose}
              aria-label="بستن"
              className="min-h-[42px] min-w-[42px] inline-flex items-center justify-center rounded-full text-amber-100/80 hover:bg-white/10 disabled:opacity-40 transition-colors cursor-pointer shrink-0"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="overflow-y-auto p-4 sm:p-5 space-y-4">
          {isChecking && (
            <div className="rounded-2xl bg-[#F5EFE4] border border-stone-900/10 p-6 text-center space-y-2.5">
              <Loader2 className="w-8 h-8 text-teal-800 animate-spin mx-auto" />
              <p className="text-sm font-bold text-stone-900">در حال بررسی نسخه جدید...</p>
              <p className="text-xs text-stone-600">لطفاً چند لحظه صبر کنید.</p>
            </div>
          )}

          {!isChecking && result?.status === 'offline' && (
            <div className="rounded-2xl bg-amber-50/90 border border-amber-300/70 p-5 text-center space-y-2.5">
              <WifiOff className="w-8 h-8 text-amber-800 mx-auto" />
              <p className="text-sm font-bold text-stone-900">عدم اتصال به اینترنت</p>
              <p className="text-xs text-stone-700 leading-5">{result.message}</p>
            </div>
          )}

          {!isChecking && result?.status === 'unconfigured' && (
            <div className="rounded-2xl bg-[#F5EFE4] border border-stone-900/12 p-5 text-center space-y-2.5">
              <AlertCircle className="w-8 h-8 text-amber-800 mx-auto" />
              <p className="text-sm font-bold text-stone-900">بررسی خودکار در این نسخه تنظیم نشده است</p>
              <p className="text-xs text-stone-700 leading-6">{result.message}</p>
            </div>
          )}

          {!isChecking && result?.status === 'error' && (
            <div className="rounded-2xl bg-red-50/90 border border-red-200 p-5 text-center space-y-2.5">
              <AlertCircle className="w-8 h-8 text-red-800 mx-auto" />
              <p className="text-sm font-bold text-stone-900">خطا در بررسی به‌روزرسانی</p>
              <p className="text-xs text-stone-700 leading-5">{result.message}</p>
              {result.releasesUrl && (
                <a
                  href={result.releasesUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-teal-900 underline underline-offset-4 pt-1"
                >
                  <span>مشاهده دستی نسخه‌ها در گیتهاب</span>
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
              )}
            </div>
          )}

          {!isChecking && result?.status === 'up-to-date' && (
            <div className="rounded-2xl bg-emerald-50/80 border border-emerald-200 p-5 text-center space-y-2">
              <CheckCircle2 className="w-9 h-9 text-emerald-700 mx-auto" />
              <p className="text-sm font-bold text-stone-900">برنامه شما به‌روز است</p>
              <p className="text-xs text-stone-700 leading-5">
                {result.message || 'شما از آخرین نسخه «دیو و لشکر» استفاده می‌کنید.'}
              </p>
            </div>
          )}

          {!isChecking && result?.status === 'update-available' && (
            <div className="space-y-3.5">
              <div className="rounded-2xl bg-teal-50/85 border border-teal-700/25 p-4 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-bold text-teal-950">
                    {release ? (
                      <>
                        نسخه جدید{' '}
                        <span dir="ltr" className="inline-block tabular-nums">
                          {newVersionLabel}
                        </span>{' '}
                        آماده است
                      </>
                    ) : (
                      'نسخه جدید وب آماده است'
                    )}
                  </span>
                  {release?.apkSizeBytes ? (
                    <span className="text-[11px] font-semibold text-teal-900 bg-white/80 px-2 py-0.5 rounded-lg border border-teal-700/20 shrink-0 tabular-nums">
                      {formatBytesToMB(release.apkSizeBytes)}
                    </span>
                  ) : null}
                </div>

                {release?.publishedAt && (
                  <p className="text-[11px] text-stone-600">
                    تاریخ انتشار: {formatReleaseDate(release.publishedAt)}
                  </p>
                )}

                {release?.notes ? (
                  <div className="pt-2 border-t border-teal-800/15 text-xs leading-6 text-stone-700 whitespace-pre-line max-h-40 overflow-y-auto">
                    {release.notes}
                  </div>
                ) : (
                  <p className="text-xs text-stone-700 leading-5">
                    شامل بهبودها، رفع اشکالات و آخرین تغییرات بازی دیو و لشکر.
                  </p>
                )}
              </div>

              {installPhase === 'downloading' && (
                <div className="rounded-2xl bg-[#F5EFE4] border border-stone-900/12 p-4 space-y-2.5">
                  <div className="flex items-center justify-between text-xs font-semibold text-stone-800">
                    <span>در حال دانلود فایل به‌روزرسانی...</span>
                    <span className="tabular-nums">
                      {progressEvent && progressEvent.progress > 0
                        ? `${toPersianNumber(progressEvent.progress)}٪`
                        : '—'}
                    </span>
                  </div>
                  <div className="w-full h-2.5 rounded-full bg-stone-900/12 overflow-hidden">
                    <div
                      className="h-full bg-teal-800 transition-all duration-150 rounded-full"
                      style={{
                        width: `${Math.max(4, Math.min(100, progressEvent?.progress ?? 0))}%`,
                      }}
                    />
                  </div>
                  {progressEvent && progressEvent.totalBytes > 0 && (
                    <div className="text-[11px] text-stone-600 text-left tabular-nums" dir="ltr">
                      {formatBytesToMB(progressEvent.receivedBytes)} /{' '}
                      {formatBytesToMB(progressEvent.totalBytes)}
                    </div>
                  )}
                </div>
              )}

              {installPhase === 'installing' && (
                <div className="rounded-2xl bg-teal-50 border border-teal-300 p-4 flex items-center gap-2.5 text-xs font-medium text-teal-950">
                  <Loader2 className="w-4 h-4 text-teal-800 animate-spin shrink-0" />
                  <span>
                    {isAndroid
                      ? 'فایل دانلود شد؛ در حال باز کردن نصب‌کننده اندروید...'
                      : 'در حال اعمال نسخه جدید و بارگذاری مجدد...'}
                  </span>
                </div>
              )}

              {installPhase === 'permission-required' && (
                <div className="rounded-2xl bg-amber-50 border border-amber-300 p-4 space-y-2.5">
                  <div className="flex items-start gap-2 text-xs text-amber-950 leading-5">
                    <ShieldAlert className="w-4 h-4 text-amber-800 shrink-0 mt-0.5" />
                    <p>
                      برای نصب آپدیت از درون برنامه، یک‌بار اجازه <strong>«نصب از منابع ناشناخته»</strong> را برای «دیو و لشکر» فعال کنید و سپس روی «تلاش مجدد نصب» بزنید.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={handleOpenSettings}
                    className="w-full min-h-[42px] inline-flex items-center justify-center gap-1.5 rounded-xl border border-amber-700/35 bg-white hover:bg-amber-100/60 text-xs font-bold text-amber-950 cursor-pointer"
                  >
                    <Settings className="w-4 h-4" />
                    <span>باز کردن تنظیمات مجوز نصب</span>
                  </button>
                </div>
              )}

              {installPhase === 'error' && installError && (
                <div className="rounded-2xl bg-red-50 border border-red-200 p-3.5 text-xs text-red-900 leading-5">
                  {installError}
                </div>
              )}
            </div>
          )}

          {/* Action Buttons */}
          <div className="pt-1 flex flex-col gap-2">
            {!isChecking && result?.status === 'update-available' && (
              <>
                {installPhase === 'downloading' ? (
                  <button
                    type="button"
                    onClick={handleCancelDownload}
                    className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl border border-stone-900/15 bg-[#F5EFE4] hover:bg-stone-200/70 text-stone-800 font-bold text-sm cursor-pointer"
                  >
                    <span>لغو دانلود</span>
                  </button>
                ) : hasWebOnlyReleaseLink && release?.apkUrl ? (
                  <a
                    href={release.apkUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="w-full min-h-[46px] inline-flex items-center justify-center gap-2 rounded-xl bg-teal-800 hover:bg-teal-900 text-white font-bold text-sm shadow-sm transition-all"
                  >
                    <Download className="w-4 h-4" />
                    <span>دریافت فایل نصب اندروید (APK)</span>
                  </a>
                ) : release && !release.apkUrl ? (
                  <a
                    href={release.htmlUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="w-full min-h-[46px] inline-flex items-center justify-center gap-2 rounded-xl bg-teal-800 hover:bg-teal-900 text-white font-bold text-sm shadow-sm transition-all"
                  >
                    <ExternalLink className="w-4 h-4" />
                    <span>مشاهده نسخه جدید در گیتهاب</span>
                  </a>
                ) : (
                  <button
                    type="button"
                    disabled={installPhase === 'installing'}
                    onClick={handleInstall}
                    className="w-full min-h-[46px] inline-flex items-center justify-center gap-2 rounded-xl bg-teal-800 hover:bg-teal-900 disabled:opacity-60 text-white font-bold text-sm shadow-sm transition-all cursor-pointer"
                  >
                    <Download className="w-4 h-4" />
                    <span>
                      {installPhase === 'permission-required' || installPhase === 'error'
                        ? 'تلاش مجدد دانلود و نصب'
                        : isAndroid
                        ? 'دانلود و نصب آپدیت'
                        : 'به‌روزرسانی و بارگذاری مجدد'}
                    </span>
                  </button>
                )}
              </>
            )}

            {installPhase !== 'downloading' && (
              <button
                type="button"
                disabled={isChecking}
                onClick={onCheckAgain}
                className="w-full min-h-[42px] inline-flex items-center justify-center gap-1.5 rounded-xl border border-stone-900/15 bg-[#F5EFE4] hover:bg-stone-200/70 disabled:opacity-50 text-stone-800 font-semibold text-xs sm:text-sm cursor-pointer"
              >
                <RefreshCw className={`w-4 h-4 ${isChecking ? 'animate-spin' : ''}`} />
                <span>بررسی مجدد</span>
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
