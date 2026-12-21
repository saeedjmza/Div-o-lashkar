import { DEFAULT_AVATAR_ID } from '../game/avatars';
import {
  getCompetitiveRecordScore,
  getStageSummaryStats,
  mergeRecordsStores,
  persistRecords,
} from '../game/records';
import { STAGES } from '../game/stages';
import type { PlayerSide, RecordsStore } from '../game/types';
import {
  LEADERBOARD_ID,
  PLAYER_PROFILE_ENTITY_TYPE,
  SOLO_LEADERBOARD_ID,
  STAGES_LEADERBOARD_ID,
  callAuthenticatedBrainCloud,
  ensureBrainCloudAuthenticated,
  getBrainCloudProfileId,
  isBrainCloudConfigured,
  isNetworkOnline,
  mapBrainCloudError,
  resetBrainCloudSession,
  updateServerClockOffset,
} from './brainCloudClient';

const PROFILE_STORAGE_KEY = 'div_lashkar_player_profile_v1';

export type SyncStatus =
  | 'unconfigured'
  | 'offline'
  | 'syncing'
  | 'synced'
  | 'idle'
  | 'error';

export interface PlayerProfile {
  id: string;
  username: string;
  avatarId: string;
  rating: number;
  wins: number;
  losses: number;
  puzzlesSolved: number;
  preferredSide?: PlayerSide;
  entityId?: string | null;
  entityVersion?: number;
  pendingSync: boolean;
  lastSyncedAt: number | null;
  updatedAt: number;
}

export interface PlayerSummaryRow {
  id: string;
  username: string;
  rating: number;
  wins: number;
  losses: number;
  puzzles_solved: number;
  avatarId?: string;
}

export interface ProfileSyncResult {
  ok: boolean;
  synced: boolean;
  status: SyncStatus;
  profile: PlayerProfile;
  records?: RecordsStore;
  restoredFromRemote?: boolean;
  message?: string;
  error?: string;
  duplicateUsername?: boolean;
  suggestions?: string[];
  requiresUsername?: boolean;
}

export interface SeekingEntityPatch {
  seekingMatch: boolean;
  seekingSide: PlayerSide | null;
  seekingSessionId: string | null;
  seekingUpdatedAt: number;
  seekingStartedAt?: number;
}

interface StoredBrainCloudEntityData {
  username: string;
  avatarId: string;
  rating: number;
  wins: number;
  losses: number;
  puzzlesSolved: number;
  preferredSide?: PlayerSide;
  recordsBackup?: RecordsStore;
  seekingMatch?: boolean;
  seekingSide?: PlayerSide | null;
  seekingSessionId?: string | null;
  seekingUpdatedAt?: number;
  seekingStartedAt?: number;
  updatedAt: number;
}

export function generatePlayerId(): string {
  try {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
      return crypto.randomUUID();
    }
  } catch {
    // Fallback below
  }

  const bytes = new Uint8Array(16);
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < 16; i += 1) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

export function computePlayerRating(wins: number, losses: number, puzzlesSolved: number): number {
  return Math.max(100, 1000 + wins * 25 - losses * 12 + puzzlesSolved * 15);
}

export function validateUsername(raw: string): {
  valid: boolean;
  cleaned: string;
  error?: string;
} {
  const cleaned = raw.trim().replace(/\s+/g, ' ');
  if (!cleaned) {
    return {
      valid: false,
      cleaned,
      error: 'لطفاً یک نام کاربری یا نام نمایشی وارد کنید.',
    };
  }
  if (cleaned.length < 2) {
    return {
      valid: false,
      cleaned,
      error: 'نام کاربری باید حداقل ۲ کاراکتر باشد.',
    };
  }
  if (cleaned.length > 24) {
    return {
      valid: false,
      cleaned,
      error: 'نام کاربری نباید بیشتر از ۲۴ کاراکتر باشد.',
    };
  }
  return { valid: true, cleaned };
}

