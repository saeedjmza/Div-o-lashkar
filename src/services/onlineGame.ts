import { countRemainingLashkar, createInitialBoard } from '../game/engine';
import {
  Board,
  GameState,
  INITIAL_LASHKAR_COUNT,
  Move,
  PlayerSide,
  WinReason,
} from '../game/types';
import {
  PlayerProfile,
  PlayerSummaryRow,
  syncProfileEntityStats,
} from './authProfile';
import {
  BrainCloudApiError,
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
} from './brainCloudClient';

export type OnlineMatchStatus = 'waiting' | 'playing' | 'finished';

export interface OnlineBoardStatePayload {
  board: Board;
  lashkarCount: number;
  capturedCount: number;
  lastMove: Move | null;
  winReason: WinReason | null;
}

export interface OnlineRatingDelta {
  winner_id?: string;
  loser_id?: string;
  winner_delta?: number;
  loser_delta?: number;
  winner_rating?: number;
  loser_rating?: number;
}

export interface OnlinePlayerSummary {
  id: string;
  username: string;
  rating: number;
  wins: number;
  losses: number;
  puzzles_solved: number;
  avatarId?: string;
}

export interface OnlineMatchRecord {
  id: string;
  ownerId: string;
  version: number;
  player_div: string | null;
  player_lashkar: string | null;
  player_div_name?: string;
  player_lashkar_name?: string;
  player_div_rating?: number;
  player_lashkar_rating?: number;
  status: OnlineMatchStatus;
  turn: PlayerSide;
  board_state: OnlineBoardStatePayload;
  move_count: number;
  winner_id: string | null;
  rating_applied: boolean;
  rating_delta?: OnlineRatingDelta | null;
  updated_at: string;
}

export interface MatchActionResult<T = OnlineMatchRecord> {
  ok: boolean;
  data?: T;
  error?: string;
  offline?: boolean;
}

interface BrainCloudMatchStateBlob {
  board_state: OnlineBoardStatePayload;
  player_div: string;
  player_lashkar: string;
  player_div_name?: string;
  player_lashkar_name?: string;
  player_div_rating?: number;
  player_lashkar_rating?: number;
  turn: PlayerSide;
  move_count: number;
  status: OnlineMatchStatus;
  winner_id: string | null;
  rating_applied: boolean;
  rating_delta?: OnlineRatingDelta | null;
  updated_at: string;
}

interface BrainCloudAsyncMatchRaw {
  ownerId?: string;
  matchId?: string;
  version?: number;
  status?: {
    status?: string;
    currentPlayer?: string;
  };
  matchState?: Partial<BrainCloudMatchStateBlob>;
  summary?: Partial<BrainCloudMatchStateBlob> & {
    opponentName?: string;
    forfeitBy?: string;
  };
  players?: Array<{
    playerId?: string;
    playerName?: string;
    summaryFriendData?: Record<string, any>;
  }>;
  updatedAt?: number;
  createdAt?: number;
}

export const WAITING_MATCH_ID = '__braincloud_waiting__';
const POLL_INTERVAL_MS = 4500;

export function buildInitialOnlineBoardPayload(): OnlineBoardStatePayload {
  return {
    board: createInitialBoard(),
    lashkarCount: INITIAL_LASHKAR_COUNT,
    capturedCount: 0,
    lastMove: null,
    winReason: null,
  };
}

export function matchRecordToGameState(match: OnlineMatchRecord): GameState {
  const payload = match.board_state ?? buildInitialOnlineBoardPayload();
  let winner: PlayerSide | null = null;
  if (match.winner_id) {
    if (match.winner_id === match.player_div) winner = 'div';
    else if (match.winner_id === match.player_lashkar) winner = 'lashkar';
  }

  return {
    board: payload.board,
    turn: match.turn,
    moveCount: match.move_count,
    capturedCount: payload.capturedCount ?? 0,
    winner,
    winReason: payload.winReason ?? null,
    lastMove: payload.lastMove ?? null,
  };
}

export function getMyOnlineSide(match: OnlineMatchRecord, playerId: string): PlayerSide | null {
  if (match.player_div === playerId) return 'div';
  if (match.player_lashkar === playerId) return 'lashkar';
  return null;
}

function computeEloOutcome(winnerRating: number, loserRating: number) {
  const expectedWinner = 1 / (1 + Math.pow(10, (loserRating - winnerRating) / 400));
  const delta = Math.max(8, Math.round(32 * (1 - expectedWinner)));
  const newWinnerRating = winnerRating + delta;
  const newLoserRating = Math.max(100, loserRating - delta);
  return {
    winner_delta: delta,
    loser_delta: -(loserRating - newLoserRating),
    winner_rating: newWinnerRating,
    loser_rating: newLoserRating,
  };
}

