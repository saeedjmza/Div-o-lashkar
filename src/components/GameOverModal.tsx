import React from 'react';
import {
  ArrowLeft,
  Clock,
  Flame,
  Home,
  Layers,
  RotateCcw,
  Scale,
  Shield,
  Sparkles,
  Star,
  Trophy,
} from 'lucide-react';
import { countRemainingLashkar, toPersianNumber } from '../game/engine';
import { formatDuration, formatScore, getStageTimeLimits } from '../game/records';
import { StageDefinition } from '../game/stages';
import { GameMode, GameState, PlayerSide } from '../game/types';

export interface OnlineMatchSummary {
  mySide: PlayerSide;
  opponentName: string;
  opponentRating: number;
  myNewRating?: number;
  ratingDelta?: number;
  isWinner: boolean;
  isDraw?: boolean;
  wasForfeit: boolean;
}

interface GameOverModalProps {
  mode: GameMode;
  gameState: GameState;
  lashkarName: string;
  divName: string;
  activeStage: StageDefinition | null;
  stageMovesUsed: number;
  elapsedSeconds: number;
  stageFailedByMoveLimit: boolean;
  isNewRecord: boolean;
  stageStars: 1 | 2 | 3 | null;
  recordScore: number | null;
  onlineSummary?: OnlineMatchSummary | null;
  onRestart: () => void;
  onFindNewOnlineMatch?: () => void;
  onNextStage: () => void;
  onOpenStageList: () => void;
  onOpenLeaderboard: () => void;
  onBackToMenu: () => void;
}