export function buildUsernameSuggestions(baseName: string): string[] {
  const cleanBase = baseName.trim().replace(/\s+/g, '_').slice(0, 16) || 'بازیکن';
  const randA = Math.floor(10 + Math.random() * 89);
  const randB = Math.floor(100 + Math.random() * 899);
  return [`${cleanBase}_${randA}`, `${cleanBase}_زواره`, `${cleanBase}_${randB}`];
}

export function persistPlayerProfile(profile: PlayerProfile): void {
  try {
    window.localStorage.setItem(PROFILE_STORAGE_KEY, JSON.stringify(profile));
  } catch {
    // Ignore storage quota / private mode errors
  }
}

export function loadPlayerProfile(records?: RecordsStore, fallbackName = ''): PlayerProfile {
  const stageSolvedFromStore = records ? Object.keys(records.stageBest).length : 0;

  try {
    const raw = window.localStorage.getItem(PROFILE_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<PlayerProfile>;
      const wins = typeof parsed.wins === 'number' && parsed.wins >= 0 ? parsed.wins : 0;
      const losses = typeof parsed.losses === 'number' && parsed.losses >= 0 ? parsed.losses : 0;
      const storedPuzzles =
        typeof parsed.puzzlesSolved === 'number' && parsed.puzzlesSolved >= 0
          ? parsed.puzzlesSolved
          : 0;
      const puzzlesSolved = Math.max(storedPuzzles, stageSolvedFromStore);
      const computedRating = computePlayerRating(wins, losses, puzzlesSolved);
      const rating =
        typeof parsed.rating === 'number' && parsed.rating >= 100
          ? Math.max(parsed.rating, computedRating)
          : computedRating;

      const hydrated: PlayerProfile = {
        id: typeof parsed.id === 'string' && parsed.id.length >= 8 ? parsed.id : generatePlayerId(),
        username: typeof parsed.username === 'string' ? parsed.username : fallbackName.trim(),
        avatarId: typeof parsed.avatarId === 'string' ? parsed.avatarId : DEFAULT_AVATAR_ID,
        rating,
        wins,
        losses,
        puzzlesSolved,
        preferredSide:
          parsed.preferredSide === 'div' || parsed.preferredSide === 'lashkar'
            ? parsed.preferredSide
            : undefined,
        entityId: typeof parsed.entityId === 'string' ? parsed.entityId : null,
        entityVersion: typeof parsed.entityVersion === 'number' ? parsed.entityVersion : -1,
        pendingSync: Boolean(parsed.pendingSync) || puzzlesSolved > storedPuzzles,
        lastSyncedAt: typeof parsed.lastSyncedAt === 'number' ? parsed.lastSyncedAt : null,
        updatedAt: typeof parsed.updatedAt === 'number' ? parsed.updatedAt : Date.now(),
      };
      persistPlayerProfile(hydrated);
      return hydrated;
    }
  } catch {
    // Fallback to creating a fresh guest profile
  }

  const initial: PlayerProfile = {
    id: generatePlayerId(),
    username: fallbackName.trim(),
    avatarId: DEFAULT_AVATAR_ID,
    rating: computePlayerRating(0, 0, stageSolvedFromStore),
    wins: 0,
    losses: 0,
    puzzlesSolved: stageSolvedFromStore,
    entityId: null,
    entityVersion: -1,
    pendingSync: stageSolvedFromStore > 0,
    lastSyncedAt: null,
    updatedAt: Date.now(),
  };
  persistPlayerProfile(initial);
  return initial;
}

export function deriveSyncStatus(profile: PlayerProfile, isSyncingNow = false): SyncStatus {
  if (isSyncingNow) return 'syncing';
  if (!isBrainCloudConfigured()) return 'unconfigured';
  if (!isNetworkOnline()) return 'offline';
  if (profile.lastSyncedAt && !profile.pendingSync) return 'synced';
  return 'idle';
}