function parseRawAsyncMatch(raw: BrainCloudAsyncMatchRaw): OnlineMatchRecord | null {
  const matchId = raw?.matchId;
  const ownerId = raw?.ownerId;
  if (!matchId || !ownerId) return null;

  const ms = raw.matchState ?? {};
  const sm = raw.summary ?? {};
  const boardPayload = ms.board_state ?? sm.board_state ?? buildInitialOnlineBoardPayload();
  const rawStatusField =
    typeof raw.status === 'string' ? raw.status : raw.status?.status;
  const statusStr = String(rawStatusField ?? ms.status ?? sm.status ?? 'PENDING').toUpperCase();

  const isCompleted =
    statusStr === 'COMPLETE' ||
    statusStr === 'ABANDONED' ||
    statusStr === 'EXPIRED' ||
    ms.status === 'finished' ||
    sm.status === 'finished' ||
    Boolean(ms.winner_id || sm.winner_id);

  let playerDiv = ms.player_div ?? sm.player_div ?? null;
  let playerLashkar = ms.player_lashkar ?? sm.player_lashkar ?? null;

  // Fallback if players array exists without IDs inside matchState
  if ((!playerDiv || !playerLashkar) && Array.isArray(raw.players) && raw.players.length >= 2) {
    playerLashkar = playerLashkar ?? raw.players[0]?.playerId ?? null;
    playerDiv = playerDiv ?? raw.players[1]?.playerId ?? null;
  }

  let winnerId = ms.winner_id ?? sm.winner_id ?? null;
  if (statusStr === 'ABANDONED' && !winnerId && sm.forfeitBy) {
    winnerId = sm.forfeitBy === playerDiv ? playerLashkar : playerDiv;
  }

  const normalizedBoard: OnlineBoardStatePayload = {
    board: boardPayload.board,
    lashkarCount:
      typeof boardPayload.lashkarCount === 'number'
        ? boardPayload.lashkarCount
        : countRemainingLashkar(boardPayload.board),
    capturedCount: boardPayload.capturedCount ?? 0,
    lastMove: boardPayload.lastMove ?? null,
    winReason:
      boardPayload.winReason ??
      (statusStr === 'ABANDONED' ? 'opponent_forfeit' : null),
  };

  return {
    id: matchId,
    ownerId,
    version: typeof raw.version === 'number' ? raw.version : 0,
    player_div: playerDiv,
    player_lashkar: playerLashkar,
    player_div_name: ms.player_div_name ?? sm.player_div_name,
    player_lashkar_name: ms.player_lashkar_name ?? sm.player_lashkar_name,
    player_div_rating: ms.player_div_rating ?? sm.player_div_rating,
    player_lashkar_rating: ms.player_lashkar_rating ?? sm.player_lashkar_rating,
    status: isCompleted ? 'finished' : 'playing',
    turn: (ms.turn ?? sm.turn ?? 'lashkar') as PlayerSide,
    board_state: normalizedBoard,
    move_count: typeof ms.move_count === 'number' ? ms.move_count : sm.move_count ?? 0,
    winner_id: winnerId,
    rating_applied: Boolean(ms.rating_applied ?? sm.rating_applied),
    rating_delta: ms.rating_delta ?? sm.rating_delta ?? null,
    updated_at:
      ms.updated_at ??
      (typeof raw.updatedAt === 'number'
        ? new Date(raw.updatedAt).toISOString()
        : new Date().toISOString()),
  };
}

function buildOpponentSummaryFromMatch(
  match: OnlineMatchRecord,
  myPlayerId: string,
  rawPlayers?: BrainCloudAsyncMatchRaw['players']
): OnlinePlayerSummary | null {
  const isDiv = match.player_div === myPlayerId;
  const oppId = isDiv ? match.player_lashkar : match.player_div;
  if (!oppId) return null;

  const rawOpp = rawPlayers?.find((p) => p.playerId === oppId);
  const friendData = rawOpp?.summaryFriendData ?? {};

  const username =
    (isDiv ? match.player_lashkar_name : match.player_div_name) ||
    rawOpp?.playerName ||
    friendData.username ||
    'حریف آنلاین';

  const rating =
    (isDiv ? match.player_lashkar_rating : match.player_div_rating) ??
    (typeof friendData.rating === 'number' ? friendData.rating : 1000);

  return {
    id: oppId,
    username,
    rating,
    wins: typeof friendData.wins === 'number' ? friendData.wins : 0,
    losses: typeof friendData.losses === 'number' ? friendData.losses : 0,
    puzzles_solved: typeof friendData.puzzlesSolved === 'number' ? friendData.puzzlesSolved : 0,
    avatarId: typeof friendData.avatarId === 'string' ? friendData.avatarId : undefined,
  };
}

function normalizePlayerSide(side: PlayerSide): PlayerSide {
  return side === 'div' ? 'div' : 'lashkar';
}

function getOppositeSide(side: PlayerSide): PlayerSide {
  return side === 'lashkar' ? 'div' : 'lashkar';
}

function createWaitingMatchStub(
  player: PlayerProfile,
  bcProfileId: string,
  preferredSide: PlayerSide
): OnlineMatchRecord {
  const isDiv = normalizePlayerSide(preferredSide) === 'div';
  return {
    id: WAITING_MATCH_ID,
    ownerId: bcProfileId,
    version: 0,
    player_div: isDiv ? bcProfileId : null,
    player_lashkar: isDiv ? null : bcProfileId,
    player_div_name: isDiv ? player.username : undefined,
    player_lashkar_name: isDiv ? undefined : player.username,
    player_div_rating: isDiv ? player.rating : undefined,
    player_lashkar_rating: isDiv ? undefined : player.rating,
    status: 'waiting',
    turn: 'lashkar',
    board_state: buildInitialOnlineBoardPayload(),
    move_count: 0,
    winner_id: null,
    rating_applied: false,
    rating_delta: null,
    updated_at: new Date().toISOString(),
  };
}

export async function fetchPlayerSummary(playerId: string): Promise<OnlinePlayerSummary | null> {
  if (!isBrainCloudConfigured() || !isNetworkOnline() || !playerId) return null;
  try {
    const myId = getBrainCloudProfileId();
    if (playerId === myId) {
      const lb = await getLeaderboard(50);
      const found = lb.players.find((p) => p.id === playerId);
      if (found) return found;
    }
    const res = await callAuthenticatedBrainCloud((w, cb) => {
      w.brainCloudClient.entity.getSharedEntitiesForProfileId(playerId, cb);
    }, 7000);
    const list: Array<{ data?: Record<string, any> }> = res.data?.entities ?? [];
    const data = list[0]?.data;
    if (!data) return null;
    return {
      id: playerId,
      username: String(data.username ?? 'بازیکن'),
      rating: typeof data.rating === 'number' ? data.rating : 1000,
      wins: typeof data.wins === 'number' ? data.wins : 0,
      losses: typeof data.losses === 'number' ? data.losses : 0,
      puzzles_solved: typeof data.puzzlesSolved === 'number' ? data.puzzlesSolved : 0,
      avatarId: typeof data.avatarId === 'string' ? data.avatarId : undefined,
    };
  } catch {
    return null;
  }
}

export interface StagesLeaderboardRow {
  id: string;
  username: string;
  score: number;
  solvedCount: number;
  totalStars: number;
  totalBestMoves: number;
  totalBestTimeSeconds: number;
  perfectCount: number;
  avatarId?: string;
}

