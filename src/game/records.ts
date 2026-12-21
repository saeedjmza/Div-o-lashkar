import { toPersianNumber } from './engine';
import type { StageDefinition } from './stages';
import type {
  AIDifficulty,
  CompetitiveBestRecord,
  RecordsStore,
  StageBestRecord,
} from './types';

const RECORDS_STORAGE_KEY = 'div_lashkar_records_v1';

const DEFAULT_RECORDS: RecordsStore = {
  unlockedStageId: 1,
  stageBest: {},
  competitiveRecords: [],
};

function formatTwoDigits(n: number): string {
  const clamped = Math.max(0, Math.min(99, Math.floor(n)));
  return `${toPersianNumber(Math.floor(clamped / 10))}${toPersianNumber(clamped % 10)}`;
}

export function formatScore(score: number): string {
  const rounded = Math.max(0, Math.round(score));
  return rounded
    .toLocaleString('en-US')
    .replace(/\d/g, (d) => toPersianNumber(Number(d)))
    .replace(/,/g, '٬');
}

export function formatDuration(seconds?: number): string {
  if (typeof seconds !== 'number' || !Number.isFinite(seconds) || seconds < 0) {
    return '—';
  }
  const whole = Math.floor(seconds);
  const mins = Math.floor(whole / 60);
  const secs = whole % 60;
  return `${mins >= 100 ? toPersianNumber(mins) : formatTwoDigits(mins)}:${formatTwoDigits(secs)}`;
}

export function calculateStageScore(
  stage: StageDefinition,
  movesUsed: number,
  durationSeconds: number
): number {
  const safeDuration = Math.max(0, Math.round(durationSeconds));
  const moveAdvantage = Math.max(0, stage.maxMoves - movesUsed);
  const movePoints =
    moveAdvantage * 600 +
    (movesUsed <= stage.optimalMoves ? 400 : 150) +
    stage.tier * 120;
  // Faster completion earns strictly higher time bonus (max 400, min 1)
  const timeBonus = Math.max(1, Math.round(400 / (1 + safeDuration / 30)));
  return 500 + movePoints + timeBonus;
}

export function calculateCompetitiveScore(params: {
  moves: number;
  durationSeconds: number;
  lashkarRemaining: number;
  difficulty?: AIDifficulty;
  mode: 'ai' | 'local';
}): number {
  const safeMoves = Math.max(1, params.moves);
  const safeDuration = Math.max(0, Math.round(params.durationSeconds));
  const diffBonus =
    params.mode === 'local'
      ? 100
      : params.difficulty === 'hard'
      ? 450
      : params.difficulty === 'medium'
      ? 220
      : 50;
  // Fewer moves = higher score (500 per move saved); at equal moves, less time = higher score
  const moveScore = Math.max(0, 120 - safeMoves) * 500;
  const timeBonus = Math.max(1, Math.round(400 / (1 + safeDuration / 60)));
  const pieceBonus = params.lashkarRemaining * 15;
  return 500 + diffBonus + moveScore + timeBonus + pieceBonus;
}

export function getStageRecordScore(
  stage: StageDefinition,
  record: StageBestRecord
): number {
  if (typeof record.score === 'number') return record.score;
  return calculateStageScore(stage, record.bestMoves, record.bestTimeSeconds ?? 999);
}

export function getCompetitiveRecordScore(record: CompetitiveBestRecord): number {
  if (typeof record.score === 'number') return record.score;
  return calculateCompetitiveScore({
    moves: record.moves,
    durationSeconds: record.durationSeconds ?? 999,
    lashkarRemaining: record.lashkarRemaining,
    difficulty: record.difficulty,
    mode: record.mode,
  });
}

export function loadRecords(): RecordsStore {
  try {
    const raw = window.localStorage.getItem(RECORDS_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_RECORDS, stageBest: {}, competitiveRecords: [] };
    const parsed = JSON.parse(raw) as Partial<RecordsStore>;
    return {
      unlockedStageId:
        typeof parsed.unlockedStageId === 'number' && parsed.unlockedStageId >= 1
          ? Math.min(50, parsed.unlockedStageId)
          : 1,
      stageBest: parsed.stageBest && typeof parsed.stageBest === 'object' ? parsed.stageBest : {},
      competitiveRecords: Array.isArray(parsed.competitiveRecords)
        ? parsed.competitiveRecords
        : [],
    };
  } catch {
    return { ...DEFAULT_RECORDS, stageBest: {}, competitiveRecords: [] };
  }
}