export function recordMatchOutcome(
  current: PlayerProfile,
  outcome:
    | { kind: 'ai-win' }
    | { kind: 'ai-loss' }
    | { kind: 'stage-win'; totalStagesSolved: number }
): PlayerProfile {
  let wins = current.wins;
  let losses = current.losses;
  let puzzlesSolved = current.puzzlesSolved;

  if (outcome.kind === 'ai-win') {
    wins += 1;
  } else if (outcome.kind === 'ai-loss') {
    losses += 1;
  } else if (outcome.kind === 'stage-win') {
    puzzlesSolved = Math.max(puzzlesSolved, outcome.totalStagesSolved);
  }

  const rating = Math.max(current.rating, computePlayerRating(wins, losses, puzzlesSolved));
  const next: PlayerProfile = {
    ...current,
    wins,
    losses,
    puzzlesSolved,
    rating,
    pendingSync: true,
    updatedAt: Date.now(),
  };
  persistPlayerProfile(next);
  return next;
}

export function importLocalStageRecordsIntoProfile(
  current: PlayerProfile,
  records: RecordsStore
): PlayerProfile {
  const solvedCount = Object.keys(records.stageBest).length;
  const competitiveWins = records.competitiveRecords.filter((r) => r.mode === 'ai').length;
  const nextWins = Math.max(current.wins, competitiveWins);
  const nextPuzzles = Math.max(current.puzzlesSolved, solvedCount);
  const nextRating = Math.max(
    current.rating,
    computePlayerRating(nextWins, current.losses, nextPuzzles)
  );

  const next: PlayerProfile = {
    ...current,
    wins: nextWins,
    puzzlesSolved: nextPuzzles,
    rating: nextRating,
    pendingSync:
      current.pendingSync || nextWins !== current.wins || nextPuzzles !== current.puzzlesSolved,
    updatedAt: Date.now(),
  };
  persistPlayerProfile(next);
  return next;
}

