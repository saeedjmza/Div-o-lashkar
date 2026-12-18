import type { RealtimeChannel } from '@supabase/supabase-js';
import { countRemainingLashkar, createInitialBoard } from '../game/engine';
import {
  Board,
  GameState,
  INITIAL_LASHKAR_COUNT,
  Move,
  PlayerSide,
  WinReason,
} from '../game/types';
import { PlayerProfile, SupabasePlayerRow } from './authProfile';
import {
  NETWORK_TIMEOUT_MS,
  getSupabaseClient,
  isNetworkOnline,
  isSupabaseConfigured,
  withNetworkTimeout,
} from './supabaseClient';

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

export interface OnlineMatchRecord {
  id: string;
  player_div: string | null;
  player_lashkar: string | null;
  status: OnlineMatchStatus;
  turn: PlayerSide;
  board_state: OnlineBoardStatePayload;
  move_count: number;
  winner_id: string | null;
  rating_applied: boolean;
  rating_delta?: OnlineRatingDelta | null;
  updated_at: string;
}

export interface OnlinePlayerSummary {
  id: string;
  username: string;
  rating: number;
  wins: number;
  losses: number;
  puzzles_solved: number;
}

export interface MatchActionResult<T = OnlineMatchRecord> {
  ok: boolean;
  data?: T;
  error?: string;
  offline?: boolean;
}

function mapOnlineError(err: unknown, fallback: string): string {
  const raw =
    err instanceof Error
      ? err.message
      : typeof err === 'object' && err !== null && 'message' in err
      ? String((err as { message?: unknown }).message ?? '')
      : '';
  const code =
    typeof err === 'object' && err !== null && 'code' in err
      ? String((err as { code?: unknown }).code ?? '')
      : '';

  const lower = raw.toLowerCase();
  if (
    code === 'PGRST205' ||
    code === 'PGRST202' ||
    lower.includes('could not find the table') ||
    lower.includes('could not find the function')
  ) {
    return 'ساختار جداول آنلاین در پروژه Supabase هنوز ساخته نشده است؛ لطفاً فایل supabase/online_schema.sql را در SQL Editor اجرا کنید.';
  }
  if (lower.includes('پاسخ از سرور دریافت نشد') || lower.includes('timeout')) {
    return 'پاسخ از سرور دریافت نشد؛ احتمالاً اینترنت کند یا قطع است. لطفاً دوباره تلاش کنید.';
  }
  if (lower.includes('failed to fetch') || lower.includes('networkerror') || lower.includes('fetch')) {
    return 'امکان برقراری ارتباط با سرور آنلاین وجود ندارد. لطفاً اتصال اینترنت خود را بررسی کنید.';
  }
  if (lower.includes('not_your_turn')) {
    return 'در حال حاضر نوبت حریف است؛ چند لحظه صبر کنید.';
  }
  if (lower.includes('match_not_playing')) {
    return 'این بازی قبلاً به پایان رسیده است.';
  }
  if (lower.includes('match_not_found')) {
    return 'اتاق بازی پیدا نشد یا بسته شده است.';
  }
  if (lower.includes('duplicate') || lower.includes('23505') || code === '23505') {
    return 'این نام کاربری قبلاً توسط بازیکن دیگری ثبت شده است.';
  }
  return fallback;
}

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

export async function fetchPlayerSummary(playerId: string): Promise<OnlinePlayerSummary | null> {
  const supabase = getSupabaseClient();
  if (!supabase || !playerId) return null;

  try {
    const response = await withNetworkTimeout(
      Promise.resolve(
        supabase
          .from('players')
          .select('id, username, rating, wins, losses, puzzles_solved')
          .eq('id', playerId)
          .maybeSingle()
      ),
      8000
    );
    if (response.error || !response.data) return null;
    return response.data as OnlinePlayerSummary;
  } catch {
    return null;
  }
}