export function persistRecords(store: RecordsStore): void {
  try {
    window.localStorage.setItem(RECORDS_STORAGE_KEY, JSON.stringify(store));
  } catch {
    // Ignore private mode / quota errors
  }
}

export function mergeRecordsStores(
  local: RecordsStore,
  remote?: Partial<RecordsStore> | null
): RecordsStore {
  if (!remote || typeof remote !== 'object') {
    return local;
  }

  const remoteUnlocked =
    typeof remote.unlockedStageId === 'number' && Number.isFinite(remote.unlockedStageId)
      ? Math.max(1, Math.min(50, Math.floor(remote.unlockedStageId)))
      : 1;
  const mergedUnlocked = Math.min(50, Math.max(1, local.unlockedStageId, remoteUnlocked));

  const mergedStageBest: Record<number, StageBestRecord> = { ...local.stageBest };
  if (remote.stageBest && typeof remote.stageBest === 'object') {
    for (const [key, rawRemote] of Object.entries(remote.stageBest)) {
      if (!rawRemote || typeof rawRemote !== 'object') continue;
      const stageId = Number(rawRemote.stageId ?? key);
      if (!Number.isFinite(stageId) || stageId < 1 || stageId > 50) continue;
      const bestMoves = Number(rawRemote.bestMoves);
      if (!Number.isFinite(bestMoves) || bestMoves <= 0) continue;

      const remoteRec: StageBestRecord = {
        stageId,
        bestMoves,
        bestTimeSeconds:
          typeof rawRemote.bestTimeSeconds === 'number' && Number.isFinite(rawRemote.bestTimeSeconds)
            ? rawRemote.bestTimeSeconds
            : undefined,
        score:
          typeof rawRemote.score === 'number' && Number.isFinite(rawRemote.score)
            ? rawRemote.score
            : undefined,
        stars: (Math.max(1, Math.min(3, Number(rawRemote.stars) || 1)) as 1 | 2 | 3),
        playerName:
          typeof rawRemote.playerName === 'string' && rawRemote.playerName.trim()
            ? rawRemote.playerName.trim()
            : 'بازیکن',
        updatedAt:
          typeof rawRemote.updatedAt === 'number' && Number.isFinite(rawRemote.updatedAt)
            ? rawRemote.updatedAt
            : 0,
      };

      const existing = mergedStageBest[stageId];
      if (!existing) {
        mergedStageBest[stageId] = remoteRec;
        continue;
      }

      const existingTime = existing.bestTimeSeconds ?? Infinity;
      const remoteTime = remoteRec.bestTimeSeconds ?? Infinity;
      const remoteIsBetter =
        remoteRec.bestMoves < existing.bestMoves ||
        (remoteRec.bestMoves === existing.bestMoves && remoteTime < existingTime);
      const bestStars = Math.max(existing.stars, remoteRec.stars) as 1 | 2 | 3;

      if (remoteIsBetter) {
        mergedStageBest[stageId] = { ...remoteRec, stars: bestStars };
      } else if (bestStars > existing.stars) {
        mergedStageBest[stageId] = { ...existing, stars: bestStars };
      }
    }
  }

  const byId = new Map<string, CompetitiveBestRecord>();
  for (const rec of local.competitiveRecords) {
    if (rec && typeof rec.id === 'string') {
      byId.set(rec.id, rec);
    }
  }
  if (Array.isArray(remote.competitiveRecords)) {
    for (const raw of remote.competitiveRecords) {
      if (
        raw &&
        typeof raw === 'object' &&
        typeof raw.id === 'string' &&
        (raw.mode === 'ai' || raw.mode === 'local') &&
        (raw.side === 'lashkar' || raw.side === 'div') &&
        typeof raw.moves === 'number' &&
        Number.isFinite(raw.moves) &&
        !byId.has(raw.id)
      ) {
        byId.set(raw.id, raw);
      }
    }
  }

  const mergedCompetitive = sortCompetitiveRecords(Array.from(byId.values())).slice(0, 50);

  return {
    unlockedStageId: mergedUnlocked,
    stageBest: mergedStageBest,
    competitiveRecords: mergedCompetitive,
  };
}