export const GameOverModal: React.FC<GameOverModalProps> = ({
  mode,
  gameState,
  lashkarName,
  divName,
  activeStage,
  stageMovesUsed,
  elapsedSeconds,
  stageFailedByMoveLimit,
  isNewRecord,
  stageStars,
  recordScore,
  onlineSummary,
  onRestart,
  onFindNewOnlineMatch,
  onNextStage,
  onOpenStageList,
  onOpenLeaderboard,
  onBackToMenu,
}) => {
  const isOpen =
    Boolean(gameState.winner) ||
    Boolean(gameState.isDraw) ||
    (mode === 'stages' && stageFailedByMoveLimit);
  if (!isOpen) return null;

  const remaining = countRemainingLashkar(gameState.board);
  const formattedTime = formatDuration(elapsedSeconds);

  // Stage Mode UI
  if (mode === 'stages' && activeStage) {
    const isStageWin = gameState.winner === 'lashkar';
    const hasNextStage = activeStage.id < 50;

    const failText =
      gameState.winReason === 'lashkar_depleted'
        ? `تعداد مهره‌های لشکر به ${toPersianNumber(remaining)} عدد رسید (کمتر از ۱۰ مهره) و دیوها پیروز شدند.`
        : gameState.winReason === 'lashkar_blocked'
        ? 'حرکت مجازی برای مهره‌های لشکر باقی نماند.'
        : `تعداد حرکات مجاز (${toPersianNumber(activeStage.maxMoves)} حرکت) به پایان رسید و دیوها هنوز محاصره نشده‌اند.`;

    return (
      <div
        className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-stone-950/55 backdrop-blur-[2px]"
        role="dialog"
        aria-modal="true"
        aria-labelledby="game-over-title"
      >
        <div className="animate-panel-enter w-full max-w-md rounded-3xl bg-[#FAF6EE] border border-stone-900/15 shadow-2xl p-6 sm:p-7 text-center">
          <div
            className={`w-14 h-14 mx-auto rounded-full flex items-center justify-center mb-3 ${
              isStageWin
                ? 'bg-amber-100 text-amber-800 border border-amber-300'
                : 'bg-red-100 text-red-800 border border-red-300'
            }`}
          >
            {isStageWin ? <Trophy className="w-7 h-7" /> : <Flame className="w-7 h-7" />}
          </div>

          <div className="text-xs font-bold text-teal-900">
            مرحله {toPersianNumber(activeStage.id)} · {activeStage.title}
          </div>

          <h2 id="game-over-title" className="mt-1 font-display-fa text-3xl font-bold text-stone-900">
            {isStageWin ? 'مرحله حل شد!' : 'محاصره کامل نشد'}
          </h2>

          {isStageWin && stageStars && (
            <div className="mt-3 flex flex-col items-center gap-1.5">
              <div className="flex items-center justify-center gap-1.5" aria-label={`${stageStars} ستاره`}>
                {[1, 2, 3].map((idx) => (
                  <Star
                    key={idx}
                    className={`w-7 h-7 ${
                      idx <= stageStars ? 'text-amber-500 fill-amber-400' : 'text-stone-300'
                    }`}
                  />
                ))}
              </div>
              {stageStars < 3 && (
                <p className="text-[11px] text-stone-600">
                  شرط ۳ ستاره: حداکثر {toPersianNumber(activeStage.optimalMoves)} حرکت در{' '}
                  <span dir="ltr" className="inline-block font-semibold text-teal-900">
                    {formatDuration(getStageTimeLimits(activeStage).goldSeconds)}
                  </span>
                </p>
              )}
            </div>
          )}

          {isStageWin && isNewRecord && (
            <div className="mt-2.5 inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-amber-100 border border-amber-300 text-amber-900 text-xs font-bold">
              <Sparkles className="w-3.5 h-3.5 shrink-0" />
              <span>
                رکورد جدید: {toPersianNumber(stageMovesUsed)} حرکت در{' '}
                <span dir="ltr" className="inline-block">{formattedTime}</span>
                {recordScore ? ` (${formatScore(recordScore)} امتیاز)` : ''}
              </span>
            </div>
          )}

          <p className="mt-2.5 text-sm leading-6 text-stone-700">
            {isStageWin
              ? `هر سه دیو در ${toPersianNumber(stageMovesUsed)} حرکت و زمان ${formattedTime} کاملاً محاصره شدند.`
              : failText}
          </p>

          <div className="mt-5 grid grid-cols-4 gap-1.5 py-3.5 border-y border-stone-900/10 text-[11px]">
            <div>
              <div className="text-stone-500">حرکت‌ها</div>
              <div className="mt-1 text-base sm:text-lg font-bold text-teal-900 tabular-nums">
                {toPersianNumber(stageMovesUsed)}
              </div>
            </div>
            <div>
              <div className="text-stone-500 flex items-center justify-center gap-0.5">
                <Clock className="w-3 h-3" />
                <span>زمان</span>
              </div>
              <div className="mt-1 text-base sm:text-lg font-bold text-stone-900 tabular-nums">
                {formattedTime}
              </div>
            </div>
            <div>
              <div className="text-stone-500">هدف طلایی</div>
              <div className="mt-1 text-base sm:text-lg font-bold text-amber-900 tabular-nums">
                {toPersianNumber(activeStage.optimalMoves)}
              </div>
            </div>
            <div>
              <div className="text-stone-500">امتیاز</div>
              <div className="mt-1 text-base sm:text-lg font-bold text-amber-800 tabular-nums">
                {isStageWin && recordScore ? formatScore(recordScore) : '—'}
              </div>
            </div>
          </div>

          <div className="mt-6 flex flex-col gap-2.5">
            {isStageWin && hasNextStage ? (
              <button
                type="button"
                onClick={onNextStage}
                className="w-full min-h-[48px] inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl bg-teal-800 hover:bg-teal-900 active:scale-[0.98] text-white font-semibold text-sm transition-all cursor-pointer"
              >
                <span>مرحله بعدی (مرحله {toPersianNumber(activeStage.id + 1)})</span>
                <ArrowLeft className="w-4 h-4" />
              </button>
            ) : (
              <button
                type="button"
                onClick={onRestart}
                className="w-full min-h-[48px] inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl bg-teal-800 hover:bg-teal-900 active:scale-[0.98] text-white font-semibold text-sm transition-all cursor-pointer"
              >
                <RotateCcw className="w-4 h-4" />
                <span>تلاش مجدد مرحله</span>
              </button>
            )}

            {isStageWin && hasNextStage && (
              <button
                type="button"
                onClick={onRestart}
                className="w-full min-h-[46px] inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl border border-stone-900/15 bg-[#F5EFE4] hover:bg-stone-200/70 active:scale-[0.98] text-stone-800 font-semibold text-sm transition-all cursor-pointer"
              >
                <RotateCcw className="w-4 h-4" />
                <span>
                  {stageStars && stageStars < 3
                    ? 'تکرار برای کسب ۳ ستاره (حرکت و زمان کمتر)'
                    : 'تکرار برای رکورد زمانی بهتر'}
                </span>
              </button>
            )}

            <button
              type="button"
              onClick={onOpenStageList}
              className="w-full min-h-[46px] inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl border border-stone-900/15 bg-[#F5EFE4] hover:bg-stone-200/70 active:scale-[0.98] text-stone-800 font-semibold text-sm transition-all cursor-pointer"
            >
              <Layers className="w-4 h-4" />
              <span>فهرست ۵۰ مرحله</span>
            </button>
          </div>
        </div>
      </div>
    );
  }

  // Online Match UI
  if (mode === 'online' && onlineSummary) {
    const delta = onlineSummary.ratingDelta ?? 0;
    const deltaText =
      delta > 0
        ? `+${toPersianNumber(delta)}`
        : delta < 0
        ? `-${toPersianNumber(Math.abs(delta))}`
        : toPersianNumber(0);

    const isDraw = Boolean(onlineSummary.isDraw || gameState.isDraw);
    const onlineReason = isDraw
      ? 'به دلیل ۳ بار تکرار وضعیت و حرکت دو بازیکن، مسابقه با نتیجه مساوی پایان یافت و امتیازها بین دو بازیکن تقسیم شد.'
      : onlineSummary.wasForfeit
      ? onlineSummary.isWinner
        ? `حریف (${onlineSummary.opponentName}) بازی را ترک کرد و پیروزی به نام شما ثبت شد.`
        : 'شما بازی را ترک کردید و پیروزی برای حریف ثبت شد.'
      : gameState.winReason === 'div_trapped'
      ? 'هر سه دیو به‌طور کامل محاصره شدند و هیچ حرکت یا پرش مجازی باقی نماند.'
      : gameState.winReason === 'lashkar_depleted'
      ? `تعداد مهره‌های لشکر به ${toPersianNumber(remaining)} عدد رسید (کمتر از ۱۰ مهره).`
      : 'هیچ حرکت مجازی برای مهره‌های لشکر باقی نمانده است.';

    return (
      <div
        dir="rtl"
        className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-stone-950/55 backdrop-blur-[2px]"
        role="dialog"
        aria-modal="true"
        aria-labelledby="game-over-title"
      >
        <div className="animate-panel-enter w-full max-w-md rounded-3xl bg-[#FAF6EE] border border-stone-900/15 shadow-2xl p-6 sm:p-7 text-center">
          <div
            className={`w-14 h-14 mx-auto rounded-full flex items-center justify-center mb-3 ${
              isDraw
                ? 'bg-teal-100 text-teal-800 border border-teal-300'
                : onlineSummary.isWinner
                ? 'bg-amber-100 text-amber-800 border border-amber-300'
                : 'bg-red-100 text-red-800 border border-red-300'
            }`}
          >
            {isDraw ? (
              <Scale className="w-7 h-7" />
            ) : onlineSummary.isWinner ? (
              <Trophy className="w-7 h-7" />
            ) : onlineSummary.mySide === 'lashkar' ? (
              <Shield className="w-7 h-7" />
            ) : (
              <Flame className="w-7 h-7" />
            )}
          </div>

          <div className="text-xs font-bold text-teal-900">
            مسابقه آنلاین · حریف: {onlineSummary.opponentName} (رتبه{' '}
            {toPersianNumber(onlineSummary.opponentRating)})
          </div>

          <h2 id="game-over-title" className="mt-1 font-display-fa text-3xl font-bold text-stone-900">
            {isDraw
              ? 'مسابقه مساوی شد!'
              : onlineSummary.isWinner
              ? 'پیروزی در نبرد آنلاین!'
              : 'پایان مسابقه آنلاین'}
          </h2>

          <p className="mt-2.5 text-sm leading-6 text-stone-700">{onlineReason}</p>

          <div className="mt-5 grid grid-cols-3 gap-2 py-3.5 border-y border-stone-900/10 text-[11px]">
            <div>
              <div className="text-stone-500">تغییر امتیاز</div>
              <div
                dir="ltr"
                className={`mt-1 text-lg font-extrabold tabular-nums ${
                  delta >= 0 ? 'text-teal-900' : 'text-red-800'
                }`}
              >
                {deltaText}
              </div>
            </div>
            <div>
              <div className="text-stone-500">رتبه جدید شما</div>
              <div className="mt-1 text-lg font-extrabold text-amber-900 tabular-nums">
                {onlineSummary.myNewRating !== undefined
                  ? formatScore(onlineSummary.myNewRating)
                  : '—'}
              </div>
            </div>
            <div>
              <div className="text-stone-500">تعداد حرکات</div>
              <div className="mt-1 text-lg font-extrabold text-stone-900 tabular-nums">
                {toPersianNumber(gameState.moveCount)}
              </div>
            </div>
          </div>

          <div className="mt-6 flex flex-col gap-2.5">
            {onFindNewOnlineMatch && (
              <button
                type="button"
                onClick={onFindNewOnlineMatch}
                className="w-full min-h-[48px] inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl bg-teal-800 hover:bg-teal-900 active:scale-[0.98] text-white font-semibold text-sm transition-all cursor-pointer"
              >
                <RotateCcw className="w-4 h-4" />
                <span>جستجوی حریف جدید</span>
              </button>
            )}
            <button
              type="button"
              onClick={onOpenLeaderboard}
              className="w-full min-h-[46px] inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl border border-amber-700/25 bg-amber-50 hover:bg-amber-100/80 active:scale-[0.98] text-amber-900 font-semibold text-sm transition-all cursor-pointer"
            >
              <Trophy className="w-4 h-4 text-amber-700" />
              <span>جدول رتبه‌بندی آنلاین</span>
            </button>
            <button
              type="button"
              onClick={onBackToMenu}
              className="w-full min-h-[46px] inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl border border-stone-900/15 bg-[#F5EFE4] hover:bg-stone-200/70 active:scale-[0.98] text-stone-800 font-semibold text-sm transition-all cursor-pointer"
            >
              <Home className="w-4 h-4" />
              <span>بازگشت به منوی اصلی</span>
            </button>
          </div>
        </div>
      </div>
    );
  }

  // Competitive Mode UI (AI or Local 2-Player)
  const isDraw = Boolean(gameState.isDraw && !gameState.winner);
  const isLashkarWin = gameState.winner === 'lashkar';
  const winnerName = isLashkarWin ? lashkarName : divName;

  const reasonText = isDraw
    ? 'به دلیل ۳ بار تکرار وضعیت و حرکت دو بازیکن، بازی با نتیجه مساوی پایان یافت و امتیازها به‌طور مساوی بین دو بازیکن تقسیم شد.'
    : gameState.winReason === 'div_trapped'
    ? 'هر سه دیو به‌طور کامل محاصره شدند و هیچ حرکت یا پرش مجازی برای آن‌ها باقی نماند.'
    : gameState.winReason === 'lashkar_depleted'
    ? `تعداد مهره‌های باقی‌مانده لشکر به ${toPersianNumber(remaining)} عدد رسید (کمتر از ۱۰ مهره) و دیگر امکان محاصره دیوها وجود ندارد.`
    : 'هیچ حرکت مجازی برای مهره‌های لشکر باقی نمانده است.';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-stone-950/55 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="game-over-title"
    >
      <div className="animate-panel-enter w-full max-w-md rounded-3xl bg-[#FAF6EE] border border-stone-900/15 shadow-2xl p-6 sm:p-7 text-center">
        <div
          className={`w-14 h-14 mx-auto rounded-full flex items-center justify-center mb-4 ${
            isDraw
              ? 'bg-teal-100 text-teal-800 border border-teal-300'
              : isLashkarWin
              ? 'bg-amber-100 text-amber-800 border border-amber-300'
              : 'bg-red-100 text-red-800 border border-red-300'
          }`}
        >
          {isDraw ? (
            <Scale className="w-7 h-7" />
          ) : isLashkarWin ? (
            <Shield className="w-7 h-7" />
          ) : (
            <Flame className="w-7 h-7" />
          )}
        </div>

        <h2 id="game-over-title" className="font-display-fa text-3xl font-bold text-stone-900">
          {isDraw ? 'بازی مساوی شد!' : isLashkarWin ? 'پیروزی لشکر!' : 'پیروزی دیوها!'}
        </h2>
        <p className="mt-1 text-sm font-bold text-teal-900">
          {isDraw ? `${lashkarName} و ${divName} (تقسیم امتیاز)` : `برنده: ${winnerName}`}
        </p>

        {isNewRecord && !isDraw && (
          <div className="mt-2.5 inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-amber-100 border border-amber-300 text-amber-900 text-xs font-bold">
            <Trophy className="w-3.5 h-3.5 shrink-0" />
            <span>
              برترین رکورد جدید: {toPersianNumber(gameState.moveCount)} حرکت در {formattedTime}!
            </span>
          </div>
        )}

        <p className="mt-2.5 text-sm leading-6 text-stone-700">{reasonText}</p>

        <div className="mt-5 grid grid-cols-4 gap-1.5 py-3.5 border-y border-stone-900/10 text-[11px]">
          <div>
            <div className="text-stone-500">حرکات</div>
            <div className="mt-1 text-base sm:text-lg font-bold text-stone-900 tabular-nums">
              {toPersianNumber(gameState.moveCount)}
            </div>
          </div>
          <div>
            <div className="text-stone-500 flex items-center justify-center gap-0.5">
              <Clock className="w-3 h-3" />
              <span>زمان</span>
            </div>
            <div className="mt-1 text-base sm:text-lg font-bold text-teal-900 tabular-nums">
              {formattedTime}
            </div>
          </div>
          <div>
            <div className="text-stone-500">مانده</div>
            <div className="mt-1 text-base sm:text-lg font-bold text-amber-900 tabular-nums">
              {toPersianNumber(remaining)}
            </div>
          </div>
          <div>
            <div className="text-stone-500">{isDraw ? 'سهم هر نفر' : 'امتیاز'}</div>
            <div className="mt-1 text-base sm:text-lg font-bold text-amber-800 tabular-nums">
              {recordScore ? formatScore(recordScore) : '—'}
            </div>
          </div>
        </div>

        <div className="mt-6 flex flex-col gap-2.5">
          <button
            type="button"
            onClick={onRestart}
            className="w-full min-h-[48px] inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl bg-teal-800 hover:bg-teal-900 active:scale-[0.98] text-white font-semibold text-sm transition-all cursor-pointer"
          >
            <RotateCcw className="w-4 h-4" />
            <span>شروع مجدد بازی</span>
          </button>
          <button
            type="button"
            onClick={onOpenLeaderboard}
            className="w-full min-h-[46px] inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl border border-amber-700/25 bg-amber-50 hover:bg-amber-100/80 active:scale-[0.98] text-amber-900 font-semibold text-sm transition-all cursor-pointer"
          >
            <Trophy className="w-4 h-4 text-amber-700" />
            <span>مشاهده جدول امتیازات</span>
          </button>
          <button
            type="button"
            onClick={onBackToMenu}
            className="w-full min-h-[46px] inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl border border-stone-900/15 bg-[#F5EFE4] hover:bg-stone-200/70 active:scale-[0.98] text-stone-800 font-semibold text-sm transition-all cursor-pointer"
          >
            <Home className="w-4 h-4" />
            <span>بازگشت به منوی تنظیمات</span>
          </button>
        </div>
      </div>
    </div>
  );
};
