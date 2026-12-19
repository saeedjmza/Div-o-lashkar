import React, { useEffect, useMemo, useState } from 'react';
import { Award, Clock, Flame, Globe, Loader2, Medal, RefreshCw, Shield, Star, Trophy, WifiOff, X } from 'lucide-react';
import {
  formatDuration,
  formatScore,
  getCompetitiveRecordScore,
  getStageRecordScore,
  getStageSummaryStats,
  sortCompetitiveRecords,
} from '../game/records';
import { STAGE_TIERS, STAGES, StageTierNumber } from '../game/stages';
import { toPersianNumber } from '../game/engine';
import { AIDifficulty, RecordsStore } from '../game/types';
import { PlayerSummaryRow } from '../services/authProfile';
import {
  SoloLeaderboardRow,
  StagesLeaderboardRow,
  getLeaderboard,
  getSoloLeaderboard,
  getStagesLeaderboard,
} from '../services/onlineGame';

interface LeaderboardModalProps {
  isOpen: boolean;
  initialTab?: 'stages' | 'competitive' | 'online';
  records: RecordsStore;
  currentPlayerId?: string;
  onEnsureSynced?: () => Promise<void>;
  onClose: () => void;
}

const DIFFICULTY_LABELS: Record<AIDifficulty, string> = {
  easy: 'آسان',
  medium: 'متوسط',
  hard: 'سخت',
};