export function getStageTimeLimits(stage: StageDefinition): {
  goldSeconds: number;
  silverSeconds: number;
} {
  const goldSeconds = 10 + stage.optimalMoves * 8 + stage.tier * 4;
  const silverSeconds = goldSeconds * 2;
  return { goldSeconds, silverSeconds };
}

export function calculateStageStars(
  stage: StageDefinition,
  movesUsed: number,
  durationSeconds: number = 0
): 1 | 2 | 3 {
  const { goldSeconds, silverSeconds } = getStageTimeLimits(stage);
  const safeDuration = Math.max(0, Math.round(durationSeconds));

  if (movesUsed <= stage.optimalMoves && safeDuration <= goldSeconds) {
    return 3;
  }
  if (movesUsed <= stage.optimalMoves + 1 && safeDuration <= silverSeconds) {
    return 2;
  }
  return 1;
}

export function saveStageWin(
  current: RecordsStore,
  stage: StageDefinition,
  movesUsed: number,
  durationSeconds: number,
  playerName: string
): { isNewBest: boolean; stars: 1 | 2 | 3; score: number; store: RecordsStore } {
  const safeDuration = Math.max(1, Math.round(durationSeconds));
  const earnedStars = calculateStageStars(stage, movesUsed, safeDuration);
  const score = calculateStageScore(stage, movesUsed, safeDuration);
  const existing = current.stageBest[stage.id];
  const existingTime = existing?.bestTimeSeconds ?? Infinity;

  // Fewer moves wins; on equal moves, shorter time wins!
  const isNewBest =
    !existing ||
    movesUsed < existing.bestMoves ||
    (movesUsed === existing.bestMoves && safeDuration < existingTime);

  const bestStars = (existing ? Math.max(existing.stars, earnedStars) : earnedStars) as 1 | 2 | 3;
  const cleanName = playerName.trim() || 'بازیکن';

  const nextRecord: StageBestRecord = isNewBest
    ? {
        stageId: stage.id,
        bestMoves: movesUsed,
        bestTimeSeconds: safeDuration,
        score,
        stars: bestStars,
        playerName: cleanName,
        updatedAt: Date.now(),
      }
    : existing.stars < earnedStars
    ? {
        ...existing,
        stars: bestStars,
        updatedAt: Date.now(),
      }
    : existing;

  const nextUnlocked = Math.min(50, Math.max(current.unlockedStageId, stage.id + 1));

  const nextStore: RecordsStore = {
    ...current,
    unlockedStageId: nextUnlocked,
    stageBest: {
      ...current.stageBest,
      [stage.id]: nextRecord,
    },
  };

  persistRecords(nextStore);
  return { isNewBest, stars: earnedStars, score, store: nextStore };
}

export function sortCompetitiveRecords(records: CompetitiveBestRecord[]): CompetitiveBestRecord[] {
  return [...records].sort((a, b) => {
    if (a.moves !== b.moves) return a.moves - b.moves; // Fewer moves wins!
    const aTime = a.durationSeconds ?? Infinity;
    const bTime = b.durationSeconds ?? Infinity;
    if (aTime !== bTime) return aTime - bTime; // Shorter time wins!
    if (a.lashkarRemaining !== b.lashkarRemaining) {
      return b.lashkarRemaining - a.lashkarRemaining;
    }
    return b.createdAt - a.createdAt;
  });
}