export interface SoloLeaderboardRow {
  id: string;
  username: string;
  score: number;
  bestMoves: number;
  bestTimeSeconds: number;
  side: PlayerSide;
  difficulty: 'easy' | 'medium' | 'hard';
  totalAiWins: number;
  avatarId?: string;
}

export async function submitScore(
  score: number,
  extraData: Record<string, unknown> = {},
  leaderboardId: string = LEADERBOARD_ID
): Promise<{ ok: boolean; error?: string }> {
  if (!isBrainCloudConfigured() || !isNetworkOnline()) {
    return {
      ok: false,
      error: 'اتصال اینترنت یا تنظیمات brainCloud در دسترس نیست.',
    };
  }

  try {
    const safeScore = Math.max(0, Math.round(score));
    await callAuthenticatedBrainCloud((w, cb) => {
      w.brainCloudClient.socialLeaderboard.postScoreToLeaderboard(
        leaderboardId,
        safeScore,
        extraData,
        cb
      );
    });
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error: mapBrainCloudError(err, 'ثبت امتیاز در جدول جهانی انجام نشد.'),
    };
  }
}

async function fetchLeaderboardEntries(
  leaderboardId: string,
  limit = 25
): Promise<{
  ok: boolean;
  entries: Array<Record<string, any>>;
  offline?: boolean;
  error?: string;
}> {
  if (!isBrainCloudConfigured()) {
    return {
      ok: false,
      entries: [],
      offline: true,
      error:
        'تنظیمات brainCloud هنوز وارد نشده است؛ متغیرهای محیطی VITE_BRAINCLOUD_* را در فایل .env.local قرار دهید.',
    };
  }

  if (!isNetworkOnline()) {
    return {
      ok: false,
      entries: [],
      offline: true,
      error: 'اتصال اینترنت برقرار نیست؛ نمایش جدول امتیازات جهانی امکان‌پذیر نیست.',
    };
  }

  try {
    const endIndex = Math.max(0, limit - 1);
    const res = await callAuthenticatedBrainCloud((w, cb) => {
      w.brainCloudClient.socialLeaderboard.getGlobalLeaderboardPageIfExists(
        leaderboardId,
        'HIGH_TO_LOW',
        0,
        endIndex,
        cb
      );
    });

    const rawEntries: Array<Record<string, any>> =
      res.data?.leaderboard ?? res.data?.social_leaderboard ?? [];

    return { ok: true, entries: rawEntries };
  } catch (err) {
    return {
      ok: false,
      entries: [],
      error: mapBrainCloudError(err, 'دریافت جدول رتبه‌بندی جهانی با خطا مواجه شد.'),
    };
  }
}

export async function getLeaderboard(limit = 25): Promise<{
  ok: boolean;
  players: PlayerSummaryRow[];
  offline?: boolean;
  error?: string;
}> {
  const res = await fetchLeaderboardEntries(LEADERBOARD_ID, limit);
  if (!res.ok) {
    return { ok: false, players: [], offline: res.offline, error: res.error };
  }

  const players: PlayerSummaryRow[] = res.entries.map((entry) => {
    const extra = (entry.data ?? {}) as Record<string, any>;
    const friendData = (entry.summaryFriendData ?? {}) as Record<string, any>;
    const username = String(
      entry.name || extra.username || friendData.username || 'بازیکن مهمان'
    ).trim();
    return {
      id: String(entry.playerId ?? entry.id ?? ''),
      username,
      rating: typeof entry.score === 'number' ? Math.round(entry.score) : 1000,
      wins:
        typeof extra.wins === 'number'
          ? extra.wins
          : typeof friendData.wins === 'number'
          ? friendData.wins
          : 0,
      losses:
        typeof extra.losses === 'number'
          ? extra.losses
          : typeof friendData.losses === 'number'
          ? friendData.losses
          : 0,
      puzzles_solved:
        typeof extra.puzzlesSolved === 'number'
          ? extra.puzzlesSolved
          : typeof friendData.puzzlesSolved === 'number'
          ? friendData.puzzlesSolved
          : 0,
      avatarId:
        typeof extra.avatarId === 'string'
          ? extra.avatarId
          : typeof friendData.avatarId === 'string'
          ? friendData.avatarId
          : undefined,
    };
  });

  return { ok: true, players };
}

export async function getStagesLeaderboard(limit = 25): Promise<{
  ok: boolean;
  players: StagesLeaderboardRow[];
  offline?: boolean;
  error?: string;
}> {
  const res = await fetchLeaderboardEntries(STAGES_LEADERBOARD_ID, limit);
  if (!res.ok) {
    return { ok: false, players: [], offline: res.offline, error: res.error };
  }

  const players: StagesLeaderboardRow[] = res.entries.map((entry) => {
    const extra = (entry.data ?? {}) as Record<string, any>;
    const friendData = (entry.summaryFriendData ?? {}) as Record<string, any>;
    const username = String(
      entry.name || extra.username || friendData.username || 'بازیکن مهمان'
    ).trim();
    return {
      id: String(entry.playerId ?? entry.id ?? ''),
      username,
      score: typeof entry.score === 'number' ? Math.round(entry.score) : 0,
      solvedCount:
        typeof extra.solvedCount === 'number'
          ? extra.solvedCount
          : typeof friendData.puzzlesSolved === 'number'
          ? friendData.puzzlesSolved
          : 0,
      totalStars: typeof extra.totalStars === 'number' ? extra.totalStars : 0,
      totalBestMoves: typeof extra.totalBestMoves === 'number' ? extra.totalBestMoves : 0,
      totalBestTimeSeconds:
        typeof extra.totalBestTimeSeconds === 'number' ? extra.totalBestTimeSeconds : 0,
      perfectCount: typeof extra.perfectCount === 'number' ? extra.perfectCount : 0,
      avatarId:
        typeof extra.avatarId === 'string'
          ? extra.avatarId
          : typeof friendData.avatarId === 'string'
          ? friendData.avatarId
          : undefined,
    };
  });

  return { ok: true, players };
}