export const LeaderboardModal: React.FC<LeaderboardModalProps> = ({
  isOpen,
  initialTab = 'stages',
  records,
  currentPlayerId,
  onEnsureSynced,
  onClose,
}) => {
  const [activeTab, setActiveTab] = useState<'stages' | 'competitive' | 'online'>(initialTab);
  const [stagesSource, setStagesSource] = useState<'local' | 'global'>('local');
  const [soloSource, setSoloSource] = useState<'local' | 'global'>('local');
  const [tierFilter, setTierFilter] = useState<'all' | StageTierNumber>('all');
  const [compFilter, setCompFilter] = useState<'all' | 'ai_lashkar' | 'ai_div' | 'local'>('all');

  const [onlineRows, setOnlineRows] = useState<PlayerSummaryRow[]>([]);
  const [onlineLoading, setOnlineLoading] = useState(false);
  const [onlineError, setOnlineError] = useState<string | null>(null);

  const [stagesGlobalRows, setStagesGlobalRows] = useState<StagesLeaderboardRow[]>([]);
  const [stagesGlobalLoading, setStagesGlobalLoading] = useState(false);
  const [stagesGlobalError, setStagesGlobalError] = useState<string | null>(null);

  const [soloGlobalRows, setSoloGlobalRows] = useState<SoloLeaderboardRow[]>([]);
  const [soloGlobalLoading, setSoloGlobalLoading] = useState(false);
  const [soloGlobalError, setSoloGlobalError] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen) {
      setActiveTab(initialTab);
    }
  }, [isOpen, initialTab]);

  const loadOnlineLeaderboard = async () => {
    setOnlineLoading(true);
    setOnlineError(null);
    await onEnsureSynced?.().catch(() => {});
    const res = await getLeaderboard(25);
    if (!res.ok) {
      setOnlineError(res.error ?? 'دریافت جدول آنلاین امکان‌پذیر نیست.');
      setOnlineRows([]);
    } else {
      setOnlineRows(res.players);
    }
    setOnlineLoading(false);
  };

  const loadStagesGlobalLeaderboard = async () => {
    setStagesGlobalLoading(true);
    setStagesGlobalError(null);
    await onEnsureSynced?.().catch(() => {});
    const res = await getStagesLeaderboard(25);
    if (!res.ok) {
      setStagesGlobalError(res.error ?? 'دریافت جدول جهانی بازی مرحله‌ای امکان‌پذیر نیست.');
      setStagesGlobalRows([]);
    } else {
      setStagesGlobalRows(res.players);
    }
    setStagesGlobalLoading(false);
  };

  const loadSoloGlobalLeaderboard = async () => {
    setSoloGlobalLoading(true);
    setSoloGlobalError(null);
    await onEnsureSynced?.().catch(() => {});
    const res = await getSoloLeaderboard(25);
    if (!res.ok) {
      setSoloGlobalError(res.error ?? 'دریافت جدول جهانی تک‌نفره امکان‌پذیر نیست.');
      setSoloGlobalRows([]);
    } else {
      setSoloGlobalRows(res.players);
    }
    setSoloGlobalLoading(false);
  };

  useEffect(() => {
    if (!isOpen) return;
    if (activeTab === 'online') {
      void loadOnlineLeaderboard();
    } else if (activeTab === 'stages' && stagesSource === 'global') {
      void loadStagesGlobalLeaderboard();
    } else if (activeTab === 'competitive' && soloSource === 'global') {
      void loadSoloGlobalLeaderboard();
    }
  }, [isOpen, activeTab, stagesSource, soloSource]);

  const stageStats = useMemo(() => getStageSummaryStats(records, STAGES), [records]);

  const solvedStagesList = useMemo(() => {
    return STAGES.filter((s) => {
      if (tierFilter !== 'all' && s.tier !== tierFilter) return false;
      return Boolean(records.stageBest[s.id]);
    }).map((s) => ({
      stage: s,
      record: records.stageBest[s.id],
      score: getStageRecordScore(s, records.stageBest[s.id]),
    }));
  }, [records.stageBest, tierFilter]);

  const sortedCompetitive = useMemo(() => {
    const sorted = sortCompetitiveRecords(records.competitiveRecords);
    return sorted.filter((r) => {
      if (compFilter === 'all') return true;
      if (compFilter === 'local') return r.mode === 'local';
      if (compFilter === 'ai_lashkar') return r.mode === 'ai' && r.side === 'lashkar';
      return r.mode === 'ai' && r.side === 'div';
    });
  }, [records.competitiveRecords, compFilter]);

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-stone-950/55 backdrop-blur-[2px] sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="جدول امتیازات و رکوردها"
      onClick={onClose}
    >
      <div
        className="animate-panel-enter w-full max-w-2xl max-h-[90dvh] rounded-t-3xl sm:rounded-3xl bg-[#FAF6EE] border-t sm:border border-stone-900/15 shadow-2xl flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="pt-3 pb-3 px-5 flex flex-col items-center border-b border-stone-900/10 shrink-0">
          <span className="sm:hidden w-10 h-1.5 rounded-full bg-stone-300 mb-2.5" aria-hidden="true" />
          <div className="w-full flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Trophy className="w-5 h-5 text-amber-700" />
              <span className="font-display-fa text-xl sm:text-2xl font-bold text-stone-900">
                جدول امتیازات و رکوردها
              </span>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="بستن"
              className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-full text-stone-600 hover:bg-stone-200/70 active:scale-95 cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* Primary Tabs */}
          <div className="mt-3 w-full grid grid-cols-3 p-1 rounded-xl bg-stone-900/6 border border-stone-900/10">
            <button
              type="button"
              onClick={() => setActiveTab('stages')}
              className={`min-h-[40px] px-2 py-1.5 rounded-lg text-[11px] sm:text-xs font-semibold transition-colors cursor-pointer ${
                activeTab === 'stages'
                  ? 'bg-[#FAF6EE] text-stone-900 shadow-sm'
                  : 'text-stone-600 hover:text-stone-900'
              }`}
            >
              بازی مرحله‌ای
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('competitive')}
              className={`min-h-[40px] px-2 py-1.5 rounded-lg text-[11px] sm:text-xs font-semibold transition-colors cursor-pointer ${
                activeTab === 'competitive'
                  ? 'bg-[#FAF6EE] text-stone-900 shadow-sm'
                  : 'text-stone-600 hover:text-stone-900'
              }`}
            >
              رکوردهای تک‌نفره
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('online')}
              className={`min-h-[40px] px-2 py-1.5 rounded-lg text-[11px] sm:text-xs font-semibold transition-colors cursor-pointer inline-flex items-center justify-center gap-1 ${
                activeTab === 'online'
                  ? 'bg-[#FAF6EE] text-stone-900 shadow-sm'
                  : 'text-stone-600 hover:text-stone-900'
              }`}
            >
              <Globe className="w-3.5 h-3.5 text-teal-800 shrink-0" />
              <span>رتبه‌بندی آنلاین</span>
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="overflow-y-auto p-4 sm:p-5 space-y-4">
          {activeTab === 'online' ? (
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs text-stone-600">
                  رتبه‌بندی جهانی بازیکنان آنلاین بر اساس امتیاز Elo
                </p>
                <button
                  type="button"
                  onClick={() => void loadOnlineLeaderboard()}
                  disabled={onlineLoading}
                  className="min-h-[36px] inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-stone-900/15 bg-white text-xs font-semibold text-stone-700 hover:bg-stone-100 cursor-pointer shrink-0"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${onlineLoading ? 'animate-spin' : ''}`} />
                  <span>بروزرسانی</span>
                </button>
              </div>

              {onlineLoading ? (
                <div className="rounded-2xl bg-[#F5EFE4] border border-stone-900/10 p-8 text-center space-y-2">
                  <Loader2 className="w-7 h-7 text-teal-800 animate-spin mx-auto" />
                  <p className="text-xs text-stone-600">در حال دریافت رتبه‌بندی آنلاین...</p>
                </div>
              ) : onlineError ? (
                <div className="rounded-2xl bg-amber-50/90 border border-amber-300/70 p-6 text-center space-y-2">
                  <WifiOff className="w-8 h-8 text-amber-800 mx-auto" />
                  <p className="text-sm font-bold text-stone-900">جدول آنلاین در دسترس نیست</p>
                  <p className="text-xs text-stone-700 leading-5">{onlineError}</p>
                </div>
              ) : onlineRows.length === 0 ? (
                <div className="rounded-2xl bg-[#F5EFE4] border border-stone-900/10 p-6 text-center space-y-2">
                  <Globe className="w-8 h-8 text-teal-800 mx-auto" />
                  <p className="text-sm font-semibold text-stone-800">
                    هنوز بازیکنی در جدول آنلاین ثبت نشده است.
                  </p>
                </div>
              ) : (
                <div className="space-y-2">
                  {onlineRows.map((p, idx) => {
                    const isSelf = currentPlayerId === p.id;
                    return (
                      <div
                        key={p.id}
                        className={`rounded-xl px-3.5 py-2.5 flex items-center justify-between gap-3 border ${
                          isSelf
                            ? 'bg-teal-50/90 border-teal-700/40'
                            : 'bg-white/80 border-stone-900/10'
                        }`}
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <div
                            className={`w-8 h-8 rounded-lg flex items-center justify-center text-xs font-extrabold shrink-0 tabular-nums ${
                              idx === 0
                                ? 'bg-amber-100 text-amber-800 border border-amber-300'
                                : idx === 1
                                ? 'bg-stone-200 text-stone-700'
                                : idx === 2
                                ? 'bg-orange-100 text-orange-800'
                                : 'bg-stone-100 text-stone-600'
                            }`}
                          >
                            {idx < 3 ? <Medal className="w-4 h-4" /> : toPersianNumber(idx + 1)}
                          </div>
                          <div className="min-w-0">
                            <div className="text-sm font-bold text-stone-900 truncate">
                              {p.username} {isSelf ? '· شما' : ''}
                            </div>
                            <div className="text-[11px] text-stone-500 tabular-nums">
                              {toPersianNumber(p.wins)} برد · {toPersianNumber(p.losses)} باخت ·{' '}
                              {toPersianNumber(p.puzzles_solved)} معما
                            </div>
                          </div>
                        </div>

                        <div className="text-left shrink-0 tabular-nums">
                          <div className="text-sm font-extrabold text-amber-900">
                            {formatScore(p.rating)}
                          </div>
                          <div className="text-[10px] text-stone-500">رتبه Elo</div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          ) : activeTab === 'stages' ? (
            <>
              {/* Local vs Global Switcher */}
              <div className="grid grid-cols-2 p-1 rounded-xl bg-stone-900/6 border border-stone-900/10">
                <button
                  type="button"
                  onClick={() => setStagesSource('local')}
                  className={`min-h-[38px] px-2 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                    stagesSource === 'local'
                      ? 'bg-[#FAF6EE] text-stone-900 shadow-sm'
                      : 'text-stone-600 hover:text-stone-900'
                  }`}
                >
                  رکوردهای این دستگاه
                </button>
                <button
                  type="button"
                  onClick={() => setStagesSource('global')}
                  className={`min-h-[38px] px-2 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer inline-flex items-center justify-center gap-1 ${
                    stagesSource === 'global'
                      ? 'bg-[#FAF6EE] text-stone-900 shadow-sm'
                      : 'text-stone-600 hover:text-stone-900'
                  }`}
                >
                  <Globe className="w-3.5 h-3.5 text-teal-800 shrink-0" />
                  <span>جدول جهانی</span>
                </button>
              </div>

              {stagesSource === 'global' ? (
                <div className="space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-xs text-stone-600">
                      برترین بازیکنان ۵۰ معمای محاصره بر اساس مجموع امتیاز مراحل
                    </p>
                    <button
                      type="button"
                      onClick={() => void loadStagesGlobalLeaderboard()}
                      disabled={stagesGlobalLoading}
                      className="min-h-[36px] inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-stone-900/15 bg-white text-xs font-semibold text-stone-700 hover:bg-stone-100 cursor-pointer shrink-0"
                    >
                      <RefreshCw
                        className={`w-3.5 h-3.5 ${stagesGlobalLoading ? 'animate-spin' : ''}`}
                      />
                      <span>بروزرسانی</span>
                    </button>
                  </div>

                  {stagesGlobalLoading ? (
                    <div className="rounded-2xl bg-[#F5EFE4] border border-stone-900/10 p-8 text-center space-y-2">
                      <Loader2 className="w-7 h-7 text-teal-800 animate-spin mx-auto" />
                      <p className="text-xs text-stone-600">در حال دریافت رتبه‌بندی مرحله‌ای...</p>
                    </div>
                  ) : stagesGlobalError ? (
                    <div className="rounded-2xl bg-amber-50/90 border border-amber-300/70 p-6 text-center space-y-2">
                      <WifiOff className="w-8 h-8 text-amber-800 mx-auto" />
                      <p className="text-sm font-bold text-stone-900">جدول جهانی مرحله‌ای در دسترس نیست</p>
                      <p className="text-xs text-stone-700 leading-5">{stagesGlobalError}</p>
                    </div>
                  ) : stagesGlobalRows.length === 0 ? (
                    <div className="rounded-2xl bg-[#F5EFE4] border border-stone-900/10 p-6 text-center space-y-2">
                      <Award className="w-8 h-8 text-amber-700 mx-auto" />
                      <p className="text-sm font-semibold text-stone-800">
                        هنوز امتیازی در جدول جهانی مرحله‌ای ثبت نشده است.
                      </p>
                    </div>
                  ) : (
                    <div className="space-y-2">
                      {stagesGlobalRows.map((p, idx) => {
                        const isSelf = currentPlayerId === p.id;
                        return (
                          <div
                            key={p.id}
                            className={`rounded-xl px-3.5 py-2.5 flex items-center justify-between gap-3 border ${
                              isSelf
                                ? 'bg-teal-50/90 border-teal-700/40'
                                : 'bg-white/80 border-stone-900/10'
                            }`}
                          >
                            <div className="flex items-center gap-3 min-w-0">
                              <div
                                className={`w-8 h-8 rounded-lg flex items-center justify-center text-xs font-extrabold shrink-0 tabular-nums ${
                                  idx === 0
                                    ? 'bg-amber-100 text-amber-800 border border-amber-300'
                                    : idx === 1
                                    ? 'bg-stone-200 text-stone-700'
                                    : idx === 2
                                    ? 'bg-orange-100 text-orange-800'
                                    : 'bg-stone-100 text-stone-600'
                                }`}
                              >
                                {idx < 3 ? <Medal className="w-4 h-4" /> : toPersianNumber(idx + 1)}
                              </div>
                              <div className="min-w-0">
                                <div className="text-sm font-bold text-stone-900 truncate">
                                  {p.username} {isSelf ? '· شما' : ''}
                                </div>
                                <div className="text-[11px] text-stone-500 tabular-nums">
                                  {toPersianNumber(p.solvedCount)}/۵۰ مرحله ·{' '}
                                  {toPersianNumber(p.totalStars)} ستاره
                                </div>
                              </div>
                            </div>

                            <div className="text-left shrink-0 tabular-nums">
                              <div className="text-sm font-extrabold text-amber-900">
                                {formatScore(p.score)}
                              </div>
                              <div className="text-[10px] text-stone-500">امتیاز کل</div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              ) : (
              <>
              {/* Stage Summary Stats */}
              <div className="grid grid-cols-3 gap-2.5">
                <div className="rounded-xl bg-[#F5EFE4] border border-stone-900/10 p-3 text-center">
                  <div className="text-[11px] text-stone-500">مراحل حل‌شده</div>
                  <div className="mt-1 text-lg font-extrabold text-teal-900 tabular-nums">
                    {toPersianNumber(stageStats.solvedCount)} / ۵۰
                  </div>
                </div>
                <div className="rounded-xl bg-[#F5EFE4] border border-stone-900/10 p-3 text-center">
                  <div className="text-[11px] text-stone-500">مجموع ستاره‌ها</div>
                  <div className="mt-1 text-lg font-extrabold text-amber-800 tabular-nums">
                    {toPersianNumber(stageStats.totalStars)} / ۱۵۰
                  </div>
                </div>
                <div className="rounded-xl bg-[#F5EFE4] border border-stone-900/10 p-3 text-center">
                  <div className="text-[11px] text-stone-500">مجموع امتیاز</div>
                  <div className="mt-1 text-lg font-extrabold text-stone-900 tabular-nums">
                    {formatScore(stageStats.totalScore)}
                  </div>
                </div>
              </div>

              <p className="text-xs text-stone-600">
                ستاره و امتیاز هر مرحله بر پایه <strong>حرکت کمتر و زمان کمتر</strong> محاسبه می‌شود؛ سرعت و دقت بیشتر یعنی ستاره و امتیاز بالاتر.
              </p>

              {/* Tier Filter */}
              <div className="grid grid-cols-3 sm:grid-cols-6 gap-1.5">
                <button
                  type="button"
                  onClick={() => setTierFilter('all')}
                  className={`min-h-[38px] px-2 py-1.5 rounded-lg text-xs font-semibold border cursor-pointer transition-colors ${
                    tierFilter === 'all'
                      ? 'bg-teal-800 text-white border-teal-800'
                      : 'bg-white/70 text-stone-700 border-stone-900/12 hover:bg-stone-200/50'
                  }`}
                >
                  همه
                </button>
                {STAGE_TIERS.map((t) => (
                  <button
                    key={t.tier}
                    type="button"
                    onClick={() => setTierFilter(t.tier)}
                    className={`min-h-[38px] px-2 py-1.5 rounded-lg text-xs font-semibold border cursor-pointer transition-colors ${
                      tierFilter === t.tier
                        ? 'bg-teal-800 text-white border-teal-800'
                        : 'bg-white/70 text-stone-700 border-stone-900/12 hover:bg-stone-200/50'
                    }`}
                  >
                    دسته {toPersianNumber(t.tier)}
                  </button>
                ))}
              </div>

              {/* Solved Stage Records List */}
              {solvedStagesList.length === 0 ? (
                <div className="rounded-2xl bg-[#F5EFE4] border border-stone-900/10 p-6 text-center space-y-2">
                  <Award className="w-8 h-8 text-amber-700 mx-auto" />
                  <p className="text-sm font-semibold text-stone-800">
                    هنوز مرحله‌ای در این بخش ثبت نشده است.
                  </p>
                  <p className="text-xs text-stone-600">
                    با حل مراحل از منوی بازی مرحله‌ای، کمترین حرکت و زمان صرف‌شده برای هر مرحله ثبت می‌شود.
                  </p>
                </div>
              ) : (
                <div className="space-y-2">
                  {solvedStagesList.map(({ stage, record, score }) => (
                    <div
                      key={stage.id}
                      className="rounded-xl bg-white/80 border border-stone-900/10 px-3.5 py-2.5 flex items-center justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="text-xs font-bold text-teal-900 tabular-nums shrink-0">
                            مرحله {toPersianNumber(stage.id)}
                          </span>
                          <span className="text-sm font-bold text-stone-900 truncate">
                            {stage.title}
                          </span>
                        </div>
                        <div className="mt-0.5 flex flex-wrap items-center gap-x-2 text-[11px] text-stone-500">
                          <span>ثبت: {record.playerName}</span>
                          <span className="inline-flex items-center gap-0.5 tabular-nums text-stone-700">
                            <Clock className="w-3 h-3 text-teal-700" />
                            <span dir="ltr">{formatDuration(record.bestTimeSeconds)}</span>
                          </span>
                          <span className="tabular-nums text-amber-800 font-semibold">
                            {formatScore(score)} امتیاز
                          </span>
                        </div>
                      </div>

                      <div className="flex items-center gap-2.5 shrink-0">
                        <div className="flex items-center gap-0.5">
                          {[1, 2, 3].map((idx) => (
                            <Star
                              key={idx}
                              className={`w-3.5 h-3.5 ${
                                idx <= record.stars
                                  ? 'text-amber-500 fill-amber-400'
                                  : 'text-stone-300'
                              }`}
                            />
                          ))}
                        </div>
                        <div className="text-left">
                          <div className="text-sm font-extrabold text-teal-900 tabular-nums">
                            {toPersianNumber(record.bestMoves)} حرکت
                          </div>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
              </>
              )}
            </>
          ) : (
            <>
              {/* Local vs Global Switcher */}
              <div className="grid grid-cols-2 p-1 rounded-xl bg-stone-900/6 border border-stone-900/10">
                <button
                  type="button"
                  onClick={() => setSoloSource('local')}
                  className={`min-h-[38px] px-2 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                    soloSource === 'local'
                      ? 'bg-[#FAF6EE] text-stone-900 shadow-sm'
                      : 'text-stone-600 hover:text-stone-900'
                  }`}
                >
                  رکوردهای این دستگاه
                </button>
                <button
                  type="button"
                  onClick={() => setSoloSource('global')}
                  className={`min-h-[38px] px-2 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer inline-flex items-center justify-center gap-1 ${
                    soloSource === 'global'
                      ? 'bg-[#FAF6EE] text-stone-900 shadow-sm'
                      : 'text-stone-600 hover:text-stone-900'
                  }`}
                >
                  <Globe className="w-3.5 h-3.5 text-teal-800 shrink-0" />
                  <span>جدول جهانی تک‌نفره</span>
                </button>
              </div>

              {soloSource === 'global' ? (
                <div className="space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-xs text-stone-600">
                      بهترین رکوردهای بازی تک‌نفره (مقابل هوش مصنوعی) بر اساس امتیاز
                    </p>
                    <button
                      type="button"
                      onClick={() => void loadSoloGlobalLeaderboard()}
                      disabled={soloGlobalLoading}
                      className="min-h-[36px] inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-stone-900/15 bg-white text-xs font-semibold text-stone-700 hover:bg-stone-100 cursor-pointer shrink-0"
                    >
                      <RefreshCw
                        className={`w-3.5 h-3.5 ${soloGlobalLoading ? 'animate-spin' : ''}`}
                      />
                      <span>بروزرسانی</span>
                    </button>
                  </div>

                  {soloGlobalLoading ? (
                    <div className="rounded-2xl bg-[#F5EFE4] border border-stone-900/10 p-8 text-center space-y-2">
                      <Loader2 className="w-7 h-7 text-teal-800 animate-spin mx-auto" />
                      <p className="text-xs text-stone-600">در حال دریافت رتبه‌بندی تک‌نفره...</p>
                    </div>
                  ) : soloGlobalError ? (
                    <div className="rounded-2xl bg-amber-50/90 border border-amber-300/70 p-6 text-center space-y-2">
                      <WifiOff className="w-8 h-8 text-amber-800 mx-auto" />
                      <p className="text-sm font-bold text-stone-900">جدول جهانی تک‌نفره در دسترس نیست</p>
                      <p className="text-xs text-stone-700 leading-5">{soloGlobalError}</p>
                    </div>
                  ) : soloGlobalRows.length === 0 ? (
                    <div className="rounded-2xl bg-[#F5EFE4] border border-stone-900/10 p-6 text-center space-y-2">
                      <Trophy className="w-8 h-8 text-amber-700 mx-auto" />
                      <p className="text-sm font-semibold text-stone-800">
                        هنوز رکوردی در جدول جهانی تک‌نفره ثبت نشده است.
                      </p>
                    </div>
                  ) : (
                    <div className="space-y-2">
                      {soloGlobalRows.map((p, idx) => {
                        const isSelf = currentPlayerId === p.id;
                        return (
                          <div
                            key={p.id}
                            className={`rounded-xl px-3.5 py-2.5 flex items-center justify-between gap-3 border ${
                              isSelf
                                ? 'bg-teal-50/90 border-teal-700/40'
                                : 'bg-white/80 border-stone-900/10'
                            }`}
                          >
                            <div className="flex items-center gap-3 min-w-0">
                              <div
                                className={`w-8 h-8 rounded-lg flex items-center justify-center text-xs font-extrabold shrink-0 tabular-nums ${
                                  idx === 0
                                    ? 'bg-amber-100 text-amber-800 border border-amber-300'
                                    : idx === 1
                                    ? 'bg-stone-200 text-stone-700'
                                    : idx === 2
                                    ? 'bg-orange-100 text-orange-800'
                                    : 'bg-stone-100 text-stone-600'
                                }`}
                              >
                                {idx < 3 ? <Medal className="w-4 h-4" /> : toPersianNumber(idx + 1)}
                              </div>
                              <div className="min-w-0">
                                <div className="text-sm font-bold text-stone-900 truncate">
                                  {p.username} {isSelf ? '· شما' : ''}
                                </div>
                                <div className="text-[11px] text-stone-500 tabular-nums">
                                  {p.side === 'lashkar' ? 'لشکر' : 'دیو'} ·{' '}
                                  {DIFFICULTY_LABELS[p.difficulty]} ·{' '}
                                  {toPersianNumber(p.bestMoves)} حرکت
                                  {p.bestTimeSeconds > 0 ? (
                                    <>
                                      {' '}· <span dir="ltr">{formatDuration(p.bestTimeSeconds)}</span>
                                    </>
                                  ) : null}
                                </div>
                              </div>
                            </div>

                            <div className="text-left shrink-0 tabular-nums">
                              <div className="text-sm font-extrabold text-amber-900">
                                {formatScore(p.score)}
                              </div>
                              <div className="text-[10px] text-stone-500">بهترین امتیاز</div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              ) : (
              <>
              <p className="text-xs text-stone-600">
                رتبه‌بندی بر اساس <strong>کمترین تعداد حرکت و کمترین زمان صرف‌شده</strong> تا رسیدن به پیروزی مرتب شده است.
              </p>

              {/* Competitive Filter */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                {(
                  [
                    { id: 'all', label: 'همه رکوردها' },
                    { id: 'ai_lashkar', label: 'تک‌نفره · لشکر' },
                    { id: 'ai_div', label: 'تک‌نفره · دیو' },
                    { id: 'local', label: 'دونفره' },
                  ] as const
                ).map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setCompFilter(item.id)}
                    className={`min-h-[38px] px-2.5 py-1.5 rounded-lg text-xs font-semibold border cursor-pointer transition-colors ${
                      compFilter === item.id
                        ? 'bg-teal-800 text-white border-teal-800'
                        : 'bg-white/70 text-stone-700 border-stone-900/12 hover:bg-stone-200/50'
                    }`}
                  >
                    {item.label}
                  </button>
                ))}
              </div>

              {sortedCompetitive.length === 0 ? (
                <div className="rounded-2xl bg-[#F5EFE4] border border-stone-900/10 p-6 text-center space-y-2">
                  <Trophy className="w-8 h-8 text-amber-700 mx-auto" />
                  <p className="text-sm font-semibold text-stone-800">
                    هنوز رکورد رقابتی در این بخش ثبت نشده است.
                  </p>
                  <p className="text-xs text-stone-600">
                    یک دست بازی تک‌نفره یا دونفره را به پایان برسانید تا رکورد برنده بر اساس حرکت و زمان ثبت شود.
                  </p>
                </div>
              ) : (
                <div className="space-y-2">
                  {sortedCompetitive.map((rec, idx) => {
                    const score = getCompetitiveRecordScore(rec);
                    return (
                      <div
                        key={rec.id}
                        className="rounded-xl bg-white/80 border border-stone-900/10 px-3.5 py-2.5 flex items-center justify-between gap-3"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <div
                            className={`w-8 h-8 rounded-lg flex items-center justify-center text-xs font-extrabold shrink-0 tabular-nums ${
                              idx === 0
                                ? 'bg-amber-100 text-amber-800 border border-amber-300'
                                : idx === 1
                                ? 'bg-stone-200 text-stone-700'
                                : idx === 2
                                ? 'bg-orange-100 text-orange-800'
                                : 'bg-stone-100 text-stone-600'
                            }`}
                          >
                            {idx < 3 ? <Medal className="w-4 h-4" /> : toPersianNumber(idx + 1)}
                          </div>

                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5">
                              {rec.side === 'lashkar' ? (
                                <Shield className="w-3.5 h-3.5 text-amber-700 shrink-0" />
                              ) : (
                                <Flame className="w-3.5 h-3.5 text-red-700 shrink-0" />
                              )}
                              <span className="text-sm font-bold text-stone-900 truncate">
                                {rec.playerName}
                              </span>
                            </div>
                            <div className="mt-0.5 flex flex-wrap items-center gap-x-2 text-[11px] text-stone-500">
                              <span>
                                {rec.side === 'lashkar' ? 'لشکر' : 'دیو'} ·{' '}
                                {rec.mode === 'ai'
                                  ? `هوش مصنوعی (${DIFFICULTY_LABELS[rec.difficulty ?? 'medium']})`
                                  : rec.isDraw
                                  ? 'دونفره (مساوی)'
                                  : 'دونفره'}
                              </span>
                              <span className="tabular-nums text-amber-800 font-semibold">
                                {formatScore(score)} امتیاز{rec.isDraw ? ' (سهم مساوی)' : ''}
                              </span>
                            </div>
                          </div>
                        </div>

                        <div className="text-left shrink-0 tabular-nums">
                          <div className="text-sm font-extrabold text-teal-900">
                            {toPersianNumber(rec.moves)} حرکت
                          </div>
                          <div className="text-[11px] text-stone-600 inline-flex items-center justify-end gap-1">
                            <Clock className="w-3 h-3 text-teal-700" />
                            <span dir="ltr">{formatDuration(rec.durationSeconds)}</span>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
              </>
              )}
            </>
          )}
        </div>

        {/* Footer */}
        <div className="p-4 pt-2.5 border-t border-stone-900/10 bg-[#FAF6EE] shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="w-full min-h-[48px] rounded-xl bg-teal-800 hover:bg-teal-900 active:scale-[0.98] text-white font-semibold text-sm transition-all cursor-pointer"
          >
            بستن
          </button>
        </div>
      </div>
    </div>
  );
};