export async function findOrCreateMatch(
  player: PlayerProfile
): Promise<MatchActionResult<{ match: OnlineMatchRecord; opponent: OnlinePlayerSummary | null }>> {
  if (!isSupabaseConfigured()) {
    return {
      ok: false,
      offline: true,
      error:
        'تنظیمات اتصال به سرور آنلاین در این نسخه فعال نیست. بخش‌های تک‌نفره، دونفره و ۵۰ مرحله به‌صورت ۱۰۰٪ آفلاین در دسترس هستند.',
    };
  }

  if (!isNetworkOnline()) {
    return {
      ok: false,
      offline: true,
      error: 'اتصال اینترنت برقرار نیست. برای بازی آنلاین لطفاً اینترنت دستگاه را روشن کنید.',
    };
  }

  const supabase = getSupabaseClient();
  if (!supabase) {
    return {
      ok: false,
      offline: true,
      error: 'اتصال به سرور آنلاین در دسترس نیست.',
    };
  }

  const cleanUsername = player.username.trim() || `مهمان_${player.id.slice(0, 4)}`;

  try {
    // Ensure caller's profile is registered cleanly in players table before matchmaking
    const syncRes = await withNetworkTimeout(
      Promise.resolve(
        supabase.rpc('sync_player_profile', {
          p_player_id: player.id,
          p_username: cleanUsername,
          p_puzzles_solved: player.puzzlesSolved,
        })
      ),
      NETWORK_TIMEOUT_MS
    );

    if (syncRes.error) {
      throw syncRes.error;
    }

    const initialBoard = buildInitialOnlineBoardPayload();
    const matchRes = await withNetworkTimeout(
      Promise.resolve(
        supabase.rpc('find_or_create_match', {
          p_player_id: player.id,
          p_initial_board: initialBoard,
        })
      ),
      NETWORK_TIMEOUT_MS
    );

    if (matchRes.error || !matchRes.data) {
      throw matchRes.error ?? new Error('MATCH_NOT_FOUND');
    }

    const match = matchRes.data as OnlineMatchRecord;
    const opponentId =
      match.player_div === player.id ? match.player_lashkar : match.player_div;
    const opponent = opponentId ? await fetchPlayerSummary(opponentId) : null;

    return {
      ok: true,
      data: { match, opponent },
    };
  } catch (err) {
    return {
      ok: false,
      offline: !isNetworkOnline(),
      error: mapOnlineError(err, 'جستجوی حریف آنلاین با خطا مواجه شد؛ دوباره تلاش کنید.'),
    };
  }
}

export function subscribeToMatch(
  matchId: string,
  callbacks: {
    onUpdate: (match: OnlineMatchRecord) => void;
    onConnectionState?: (state: 'connected' | 'reconnecting' | 'error') => void;
  }
): () => void {
  const supabase = getSupabaseClient();
  if (!supabase || !matchId) {
    return () => {};
  }

  let disposed = false;
  let lastVersionKey = '';

  const emitIfChanged = (record: OnlineMatchRecord | null | undefined) => {
    if (disposed || !record) return;
    const versionKey = `${record.status}:${record.turn}:${record.move_count}:${record.winner_id ?? ''}:${record.player_div ?? ''}:${record.player_lashkar ?? ''}:${record.updated_at}`;
    if (versionKey === lastVersionKey) return;
    lastVersionKey = versionKey;
    callbacks.onUpdate(record);
  };

  const pollSnapshot = async () => {
    if (disposed || !isNetworkOnline()) return;
    try {
      const res = await withNetworkTimeout(
        Promise.resolve(
          supabase.from('matches').select('*').eq('id', matchId).maybeSingle()
        ),
        7000
      );
      if (!res.error && res.data) {
        emitIfChanged(res.data as OnlineMatchRecord);
      }
    } catch {
      // Silent retry on next cycle
    }
  };

  const channel: RealtimeChannel = supabase
    .channel(`online-match:${matchId}`)
    .on(
      'postgres_changes',
      {
        event: '*',
        schema: 'public',
        table: 'matches',
        filter: `id=eq.${matchId}`,
      },
      (payload) => {
        if (payload.eventType === 'DELETE') return;
        emitIfChanged(payload.new as OnlineMatchRecord);
      }
    )
    .subscribe((status) => {
      if (disposed) return;
      if (status === 'SUBSCRIBED') {
        callbacks.onConnectionState?.('connected');
        void pollSnapshot();
      } else if (status === 'TIMED_OUT' || status === 'CHANNEL_ERROR') {
        callbacks.onConnectionState?.('reconnecting');
      } else if (status === 'CLOSED') {
        callbacks.onConnectionState?.('error');
      }
    });

  // Resilient fallback polling (handles restricted WebSocket networks gracefully)
  const pollInterval = window.setInterval(() => {
    void pollSnapshot();
  }, 4000);

  return () => {
    disposed = true;
    window.clearInterval(pollInterval);
    void supabase.removeChannel(channel);
  };
}