export async function syncProfileEntityStats(
  profile: PlayerProfile,
  options: {
    seekingPatch?: SeekingEntityPatch;
    records?: RecordsStore;
    preferRemoteProfile?: boolean;
  } = {}
): Promise<{
  entityId: string | null;
  entityVersion: number;
  entityUpdatedAt: number | null;
  mergedRecords?: RecordsStore;
  restoredFromRemote: boolean;
  merged: Pick<
    PlayerProfile,
    'username' | 'avatarId' | 'preferredSide' | 'rating' | 'wins' | 'losses' | 'puzzlesSolved'
  >;
}> {
  const readRes = await callAuthenticatedBrainCloud((wrapper, cb) => {
    wrapper.brainCloudClient.entity.getEntitiesByType(PLAYER_PROFILE_ENTITY_TYPE, cb);
  });

  const existingList: Array<{
    entityId: string;
    version: number;
    updatedAt?: number;
    data?: Partial<StoredBrainCloudEntityData>;
  }> = readRes.data?.entities ?? [];

  const existing = existingList[0];
  const remoteData = existing?.data ?? {};
  if (typeof existing?.updatedAt === 'number') {
    updateServerClockOffset(existing.updatedAt);
  }

  const localRecords = options.records;
  const mergedRecords = localRecords
    ? mergeRecordsStores(localRecords, remoteData.recordsBackup)
    : remoteData.recordsBackup;
  const solvedFromMergedRecords = mergedRecords ? Object.keys(mergedRecords.stageBest).length : 0;

  const remoteUsername = typeof remoteData.username === 'string' ? remoteData.username.trim() : '';
  const localUsername = profile.username.trim();
  const useRemoteIdentity = Boolean(options.preferRemoteProfile && remoteUsername);
  const resolvedUsername = useRemoteIdentity
    ? remoteUsername
    : localUsername || remoteUsername;
  const resolvedAvatarId =
    useRemoteIdentity && typeof remoteData.avatarId === 'string' && remoteData.avatarId.trim()
      ? remoteData.avatarId.trim()
      : profile.avatarId ||
        (typeof remoteData.avatarId === 'string' && remoteData.avatarId.trim()
          ? remoteData.avatarId.trim()
          : DEFAULT_AVATAR_ID);
  const resolvedPreferredSide = profile.preferredSide ?? remoteData.preferredSide;

  const mergedWins = Math.max(profile.wins, typeof remoteData.wins === 'number' ? remoteData.wins : 0);
  const mergedLosses = Math.max(
    profile.losses,
    typeof remoteData.losses === 'number' ? remoteData.losses : 0
  );
  const mergedPuzzles = Math.max(
    profile.puzzlesSolved,
    typeof remoteData.puzzlesSolved === 'number' ? remoteData.puzzlesSolved : 0,
    solvedFromMergedRecords
  );
  const remoteRating = typeof remoteData.rating === 'number' ? remoteData.rating : 1000;
  const mergedRating = Math.max(
    profile.rating,
    remoteRating,
    computePlayerRating(mergedWins, mergedLosses, mergedPuzzles)
  );

  const restoredFromRemote = Boolean(
    useRemoteIdentity ||
      (localRecords &&
        mergedRecords &&
        (Object.keys(mergedRecords.stageBest).length > Object.keys(localRecords.stageBest).length ||
          mergedRecords.competitiveRecords.length > localRecords.competitiveRecords.length ||
          mergedRecords.unlockedStageId > localRecords.unlockedStageId)) ||
      mergedWins > profile.wins ||
      mergedLosses > profile.losses ||
      mergedPuzzles > profile.puzzlesSolved ||
      mergedRating > profile.rating
  );

  // Preserve seeking metadata only if explicitly patched (or keep existing fields untouched during normal profile syncs)
  const seekingFields: Pick<
    StoredBrainCloudEntityData,
    'seekingMatch' | 'seekingSide' | 'seekingSessionId' | 'seekingUpdatedAt' | 'seekingStartedAt'
  > = options.seekingPatch
    ? {
        seekingMatch: options.seekingPatch.seekingMatch,
        seekingSide: options.seekingPatch.seekingSide,
        seekingSessionId: options.seekingPatch.seekingSessionId,
        seekingUpdatedAt: options.seekingPatch.seekingUpdatedAt,
        seekingStartedAt:
          options.seekingPatch.seekingStartedAt ??
          (options.seekingPatch.seekingMatch ? options.seekingPatch.seekingUpdatedAt : 0),
      }
    : {
        seekingMatch: remoteData.seekingMatch === true,
        seekingSide:
          remoteData.seekingSide === 'div' || remoteData.seekingSide === 'lashkar'
            ? remoteData.seekingSide
            : null,
        seekingSessionId:
          typeof remoteData.seekingSessionId === 'string' ? remoteData.seekingSessionId : null,
        seekingUpdatedAt:
          typeof remoteData.seekingUpdatedAt === 'number' ? remoteData.seekingUpdatedAt : 0,
        seekingStartedAt:
          typeof remoteData.seekingStartedAt === 'number' ? remoteData.seekingStartedAt : 0,
      };

  const payload: StoredBrainCloudEntityData = {
    username: resolvedUsername,
    avatarId: resolvedAvatarId,
    rating: mergedRating,
    wins: mergedWins,
    losses: mergedLosses,
    puzzlesSolved: mergedPuzzles,
    preferredSide: resolvedPreferredSide,
    ...(mergedRecords ? { recordsBackup: mergedRecords } : {}),
    ...seekingFields,
    updatedAt: Date.now(),
  };

  // ACL { other: 1 } lets opponents read basic stats (read-only) while only owner can write
  const publicReadAcl = { other: 1 };

  if (existing?.entityId) {
    const updateRes = await callAuthenticatedBrainCloud((wrapper, cb) => {
      wrapper.brainCloudClient.entity.updateEntity(
        existing.entityId,
        PLAYER_PROFILE_ENTITY_TYPE,
        payload,
        publicReadAcl,
        -1,
        cb
      );
    });
    const updatedAt =
      typeof updateRes.data?.updatedAt === 'number' ? updateRes.data.updatedAt : null;
    if (updatedAt !== null) updateServerClockOffset(updatedAt);
    return {
      entityId: existing.entityId,
      entityVersion: updateRes.data?.version ?? existing.version + 1,
      entityUpdatedAt: updatedAt,
      mergedRecords,
      restoredFromRemote,
      merged: {
        username: resolvedUsername,
        avatarId: resolvedAvatarId,
        preferredSide: resolvedPreferredSide,
        rating: mergedRating,
        wins: mergedWins,
        losses: mergedLosses,
        puzzlesSolved: mergedPuzzles,
      },
    };
  }

  const createRes = await callAuthenticatedBrainCloud((wrapper, cb) => {
    wrapper.brainCloudClient.entity.createEntity(
      PLAYER_PROFILE_ENTITY_TYPE,
      payload,
      publicReadAcl,
      cb
    );
  });
  const createdAt =
    typeof createRes.data?.updatedAt === 'number' ? createRes.data.updatedAt : null;
  if (createdAt !== null) updateServerClockOffset(createdAt);

  return {
    entityId: createRes.data?.entityId ?? null,
    entityVersion: createRes.data?.version ?? 1,
    entityUpdatedAt: createdAt,
    mergedRecords,
    restoredFromRemote,
    merged: {
      username: resolvedUsername,
      avatarId: resolvedAvatarId,
      preferredSide: resolvedPreferredSide,
      rating: mergedRating,
      wins: mergedWins,
      losses: mergedLosses,
      puzzlesSolved: mergedPuzzles,
    },
  };
}