export async function getSoloLeaderboard(limit = 25): Promise<{
  ok: boolean;
  players: SoloLeaderboardRow[];
  offline?: boolean;
  error?: string;
}> {
  const res = await fetchLeaderboardEntries(SOLO_LEADERBOARD_ID, limit);
  if (!res.ok) {
    return { ok: false, players: [], offline: res.offline, error: res.error };
  }

  const players: SoloLeaderboardRow[] = res.entries.map((entry) => {
    const extra = (entry.data ?? {}) as Record<string, any>;
    const friendData = (entry.summaryFriendData ?? {}) as Record<string, any>;
    const username = String(
      entry.name || extra.username || friendData.username || 'بازیکن مهمان'
    ).trim();
    const side: PlayerSide = extra.side === 'div' ? 'div' : 'lashkar';
    const difficulty =
      extra.difficulty === 'easy' || extra.difficulty === 'hard'
        ? extra.difficulty
        : 'medium';
    return {
      id: String(entry.playerId ?? entry.id ?? ''),
      username,
      score: typeof entry.score === 'number' ? Math.round(entry.score) : 0,
      bestMoves: typeof extra.bestMoves === 'number' ? extra.bestMoves : 0,
      bestTimeSeconds: typeof extra.bestTimeSeconds === 'number' ? extra.bestTimeSeconds : 0,
      side,
      difficulty,
      totalAiWins: typeof extra.totalAiWins === 'number' ? extra.totalAiWins : 0,
      avatarId:
        typeof extra.avatarId === 'string'
          ? extra.avatarId
          : typeof friendData.avatarId === 'string'
          ? friendData.avatarId
          : undefined,
    };
  });

  return { ok: true, players };
}

async function findIncomingActiveMatch(
  myProfileId: string
): Promise<{ match: OnlineMatchRecord; opponent: OnlinePlayerSummary | null } | null> {
  const res = await callAuthenticatedBrainCloud((w, cb) => {
    w.brainCloudClient.asyncMatch.findMatches(cb);
  });

  const results: BrainCloudAsyncMatchRaw[] = res.data?.results ?? [];
  const activeCandidates = results
    .filter((m) => {
      const rawStatusField = typeof m.status === 'string' ? m.status : m.status?.status;
      const st = String(rawStatusField ?? '').toUpperCase();
      return st !== 'COMPLETE' && st !== 'ABANDONED' && st !== 'EXPIRED';
    })
    .sort((a, b) => {
      const diff = (a.createdAt ?? a.updatedAt ?? 0) - (b.createdAt ?? b.updatedAt ?? 0);
      if (diff !== 0) return diff;
      return String(a.ownerId ?? '').localeCompare(String(b.ownerId ?? ''));
    });

  for (const candidate of activeCandidates) {
    if (!candidate.ownerId || !candidate.matchId) continue;

    const fullRes = await callAuthenticatedBrainCloud((w, cb) => {
      w.brainCloudClient.asyncMatch.readMatch(candidate.ownerId!, candidate.matchId!, cb);
    }).catch(() => null);

    const rawFull = (fullRes?.data ?? candidate) as BrainCloudAsyncMatchRaw;
    const parsed = parseRawAsyncMatch({
      ...rawFull,
      ownerId: rawFull.ownerId ?? candidate.ownerId,
      matchId: rawFull.matchId ?? candidate.matchId,
    });

    if (
      parsed &&
      parsed.status === 'playing' &&
      parsed.player_div &&
      parsed.player_lashkar &&
      parsed.player_div !== parsed.player_lashkar &&
      (parsed.player_div === myProfileId || parsed.player_lashkar === myProfileId)
    ) {
      const opponent = buildOpponentSummaryFromMatch(
        parsed,
        myProfileId,
        rawFull.players ?? candidate.players
      );
      return { match: parsed, opponent };
    }
  }

  return null;
}

async function resolveCandidateProfileInfo(candidate: Record<string, any>): Promise<{
  role: PlayerSide | null;
  username?: string;
  rating?: number;
  wins?: number;
  losses?: number;
  puzzlesSolved?: number;
  avatarId?: string;
}> {
  const friendData = (candidate.summaryFriendData ?? {}) as Record<string, any>;
  const friendRole =
    friendData.preferredRole === 'div' || friendData.preferredRole === 'lashkar'
      ? (friendData.preferredRole as PlayerSide)
      : null;

  if (friendRole) {
    return {
      role: friendRole,
      username: typeof friendData.username === 'string' ? friendData.username : undefined,
      rating: typeof friendData.rating === 'number' ? Math.round(friendData.rating) : undefined,
      wins: typeof friendData.wins === 'number' ? friendData.wins : undefined,
      losses: typeof friendData.losses === 'number' ? friendData.losses : undefined,
      puzzlesSolved:
        typeof friendData.puzzlesSolved === 'number' ? friendData.puzzlesSolved : undefined,
      avatarId: typeof friendData.avatarId === 'string' ? friendData.avatarId : undefined,
    };
  }

  // Fallback: read opponent's public read-only profile entity (preferredSide is saved here)
  try {
    const sharedRes = await callAuthenticatedBrainCloud((w, cb) => {
      w.brainCloudClient.entity.getSharedEntitiesForProfileId(String(candidate.playerId), cb);
    }, 6000);
    const entities: Array<{ entityType?: string; data?: Record<string, any> }> =
      sharedRes.data?.entities ?? [];
    const profileEntity =
      entities.find((e) => e.entityType === PLAYER_PROFILE_ENTITY_TYPE) ?? entities[0];
    const data = profileEntity?.data;
    if (data) {
      const entityRole =
        data.preferredSide === 'div' || data.preferredSide === 'lashkar'
          ? (data.preferredSide as PlayerSide)
          : data.preferredRole === 'div' || data.preferredRole === 'lashkar'
          ? (data.preferredRole as PlayerSide)
          : null;
      return {
        role: entityRole,
        username: typeof data.username === 'string' ? data.username : undefined,
        rating: typeof data.rating === 'number' ? Math.round(data.rating) : undefined,
        wins: typeof data.wins === 'number' ? data.wins : undefined,
        losses: typeof data.losses === 'number' ? data.losses : undefined,
        puzzlesSolved: typeof data.puzzlesSolved === 'number' ? data.puzzlesSolved : undefined,
        avatarId: typeof data.avatarId === 'string' ? data.avatarId : undefined,
      };
    }
  } catch {
    // Ignore transient shared entity read failures
  }

  return { role: null };
}