export async function submitMove(params: {
  matchId: string;
  playerId: string;
  nextState: GameState;
  playerDivId: string | null;
  playerLashkarId: string | null;
}): Promise<MatchActionResult<OnlineMatchRecord>> {
  if (!isSupabaseConfigured() || !isNetworkOnline()) {
    return {
      ok: false,
      offline: true,
      error: 'اتصال اینترنت قطع است؛ حرکت ثبت نشد.',
    };
  }

  const supabase = getSupabaseClient();
  if (!supabase) {
    return {
      ok: false,
      offline: true,
      error: 'اتصال به سرور در دسترس نیست.',
    };
  }

  const payload: OnlineBoardStatePayload = {
    board: params.nextState.board,
    lashkarCount: countRemainingLashkar(params.nextState.board),
    capturedCount: params.nextState.capturedCount,
    lastMove: params.nextState.lastMove,
    winReason: params.nextState.winReason,
  };

  const winnerId =
    params.nextState.winner === 'div'
      ? params.playerDivId
      : params.nextState.winner === 'lashkar'
      ? params.playerLashkarId
      : null;

  try {
    const res = await withNetworkTimeout(
      Promise.resolve(
        supabase.rpc('submit_match_move', {
          p_match_id: params.matchId,
          p_player_id: params.playerId,
          p_new_board: payload,
          p_next_turn: params.nextState.turn,
          p_winner_id: winnerId,
        })
      ),
      NETWORK_TIMEOUT_MS
    );

    if (res.error || !res.data) {
      throw res.error ?? new Error('SUBMIT_FAILED');
    }

    return {
      ok: true,
      data: res.data as OnlineMatchRecord,
    };
  } catch (err) {
    return {
      ok: false,
      offline: !isNetworkOnline(),
      error: mapOnlineError(err, 'ارسال حرکت به سرور انجام نشد؛ دوباره تلاش کنید.'),
    };
  }
}

export async function leaveOrForfeitMatch(
  matchId: string,
  playerId: string,
  currentStatus: OnlineMatchStatus
): Promise<MatchActionResult<OnlineMatchRecord | null>> {
  if (!isSupabaseConfigured() || !isNetworkOnline()) {
    return { ok: true, data: null };
  }

  const supabase = getSupabaseClient();
  if (!supabase) {
    return { ok: true, data: null };
  }

  try {
    if (currentStatus === 'waiting') {
      await withNetworkTimeout(
        Promise.resolve(
          supabase.rpc('cancel_waiting_match', {
            p_match_id: matchId,
            p_player_id: playerId,
          })
        ),
        7000
      );
      return { ok: true, data: null };
    }

    if (currentStatus === 'playing') {
      const res = await withNetworkTimeout(
        Promise.resolve(
          supabase.rpc('forfeit_match', {
            p_match_id: matchId,
            p_player_id: playerId,
          })
        ),
        9000
      );
      if (res.error) throw res.error;
      return { ok: true, data: (res.data as OnlineMatchRecord) ?? null };
    }

    return { ok: true, data: null };
  } catch (err) {
    return {
      ok: false,
      error: mapOnlineError(err, 'خروج از اتاق آنلاین با خطا مواجه شد.'),
    };
  }
}

export async function getLeaderboard(limit = 25): Promise<{
  ok: boolean;
  players: SupabasePlayerRow[];
  offline?: boolean;
  error?: string;
}> {
  if (!isSupabaseConfigured()) {
    return {
      ok: false,
      players: [],
      offline: true,
      error: 'جدول رتبه‌بندی آنلاین در حالت پیکربندی‌شده فعال می‌شود.',
    };
  }

  if (!isNetworkOnline()) {
    return {
      ok: false,
      players: [],
      offline: true,
      error: 'اتصال اینترنت برقرار نیست؛ نمایش رتبه‌بندی آنلاین امکان‌پذیر نیست.',
    };
  }

  const supabase = getSupabaseClient();
  if (!supabase) {
    return { ok: false, players: [], offline: true };
  }

  try {
    const res = await withNetworkTimeout(
      Promise.resolve(
        supabase
          .from('players')
          .select('id, username, rating, wins, losses, puzzles_solved')
          .order('rating', { ascending: false })
          .order('wins', { ascending: false })
          .limit(limit)
      ),
      NETWORK_TIMEOUT_MS
    );

    if (res.error) throw res.error;
    return {
      ok: true,
      players: (res.data ?? []) as SupabasePlayerRow[],
    };
  } catch (err) {
    return {
      ok: false,
      players: [],
      error: mapOnlineError(err, 'دریافت جدول رتبه‌بندی آنلاین با خطا مواجه شد.'),
    };
  }
}