export async function syncOfflineLeaderboards(
  profile: PlayerProfile,
  records: RecordsStore
): Promise<{ stagesPosted: boolean; soloPosted: boolean }> {
  if (!isBrainCloudConfigured() || !isNetworkOnline()) {
    return { stagesPosted: false, soloPosted: false };
  }

  let stagesPosted = false;
  let soloPosted = false;
  const cleanName = profile.username.trim() || 'بازیکن مهمان';

  // 1. Separate global leaderboard for 50-stage puzzle mode (total score)
  const stageStats = getStageSummaryStats(records, STAGES);
  if (stageStats.solvedCount > 0 && stageStats.totalScore > 0) {
    try {
      await callAuthenticatedBrainCloud((w, cb) => {
        w.brainCloudClient.socialLeaderboard.postScoreToLeaderboard(
          STAGES_LEADERBOARD_ID,
          Math.max(0, Math.round(stageStats.totalScore)),
          {
            username: cleanName,
            avatarId: profile.avatarId,
            solvedCount: stageStats.solvedCount,
            totalStars: stageStats.totalStars,
            totalBestMoves: stageStats.totalBestMoves,
            totalBestTimeSeconds: stageStats.totalBestTimeSeconds,
            perfectCount: stageStats.perfectCount,
          },
          cb
        );
      });
      stagesPosted = true;
    } catch {
      // Non-fatal if div_o_lashkar_stages leaderboard is not created yet
    }
  }

  // 2. Separate global leaderboard for single-player AI mode (highest win score)
  const aiRecords = records.competitiveRecords.filter((r) => r.mode === 'ai');
  if (aiRecords.length > 0) {
    let bestAiRecord = aiRecords[0];
    let bestAiScore = getCompetitiveRecordScore(aiRecords[0]);
    for (let i = 1; i < aiRecords.length; i += 1) {
      const candidateScore = getCompetitiveRecordScore(aiRecords[i]);
      if (candidateScore > bestAiScore) {
        bestAiScore = candidateScore;
        bestAiRecord = aiRecords[i];
      }
    }

    if (bestAiScore > 0) {
      try {
        await callAuthenticatedBrainCloud((w, cb) => {
          w.brainCloudClient.socialLeaderboard.postScoreToLeaderboard(
            SOLO_LEADERBOARD_ID,
            Math.max(0, Math.round(bestAiScore)),
            {
              username: cleanName,
              avatarId: profile.avatarId,
              bestMoves: bestAiRecord.moves,
              bestTimeSeconds: bestAiRecord.durationSeconds ?? 0,
              side: bestAiRecord.side,
              difficulty: bestAiRecord.difficulty ?? 'medium',
              totalAiWins: aiRecords.length,
            },
            cb
          );
        });
        soloPosted = true;
      } catch {
        // Non-fatal if div_o_lashkar_solo leaderboard is not created yet
      }
    }
  }

  return { stagesPosted, soloPosted };
}

