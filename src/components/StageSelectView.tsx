import React, { useMemo, useState } from 'react';
import {
  ArrowRight,
  Award,
  CheckCircle2,
  Lock,
  Play,
  Star,
  Trophy,
} from 'lucide-react';
import { formatDuration, getStageSummaryStats } from '../game/records';
import { STAGE_TIERS, STAGES, StageDefinition, StageTierNumber } from '../game/stages';
import { toPersianNumber } from '../game/engine';
import { RecordsStore } from '../game/types';
import { ZavarehBackdrop } from './ZavarehBackdrop';

interface StageSelectViewProps {
  records: RecordsStore;
  playerName: string;
  onPlayerNameChange: (name: string) => void;
  onSelectStage: (stage: StageDefinition) => void;
  onBack: () => void;
  onOpenLeaderboard: () => void;
}

const SHORT_TIER_NAMES: Record<StageTierNumber, string> = {
  1: 'مقدماتی',
  2: 'ساده',
  3: 'متوسط',
  4: 'سخت',
  5: 'استادانه',
};

export const StageSelectView: React.FC<StageSelectViewProps> = ({
  records,
  playerName,
  onPlayerNameChange,
  onSelectStage,
  onBack,
  onOpenLeaderboard,
}) => {
  const defaultTier = useMemo<StageTierNumber>(() => {
    const frontier = STAGES.find((s) => s.id === records.unlockedStageId);
    return frontier?.tier ?? 1;
  }, [records.unlockedStageId]);

  const [selectedTier, setSelectedTier] = useState<StageTierNumber>(defaultTier);

  const stats = useMemo(() => getStageSummaryStats(records, STAGES), [records]);
  const tierInfo = STAGE_TIERS.find((t) => t.tier === selectedTier) ?? STAGE_TIERS[0];
  const tierStages = useMemo(
    () => STAGES.filter((s) => s.tier === selectedTier),
    [selectedTier]
  );

  const currentStage = useMemo(
    () => STAGES.find((s) => s.id === records.unlockedStageId) ?? STAGES[0],
    [records.unlockedStageId]
  );

  return (
    <div className="relative h-dvh w-full overflow-hidden flex flex-col text-stone-900">
      <ZavarehBackdrop subtle />

      {/* Compact Fixed Header */}
      <header className="shrink-0 z-30 border-b border-stone-900/10 bg-[#FAF6EE]/92 backdrop-blur-md">
        <div className="max-w-5xl mx-auto px-2.5 sm:px-5 h-11 sm:h-14 flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={onBack}
            className="min-h-[38px] inline-flex items-center gap-1 px-2 py-1 rounded-xl text-xs sm:text-sm font-semibold text-stone-800 hover:bg-stone-900/6 active:scale-95 transition-all cursor-pointer shrink-0"
          >
            <ArrowRight className="w-4 h-4" />
            <span>بازگشت</span>
          </button>

          <h1 className="font-display-fa text-lg sm:text-2xl font-bold text-stone-900 truncate min-w-0">
            بازی مرحله‌ای (۵۰ مرحله)
          </h1>

          <button
            type="button"
            onClick={onOpenLeaderboard}
            className="min-h-[38px] inline-flex items-center gap-1 px-2.5 sm:px-3 py-1 rounded-xl border border-amber-700/25 bg-amber-50 hover:bg-amber-100/80 active:scale-95 text-xs font-semibold text-amber-900 transition-all cursor-pointer shrink-0"
          >
            <Trophy className="w-3.5 h-3.5 text-amber-700 shrink-0" />
            <span>رکوردها</span>
          </button>
        </div>
      </header>

      {/* Main Content Locked to Viewport Height (Zero Vertical or Horizontal Scroll) */}
      <main className="flex-1 min-h-0 max-w-5xl w-full mx-auto px-2.5 sm:px-5 py-1.5 sm:py-3 flex flex-col gap-1.5 sm:gap-2.5 overflow-hidden">
        {/* Progress & Continue Strip */}
        <section className="shrink-0 rounded-xl sm:rounded-2xl bg-[#FAF6EE]/95 border border-stone-900/12 p-2 sm:p-3 shadow-sm">
          <div className="flex flex-wrap sm:flex-nowrap items-center justify-between gap-1.5 sm:gap-2.5">
            <div className="grid grid-cols-3 gap-1.5 sm:gap-2 flex-1 min-w-0">
              <div className="rounded-lg sm:rounded-xl bg-[#F5EFE4] border border-stone-900/8 px-1.5 py-1 text-center min-w-0">
                <div className="text-[10px] sm:text-xs text-stone-500 truncate">حل‌شده</div>
                <div className="text-xs sm:text-sm font-extrabold text-teal-900 tabular-nums truncate">
                  {toPersianNumber(stats.solvedCount)}/۵۰
                </div>
              </div>

              <div className="rounded-lg sm:rounded-xl bg-[#F5EFE4] border border-stone-900/8 px-1.5 py-1 text-center min-w-0">
                <div className="text-[10px] sm:text-xs text-stone-500 truncate">ستاره‌ها</div>
                <div className="text-xs sm:text-sm font-extrabold text-amber-800 tabular-nums truncate">
                  {toPersianNumber(stats.totalStars)}/۱۵۰
                </div>
              </div>

              <div className="rounded-lg sm:rounded-xl bg-[#F5EFE4] border border-stone-900/8 px-1.5 py-1 text-center min-w-0">
                <div className="text-[10px] sm:text-xs text-stone-500 truncate">طلایی</div>
                <div className="text-xs sm:text-sm font-extrabold text-stone-900 tabular-nums truncate">
                  {toPersianNumber(stats.perfectCount)}
                </div>
              </div>
            </div>

            <div className="flex items-center gap-1.5 w-full sm:w-auto shrink-0">
              <input
                type="text"
                maxLength={20}
                value={playerName}
                onChange={(e) => onPlayerNameChange(e.target.value)}
                placeholder="نام برای رکورد"
                aria-label="نام شما برای ثبت رکورد"
                className="flex-1 sm:w-36 min-w-0 min-h-[34px] sm:min-h-[38px] px-2.5 py-1 rounded-lg sm:rounded-xl bg-white border border-stone-900/18 text-stone-900 text-xs focus:outline-none focus:ring-2 focus:ring-teal-700"
              />
              <button
                type="button"
                onClick={() => onSelectStage(currentStage)}
                className="min-h-[34px] sm:min-h-[38px] inline-flex items-center justify-center gap-1.5 px-3 sm:px-4 py-1 rounded-lg sm:rounded-xl bg-teal-800 hover:bg-teal-900 active:scale-[0.98] text-white font-bold text-xs shadow-sm transition-all cursor-pointer whitespace-nowrap shrink-0"
              >
                <Play className="w-3.5 h-3.5 fill-current shrink-0" />
                <span>ادامه ({toPersianNumber(currentStage.id)})</span>
              </button>
            </div>
          </div>
        </section>

        {/* Single-Row 5 Tier Tabs */}
        <section aria-label="انتخاب دسته سختی" className="shrink-0 space-y-1">
          <div className="grid grid-cols-5 gap-1 sm:gap-2">
            {STAGE_TIERS.map((tier) => {
              const tierSolved = STAGES.filter(
                (s) => s.tier === tier.tier && Boolean(records.stageBest[s.id])
              ).length;
              const isActive = selectedTier === tier.tier;
              return (
                <button
                  key={tier.tier}
                  type="button"
                  onClick={() => setSelectedTier(tier.tier)}
                  className={`min-w-0 px-1 py-1 sm:px-2.5 sm:py-1.5 rounded-lg sm:rounded-xl border text-center transition-all cursor-pointer active:scale-[0.98] ${
                    isActive
                      ? 'border-teal-800 bg-teal-800 text-white shadow-sm'
                      : 'border-stone-900/12 bg-[#FAF6EE]/95 hover:bg-[#F5EFE4] text-stone-800'
                  }`}
                >
                  <div className="text-[11px] sm:text-xs font-bold leading-tight truncate">
                    <span className="sm:hidden">دسته {toPersianNumber(tier.tier)}</span>
                    <span className="hidden sm:inline">{SHORT_TIER_NAMES[tier.tier]}</span>
                  </div>
                  <div
                    className={`mt-0.5 text-[10px] leading-tight tabular-nums truncate ${
                      isActive ? 'text-amber-200' : 'text-stone-500'
                    }`}
                  >
                    {toPersianNumber(tierSolved)} از ۱۰
                  </div>
                </button>
              );
            })}
          </div>

          <div className="rounded-lg sm:rounded-xl bg-[#FAF6EE]/95 border border-stone-900/12 px-2.5 py-1 sm:px-4 sm:py-1.5 flex items-center justify-between gap-2 min-w-0">
            <span className="font-display-fa text-sm sm:text-lg font-bold text-stone-900 truncate min-w-0">
              {tierInfo.title}
            </span>
            <span className="text-[11px] sm:text-xs font-semibold text-teal-900 shrink-0 tabular-nums">
              {tierInfo.subtitle}
            </span>
          </div>
        </section>

        {/* 10 Stages Grid Filling Remaining Space Without Scroll or Clipping */}
        <section
          aria-label={`فهرست مراحل ${tierInfo.title}`}
          className="flex-1 min-h-0 grid grid-cols-2 grid-rows-5 sm:grid-cols-5 sm:grid-rows-2 gap-1.5 sm:gap-2.5 overflow-hidden"
        >
          {tierStages.map((stage) => {
            const isUnlocked = stage.id <= records.unlockedStageId;
            const best = records.stageBest[stage.id];
            const isCurrentFrontier = stage.id === records.unlockedStageId && !best;

            return (
              <button
                key={stage.id}
                type="button"
                disabled={!isUnlocked}
                onClick={() => onSelectStage(stage)}
                className={`min-w-0 min-h-0 overflow-hidden rounded-xl sm:rounded-2xl px-2 py-1 sm:p-3 text-right border transition-all flex flex-col justify-center sm:justify-between gap-0.5 sm:gap-1 ${
                  !isUnlocked
                    ? 'border-stone-900/8 bg-stone-200/55 text-stone-400 cursor-not-allowed'
                    : isCurrentFrontier
                    ? 'border-2 border-teal-700 bg-[#FAF6EE] hover:bg-teal-50/40 active:scale-[0.98] shadow-sm cursor-pointer'
                    : best
                    ? 'border-amber-700/25 bg-[#FAF6EE]/95 hover:border-teal-700/50 active:scale-[0.98] cursor-pointer'
                    : 'border-stone-900/12 bg-[#FAF6EE]/95 hover:border-teal-700/50 active:scale-[0.98] cursor-pointer'
                }`}
              >
                {/* Top Line: Stage Number + Compact Status (on mobile, all metadata fits cleanly without extra bottom row) */}
                <div className="w-full flex items-center justify-between gap-1 min-w-0">
                  <span
                    className={`text-[10px] sm:text-xs font-bold tabular-nums truncate ${
                      !isUnlocked
                        ? 'text-stone-400'
                        : isCurrentFrontier
                        ? 'text-teal-800'
                        : 'text-stone-500'
                    }`}
                  >
                    مرحله {toPersianNumber(stage.id)}
                  </span>

                  {/* Mobile inline status badge */}
                  <div className="flex sm:hidden items-center gap-1 shrink-0">
                    {!isUnlocked ? (
                      <>
                        <span className="text-[10px] text-stone-400">قفل</span>
                        <Lock className="w-3 h-3 text-stone-400 shrink-0" />
                      </>
                    ) : best ? (
                      <>
                        <span className="text-[10px] font-bold text-teal-900 tabular-nums">
                          {toPersianNumber(best.bestMoves)}ح
                          {typeof best.bestTimeSeconds === 'number'
                            ? `·${formatDuration(best.bestTimeSeconds)}`
                            : ''}
                        </span>
                        <Star className="w-3 h-3 text-amber-500 fill-amber-400 shrink-0" />
                      </>
                    ) : (
                      <>
                        <span className="text-[10px] font-semibold text-teal-800 tabular-nums">
                          هدف {toPersianNumber(stage.optimalMoves)}
                        </span>
                        <Play className="w-2.5 h-2.5 text-teal-700 fill-current shrink-0" />
                      </>
                    )}
                  </div>

                  {/* Tablet/Desktop top icon */}
                  <div className="hidden sm:flex shrink-0">
                    {!isUnlocked ? (
                      <Lock className="w-3.5 h-3.5 text-stone-400" />
                    ) : best ? (
                      <CheckCircle2 className="w-3.5 h-3.5 text-teal-700" />
                    ) : (
                      <Play className="w-3 h-3 text-teal-700 fill-current" />
                    )}
                  </div>
                </div>

                {/* Stage Title */}
                <div
                  className={`w-full font-bold text-xs sm:text-sm leading-snug truncate ${
                    isUnlocked ? 'text-stone-900' : 'text-stone-500'
                  }`}
                >
                  {stage.title}
                </div>

                {/* Tablet/Desktop spacious footer */}
                <div className="hidden sm:flex w-full pt-1 border-t border-stone-900/8 items-center justify-between gap-1 min-w-0">
                  {best ? (
                    <>
                      <div className="flex items-center gap-0.5 shrink-0" aria-label={`${best.stars} ستاره`}>
                        {[1, 2, 3].map((idx) => (
                          <Star
                            key={idx}
                            className={`w-3 h-3 ${
                              idx <= best.stars
                                ? 'text-amber-500 fill-amber-400'
                                : 'text-stone-300'
                            }`}
                          />
                        ))}
                      </div>
                      <span className="text-[11px] font-bold text-teal-900 tabular-nums truncate">
                        {toPersianNumber(best.bestMoves)} حرکت
                        {typeof best.bestTimeSeconds === 'number'
                          ? ` · ${formatDuration(best.bestTimeSeconds)}`
                          : ''}
                      </span>
                    </>
                  ) : isUnlocked ? (
                    <>
                      <span className="text-[11px] text-stone-500 flex items-center gap-0.5 truncate min-w-0">
                        <Award className="w-3 h-3 text-amber-700 shrink-0" />
                        <span className="truncate">هدف: {toPersianNumber(stage.optimalMoves)}</span>
                      </span>
                      <span className="text-[11px] font-semibold text-teal-800 shrink-0">
                        شروع
                      </span>
                    </>
                  ) : (
                    <span className="text-[10px] text-stone-400 truncate">قفل است</span>
                  )}
                </div>
              </button>
            );
          })}
        </section>
      </main>
    </div>
  );
};