async function tryMatchmakeAndCreateAsyncMatch(
  player: PlayerProfile,
  myProfileId: string,
  preferredSide: PlayerSide
): Promise<{ match: OnlineMatchRecord; opponent: OnlinePlayerSummary | null } | null> {
  const safeSide = normalizePlayerSide(preferredSide);
  const oppositeSide = getOppositeSide(safeSide);

  interface VerifiedCandidate {
    raw: Record<string, any>;
    info: Awaited<ReturnType<typeof resolveCandidateProfileInfo>>;
  }

  let verifiedCandidates: VerifiedCandidate[] = [];
  let lastFatalError: unknown = null;

  for (const delta of [600, 5000]) {
    // 1. Try server-side attribute filtering first
    let foundByAttr: Array<Record<string, any>> = [];
    try {
      const mmAttrRes = await callAuthenticatedBrainCloud((w, cb) => {
        w.brainCloudClient.matchMaking.findPlayersWithAttributes(
          delta,
          20,
          { preferredRole: oppositeSide },
          cb
        );
      });
      foundByAttr = mmAttrRes.data?.matchesFound ?? [];
    } catch (err) {
      const code = err instanceof BrainCloudApiError ? err.reasonCode : undefined;
      if (code === 40209) {
        throw err;
      }
      lastFatalError = err;
      foundByAttr = [];
    }

    const attrPool = foundByAttr.filter((p) => p?.playerId && p.playerId !== myProfileId);
    if (attrPool.length > 0) {
      const resolved = await Promise.all(
        attrPool.slice(0, 10).map(async (raw) => ({
          raw,
          info: await resolveCandidateProfileInfo(raw),
        }))
      );
      // Since server already filtered by preferredRole attribute, keep matching or unknown role
      verifiedCandidates = resolved.filter(
        (c) => c.info.role === oppositeSide || c.info.role === null
      );
    }

    // 2. Fallback: query general matchmaking pool and strictly check each candidate's registered role
    if (verifiedCandidates.length === 0) {
      let foundGeneral: Array<Record<string, any>> = [];
      try {
        const mmRes = await callAuthenticatedBrainCloud((w, cb) => {
          w.brainCloudClient.matchMaking.findPlayers(delta, 20, cb);
        });
        foundGeneral = mmRes.data?.matchesFound ?? [];
      } catch (err) {
        const code = err instanceof BrainCloudApiError ? err.reasonCode : undefined;
        if (code === 40209) {
          throw err;
        }
        lastFatalError = err;
        foundGeneral = [];
      }

      const generalPool = foundGeneral.filter((p) => p?.playerId && p.playerId !== myProfileId);
      if (generalPool.length > 0) {
        const resolved = await Promise.all(
          generalPool.slice(0, 10).map(async (raw) => ({
            raw,
            info: await resolveCandidateProfileInfo(raw),
          }))
        );
        verifiedCandidates = resolved.filter((c) => c.info.role === oppositeSide);
      }
    }

    if (verifiedCandidates.length > 0) break;
  }

  if (verifiedCandidates.length === 0) {
    if (lastFatalError && !isNetworkOnline()) {
      throw lastFatalError;
    }
    return null;
  }

  const picked = verifiedCandidates[Math.floor(Math.random() * verifiedCandidates.length)];
  const chosen = picked.raw;
  const oppInfo = picked.info;
  const opponentId = String(chosen.playerId);
  const friendData = (chosen.summaryFriendData ?? {}) as Record<string, any>;
  const opponentName = String(
    chosen.playerName || oppInfo.username || friendData.username || 'حریف آنلاین'
  ).trim();
  const opponentRating =
    typeof chosen.playerRating === 'number'
      ? Math.round(chosen.playerRating)
      : oppInfo.rating ?? (typeof friendData.rating === 'number' ? Math.round(friendData.rating) : 1000);

  const creatorIsDiv = safeSide === 'div';
  const playerDiv = creatorIsDiv ? myProfileId : opponentId;
  const playerLashkar = creatorIsDiv ? opponentId : myProfileId;
  const playerDivName = creatorIsDiv ? player.username : opponentName;
  const playerLashkarName = creatorIsDiv ? opponentName : player.username;
  const playerDivRating = creatorIsDiv ? player.rating : opponentRating;
  const playerLashkarRating = creatorIsDiv ? opponentRating : player.rating;

  const initialBoard = buildInitialOnlineBoardPayload();
  const matchStateBlob: BrainCloudMatchStateBlob = {
    board_state: initialBoard,
    player_div: playerDiv,
    player_lashkar: playerLashkar,
    player_div_name: playerDivName,
    player_lashkar_name: playerLashkarName,
    player_div_rating: playerDivRating,
    player_lashkar_rating: playerLashkarRating,
    turn: 'lashkar',
    move_count: 0,
    status: 'playing',
    winner_id: null,
    rating_applied: false,
    rating_delta: null,
    updated_at: new Date().toISOString(),
  };

  // CRITICAL: brainCloud automatically adds the caller (owner) to the match.
  // opponentIds MUST contain ONLY the opponent(s), never self!
  const createRes = await callAuthenticatedBrainCloud((w, cb) => {
    w.brainCloudClient.asyncMatch.createMatchWithInitialTurn(
      [{ platform: 'BC', id: opponentId }],
      matchStateBlob,
      '',
      playerLashkar,
      {
        status: 'playing',
        turn: 'lashkar',
        move_count: 0,
        player_div: playerDiv,
        player_lashkar: playerLashkar,
        player_div_name: playerDivName,
        player_lashkar_name: playerLashkarName,
        player_div_rating: playerDivRating,
        player_lashkar_rating: playerLashkarRating,
      },
      cb
    );
  });

  const rawCreated = createRes.data as BrainCloudAsyncMatchRaw;
  const parsed = parseRawAsyncMatch({
    ...rawCreated,
    matchState: rawCreated?.matchState ?? matchStateBlob,
    ownerId: rawCreated?.ownerId ?? myProfileId,
  });

  if (!parsed) {
    throw new Error('MATCH_CREATE_FAILED');
  }

  // Turn matchmaking off for self once matched
  void callAuthenticatedBrainCloud((w, cb) => {
    w.brainCloudClient.matchMaking.disableMatchMaking(cb);
  }).catch(() => {});

  const opponent: OnlinePlayerSummary = {
    id: opponentId,
    username: opponentName,
    rating: opponentRating,
    wins: oppInfo.wins ?? (typeof friendData.wins === 'number' ? friendData.wins : 0),
    losses: oppInfo.losses ?? (typeof friendData.losses === 'number' ? friendData.losses : 0),
    puzzles_solved:
      oppInfo.puzzlesSolved ??
      (typeof friendData.puzzlesSolved === 'number' ? friendData.puzzlesSolved : 0),
    avatarId:
      oppInfo.avatarId ?? (typeof friendData.avatarId === 'string' ? friendData.avatarId : undefined),
  };

  return { match: parsed, opponent };
}