export async function saveAndSyncPlayerProfile(
  current: PlayerProfile,
  options: {
    username?: string;
    avatarId?: string;
    records?: RecordsStore;
    requireUsernameForRemote?: boolean;
    preferRemoteProfile?: boolean;
  } = {}
): Promise<ProfileSyncResult> {
  const desiredAvatarId = options.avatarId ?? current.avatarId;
  const rawUsername = options.username !== undefined ? options.username : current.username;

  const baseUpdated = options.records
    ? importLocalStageRecordsIntoProfile({ ...current, avatarId: desiredAvatarId }, options.records)
    : { ...current, avatarId: desiredAvatarId };

  const validation = validateUsername(rawUsername);
  if (!validation.valid && !options.preferRemoteProfile) {
    if (options.requireUsernameForRemote) {
      return {
        ok: false,
        synced: false,
        requiresUsername: true,
        status: deriveSyncStatus(baseUpdated),
        profile: baseUpdated,
        error: validation.error,
      };
    }
    const guestLocal: PlayerProfile = {
      ...baseUpdated,
      avatarId: desiredAvatarId,
      updatedAt: Date.now(),
    };
    persistPlayerProfile(guestLocal);
    return {
      ok: true,
      synced: false,
      status: deriveSyncStatus(guestLocal),
      profile: guestLocal,
      message: 'آواتار پروفایل روی دستگاه ذخیره شد.',
    };
  }

  const localSaved: PlayerProfile = {
    ...baseUpdated,
    username: validation.valid ? validation.cleaned : baseUpdated.username,
    avatarId: desiredAvatarId,
    pendingSync: true,
    updatedAt: Date.now(),
  };
  if (validation.valid) {
    persistPlayerProfile(localSaved);
  }

  if (!isBrainCloudConfigured()) {
    return {
      ok: true,
      synced: false,
      status: 'unconfigured',
      profile: localSaved,
      message: 'نام و آواتار روی دستگاه ذخیره شد.',
    };
  }

  if (!isNetworkOnline()) {
    return {
      ok: true,
      synced: false,
      status: 'offline',
      profile: localSaved,
      message: 'اتصال اینترنت برقرار نیست؛ تغییرات روی دستگاه ذخیره شد.',
    };
  }

  try {
    const wrapper = await ensureBrainCloudAuthenticated();
    if (!wrapper) {
      return {
        ok: true,
        synced: false,
        status: 'offline',
        profile: localSaved,
        message: 'اطلاعات پروفایل روی دستگاه ذخیره شد.',
      };
    }

    const remoteProfileId = getBrainCloudProfileId() ?? localSaved.id;

    // 1. Sync profile entity FIRST so a fresh reinstall with ANDROID_ID restores saved username/avatar/stages before writing back
    const entitySync = await syncProfileEntityStats(
      {
        ...localSaved,
        id: remoteProfileId,
      },
      {
        records: options.records,
        preferRemoteProfile: options.preferRemoteProfile,
      }
    );

    const finalUsername =
      entitySync.merged.username.trim() ||
      (validation.valid ? validation.cleaned : '') ||
      `مهمان_${remoteProfileId.slice(0, 4)}`;
    const finalAvatarId = entitySync.merged.avatarId || desiredAvatarId;
    const finalRecords = entitySync.mergedRecords;

    if (finalRecords) {
      persistRecords(finalRecords);
    }

    // 2. Update display name in brainCloud PlayerState
    await callAuthenticatedBrainCloud((w, cb) => {
      w.brainCloudClient.playerState.updateUserName(finalUsername, cb);
    });

    // 3. Publish summary friend data so matchmaking opponents & leaderboard show avatar/stats/role
    await callAuthenticatedBrainCloud((w, cb) => {
      const summaryData: Record<string, unknown> = {
        username: finalUsername,
        avatarId: finalAvatarId,
        rating: entitySync.merged.rating,
        wins: entitySync.merged.wins,
        losses: entitySync.merged.losses,
        puzzlesSolved: entitySync.merged.puzzlesSolved,
      };
      if (entitySync.merged.preferredSide) {
        summaryData.preferredRole = entitySync.merged.preferredSide;
      }
      w.brainCloudClient.playerState.updateSummaryFriendData(summaryData, cb);
    }).catch(() => {
      // Non-fatal metadata update
    });

    // 4. Sync matchmaking player rating
    await callAuthenticatedBrainCloud((w, cb) => {
      w.brainCloudClient.matchMaking.setPlayerRating(entitySync.merged.rating, cb);
    }).catch(() => {
      // Non-fatal if MatchMaking is not yet enabled in portal
    });

    // 5. Submit current online rating to global online leaderboard (non-fatal if leaderboard isn't created yet)
    await callAuthenticatedBrainCloud((w, cb) => {
      w.brainCloudClient.socialLeaderboard.postScoreToLeaderboard(
        LEADERBOARD_ID,
        entitySync.merged.rating,
        {
          username: finalUsername,
          avatarId: finalAvatarId,
          wins: entitySync.merged.wins,
          losses: entitySync.merged.losses,
          puzzlesSolved: entitySync.merged.puzzlesSolved,
        },
        cb
      );
    }).catch(() => {
      // Non-fatal if leaderboard is not created yet
    });

    // 6. Sync separate offline leaderboards (stages & single-player AI) when records exist
    if (finalRecords) {
      await syncOfflineLeaderboards(
        {
          ...localSaved,
          id: remoteProfileId,
          username: finalUsername,
          avatarId: finalAvatarId,
          rating: entitySync.merged.rating,
          wins: entitySync.merged.wins,
          losses: entitySync.merged.losses,
          puzzlesSolved: entitySync.merged.puzzlesSolved,
        },
        finalRecords
      );
    }

    const syncedProfile: PlayerProfile = {
      id: remoteProfileId,
      username: finalUsername,
      avatarId: finalAvatarId,
      rating: entitySync.merged.rating,
      wins: entitySync.merged.wins,
      losses: entitySync.merged.losses,
      puzzlesSolved: entitySync.merged.puzzlesSolved,
      preferredSide: entitySync.merged.preferredSide,
      entityId: entitySync.entityId,
      entityVersion: entitySync.entityVersion,
      pendingSync: false,
      lastSyncedAt: Date.now(),
      updatedAt: Date.now(),
    };
    persistPlayerProfile(syncedProfile);

    return {
      ok: true,
      synced: true,
      status: 'synced',
      profile: syncedProfile,
      records: finalRecords,
      restoredFromRemote: entitySync.restoredFromRemote,
      message: entitySync.restoredFromRemote
        ? 'اطلاعات و مراحل قبلی شما بازیابی و همگام‌سازی شد.'
        : 'تغییرات پروفایل ذخیره شد.',
    };
  } catch (err) {
    return {
      ok: true,
      synced: false,
      status: isNetworkOnline() ? 'error' : 'offline',
      profile: localSaved,
      message: mapBrainCloudError(
        err,
        'تغییرات پروفایل روی دستگاه ذخیره شد.'
      ),
    };
  }
}

export function switchToNewGuestAccount(keepAvatarId = DEFAULT_AVATAR_ID): PlayerProfile {
  void resetBrainCloudSession();
  const fresh: PlayerProfile = {
    id: generatePlayerId(),
    username: '',
    avatarId: keepAvatarId,
    rating: 1000,
    wins: 0,
    losses: 0,
    puzzlesSolved: 0,
    entityId: null,
    entityVersion: -1,
    pendingSync: false,
    lastSyncedAt: null,
    updatedAt: Date.now(),
  };
  persistPlayerProfile(fresh);
  return fresh;
}
