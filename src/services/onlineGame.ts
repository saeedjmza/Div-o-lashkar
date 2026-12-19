import {
  advancePositionCounts,
  countRemainingLashkar,
  createInitialBoard,
  serializeBoardState,
} from '../game/engine';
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
  getEstimatedServerNow,
  isBrainCloudConfigured,
  isNetworkOnline,
  mapBrainCloudError,
  syncBrainCloudServerTime,
  updateServerClockOffset,
} from './brainCloudClient';

export type OnlineMatchStatus = 'waiting' | 'playing' | 'finished';

export interface OnlineBoardStatePayload {
  board: Board;
  lashkarCount: number;
  capturedCount: number;
  lastMove: Move | null;
  winReason: WinReason | null;
  isDraw?: boolean;
  positionCounts?: Record<string, number>;
}

export interface OnlineRatingDelta {
  winner_id?: string;
  loser_id?: string;
  winner_delta?: number;
  loser_delta?: number;
  winner_rating?: number;
  loser_rating?: number;
  is_draw?: boolean;
  div_delta?: number;
  lashkar_delta?: number;
  div_rating?: number;
  lashkar_rating?: number;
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
  created_at?: number;
  match_protocol?: number;
  updated_at: string;
  seekingSessionId?: string;
  seekingStartedAt?: number;
  queueEntityId?: string | null;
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
  is_draw?: boolean;
  rating_applied: boolean;
  rating_delta?: OnlineRatingDelta | null;
  created_at?: number;
  match_protocol?: number;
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
const MM_QUEUE_ENTITY_TYPE = 'div_lashkar_mm_queue';
const MATCH_PROTOCOL_VERSION = 2;
const POLL_INTERVAL_MS = 3000;
const QUEUE_TTL_MS = 25000;
const QUEUE_FRESHNESS_MS = 18000;
const INITIATOR_GRACE_MS = 8000;
const MATCH_FRESHNESS_BUFFER_MS = 25000;
const MAX_QUEUE_SCAN = 25;

interface QueueTicketData {
  profileId: string;
  side: PlayerSide;
  username: string;
  avatarId?: string;
  rating: number;
  wins: number;
  losses: number;
  puzzlesSolved: number;
  sessionId: string;
  protocol: number;
  heartbeatAt: number;
  startedAt: number;
}

interface RawGlobalQueueEntity {
  entityId: string;
  version: number;
  createdAt?: number;
  updatedAt?: number;
  expiresAt?: number;
  data?: Partial<QueueTicketData>;
}

let activeQueueEntityId: string | null = null;

function createSearchSessionId(): string {
  try {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
      return `seek_${crypto.randomUUID()}`;
    }
  } catch {
    // Fallback below
  }
  return `seek_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
}

export function buildInitialOnlineBoardPayload(): OnlineBoardStatePayload {
  const initialBoard = createInitialBoard();
  const initialKey = serializeBoardState(initialBoard, 'lashkar');
  return {
    board: initialBoard,
    lashkarCount: INITIAL_LASHKAR_COUNT,
    capturedCount: 0,
    lastMove: null,
    winReason: null,
    isDraw: false,
    positionCounts: { [initialKey]: 1 },
  };
}

export function matchRecordToGameState(match: OnlineMatchRecord): GameState {
  const payload = match.board_state ?? buildInitialOnlineBoardPayload();
  const isDraw = Boolean(
    payload.isDraw || payload.winReason === 'threefold_repetition'
  );
  let winner: PlayerSide | null = null;
  if (!isDraw && match.winner_id) {
    if (match.winner_id === match.player_div) winner = 'div';
    else if (match.winner_id === match.player_lashkar) winner = 'lashkar';
  }

  return {
    board: payload.board,
    turn: match.turn,
    moveCount: match.move_count,
    capturedCount: payload.capturedCount ?? 0,
    winner,
    isDraw,
    winReason: payload.winReason ?? (isDraw ? 'threefold_repetition' : null),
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

function computeEloDrawOutcome(divRating: number, lashkarRating: number) {
  const expectedDiv = 1 / (1 + Math.pow(10, (lashkarRating - divRating) / 400));
  const expectedLashkar = 1 - expectedDiv;
  const divRawDelta = Math.round(32 * (0.5 - expectedDiv));
  const lashkarRawDelta = Math.round(32 * (0.5 - expectedLashkar));
  const newDivRating = Math.max(100, divRating + divRawDelta);
  const newLashkarRating = Math.max(100, lashkarRating + lashkarRawDelta);
  return {
    is_draw: true,
    div_delta: newDivRating - divRating,
    lashkar_delta: newLashkarRating - lashkarRating,
    div_rating: newDivRating,
    lashkar_rating: newLashkarRating,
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

  const isDrawResult = Boolean(
    ms.is_draw ||
      sm.is_draw ||
      boardPayload.isDraw ||
      boardPayload.winReason === 'threefold_repetition'
  );

  const isCompleted =
    statusStr === 'COMPLETE' ||
    statusStr === 'ABANDONED' ||
    statusStr === 'EXPIRED' ||
    ms.status === 'finished' ||
    sm.status === 'finished' ||
    isDrawResult ||
    Boolean(ms.winner_id || sm.winner_id);

  const playerDiv =
    typeof (ms.player_div ?? sm.player_div) === 'string' &&
    String(ms.player_div ?? sm.player_div).trim().length > 0
      ? String(ms.player_div ?? sm.player_div).trim()
      : null;
  const playerLashkar =
    typeof (ms.player_lashkar ?? sm.player_lashkar) === 'string' &&
    String(ms.player_lashkar ?? sm.player_lashkar).trim().length > 0
      ? String(ms.player_lashkar ?? sm.player_lashkar).trim()
      : null;

  let winnerId = isDrawResult ? null : ms.winner_id ?? sm.winner_id ?? null;
  if (statusStr === 'ABANDONED' && !winnerId && !isDrawResult && sm.forfeitBy) {
    winnerId = sm.forfeitBy === playerDiv ? playerLashkar : playerDiv;
  }

  const rawCreatedAt =
    typeof ms.created_at === 'number'
      ? ms.created_at
      : typeof sm.created_at === 'number'
      ? sm.created_at
      : typeof raw.createdAt === 'number'
      ? raw.createdAt
      : typeof raw.updatedAt === 'number'
      ? raw.updatedAt
      : undefined;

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
      (isDrawResult
        ? 'threefold_repetition'
        : statusStr === 'ABANDONED'
        ? 'opponent_forfeit'
        : null),
    isDraw: isDrawResult,
    positionCounts:
      boardPayload.positionCounts && typeof boardPayload.positionCounts === 'object'
        ? boardPayload.positionCounts
        : undefined,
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
    created_at: rawCreatedAt,
    match_protocol:
      typeof ms.match_protocol === 'number'
        ? ms.match_protocol
        : typeof sm.match_protocol === 'number'
        ? sm.match_protocol
        : undefined,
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
  preferredSide: PlayerSide,
  seekingSessionId: string,
  seekingStartedAt: number,
  queueEntityId: string | null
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
    created_at: seekingStartedAt,
    match_protocol: MATCH_PROTOCOL_VERSION,
    updated_at: new Date().toISOString(),
    seekingSessionId,
    seekingStartedAt,
    queueEntityId,
  };
}

function buildQueueTicketData(
  player: PlayerProfile,
  myProfileId: string,
  side: PlayerSide,
  sessionId: string,
  startedAt: number,
  heartbeatAt: number
): QueueTicketData {
  return {
    profileId: myProfileId,
    side: normalizePlayerSide(side),
    username: player.username.trim() || `مهمان_${myProfileId.slice(0, 4)}`,
    avatarId: player.avatarId,
    rating: Math.round(player.rating || 1000),
    wins: player.wins || 0,
    losses: player.losses || 0,
    puzzlesSolved: player.puzzlesSolved || 0,
    sessionId,
    protocol: MATCH_PROTOCOL_VERSION,
    heartbeatAt,
    startedAt,
  };
}

async function deleteOwnedQueueTickets(myProfileId: string): Promise<void> {
  const idsToDelete = new Set<string>();
  if (activeQueueEntityId) {
    idsToDelete.add(activeQueueEntityId);
    activeQueueEntityId = null;
  }

  try {
    const res = await callAuthenticatedBrainCloud((w, cb) => {
      w.brainCloudClient.globalEntity.getList(
        { entityType: MM_QUEUE_ENTITY_TYPE, 'data.profileId': myProfileId },
        null,
        10,
        cb
      );
    }, 5000);
    const list: RawGlobalQueueEntity[] = res.data?.entityList ?? [];
    for (const item of list) {
      if (item?.entityId) idsToDelete.add(item.entityId);
    }
  } catch {
    // Ignore transient list failures during cleanup
  }

  await Promise.allSettled(
    Array.from(idsToDelete).map((entityId) =>
      callAuthenticatedBrainCloud((w, cb) => {
        w.brainCloudClient.globalEntity.deleteEntity(entityId, -1, cb);
      }, 5000)
    )
  );
}

async function upsertQueueTicket(
  player: PlayerProfile,
  myProfileId: string,
  side: PlayerSide,
  sessionId: string,
  startedAt: number,
  existingEntityId: string | null
): Promise<string | null> {
  const nowMs = getEstimatedServerNow();
  const ticket = buildQueueTicketData(player, myProfileId, side, sessionId, startedAt, nowMs);

  // Try refreshing existing queue ticket & TTL first
  if (existingEntityId) {
    try {
      const updRes = await callAuthenticatedBrainCloud((w, cb) => {
        w.brainCloudClient.globalEntity.updateEntity(existingEntityId, -1, ticket, cb);
      }, 6000);
      await callAuthenticatedBrainCloud((w, cb) => {
        w.brainCloudClient.globalEntity.updateEntityTimeToLive(
          existingEntityId,
          QUEUE_TTL_MS,
          -1,
          cb
        );
      }, 6000);
      if (typeof updRes.data?.updatedAt === 'number') {
        updateServerClockOffset(updRes.data.updatedAt);
      }
      activeQueueEntityId = existingEntityId;
      return existingEntityId;
    } catch {
      // Ticket expired or removed — create a fresh one below
      if (activeQueueEntityId === existingEntityId) {
        activeQueueEntityId = null;
      }
    }
  }

  // Ensure no duplicate stale tickets remain for this user
  await deleteOwnedQueueTickets(myProfileId);

  const createRes = await callAuthenticatedBrainCloud((w, cb) => {
    w.brainCloudClient.globalEntity.createEntity(
      MM_QUEUE_ENTITY_TYPE,
      QUEUE_TTL_MS,
      { other: 1 },
      ticket,
      cb
    );
  }, 6000);

  const createdId =
    typeof createRes.data?.entityId === 'string' ? createRes.data.entityId : null;
  if (typeof createRes.data?.updatedAt === 'number') {
    updateServerClockOffset(createRes.data.updatedAt);
  }
  activeQueueEntityId = createdId;
  return createdId;
}

export async function clearOnlineSeekingState(player: PlayerProfile): Promise<void> {
  if (!isBrainCloudConfigured() || !isNetworkOnline()) return;

  const bcProfileId = getBrainCloudProfileId() ?? player.id;
  const cleanUsername = player.username.trim() || `مهمان_${bcProfileId.slice(0, 4)}`;

  await Promise.allSettled([
    deleteOwnedQueueTickets(bcProfileId),
    // Keep legacy matchmaking permanently OFF so older app builds never see this user
    callAuthenticatedBrainCloud((w, cb) => {
      w.brainCloudClient.matchMaking.disableMatchMaking(cb);
    }, 5000),
    callAuthenticatedBrainCloud((w, cb) => {
      w.brainCloudClient.playerState.updateAttributes({ seekingMatch: 'false' }, false, cb);
    }, 5000),
    syncProfileEntityStats(
      { ...player, id: bcProfileId, username: cleanUsername },
      {
        seekingPatch: {
          seekingMatch: false,
          seekingSide: null,
          seekingSessionId: null,
          seekingUpdatedAt: 0,
          seekingStartedAt: 0,
        },
      }
    ),
  ]);
}

export function clearOnlineSeekingStateBestEffort(player: PlayerProfile): void {
  void clearOnlineSeekingState(player).catch(() => {});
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
      error: 'اتصال اینترنت در دسترس نیست.',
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
      error: 'جدول جهانی در حال حاضر در دسترس نیست.',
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
  myProfileId: string,
  options: {
    expectedSide?: PlayerSide;
    minCreatedAt?: number;
    requireProtocol?: number;
  } = {}
): Promise<{ match: OnlineMatchRecord; opponent: OnlinePlayerSummary | null } | null> {
  const res = await callAuthenticatedBrainCloud((w, cb) => {
    w.brainCloudClient.asyncMatch.findMatches(cb);
  });

  const results: BrainCloudAsyncMatchRaw[] = res.data?.results ?? [];
  const activeCandidates = results
    .filter((m) => {
      const rawStatusField = typeof m.status === 'string' ? m.status : m.status?.status;
      const st = String(rawStatusField ?? '').toUpperCase();
      if (st === 'COMPLETE' || st === 'ABANDONED' || st === 'EXPIRED') {
        return false;
      }
      if (options.requireProtocol !== undefined) {
        const roughProto = m.summary?.match_protocol ?? m.matchState?.match_protocol;
        if (roughProto !== undefined && roughProto !== options.requireProtocol) {
          return false;
        }
      }
      if (options.minCreatedAt !== undefined) {
        const roughCreated =
          typeof m.summary?.created_at === 'number'
            ? m.summary.created_at
            : typeof m.createdAt === 'number'
            ? m.createdAt
            : typeof m.updatedAt === 'number'
            ? m.updatedAt
            : undefined;
        if (roughCreated !== undefined && roughCreated < options.minCreatedAt) {
          return false;
        }
      }
      return true;
    })
    .sort((a, b) => {
      const aTime = a.summary?.created_at ?? a.createdAt ?? a.updatedAt ?? 0;
      const bTime = b.summary?.created_at ?? b.createdAt ?? b.updatedAt ?? 0;
      if (aTime !== bTime) return bTime - aTime;
      return String(a.ownerId ?? '').localeCompare(String(b.ownerId ?? ''));
    });

  for (const candidate of activeCandidates.slice(0, 10)) {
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
      !parsed ||
      parsed.status !== 'playing' ||
      !parsed.player_div ||
      !parsed.player_lashkar ||
      parsed.player_div === parsed.player_lashkar ||
      (parsed.player_div !== myProfileId && parsed.player_lashkar !== myProfileId)
    ) {
      continue;
    }

    // Reject matches created by legacy clients without the live-queue protocol
    if (options.requireProtocol !== undefined && parsed.match_protocol !== options.requireProtocol) {
      continue;
    }

    // Strictly verify the match belongs to the current search window
    if (options.minCreatedAt !== undefined) {
      if (typeof parsed.created_at !== 'number' || parsed.created_at < options.minCreatedAt) {
        continue;
      }
    }

    // Strictly verify my assigned role matches the role I explicitly requested
    if (options.expectedSide) {
      const myAssignedSide = getMyOnlineSide(parsed, myProfileId);
      if (myAssignedSide !== options.expectedSide) {
        continue;
      }
    }

    // New matches must always begin on Lashkar's turn
    if (parsed.move_count === 0 && parsed.turn !== 'lashkar') {
      continue;
    }

    const opponent = buildOpponentSummaryFromMatch(
      parsed,
      myProfileId,
      rawFull.players ?? candidate.players
    );
    return { match: parsed, opponent };
  }

  return null;
}

async function tryMatchFromLiveQueue(params: {
  player: PlayerProfile;
  myProfileId: string;
  preferredSide: PlayerSide;
  candidateFirstSeen: Map<string, number>;
  isCancelled?: () => boolean;
}): Promise<{ match: OnlineMatchRecord; opponent: OnlinePlayerSummary | null } | null> {
  const { player, myProfileId, preferredSide, candidateFirstSeen, isCancelled } = params;
  const safeSide = normalizePlayerSide(preferredSide);
  const oppositeSide = getOppositeSide(safeSide);

  if (isCancelled?.()) return null;

  const listRes = await callAuthenticatedBrainCloud((w, cb) => {
    w.brainCloudClient.globalEntity.getList(
      {
        entityType: MM_QUEUE_ENTITY_TYPE,
        'data.side': oppositeSide,
        'data.protocol': MATCH_PROTOCOL_VERSION,
      },
      { createdAt: 1 },
      MAX_QUEUE_SCAN,
      cb
    );
  }, 6500);

  const serverNow =
    typeof listRes.data?._serverTime === 'number'
      ? listRes.data._serverTime
      : getEstimatedServerNow();
  if (typeof listRes.data?._serverTime === 'number') {
    updateServerClockOffset(listRes.data._serverTime);
  }

  const rawEntities: RawGlobalQueueEntity[] = listRes.data?.entityList ?? [];
  const validTickets: Array<{
    entity: RawGlobalQueueEntity;
    data: QueueTicketData;
  }> = [];

  for (const entity of rawEntities) {
    const data = entity?.data;
    if (!data) continue;
    const oppId = typeof data.profileId === 'string' ? data.profileId.trim() : '';
    if (!oppId || oppId === myProfileId) continue;
    if (data.protocol !== MATCH_PROTOCOL_VERSION) continue;
    if (data.side !== oppositeSide) continue;
    if (typeof data.sessionId !== 'string' || data.sessionId.trim().length < 6) continue;

    // Freshness strictly verified against brainCloud's own _serverTime
    const updatedAge =
      typeof entity.updatedAt === 'number' ? serverNow - entity.updatedAt : Infinity;
    const heartbeatAge =
      typeof data.heartbeatAt === 'number' ? serverNow - data.heartbeatAt : Infinity;
    if (
      updatedAge < -15000 ||
      updatedAge > QUEUE_FRESHNESS_MS ||
      heartbeatAge < -15000 ||
      heartbeatAge > QUEUE_FRESHNESS_MS
    ) {
      continue;
    }

    validTickets.push({
      entity,
      data: {
        profileId: oppId,
        side: oppositeSide,
        username:
          typeof data.username === 'string' && data.username.trim()
            ? data.username.trim()
            : 'حریف آنلاین',
        avatarId: typeof data.avatarId === 'string' ? data.avatarId : undefined,
        rating: typeof data.rating === 'number' ? Math.round(data.rating) : 1000,
        wins: typeof data.wins === 'number' ? data.wins : 0,
        losses: typeof data.losses === 'number' ? data.losses : 0,
        puzzlesSolved: typeof data.puzzlesSolved === 'number' ? data.puzzlesSolved : 0,
        sessionId: data.sessionId.trim(),
        protocol: MATCH_PROTOCOL_VERSION,
        heartbeatAt: data.heartbeatAt!,
        startedAt: typeof data.startedAt === 'number' ? data.startedAt : serverNow,
      },
    });
  }

  if (validTickets.length === 0 || isCancelled?.()) {
    candidateFirstSeen.clear();
    return null;
  }

  // FIFO by join time, deterministic tie-breaker by profileId
  validTickets.sort((a, b) => {
    const tDiff = (a.entity.createdAt ?? a.data.startedAt) - (b.entity.createdAt ?? b.data.startedAt);
    if (tDiff !== 0) return tDiff;
    return a.data.profileId.localeCompare(b.data.profileId);
  });

  const nowLocal = Date.now();
  const visibleIds = new Set(validTickets.map((t) => t.data.profileId));
  for (const knownId of Array.from(candidateFirstSeen.keys())) {
    if (!visibleIds.has(knownId)) candidateFirstSeen.delete(knownId);
  }

  // Deterministic initiator: smaller profileId creates the single canonical AsyncMatch immediately;
  // larger profileId waits briefly for incoming match and takes over only if the smaller vanishes.
  let picked: { entity: RawGlobalQueueEntity; data: QueueTicketData } | null = null;
  for (const ticket of validTickets) {
    const oppId = ticket.data.profileId;
    if (myProfileId < oppId) {
      picked = ticket;
      break;
    }
    const firstSeen = candidateFirstSeen.get(oppId);
    if (firstSeen === undefined) {
      candidateFirstSeen.set(oppId, nowLocal);
    } else if (nowLocal - firstSeen >= INITIATOR_GRACE_MS) {
      picked = ticket;
      break;
    }
  }

  if (!picked || isCancelled?.()) {
    return null;
  }

  const opp = picked.data;
  const opponentId = opp.profileId;
  const opponentName = opp.username;
  const opponentRating = opp.rating;

  // Assign exact chosen roles: creator keeps safeSide, opponent keeps verified oppositeSide
  const creatorIsDiv = safeSide === 'div';
  const playerDiv = creatorIsDiv ? myProfileId : opponentId;
  const playerLashkar = creatorIsDiv ? opponentId : myProfileId;
  if (!playerDiv || !playerLashkar || playerDiv === playerLashkar) {
    return null;
  }
  const playerDivName = creatorIsDiv ? player.username : opponentName;
  const playerLashkarName = creatorIsDiv ? opponentName : player.username;
  const playerDivRating = creatorIsDiv ? player.rating : opponentRating;
  const playerLashkarRating = creatorIsDiv ? opponentRating : player.rating;

  if (isCancelled?.()) return null;

  const createdAtMs = getEstimatedServerNow();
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
    created_at: createdAtMs,
    match_protocol: MATCH_PROTOCOL_VERSION,
    updated_at: new Date(createdAtMs).toISOString(),
  };

  // Match ALWAYS begins with Lashkar's turn (`turn: 'lashkar'` & `nextPlayer: playerLashkar`)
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
        created_at: createdAtMs,
        match_protocol: MATCH_PROTOCOL_VERSION,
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

  // Immediately delete our queue ticket once matched
  await clearOnlineSeekingState({ ...player, id: myProfileId });

  const opponent: OnlinePlayerSummary = {
    id: opponentId,
    username: opponentName,
    rating: opponentRating,
    wins: opp.wins,
    losses: opp.losses,
    puzzles_solved: opp.puzzlesSolved,
    avatarId: opp.avatarId,
  };

  return { match: parsed, opponent };
}

export async function findOrCreateMatch(
  player: PlayerProfile,
  preferredSide: PlayerSide,
  options: { isCancelled?: () => boolean } = {}
): Promise<MatchActionResult<{ match: OnlineMatchRecord; opponent: OnlinePlayerSummary | null }>> {
  if (!isBrainCloudConfigured()) {
    return {
      ok: false,
      offline: true,
      error:
        'بخش آنلاین در حال حاضر در دسترس نیست. بخش‌های تک‌نفره، دونفره و ۵۰ مرحله فعال هستند.',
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
        error: 'اتصال به بخش آنلاین در دسترس نیست.',
      };
    }

    if (options.isCancelled?.()) {
      return { ok: false, error: 'جستجو لغو شد.' };
    }

    const myProfileId = getBrainCloudProfileId() ?? player.id;
    const cleanUsername = player.username.trim() || `مهمان_${myProfileId.slice(0, 4)}`;
    const playerWithRole: PlayerProfile = {
      ...player,
      id: myProfileId,
      username: cleanUsername,
      preferredSide: safeSide,
    };

    // Sync server clock for accurate TTL / freshness checks
    const searchStartedAt = await syncBrainCloudServerTime();
    const seekingSessionId = createSearchSessionId();

    if (options.isCancelled?.()) {
      return { ok: false, error: 'جستجو لغو شد.' };
    }

    // Update display name and make sure legacy brainCloud MatchMaking pool stays DISABLED
    // so stale/old clients (like old APKs or old accounts) can never see or match us.
    await Promise.allSettled([
      callAuthenticatedBrainCloud((w, cb) => {
        w.brainCloudClient.playerState.updateUserName(cleanUsername, cb);
      }),
      callAuthenticatedBrainCloud((w, cb) => {
        w.brainCloudClient.matchMaking.disableMatchMaking(cb);
      }),
      callAuthenticatedBrainCloud((w, cb) => {
        w.brainCloudClient.playerState.updateAttributes(
          { preferredRole: safeSide, seekingMatch: 'false' },
          false,
          cb
        );
      }),
    ]);

    if (options.isCancelled?.()) {
      return { ok: false, error: 'جستجو لغو شد.' };
    }

    // Enter the live auto-expiring GlobalEntity queue with our exact chosen role
    const queueEntityId = await upsertQueueTicket(
      playerWithRole,
      myProfileId,
      safeSide,
      seekingSessionId,
      searchStartedAt,
      null
    );

    if (options.isCancelled?.()) {
      await clearOnlineSeekingState(playerWithRole);
      return { ok: false, error: 'جستجو لغو شد.' };
    }

    // 1. Check only for a fresh protocol-v2 incoming match matching our EXACT requested role
    const existingIncoming = await findIncomingActiveMatch(myProfileId, {
      expectedSide: safeSide,
      minCreatedAt: searchStartedAt - MATCH_FRESHNESS_BUFFER_MS,
      requireProtocol: MATCH_PROTOCOL_VERSION,
    }).catch(() => null);

    if (existingIncoming) {
      await clearOnlineSeekingState(playerWithRole);
      return { ok: true, data: existingIncoming };
    }

    // 2. Otherwise match strictly against a live opposite-role ticket in div_lashkar_mm_queue
    const candidateFirstSeen = new Map<string, number>();
    const created = await tryMatchFromLiveQueue({
      player: playerWithRole,
      myProfileId,
      preferredSide: safeSide,
      candidateFirstSeen,
      isCancelled: options.isCancelled,
    });
    if (created) {
      return { ok: true, data: created };
    }

    // 3. No live opposite-role opponent right now — wait cleanly while polling refreshes TTL
    return {
      ok: true,
      data: {
        match: createWaitingMatchStub(
          playerWithRole,
          myProfileId,
          safeSide,
          seekingSessionId,
          searchStartedAt,
          queueEntityId
        ),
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
  let currentQueueEntityId: string | null = match.queueEntityId ?? activeQueueEntityId;
  const candidateFirstSeen = new Map<string, number>();
  const seekingSessionId = match.seekingSessionId || createSearchSessionId();
  const seekingStartedAt = match.seekingStartedAt ?? match.created_at ?? getEstimatedServerNow();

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
        const myRegisteredSide: PlayerSide =
          match.player_div === myProfileId
            ? 'div'
            : match.player_lashkar === myProfileId
            ? 'lashkar'
            : myProfile.preferredSide === 'div'
            ? 'div'
            : 'lashkar';

        const playerWithRole: PlayerProfile = {
          ...myProfile,
          id: myProfileId,
          preferredSide: myRegisteredSide,
        };

        // Keep our queue ticket heartbeat and TTL alive while waiting
        currentQueueEntityId = await upsertQueueTicket(
          playerWithRole,
          myProfileId,
          myRegisteredSide,
          seekingSessionId,
          seekingStartedAt,
          currentQueueEntityId
        ).catch(() => currentQueueEntityId);

        if (disposed) return;

        // Check fresh protocol-v2 incoming matches matching our exact requested role first
        const incoming = await findIncomingActiveMatch(myProfileId, {
          expectedSide: myRegisteredSide,
          minCreatedAt: seekingStartedAt - MATCH_FRESHNESS_BUFFER_MS,
          requireProtocol: MATCH_PROTOCOL_VERSION,
        });
        if (incoming) {
          if (disposed) return;
          await clearOnlineSeekingState(playerWithRole);
          callbacks.onConnectionState?.('connected');
          emitIfChanged(incoming.match, incoming.opponent);
          return;
        }

        if (disposed) return;

        // Match strictly against live opposite-role tickets in div_lashkar_mm_queue
        const created = await tryMatchFromLiveQueue({
          player: playerWithRole,
          myProfileId,
          preferredSide: myRegisteredSide,
          candidateFirstSeen,
          isCancelled: () => disposed,
        });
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
            mapBrainCloudError(err, 'شروع بازی آنلاین با خطا مواجه شد؛ دوباره تلاش کنید.')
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
  nextPositionCounts?: Record<string, number>;
}): Promise<MatchActionResult<OnlineMatchRecord>> {
  if (!isBrainCloudConfigured() || !isNetworkOnline()) {
    return {
      ok: false,
      offline: true,
      error: 'اتصال اینترنت قطع است؛ حرکت ثبت نشد.',
    };
  }

  const { match, player, nextState, nextPositionCounts } = params;
  const myProfileId = getBrainCloudProfileId() ?? player.id;

  const resolvedPositionCounts =
    nextPositionCounts ??
    advancePositionCounts(
      match.board_state?.positionCounts,
      nextState,
      Boolean(nextState.lastMove?.capturedAt)
    );

  const isDraw = Boolean(nextState.isDraw && !nextState.winner);

  const payload: OnlineBoardStatePayload = {
    board: nextState.board,
    lashkarCount: countRemainingLashkar(nextState.board),
    capturedCount: nextState.capturedCount,
    lastMove: nextState.lastMove,
    winReason: nextState.winReason ?? (isDraw ? 'threefold_repetition' : null),
    isDraw,
    positionCounts: resolvedPositionCounts,
  };

  const winnerId = isDraw
    ? null
    : nextState.winner === 'div'
    ? match.player_div
    : nextState.winner === 'lashkar'
    ? match.player_lashkar
    : null;

  const isFinished = Boolean(winnerId || isDraw);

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
  } else if (isDraw && match.player_div && match.player_lashkar) {
    const divRating = match.player_div_rating ?? 1000;
    const lashkarRating = match.player_lashkar_rating ?? 1000;
    ratingDelta = computeEloDrawOutcome(divRating, lashkarRating);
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
    status: isFinished ? 'finished' : 'playing',
    winner_id: winnerId,
    is_draw: isDraw,
    rating_applied: ratingApplied,
    rating_delta: ratingDelta,
    created_at: match.created_at,
    match_protocol: match.match_protocol ?? MATCH_PROTOCOL_VERSION,
    updated_at: new Date().toISOString(),
  };

  const nextPlayerId =
    nextState.turn === 'div' ? match.player_div : match.player_lashkar;

  const summary = {
    status: nextMatchState.status,
    turn: nextMatchState.turn,
    move_count: nextMatchState.move_count,
    winner_id: winnerId,
    is_draw: isDraw,
    rating_delta: ratingDelta,
    created_at: match.created_at,
    match_protocol: match.match_protocol ?? MATCH_PROTOCOL_VERSION,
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

    if (isFinished) {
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
        let updatedProfile: PlayerProfile | null = null;
        if (ratingDelta.is_draw) {
          const amDiv = match.player_div === myProfileId;
          const newMyRating = amDiv
            ? ratingDelta.div_rating ?? player.rating
            : ratingDelta.lashkar_rating ?? player.rating;
          updatedProfile = {
            ...player,
            id: myProfileId,
            rating: newMyRating,
          };
        } else {
          const iWon = ratingDelta.winner_id === myProfileId;
          const newMyRating = iWon
            ? ratingDelta.winner_rating ?? player.rating
            : ratingDelta.loser_rating ?? player.rating;
          updatedProfile = {
            ...player,
            id: myProfileId,
            rating: newMyRating,
            wins: iWon ? player.wins + 1 : player.wins,
            losses: iWon ? player.losses : player.losses + 1,
          };
        }

        if (updatedProfile) {
          void syncProfileEntityStats(updatedProfile).catch(() => {});
          void submitScore(updatedProfile.rating, {
            username: updatedProfile.username,
            avatarId: updatedProfile.avatarId,
            wins: updatedProfile.wins,
            losses: updatedProfile.losses,
            puzzlesSolved: updatedProfile.puzzlesSolved,
          });
          void callAuthenticatedBrainCloud((w, cb) => {
            w.brainCloudClient.matchMaking.setPlayerRating(updatedProfile!.rating, cb);
          }).catch(() => {});
        }
      }
    }

    const updatedMatch: OnlineMatchRecord = {
      ...match,
      version: nextVersion,
      status: isFinished ? 'finished' : 'playing',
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
      error: mapBrainCloudError(err, 'ارسال حرکت انجام نشد؛ دوباره تلاش کنید.'),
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
      await clearOnlineSeekingState({ ...player, id: myProfileId });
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
