import React, { useState } from 'react';
import {
  ArrowLeft,
  ArrowLeftRight,
  ArrowRight,
  BookOpen,
  Bot,
  CheckCircle2,
  Cloud,
  CloudOff,
  Flame,
  Globe,
  Landmark,
  Layers,
  Play,
  RefreshCw,
  Shield,
  Trophy,
  Users,
  WifiOff,
} from 'lucide-react';
import { toPersianNumber } from '../game/engine';
import { AIDifficulty, GameMode, PlayerSide } from '../game/types';
import { getBuildVersion } from '../services/appUpdater';
import { PlayerProfile, deriveSyncStatus } from '../services/authProfile';
import { AvatarBadge } from './AvatarBadge';
import { PWAInstallButton } from './PWAInstallButton';
import { ZavarehBackdrop } from './ZavarehBackdrop';

export type SetupStep = 'splash' | 'mode' | 'players' | 'difficulty';

interface SetupWizardProps {
  step: SetupStep;
  mode: GameMode;
  humanSide: PlayerSide;
  difficulty: AIDifficulty;
  player1Name: string;
  player2Name: string;
  player1Side: PlayerSide;
  profile: PlayerProfile;
  isProfileSyncing: boolean;
  onStepChange: (step: SetupStep) => void;
  onModeChange: (mode: GameMode) => void;
  onHumanSideChange: (side: PlayerSide) => void;
  onDifficultyChange: (difficulty: AIDifficulty) => void;
  onPlayer1NameChange: (name: string) => void;
  onPlayer2NameChange: (name: string) => void;
  onSwapTwoPlayerSides: () => void;
  onOpenProfile: () => void;
  onOpenOnlinePlay: (preferredSide: PlayerSide) => void;
  onOpenRules: () => void;
  onOpenAboutZavareh: () => void;
  onOpenLeaderboard: () => void;
  onOpenStages: () => void;
  appVersion?: string;
  latestVersion?: string;
  hasUpdateAvailable?: boolean;
  onCheckUpdates?: () => void;
  onStartGame: () => void;
}

const LOGO_URL = '/pwa-192x192.png';
const SPLASH_URL = '/assets/aistudio/IMG_20261217_195054_998_5a8f0ce4.jpg';

const IwanArchOrnament: React.FC = () => (
  <svg
    viewBox="0 0 360 28"
    className="w-full h-6 text-amber-800/35"
    fill="none"
    aria-hidden="true"
  >
    <line x1="0" y1="18" x2="132" y2="18" stroke="currentColor" strokeWidth="1" />
    <line x1="228" y1="18" x2="360" y2="18" stroke="currentColor" strokeWidth="1" />
    {/* Pointed Four-Iwan Arch Crest */}
    <path
      d="M 136 18 Q 160 18 180 3 Q 200 18 224 18"
      stroke="currentColor"
      strokeWidth="1.6"
      fill="rgba(15, 118, 110, 0.08)"
    />
    <circle cx="180" cy="14" r="3.5" fill="#0f766e" fillOpacity="0.45" />
    <circle cx="154" cy="18" r="2" fill="currentColor" />
    <circle cx="206" cy="18" r="2" fill="currentColor" />
  </svg>
);