export async function findOrCreateMatch(
  player: PlayerProfile,
  preferredSide: PlayerSide
): Promise<MatchActionResult<{ match: OnlineMatchRecord; opponent: OnlinePlayerSummary | null }>> {
  if (!isBrainCloudConfigured()) {
    return {
      ok: false,
      offline: true,
      error:
        'تنظیمات اتصال به سرور brainCloud در این نسخه وارد نشده است. بخش‌های تک‌نفره، دونفره و ۵۰ مرحله به‌صورت ۱۰۰٪ آفلاین فعال هستند.',
    };
  }

  if (!isNetworkOnline()) {
    return {
      ok: false,
      offline: true,
      error: 'اتصال اینترنت برقرار نیست. برای بازی آنلاین لطفاً اینترنت دستگاه را متصل کنید.',
    };
  }

  const safeSide = normalizePlayerSide(preferredSide);

  try {
    const wrapper = await ensureBrainCloudAuthenticated();
    if (!wrapper) {
      return {
        ok: false,
        offline: true,
        error: 'اتصال به سرور brainCloud در دسترس نیست.',
      };
    }

    const myProfileId = getBrainCloudProfileId() ?? player.id;
    const cleanUsername = player.username.trim() || `مهمان_${myProfileId.slice(0, 4)}`;
    const playerWithRole: PlayerProfile = {
      ...player,
      id: myProfileId,
      username: cleanUsername,
      preferredSide: safeSide,
    };

    // Register display name, chosen role, and rating on brainCloud server before matchmaking
    await callAuthenticatedBrainCloud((w, cb) => {
      w.brainCloudClient.playerState.updateUserName(cleanUsername, cb);
    }).catch(() => {});

    await callAuthenticatedBrainCloud((w, cb) => {
      w.brainCloudClient.playerState.updateAttributes({ preferredRole: safeSide }, false, cb);
    });

    await callAuthenticatedBrainCloud((w, cb) => {
      w.brainCloudClient.playerState.updateSummaryFriendData(
        {
          username: cleanUsername,
          avatarId: player.avatarId,
          rating: player.rating,
          wins: player.wins,
          losses: player.losses,
          puzzlesSolved: player.puzzlesSolved,
          preferredRole: safeSide,
        },
        cb
      );
    }).catch(() => {});

    await syncProfileEntityStats(playerWithRole).catch(() => {});

    await callAuthenticatedBrainCloud((w, cb) => {
      w.brainCloudClient.matchMaking.setPlayerRating(player.rating, cb);
    });

    await callAuthenticatedBrainCloud((w, cb) => {
      w.brainCloudClient.matchMaking.enableMatchMaking(cb);
    });

    // 1. Check if an opponent of the opposite role already created an active async match with us
    const existingIncoming = await findIncomingActiveMatch(myProfileId).catch(() => null);
    if (existingIncoming) {
      return { ok: true, data: existingIncoming };
    }

    // 2. Otherwise search MatchMaking pool strictly for the opposite role and create an AsyncMatch
    const created = await tryMatchmakeAndCreateAsyncMatch(playerWithRole, myProfileId, safeSide);
    if (created) {
      return { ok: true, data: created };
    }

    // 3. No opposite-role opponent found right now — enter waiting state while polling continues
    return {
      ok: true,
      data: {
        match: createWaitingMatchStub(playerWithRole, myProfileId, safeSide),
        opponent: null,
      },
    };
  } catch (err) {
    return {
      ok: false,
      offline: !isNetworkOnline(),
      error: mapBrainCloudError(err, 'جستجوی حریف آنلاین با خطا مواجه شد؛ دوباره تلاش کنید.'),
    };
  }
}