export function saveCompetitiveWin(
  current: RecordsStore,
  entry: Omit<CompetitiveBestRecord, 'id' | 'createdAt' | 'score'>
): { isTopRecord: boolean; rank: number; score: number; store: RecordsStore } {
  const safeDuration = Math.max(1, Math.round(entry.durationSeconds ?? 1));
  const score = calculateCompetitiveScore({
    moves: entry.moves,
    durationSeconds: safeDuration,
    lashkarRemaining: entry.lashkarRemaining,
    difficulty: entry.difficulty,
    mode: entry.mode,
  });

  const record: CompetitiveBestRecord = {
    ...entry,
    durationSeconds: safeDuration,
    score,
    playerName: entry.playerName.trim() || 'بازیکن',
    id: `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
    createdAt: Date.now(),
  };

  const categoryMatches = current.competitiveRecords.filter(
    (r) =>
      r.mode === record.mode &&
      r.side === record.side &&
      (r.mode === 'local' || r.difficulty === record.difficulty)
  );
  const bestInCategory = sortCompetitiveRecords(categoryMatches)[0];
  const isTopRecord =
    !bestInCategory ||
    record.moves < bestInCategory.moves ||
    (record.moves === bestInCategory.moves &&
      safeDuration < (bestInCategory.durationSeconds ?? Infinity));

  const combined = sortCompetitiveRecords([...current.competitiveRecords, record]).slice(0, 50);
  const rank = combined.findIndex((r) => r.id === record.id) + 1;

  const nextStore: RecordsStore = {
    ...current,
    competitiveRecords: combined,
  };

  persistRecords(nextStore);
  return { isTopRecord, rank, score, store: nextStore };
}

export function saveCompetitiveDraw(
  current: RecordsStore,
  entry: {
    lashkarName: string;
    divName: string;
    moves: number;
    durationSeconds: number;
    lashkarRemaining: number;
    capturedCount: number;
  }
): { splitScore: number; totalScore: number; store: RecordsStore } {
  const safeDuration = Math.max(1, Math.round(entry.durationSeconds));
  const totalScore = calculateCompetitiveScore({
    moves: entry.moves,
    durationSeconds: safeDuration,
    lashkarRemaining: entry.lashkarRemaining,
    mode: 'local',
  });
  const splitScore = Math.max(1, Math.round(totalScore / 2));
  const now = Date.now();
  const suffix = Math.random().toString(36).slice(2, 7);

  const lashkarRecord: CompetitiveBestRecord = {
    id: `${now}_draw_l_${suffix}`,
    playerName: entry.lashkarName.trim() || 'بازیکن لشکر',
    mode: 'local',
    side: 'lashkar',
    moves: entry.moves,
    durationSeconds: safeDuration,
    score: splitScore,
    isDraw: true,
    lashkarRemaining: entry.lashkarRemaining,
    capturedCount: entry.capturedCount,
    createdAt: now,
  };

  const divRecord: CompetitiveBestRecord = {
    id: `${now}_draw_d_${suffix}`,
    playerName: entry.divName.trim() || 'بازیکن دیو',
    mode: 'local',
    side: 'div',
    moves: entry.moves,
    durationSeconds: safeDuration,
    score: splitScore,
    isDraw: true,
    lashkarRemaining: entry.lashkarRemaining,
    capturedCount: entry.capturedCount,
    createdAt: now,
  };

  const combined = sortCompetitiveRecords([
    ...current.competitiveRecords,
    lashkarRecord,
    divRecord,
  ]).slice(0, 50);

  const nextStore: RecordsStore = {
    ...current,
    competitiveRecords: combined,
  };

  persistRecords(nextStore);
  return { splitScore, totalScore, store: nextStore };
}

export function getStageSummaryStats(
  store: RecordsStore,
  stagesList: StageDefinition[] = []
): {
  solvedCount: number;
  totalStars: number;
  totalBestMoves: number;
  totalBestTimeSeconds: number;
  totalScore: number;
  perfectCount: number;
} {
  const values = Object.values(store.stageBest);
  const stageMap = new Map(stagesList.map((s) => [s.id, s]));
  const totalScore = values.reduce((sum, r) => {
    if (typeof r.score === 'number') return sum + r.score;
    const st = stageMap.get(r.stageId);
    if (!st) return sum;
    return sum + calculateStageScore(st, r.bestMoves, r.bestTimeSeconds ?? 999);
  }, 0);

  return {
    solvedCount: values.length,
    totalStars: values.reduce((sum, r) => sum + r.stars, 0),
    totalBestMoves: values.reduce((sum, r) => sum + r.bestMoves, 0),
    totalBestTimeSeconds: values.reduce((sum, r) => sum + (r.bestTimeSeconds ?? 0), 0),
    totalScore,
    perfectCount: values.filter((r) => r.stars === 3).length,
  };
}