export const SetupWizard: React.FC<SetupWizardProps> = ({
  step,
  mode,
  humanSide,
  difficulty,
  player1Name,
  player2Name,
  player1Side,
  profile,
  isProfileSyncing,
  onStepChange,
  onModeChange,
  onHumanSideChange,
  onDifficultyChange,
  onPlayer1NameChange,
  onPlayer2NameChange,
  onSwapTwoPlayerSides,
  onOpenProfile,
  onOpenOnlinePlay,
  onOpenRules,
  onOpenAboutZavareh,
  onOpenLeaderboard,
  onOpenStages,
  appVersion,
  latestVersion,
  hasUpdateAvailable = false,
  onCheckUpdates,
  onStartGame,
}) => {
  const [logoFailed, setLogoFailed] = useState(false);
  const [splashFailed, setSplashFailed] = useState(false);

  const player2Side: PlayerSide = player1Side === 'lashkar' ? 'div' : 'lashkar';
  const syncStatus = deriveSyncStatus(profile, isProfileSyncing);

  const renderSyncIcon = () => {
    if (syncStatus === 'syncing') return <RefreshCw className="w-3 h-3 text-amber-300 animate-spin shrink-0" />;
    if (syncStatus === 'synced') return <CheckCircle2 className="w-3 h-3 text-emerald-300 shrink-0" />;
    if (syncStatus === 'idle') return <Cloud className="w-3 h-3 text-teal-200 shrink-0" />;
    if (syncStatus === 'offline') return <CloudOff className="w-3 h-3 text-amber-200 shrink-0" />;
    return <WifiOff className="w-3 h-3 text-stone-300 shrink-0" />;
  };

  if (step === 'splash') {
    return (
      <div className="relative h-dvh w-full overflow-hidden flex items-center justify-center p-2.5 sm:p-4">
        <ZavarehBackdrop />

        <div
          className="animate-panel-enter relative w-full max-h-full rounded-3xl bg-[#FAF6EE]/95 backdrop-blur-sm border border-amber-900/18 shadow-[0_24px_60px_-18px_rgba(45,28,16,0.34)] flex flex-col overflow-hidden"
          style={{ maxWidth: 'min(36rem, max(17.5rem, calc(41dvh * 4 / 3)))' }}
        >
          {/* Full Uncropped 4:3 Rectangular Splash Artwork Matching Card Width */}
          <div className="relative w-full aspect-[4/3] overflow-hidden shrink-0 bg-[#24160e]">
            {!splashFailed ? (
              <img
                src={SPLASH_URL}
                alt="نمای سنتی شهر زواره و تخته بازی دیو و لشکر"
                referrerPolicy="no-referrer"
                onError={() => setSplashFailed(true)}
                className="w-full h-full block object-cover"
              />
            ) : (
              <div className="w-full h-full flex flex-col items-center justify-center bg-gradient-to-br from-[#214e54] via-[#1b3a3f] to-[#362116] text-amber-100 p-6 text-center">
                <Shield className="w-12 h-12 text-amber-300 mb-3" />
                <span className="font-display-fa text-3xl font-bold">دیو و لشکر</span>
              </div>
            )}

            {/* Animated Floating Turquoise Fountain Crest */}
            <svg
              viewBox="0 0 120 120"
              className="animate-spin-slow absolute top-2.5 left-2.5 w-10 h-10 sm:w-12 sm:h-12 text-amber-200/45 pointer-events-none"
              fill="none"
              aria-hidden="true"
            >
              {Array.from({ length: 8 }).map((_, idx) => (
                <path
                  key={`splash-lobe-${idx}`}
                  transform={`rotate(${idx * 45} 60 60)`}
                  d="M 60 14 C 70 14, 74 26, 68 34 C 63 39, 57 39, 52 34 C 46 26, 50 14, 60 14 Z"
                  stroke="currentColor"
                  strokeWidth="1.2"
                  fill="rgba(15, 118, 110, 0.25)"
                />
              ))}
            </svg>
          </div>

          {/* Dedicated Title & App Icon Bar (never overlaps the board artwork) */}
          <div className="px-3.5 sm:px-5 py-2 sm:py-2.5 bg-gradient-to-l from-[#24160e] via-[#341f14] to-[#1a3f3d] border-y border-amber-500/25 flex items-center gap-3 shrink-0">
            <div className="relative w-11 h-11 sm:w-13 sm:h-13 rounded-2xl overflow-hidden border border-amber-300/75 shadow-lg bg-[#24160e] shrink-0">
              {!logoFailed ? (
                <img
                  src={LOGO_URL}
                  alt="آیکون دیو و لشکر"
                  onError={() => setLogoFailed(true)}
                  className="w-full h-full object-cover"
                />
              ) : (
                <div className="w-full h-full flex items-center justify-center text-amber-300">
                  <Shield className="w-6 h-6" />
                </div>
              )}
            </div>

            <div className="text-white min-w-0 flex-1">
              <h1 className="font-display-fa text-xl sm:text-3xl font-bold leading-tight text-amber-50 truncate">
                دیو و لشکر
              </h1>
              <p className="text-[11px] sm:text-xs text-amber-100/90 truncate">
                بازی فکری و بومی شهر تاریخی زواره
              </p>
            </div>

            <button
              type="button"
              onClick={onOpenProfile}
              aria-label="پروفایل و حساب آنلاین"
              className="min-h-[40px] inline-flex items-center gap-1.5 pl-2.5 pr-1.5 py-1 rounded-xl bg-white/10 hover:bg-white/18 active:scale-95 border border-amber-300/30 text-amber-50 transition-all cursor-pointer shrink-0 max-w-[140px] sm:max-w-[180px]"
            >
              <AvatarBadge
                avatarId={profile.avatarId}
                sizeClass="w-7 h-7"
                className="rounded-lg border-amber-300/60"
              />
              <span className="text-[11px] sm:text-xs font-semibold truncate">
                {profile.username || 'پروفایل'}
              </span>
              {renderSyncIcon()}
            </button>
          </div>

          {/* Startup Actions */}
          <div className="p-3 sm:p-4 space-y-2 min-w-0">
            <div className="hidden sm:block">
              <IwanArchOrnament />
            </div>

            <p className="text-xs sm:text-sm leading-5 sm:leading-6 text-stone-700 text-center sm:text-right">
              نبرد تاکتیکی ۲۵ مهره «لشکر» برای محاصره ۳ «دیو» در دل معماری کهن زواره. بازی را آغاز کنید یا با قوانین و رکوردها آشنا شوید.
            </p>

            <div className="pt-0.5 flex flex-col gap-1.5 sm:gap-2">
              <button
                type="button"
                onClick={() => onStepChange('mode')}
                className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 px-5 py-2 rounded-xl bg-teal-800 hover:bg-teal-900 active:scale-[0.98] text-white font-bold text-sm sm:text-base shadow-md transition-all cursor-pointer"
              >
                <Play className="w-4 h-4 sm:w-5 sm:h-5 fill-current" />
                <span>شروع بازی</span>
              </button>

              <div className="grid grid-cols-3 gap-1.5 sm:gap-2">
                <button
                  type="button"
                  onClick={onOpenRules}
                  className="min-h-[42px] inline-flex items-center justify-center gap-1 px-2 py-1.5 rounded-xl border border-stone-900/15 bg-[#F5EFE4] hover:bg-stone-200/70 active:scale-[0.98] text-stone-800 font-semibold text-[11px] sm:text-xs transition-all cursor-pointer min-w-0"
                >
                  <BookOpen className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-amber-800 shrink-0" />
                  <span className="truncate">راهنمای بازی</span>
                </button>

                <button
                  type="button"
                  onClick={onOpenAboutZavareh}
                  className="min-h-[42px] inline-flex items-center justify-center gap-1 px-2 py-1.5 rounded-xl border border-stone-900/15 bg-[#F5EFE4] hover:bg-stone-200/70 active:scale-[0.98] text-stone-800 font-semibold text-[11px] sm:text-xs transition-all cursor-pointer min-w-0"
                >
                  <Landmark className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-teal-800 shrink-0" />
                  <span className="truncate">درباره زواره</span>
                </button>

                <button
                  type="button"
                  onClick={onOpenLeaderboard}
                  className="min-h-[42px] inline-flex items-center justify-center gap-1 px-2 py-1.5 rounded-xl border border-amber-700/25 bg-amber-50 hover:bg-amber-100/80 active:scale-[0.98] text-amber-900 font-semibold text-[11px] sm:text-xs transition-all cursor-pointer min-w-0"
                >
                  <Trophy className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-amber-700 shrink-0" />
                  <span className="truncate">امتیازات</span>
                </button>
              </div>

              <PWAInstallButton variant="splash" />

              {onCheckUpdates && (
                <button
                  type="button"
                  onClick={onCheckUpdates}
                  className="w-full pt-0.5 inline-flex items-center justify-center gap-1.5 text-[11px] font-medium text-stone-600 hover:text-teal-900 transition-colors cursor-pointer"
                >
                  <RefreshCw className="w-3 h-3 shrink-0" />
                  <span>
                    بررسی به‌روزرسانی · نسخه{' '}
                    <span dir="ltr" className="inline-block tabular-nums">
                      {(appVersion || getBuildVersion()).replace(/\d/g, (d) =>
                        toPersianNumber(Number(d))
                      )}
                    </span>
                  </span>
                  {hasUpdateAvailable && (
                    <span className="inline-flex items-center gap-1 text-amber-800 font-semibold shrink-0">
                      <span
                        className="w-2 h-2 rounded-full bg-amber-600 shrink-0"
                        aria-label="نسخه جدید موجود است"
                      />
                      {latestVersion && (
                        <span>
                          · جدید:{' '}
                          <span dir="ltr" className="inline-block tabular-nums">
                            {latestVersion.replace(/\d/g, (d) =>
                              toPersianNumber(Number(d))
                            )}
                          </span>
                        </span>
                      )}
                    </span>
                  )}
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
    );
  }

  const totalSteps = mode === 'ai' ? 3 : mode === 'local' ? 2 : 2;
  const currentStepNumber = step === 'mode' ? 1 : step === 'players' ? 2 : 3;

  return (
    <div className="relative h-dvh w-full overflow-hidden flex items-center justify-center p-2.5 sm:p-4">
      <ZavarehBackdrop />

      <div
        key={step}
        className="animate-panel-enter relative w-full max-w-xl max-h-full rounded-3xl bg-[#FAF6EE]/95 backdrop-blur-sm border border-amber-900/18 shadow-[0_24px_56px_-20px_rgba(45,28,16,0.28)] flex flex-col overflow-hidden"
      >
        {/* Subtle Top Stucco Arabesque Strip */}
        <div
          className="h-1.5 w-full shrink-0"
          style={{
            background:
              'repeating-linear-gradient(90deg, #0f766e 0px, #0f766e 18px, #b4690e 18px, #b4690e 36px, #7c2d12 36px, #7c2d12 54px)',
            opacity: 0.78,
          }}
          aria-hidden="true"
        />

        {/* Wizard Top Bar */}
        <div className="px-4 py-2.5 border-b border-stone-900/10 flex items-center justify-between gap-2 bg-[#F5EFE4]/80 shrink-0">
          <button
            type="button"
            onClick={() => {
              if (step === 'mode') onStepChange('splash');
              else if (step === 'players') onStepChange('mode');
              else if (step === 'difficulty') onStepChange('players');
            }}
            className="min-h-[40px] inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-xs sm:text-sm font-semibold text-stone-700 hover:bg-stone-900/6 active:scale-95 transition-all cursor-pointer"
          >
            <ArrowRight className="w-4 h-4" />
            <span>مرحله قبل</span>
          </button>

          <div className="flex items-center gap-2">
            <span className="text-xs font-medium text-stone-600 tabular-nums">
              مرحله {currentStepNumber === 1 ? '۱' : currentStepNumber === 2 ? '۲' : '۳'} از{' '}
              {totalSteps === 3 ? '۳' : '۲'}
            </span>
            <button
              type="button"
              onClick={onOpenProfile}
              aria-label="پروفایل و حساب آنلاین"
              className="min-h-[36px] inline-flex items-center gap-1.5 pl-2 pr-1 py-1 rounded-xl border border-amber-900/20 bg-[#FAF6EE] hover:bg-amber-50 active:scale-95 text-xs font-semibold text-stone-800 transition-all cursor-pointer max-w-[130px]"
            >
              <AvatarBadge
                avatarId={profile.avatarId}
                sizeClass="w-6 h-6"
                className="rounded-lg"
              />
              <span className="truncate">{profile.username || 'پروفایل'}</span>
            </button>
          </div>
        </div>

        {/* Step Body */}
        <div className="p-3.5 sm:p-5 min-w-0 overflow-hidden">
          <div className="mb-1.5 hidden sm:block">
            <IwanArchOrnament />
          </div>

          {step === 'mode' && (
            <div className="space-y-3 sm:space-y-4">
              <div>
                <h2 className="font-display-fa text-xl sm:text-2xl font-bold text-stone-900">
                  حالت بازی را انتخاب کنید
                </h2>
                <p className="mt-0.5 text-xs sm:text-sm text-stone-600">
                  نوع رقابت یا بازی مرحله‌ای را برگزینید.
                </p>
              </div>

              <div className="grid grid-cols-1 gap-2 sm:gap-2.5">
                <button
                  type="button"
                  onClick={() => onModeChange('ai')}
                  className={`w-full text-right p-3 sm:p-4 rounded-2xl border-2 transition-all cursor-pointer active:scale-[0.99] flex items-center gap-3 min-w-0 ${
                    mode === 'ai'
                      ? 'border-teal-800 bg-teal-900/7 shadow-sm'
                      : 'border-stone-900/12 bg-white/65 hover:border-stone-900/25'
                  }`}
                >
                  <div
                    className={`w-10 h-10 sm:w-11 sm:h-11 rounded-xl flex items-center justify-center shrink-0 ${
                      mode === 'ai' ? 'bg-teal-800 text-white' : 'bg-stone-200/80 text-stone-700'
                    }`}
                  >
                    <Bot className="w-5 h-5 sm:w-6 sm:h-6" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="font-bold text-sm sm:text-base text-stone-900">
                      بازی تک‌نفره (مقابل هوش مصنوعی)
                    </div>
                    <div className="mt-0.5 text-[11px] sm:text-xs leading-4 text-stone-600">
                      انتخاب تیم لشکر یا دیو در سه سطح آسان، متوسط و سخت
                    </div>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => onModeChange('local')}
                  className={`w-full text-right p-3 sm:p-4 rounded-2xl border-2 transition-all cursor-pointer active:scale-[0.99] flex items-center gap-3 min-w-0 ${
                    mode === 'local'
                      ? 'border-teal-800 bg-teal-900/7 shadow-sm'
                      : 'border-stone-900/12 bg-white/65 hover:border-stone-900/25'
                  }`}
                >
                  <div
                    className={`w-10 h-10 sm:w-11 sm:h-11 rounded-xl flex items-center justify-center shrink-0 ${
                      mode === 'local' ? 'bg-teal-800 text-white' : 'bg-stone-200/80 text-stone-700'
                    }`}
                  >
                    <Users className="w-5 h-5 sm:w-6 sm:h-6" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="font-bold text-sm sm:text-base text-stone-900">
                      بازی دونفره (روی یک سیستم)
                    </div>
                    <div className="mt-0.5 text-[11px] sm:text-xs leading-4 text-stone-600">
                      رقابت نوبتی دو بازیکن با نام و نقش دلخواه
                    </div>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => onModeChange('stages')}
                  className={`w-full text-right p-3 sm:p-4 rounded-2xl border-2 transition-all cursor-pointer active:scale-[0.99] flex items-center gap-3 min-w-0 ${
                    mode === 'stages'
                      ? 'border-amber-700 bg-amber-700/10 shadow-sm'
                      : 'border-stone-900/12 bg-white/65 hover:border-stone-900/25'
                  }`}
                >
                  <div
                    className={`w-10 h-10 sm:w-11 sm:h-11 rounded-xl flex items-center justify-center shrink-0 ${
                      mode === 'stages' ? 'bg-amber-700 text-white' : 'bg-stone-200/80 text-stone-700'
                    }`}
                  >
                    <Layers className="w-5 h-5 sm:w-6 sm:h-6" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="font-bold text-sm sm:text-base text-stone-900">
                      بازی مرحله‌ای (۵۰ معمای محاصره)
                    </div>
                    <div className="mt-0.5 text-[11px] sm:text-xs leading-4 text-stone-600">
                      ۵۰ مرحله از آسان تا استادانه در ۵ دسته ۱۰تایی
                    </div>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => onModeChange('online')}
                  className={`w-full text-right p-3 sm:p-4 rounded-2xl border-2 transition-all cursor-pointer active:scale-[0.99] flex items-center gap-3 min-w-0 ${
                    mode === 'online'
                      ? 'border-[#24160e] bg-[#24160e]/8 shadow-sm'
                      : 'border-stone-900/12 bg-white/65 hover:border-stone-900/25'
                  }`}
                >
                  <div
                    className={`w-10 h-10 sm:w-11 sm:h-11 rounded-xl flex items-center justify-center shrink-0 ${
                      mode === 'online' ? 'bg-[#24160e] text-amber-300' : 'bg-stone-200/80 text-stone-700'
                    }`}
                  >
                    <Globe className="w-5 h-5 sm:w-6 sm:h-6" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="font-bold text-sm sm:text-base text-stone-900">
                      بازی آنلاین (حریف تصادفی)
                    </div>
                    <div className="mt-0.5 text-[11px] sm:text-xs leading-4 text-stone-600">
                      رقابت نوبتی زنده با بازیکنان واقعی و رتبه‌بندی Elo
                    </div>
                  </div>
                </button>
              </div>

              <button
                type="button"
                onClick={() => {
                  if (mode === 'stages') {
                    onOpenStages();
                  } else {
                    onStepChange('players');
                  }
                }}
                className="w-full min-h-[48px] inline-flex items-center justify-center gap-2 px-6 py-2.5 rounded-xl bg-teal-800 hover:bg-teal-900 active:scale-[0.98] text-white font-bold text-sm sm:text-base transition-all cursor-pointer"
              >
                <span>
                  {mode === 'online'
                    ? 'مرحله بعد: انتخاب نقش'
                    : mode === 'stages'
                    ? 'ورود به فهرست ۵۰ مرحله'
                    : 'مرحله بعد: نام و نقش'}
                </span>
                <ArrowLeft className="w-4 h-4" />
              </button>
            </div>
          )}

          {step === 'players' && mode === 'online' && (
            <div className="space-y-3 sm:space-y-4">
              <div>
                <h2 className="font-display-fa text-xl sm:text-2xl font-bold text-stone-900">
                  نقش خود را در بازی آنلاین انتخاب کنید
                </h2>
                <p className="mt-0.5 text-xs sm:text-sm text-stone-600 leading-5">
                  نقش خود را انتخاب کنید؛ حریف به‌صورت تصادفی از نقش مقابل انتخاب می‌شود. بازی همیشه با نوبت «لشکر» آغاز می‌شود.
                </p>
              </div>

              <div className="grid grid-cols-2 gap-2 sm:gap-3">
                <button
                  type="button"
                  onClick={() => onHumanSideChange('lashkar')}
                  className={`p-3 sm:p-4 rounded-2xl border-2 text-right transition-all cursor-pointer active:scale-[0.99] min-w-0 ${
                    humanSide === 'lashkar'
                      ? 'border-amber-700 bg-amber-700/10 shadow-sm'
                      : 'border-stone-900/12 bg-white/65 hover:border-stone-900/25'
                  }`}
                >
                  <div className="flex items-center gap-1.5 font-bold text-xs sm:text-sm text-amber-900 min-w-0">
                    <Shield className="w-4 h-4 shrink-0" />
                    <span className="truncate">لشکر (۲۵ مهره)</span>
                  </div>
                  <p className="mt-1 text-[11px] sm:text-xs leading-4 sm:leading-5 text-stone-600 line-clamp-2">
                    شروع‌کننده بازی؛ حریف تصادفی شما با نقش «دیو» انتخاب می‌شود.
                  </p>
                </button>

                <button
                  type="button"
                  onClick={() => onHumanSideChange('div')}
                  className={`p-3 sm:p-4 rounded-2xl border-2 text-right transition-all cursor-pointer active:scale-[0.99] min-w-0 ${
                    humanSide === 'div'
                      ? 'border-red-800 bg-red-800/10 shadow-sm'
                      : 'border-stone-900/12 bg-white/65 hover:border-stone-900/25'
                  }`}
                >
                  <div className="flex items-center gap-1.5 font-bold text-xs sm:text-sm text-red-900 min-w-0">
                    <Flame className="w-4 h-4 shrink-0" />
                    <span className="truncate">دیو (۳ مهره)</span>
                  </div>
                  <p className="mt-1 text-[11px] sm:text-xs leading-4 sm:leading-5 text-stone-600 line-clamp-2">
                    شکارچی لشکر؛ حریف تصادفی شما با نقش «لشکر» انتخاب می‌شود.
                  </p>
                </button>
              </div>

              <button
                type="button"
                onClick={() => onOpenOnlinePlay(humanSide)}
                className="w-full min-h-[48px] inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-[#24160e] hover:bg-[#341f14] active:scale-[0.98] border border-amber-500/35 text-amber-100 font-bold text-sm sm:text-base shadow-sm transition-all cursor-pointer"
              >
                <Globe className="w-4 h-4 text-amber-300 shrink-0" />
                <span>
                  ثبت نقش «{humanSide === 'lashkar' ? 'لشکر' : 'دیو'}» و جستجوی حریف
                </span>
              </button>
            </div>
          )}

          {step === 'players' && mode === 'ai' && (
            <div className="space-y-3 sm:space-y-4">
              <div>
                <h2 className="font-display-fa text-xl sm:text-2xl font-bold text-stone-900">
                  نام و نقش خود را انتخاب کنید
                </h2>
                <p className="mt-0.5 text-xs sm:text-sm text-stone-600">
                  بازی همیشه با نوبت «لشکر» آغاز می‌شود.
                </p>
              </div>

              <div>
                <label htmlFor="single-player-name" className="block text-xs font-semibold text-stone-700 mb-1">
                  نام شما
                </label>
                <input
                  id="single-player-name"
                  type="text"
                  maxLength={24}
                  value={player1Name}
                  onChange={(e) => onPlayer1NameChange(e.target.value)}
                  placeholder="مثلاً سهراب"
                  className="w-full min-h-[44px] px-3.5 py-2 rounded-xl bg-white border border-stone-900/18 text-stone-900 text-sm focus:outline-none focus:ring-2 focus:ring-teal-700"
                />
              </div>

              <div>
                <div className="text-xs font-semibold text-stone-700 mb-1.5">انتخاب تیم شما</div>
                <div className="grid grid-cols-2 gap-2 sm:gap-3">
                  <button
                    type="button"
                    onClick={() => onHumanSideChange('lashkar')}
                    className={`p-3 sm:p-4 rounded-2xl border-2 text-right transition-all cursor-pointer active:scale-[0.99] min-w-0 ${
                      humanSide === 'lashkar'
                        ? 'border-amber-700 bg-amber-700/10 shadow-sm'
                        : 'border-stone-900/12 bg-white/65 hover:border-stone-900/25'
                    }`}
                  >
                    <div className="flex items-center gap-1.5 font-bold text-xs sm:text-sm text-amber-900 min-w-0">
                      <Shield className="w-4 h-4 shrink-0" />
                      <span className="truncate">لشکر (۲۵ مهره)</span>
                    </div>
                    <p className="mt-1 text-[11px] sm:text-xs leading-4 sm:leading-5 text-stone-600 line-clamp-2">
                      شروع‌کننده بازی؛ هدف شما محاصره کامل هر ۳ دیو است.
                    </p>
                  </button>

                  <button
                    type="button"
                    onClick={() => onHumanSideChange('div')}
                    className={`p-3 sm:p-4 rounded-2xl border-2 text-right transition-all cursor-pointer active:scale-[0.99] min-w-0 ${
                      humanSide === 'div'
                        ? 'border-red-800 bg-red-800/10 shadow-sm'
                        : 'border-stone-900/12 bg-white/65 hover:border-stone-900/25'
                    }`}
                  >
                    <div className="flex items-center gap-1.5 font-bold text-xs sm:text-sm text-red-900 min-w-0">
                      <Flame className="w-4 h-4 shrink-0" />
                      <span className="truncate">دیو (۳ مهره)</span>
                    </div>
                    <p className="mt-1 text-[11px] sm:text-xs leading-4 sm:leading-5 text-stone-600 line-clamp-2">
                      شکارچی لشکر؛ لشکر را به کمتر از ۱۰ مهره برسانید.
                    </p>
                  </button>
                </div>
              </div>

              <button
                type="button"
                onClick={() => onStepChange('difficulty')}
                className="w-full min-h-[46px] inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-teal-800 hover:bg-teal-900 active:scale-[0.98] text-white font-bold text-sm sm:text-base transition-all cursor-pointer"
              >
                <span>مرحله بعد: انتخاب سطح سختی</span>
                <ArrowLeft className="w-4 h-4" />
              </button>
            </div>
          )}

          {step === 'players' && mode === 'local' && (
            <div className="space-y-3 sm:space-y-4">
              <div>
                <h2 className="font-display-fa text-xl sm:text-2xl font-bold text-stone-900">
                  نام بازیکنان و نقش‌ها
                </h2>
                <p className="mt-0.5 text-xs sm:text-sm text-stone-600">
                  بازی همیشه با نوبت بازیکن «لشکر» آغاز می‌شود.
                </p>
                <p className="mt-1.5 rounded-xl bg-amber-50 border border-amber-300/70 px-3 py-1.5 text-[11px] sm:text-xs text-amber-950 leading-5">
                  قانون بازی دونفره: سه بار تکرار وضعیت و حرکت دو بازیکن باعث پایان بازی با نتیجه مساوی و تقسیم امتیازها می‌شود.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 sm:gap-3">
                <div className="p-3 rounded-2xl bg-white/75 border border-stone-900/12 space-y-2 min-w-0">
                  <div className="flex items-center justify-between text-xs font-bold gap-2">
                    <span className="text-stone-700 truncate">بازیکن اول</span>
                    <span className={`shrink-0 ${player1Side === 'lashkar' ? 'text-amber-800' : 'text-red-800'}`}>
                      {player1Side === 'lashkar' ? 'نقش: لشکر' : 'نقش: دیو'}
                    </span>
                  </div>
                  <input
                    type="text"
                    maxLength={24}
                    value={player1Name}
                    onChange={(e) => onPlayer1NameChange(e.target.value)}
                    placeholder="نام بازیکن اول"
                    className="w-full min-h-[42px] px-3 py-1.5 rounded-xl bg-white border border-stone-900/18 text-stone-900 text-sm focus:outline-none focus:ring-2 focus:ring-teal-700"
                  />
                </div>

                <div className="p-3 rounded-2xl bg-white/75 border border-stone-900/12 space-y-2 min-w-0">
                  <div className="flex items-center justify-between text-xs font-bold gap-2">
                    <span className="text-stone-700 truncate">بازیکن دوم</span>
                    <span className={`shrink-0 ${player2Side === 'lashkar' ? 'text-amber-800' : 'text-red-800'}`}>
                      {player2Side === 'lashkar' ? 'نقش: لشکر' : 'نقش: دیو'}
                    </span>
                  </div>
                  <input
                    type="text"
                    maxLength={24}
                    value={player2Name}
                    onChange={(e) => onPlayer2NameChange(e.target.value)}
                    placeholder="نام بازیکن دوم"
                    className="w-full min-h-[42px] px-3 py-1.5 rounded-xl bg-white border border-stone-900/18 text-stone-900 text-sm focus:outline-none focus:ring-2 focus:ring-teal-700"
                  />
                </div>
              </div>

              <button
                type="button"
                onClick={onSwapTwoPlayerSides}
                className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 px-4 py-2 rounded-xl border border-stone-900/15 bg-[#F5EFE4] hover:bg-stone-200/70 active:scale-[0.98] text-xs sm:text-sm font-semibold text-stone-800 transition-all cursor-pointer"
              >
                <ArrowLeftRight className="w-4 h-4 shrink-0" />
                <span>جابه‌جایی نقش لشکر و دیو</span>
              </button>

              <button
                type="button"
                onClick={onStartGame}
                className="w-full min-h-[46px] inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-teal-800 hover:bg-teal-900 active:scale-[0.98] text-white font-bold text-sm sm:text-base transition-all cursor-pointer"
              >
                <Play className="w-4 h-4 fill-current shrink-0" />
                <span>ورود به صفحه بازی</span>
              </button>
            </div>
          )}

          {step === 'difficulty' && (
            <div className="space-y-3 sm:space-y-4">
              <div>
                <h2 className="font-display-fa text-xl sm:text-2xl font-bold text-stone-900">
                  درجه سختی حریف خودکار
                </h2>
                <p className="mt-0.5 text-xs sm:text-sm text-stone-600">
                  سطح هوش مصنوعی را انتخاب کنید و وارد بازی شوید.
                </p>
              </div>

              <div className="grid grid-cols-1 gap-2 sm:gap-2.5">
                {(
                  [
                    {
                      id: 'easy',
                      title: 'آسان',
                      desc: 'حرکات ساده و سبک؛ مناسب برای یادگیری و بازی آرام',
                    },
                    {
                      id: 'medium',
                      title: 'متوسط',
                      desc: 'تاکتیک متعادل؛ پرش‌ها و تهدیدهای نزدیک را تشخیص می‌دهد',
                    },
                    {
                      id: 'hard',
                      title: 'سخت',
                      desc: 'محاسبه چند حرکت آینده برای محاصره یا شکار دقیق مهره‌ها',
                    },
                  ] as const
                ).map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => onDifficultyChange(item.id)}
                    className={`w-full text-right p-3 sm:p-3.5 rounded-2xl border-2 transition-all cursor-pointer active:scale-[0.99] flex items-center justify-between gap-2.5 min-w-0 ${
                      difficulty === item.id
                        ? 'border-teal-800 bg-teal-900/7 shadow-sm'
                        : 'border-stone-900/12 bg-white/65 hover:border-stone-900/25'
                    }`}
                  >
                    <div className="min-w-0 flex-1">
                      <div className="font-bold text-sm sm:text-base text-stone-900">{item.title}</div>
                      <div className="mt-0.5 text-[11px] sm:text-xs leading-4 text-stone-600">{item.desc}</div>
                    </div>
                    <span
                      className={`w-5 h-5 rounded-full border-2 flex items-center justify-center shrink-0 ${
                        difficulty === item.id ? 'border-teal-800 bg-teal-800' : 'border-stone-400'
                      }`}
                    >
                      {difficulty === item.id && <span className="w-2 h-2 rounded-full bg-white" />}
                    </span>
                  </button>
                ))}
              </div>

              <button
                type="button"
                onClick={onStartGame}
                className="w-full min-h-[46px] inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-teal-800 hover:bg-teal-900 active:scale-[0.98] text-white font-bold text-sm sm:text-base transition-all cursor-pointer"
              >
                <Play className="w-4 h-4 fill-current shrink-0" />
                <span>ورود به صفحه بازی</span>
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