export function subscribeToMatch(
  match: OnlineMatchRecord,
  myProfile: PlayerProfile,
  callbacks: {
    onUpdate: (match: OnlineMatchRecord, opponent?: OnlinePlayerSummary | null) => void;
    onConnectionState?: (state: 'connected' | 'reconnecting' | 'error') => void;
    onFatalError?: (message: string) => void;
  }
): () => void {
  if (!isBrainCloudConfigured()) {
    return () => {};
  }

  let disposed = false;
  let lastVersionKey = '';
  let pollingBusy = false;

  const emitIfChanged = (
    record: OnlineMatchRecord | null | undefined,
    opponent?: OnlinePlayerSummary | null
  ) => {
    if (disposed || !record) return;
    const versionKey = `${record.id}:${record.status}:${record.version}:${record.turn}:${record.move_count}:${record.winner_id ?? ''}:${record.updated_at}`;
    if (versionKey === lastVersionKey) return;
    lastVersionKey = versionKey;
    callbacks.onUpdate(record, opponent);
  };

  const poll = async () => {
    if (disposed || pollingBusy) return;
    if (!isNetworkOnline()) {
      callbacks.onConnectionState?.('reconnecting');
      return;
    }

    pollingBusy = true;
    try {
      const myProfileId = getBrainCloudProfileId() ?? myProfile.id;

      if (match.status === 'waiting' || match.id === WAITING_MATCH_ID) {
        // Check incoming matches created by another player first
        const incoming = await findIncomingActiveMatch(myProfileId);
        if (incoming) {
          callbacks.onConnectionState?.('connected');
          emitIfChanged(incoming.match, incoming.opponent);
          return;
        }

        // Also re-check matchmaking pool strictly for an opponent of the opposite role
        const myRegisteredSide: PlayerSide =
          match.player_div === myProfileId
            ? 'div'
            : match.player_lashkar === myProfileId
            ? 'lashkar'
            : myProfile.preferredSide === 'div'
            ? 'div'
            : 'lashkar';
        const created = await tryMatchmakeAndCreateAsyncMatch(
          { ...myProfile, id: myProfileId, preferredSide: myRegisteredSide },
          myProfileId,
          myRegisteredSide
        );
        if (created) {
          callbacks.onConnectionState?.('connected');
          emitIfChanged(created.match, created.opponent);
          return;
        }

        callbacks.onConnectionState?.('connected');
        return;
      }

      // Active match polling via AsyncMatch.readMatch
      const res = await callAuthenticatedBrainCloud((w, cb) => {
        w.brainCloudClient.asyncMatch.readMatch(match.ownerId, match.id, cb);
      }, 9000);

      const raw = res.data as BrainCloudAsyncMatchRaw;
      const parsed = parseRawAsyncMatch({
        ...raw,
        ownerId: raw?.ownerId ?? match.ownerId,
        matchId: raw?.matchId ?? match.id,
      });

      if (parsed) {
        const opp = buildOpponentSummaryFromMatch(parsed, myProfileId, raw?.players);
        callbacks.onConnectionState?.('connected');
        emitIfChanged(parsed, opp);
      }
    } catch (err) {
      if (!disposed) {
        const apiErr = err instanceof BrainCloudApiError ? err : null;
        if (
          apiErr &&
          (apiErr.reasonCode === 40209 ||
            apiErr.status === 400 ||
            apiErr.status === 403 ||
            apiErr.reasonCode === 40400)
        ) {
          callbacks.onConnectionState?.('error');
          callbacks.onFatalError?.(
            mapBrainCloudError(err, 'ساخت یا بررسی اتاق مسابقه در سرور brainCloud با خطا مواجه شد.')
          );
          disposed = true;
        } else {
          callbacks.onConnectionState?.('reconnecting');
        }
      }
    } finally {
      pollingBusy = false;
    }
  };

  // Immediate first check on waiting rooms, steady 4.5s polling thereafter
  void poll();
  const intervalId = window.setInterval(() => {
    void poll();
  }, POLL_INTERVAL_MS);

  return () => {
    disposed = true;
    window.clearInterval(intervalId);
  };
}

export async function submitMove(params: {
  match: OnlineMatchRecord;
  player: PlayerProfile;
  nextState: GameState;
}): Promise<MatchActionResult<OnlineMatchRecord>> {
  if (!isBrainCloudConfigured() || !isNetworkOnline()) {
    return {
      ok: false,
      offline: true,
      error: 'اتصال اینترنت قطع است؛ حرکت ثبت نشد.',
    };
  }

  const { match, player, nextState } = params;
  const myProfileId = getBrainCloudProfileId() ?? player.id;

  const payload: OnlineBoardStatePayload = {
    board: nextState.board,
    lashkarCount: countRemainingLashkar(nextState.board),
    capturedCount: nextState.capturedCount,
    lastMove: nextState.lastMove,
    winReason: nextState.winReason,
  };

  const winnerId =
    nextState.winner === 'div'
      ? match.player_div
      : nextState.winner === 'lashkar'
      ? match.player_lashkar
      : null;

  let ratingDelta: OnlineRatingDelta | null = null;
  let ratingApplied = false;

  if (winnerId && match.player_div && match.player_lashkar) {
    const loserId = winnerId === match.player_div ? match.player_lashkar : match.player_div;
    const winnerRating =
      winnerId === match.player_div
        ? match.player_div_rating ?? 1000
        : match.player_lashkar_rating ?? 1000;
    const loserRating =
      loserId === match.player_div
        ? match.player_div_rating ?? 1000
        : match.player_lashkar_rating ?? 1000;

    const elo = computeEloOutcome(winnerRating, loserRating);
    ratingDelta = {
      winner_id: winnerId,
      loser_id: loserId,
      ...elo,
    };
    ratingApplied = true;
  }

  const nextMatchState: BrainCloudMatchStateBlob = {
    board_state: payload,
    player_div: match.player_div ?? '',
    player_lashkar: match.player_lashkar ?? '',
    player_div_name: match.player_div_name,
    player_lashkar_name: match.player_lashkar_name,
    player_div_rating: match.player_div_rating,
    player_lashkar_rating: match.player_lashkar_rating,
    turn: nextState.turn,
    move_count: nextState.moveCount,
    status: winnerId ? 'finished' : 'playing',
    winner_id: winnerId,
    rating_applied: ratingApplied,
    rating_delta: ratingDelta,
    updated_at: new Date().toISOString(),
  };

  const nextPlayerId =
    nextState.turn === 'div' ? match.player_div : match.player_lashkar;

  const summary = {
    status: nextMatchState.status,
    turn: nextMatchState.turn,
    move_count: nextMatchState.move_count,
    winner_id: winnerId,
    rating_delta: ratingDelta,
    player_div: match.player_div,
    player_lashkar: match.player_lashkar,
    player_div_name: match.player_div_name,
    player_lashkar_name: match.player_lashkar_name,
    player_div_rating: match.player_div_rating,
    player_lashkar_rating: match.player_lashkar_rating,
  };

  try {
    const turnRes = await callAuthenticatedBrainCloud((w, cb) => {
      w.brainCloudClient.asyncMatch.submitTurn(
        match.ownerId,
        match.id,
        match.version,
        nextMatchState,
        '',
        nextPlayerId ?? myProfileId,
        summary,
        {},
        cb
      );
    });

    const rawUpdated = turnRes.data as BrainCloudAsyncMatchRaw;
    const nextVersion =
      typeof rawUpdated?.version === 'number' ? rawUpdated.version : match.version + 1;

    if (winnerId) {
      await callAuthenticatedBrainCloud((w, cb) => {
        w.brainCloudClient.asyncMatch.completeMatchWithSummaryData(
          match.ownerId,
          match.id,
          '',
          summary,
          cb
        );
      }).catch(async () => {
        await callAuthenticatedBrainCloud((w, cb) => {
          w.brainCloudClient.asyncMatch.completeMatch(match.ownerId, match.id, cb);
        }).catch(() => {});
      });

      // Update caller's Elo on brainCloud leaderboard + profile entity
      if (ratingDelta) {
        const iWon = ratingDelta.winner_id === myProfileId;
        const newMyRating = iWon
          ? ratingDelta.winner_rating ?? player.rating
          : ratingDelta.loser_rating ?? player.rating;

        const updatedProfile: PlayerProfile = {
          ...player,
          id: myProfileId,
          rating: newMyRating,
          wins: iWon ? player.wins + 1 : player.wins,
          losses: iWon ? player.losses : player.losses + 1,
        };

        void syncProfileEntityStats(updatedProfile).catch(() => {});
        void submitScore(newMyRating, {
          username: updatedProfile.username,
          avatarId: updatedProfile.avatarId,
          wins: updatedProfile.wins,
          losses: updatedProfile.losses,
          puzzlesSolved: updatedProfile.puzzlesSolved,
        });
        void callAuthenticatedBrainCloud((w, cb) => {
          w.brainCloudClient.matchMaking.setPlayerRating(newMyRating, cb);
        }).catch(() => {});
      }
    }

    const updatedMatch: OnlineMatchRecord = {
      ...match,
      version: nextVersion,
      status: winnerId ? 'finished' : 'playing',
      turn: nextState.turn,
      board_state: payload,
      move_count: nextState.moveCount,
      winner_id: winnerId,
      rating_applied: ratingApplied,
      rating_delta: ratingDelta,
      updated_at: nextMatchState.updated_at,
    };

    return { ok: true, data: updatedMatch };
  } catch (err) {
    return {
      ok: false,
      offline: !isNetworkOnline(),
      error: mapBrainCloudError(err, 'ارسال حرکت به سرور brainCloud انجام نشد؛ دوباره تلاش کنید.'),
    };
  }
}

