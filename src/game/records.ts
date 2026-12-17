import type { StageDefinition } from './stages';
import type { CompetitiveBestRecord, RecordsStore, StageBestRecord } from './types';

const RECORDS_STORAGE_KEY = 'div_lashkar_records_v1';

const DEFAULT_RECORDS: RecordsStore = {
  unlockedStageId: 1,
  stageBest: {},
  competitiveRecords: [],
};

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

function persistRecords(store: RecordsStore): void {
  try {
    window.localStorage.setItem(RECORDS_STORAGE_KEY, JSON.stringify(store));
  } catch {
    // Ignore private mode / quota errors
  }
}

export function calculateStageStars(stage: StageDefinition, movesUsed: number): 1 | 2 | 3 {
  if (movesUsed <= stage.optimalMoves) return 3;
  if (movesUsed <= stage.optimalMoves + 1) return 2;
  return 1;
}

export function saveStageWin(
  current: RecordsStore,
  stage: StageDefinition,
  movesUsed: number,
  playerName: string
): { isNewBest: boolean; stars: 1 | 2 | 3; store: RecordsStore } {
  const stars = calculateStageStars(stage, movesUsed);
  const existing = current.stageBest[stage.id];
  const isNewBest = !existing || movesUsed < existing.bestMoves;
  const cleanName = playerName.trim() || 'بازیکن';

  const nextRecord: StageBestRecord = isNewBest
    ? {
        stageId: stage.id,
        bestMoves: movesUsed,
        stars,
        playerName: cleanName,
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
  return { isNewBest, stars, store: nextStore };
}

export function sortCompetitiveRecords(records: CompetitiveBestRecord[]): CompetitiveBestRecord[] {
  return [...records].sort((a, b) => {
    if (a.moves !== b.moves) return a.moves - b.moves; // Fewer moves wins!
    if (a.lashkarRemaining !== b.lashkarRemaining) {
      return b.lashkarRemaining - a.lashkarRemaining;
    }
    return b.createdAt - a.createdAt;
  });
}

export function saveCompetitiveWin(
  current: RecordsStore,
  entry: Omit<CompetitiveBestRecord, 'id' | 'createdAt'>
): { isTopRecord: boolean; rank: number; store: RecordsStore } {
  const record: CompetitiveBestRecord = {
    ...entry,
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
  const prevBest = categoryMatches.reduce(
    (min, r) => (r.moves < min ? r.moves : min),
    Infinity
  );
  const isTopRecord = record.moves < prevBest;

  const combined = sortCompetitiveRecords([...current.competitiveRecords, record]).slice(0, 50);
  const rank = combined.findIndex((r) => r.id === record.id) + 1;

  const nextStore: RecordsStore = {
    ...current,
    competitiveRecords: combined,
  };

  persistRecords(nextStore);
  return { isTopRecord, rank, store: nextStore };
}

export function getStageSummaryStats(store: RecordsStore): {
  solvedCount: number;
  totalStars: number;
  totalBestMoves: number;
  perfectCount: number;
} {
  const values = Object.values(store.stageBest);
  return {
    solvedCount: values.length,
    totalStars: values.reduce((sum, r) => sum + r.stars, 0),
    totalBestMoves: values.reduce((sum, r) => sum + r.bestMoves, 0),
    perfectCount: values.filter((r) => r.stars === 3).length,
  };
}