export async function leaveOrForfeitMatch(
  match: OnlineMatchRecord | null,
  player: PlayerProfile,
  currentStatus: OnlineMatchStatus
): Promise<MatchActionResult<OnlineMatchRecord | null>> {
  if (!isBrainCloudConfigured() || !isNetworkOnline()) {
    return { ok: true, data: null };
  }

  const myProfileId = getBrainCloudProfileId() ?? player.id;

  try {
    if (currentStatus === 'waiting' || !match || match.id === WAITING_MATCH_ID) {
      await callAuthenticatedBrainCloud((w, cb) => {
        w.brainCloudClient.matchMaking.disableMatchMaking(cb);
      }).catch(() => {});
      return { ok: true, data: null };
    }

    if (currentStatus === 'playing') {
      const winnerId =
        match.player_div === myProfileId ? match.player_lashkar : match.player_div;
      const myRating =
        match.player_div === myProfileId
          ? match.player_div_rating ?? player.rating
          : match.player_lashkar_rating ?? player.rating;
      const oppRating =
        match.player_div === myProfileId
          ? match.player_lashkar_rating ?? 1000
          : match.player_div_rating ?? 1000;

      const elo = computeEloOutcome(oppRating, myRating);
      const ratingDelta: OnlineRatingDelta = {
        winner_id: winnerId ?? undefined,
        loser_id: myProfileId,
        ...elo,
      };

      const summary = {
        status: 'finished',
        forfeitBy: myProfileId,
        winner_id: winnerId,
        rating_applied: true,
        rating_delta: ratingDelta,
        board_state: {
          ...match.board_state,
          winReason: 'opponent_forfeit' as WinReason,
        },
        player_div: match.player_div,
        player_lashkar: match.player_lashkar,
        player_div_name: match.player_div_name,
        player_lashkar_name: match.player_lashkar_name,
        player_div_rating: match.player_div_rating,
        player_lashkar_rating: match.player_lashkar_rating,
      };

      await callAuthenticatedBrainCloud((w, cb) => {
        w.brainCloudClient.asyncMatch.abandonMatchWithSummaryData(
          match.ownerId,
          match.id,
          '',
          summary,
          cb
        );
      }).catch(async () => {
        await callAuthenticatedBrainCloud((w, cb) => {
          w.brainCloudClient.asyncMatch.abandonMatch(match.ownerId, match.id, cb);
        });
      });

      const updatedProfile: PlayerProfile = {
        ...player,
        id: myProfileId,
        rating: ratingDelta.loser_rating ?? Math.max(100, player.rating - 16),
        losses: player.losses + 1,
      };
      void syncProfileEntityStats(updatedProfile).catch(() => {});
      void submitScore(updatedProfile.rating, {
        username: updatedProfile.username,
        avatarId: updatedProfile.avatarId,
        wins: updatedProfile.wins,
        losses: updatedProfile.losses,
        puzzlesSolved: updatedProfile.puzzlesSolved,
      });

      const forfeitedMatch: OnlineMatchRecord = {
        ...match,
        status: 'finished',
        winner_id: winnerId,
        board_state: {
          ...match.board_state,
          winReason: 'opponent_forfeit',
        },
        rating_applied: true,
        rating_delta: ratingDelta,
        updated_at: new Date().toISOString(),
      };

      return { ok: true, data: forfeitedMatch };
    }

    return { ok: true, data: null };
  } catch (err) {
    return {
      ok: false,
      error: mapBrainCloudError(err, 'خروج از اتاق مسابقه با خطا مواجه شد.'),
    };
  }
}
