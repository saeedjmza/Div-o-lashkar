import { DEFAULT_AVATAR_ID } from '../game/avatars';
import type { RecordsStore } from '../game/types';
import { getSupabaseClient, isNetworkOnline, isSupabaseConfigured } from './supabaseClient';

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
  pendingSync: boolean;
  lastSyncedAt: number | null;
  updatedAt: number;
}

export interface SupabasePlayerRow {
  id: string;
  username: string;
  rating: number;
  wins: number;
  losses: number;
  puzzles_solved: number;
}

export interface ProfileSyncResult {
  ok: boolean;
  synced: boolean;
  status: SyncStatus;
  profile: PlayerProfile;
  message?: string;
  error?: string;
  duplicateUsername?: boolean;
  suggestions?: string[];
  requiresUsername?: boolean;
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
        id: typeof parsed.id === 'string' && parsed.id.length >= 16 ? parsed.id : generatePlayerId(),
        username: typeof parsed.username === 'string' ? parsed.username : fallbackName.trim(),
        avatarId: typeof parsed.avatarId === 'string' ? parsed.avatarId : DEFAULT_AVATAR_ID,
        rating,
        wins,
        losses,
        puzzlesSolved,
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
    pendingSync: stageSolvedFromStore > 0,
    lastSyncedAt: null,
    updatedAt: Date.now(),
  };
  persistPlayerProfile(initial);
  return initial;
}

export function deriveSyncStatus(profile: PlayerProfile, isSyncingNow = false): SyncStatus {
  if (isSyncingNow) return 'syncing';
  if (!isSupabaseConfigured()) return 'unconfigured';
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

function isDuplicateUsernameError(error: { code?: string; message?: string } | null | undefined): boolean {
  if (!error) return false;
  if (error.code === '23505') return true;
  const msg = (error.message ?? '').toLowerCase();
  return msg.includes('duplicate') || msg.includes('unique') || msg.includes('players_username_key');
}

export async function saveAndSyncPlayerProfile(
  current: PlayerProfile,
  options: {
    username?: string;
    avatarId?: string;
    records?: RecordsStore;
    requireUsernameForRemote?: boolean;
  } = {}
): Promise<ProfileSyncResult> {
  const desiredAvatarId = options.avatarId ?? current.avatarId;
  const rawUsername = options.username !== undefined ? options.username : current.username;

  const baseUpdated = options.records
    ? importLocalStageRecordsIntoProfile({ ...current, avatarId: desiredAvatarId }, options.records)
    : { ...current, avatarId: desiredAvatarId };

  const validation = validateUsername(rawUsername);
  if (!validation.valid) {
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
    // Avatar-only or guest local save without a username yet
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
      message: 'آواتار پروفایل روی دستگاه ذخیره شد. برای همگام‌سازی آنلاین یک نام کاربری وارد کنید.',
    };
  }

  const localSaved: PlayerProfile = {
    ...baseUpdated,
    username: validation.cleaned,
    avatarId: desiredAvatarId,
    pendingSync: true,
    updatedAt: Date.now(),
  };
  persistPlayerProfile(localSaved);

  if (!isSupabaseConfigured()) {
    return {
      ok: true,
      synced: false,
      status: 'unconfigured',
      profile: localSaved,
      message:
        'نام و آواتار روی دستگاه ذخیره شد. متغیرهای اتصال آنلاین تنظیم نشده‌اند، بنابراین برنامه به‌صورت آفلاین ادامه می‌دهد.',
    };
  }

  if (!isNetworkOnline()) {
    return {
      ok: true,
      synced: false,
      status: 'offline',
      profile: localSaved,
      message:
        'اتصال اینترنت برقرار نیست؛ تغییرات و رکوردها روی دستگاه ذخیره شدند و پس از اتصال همگام‌سازی می‌شوند.',
    };
  }

  const supabase = getSupabaseClient();
  if (!supabase) {
    return {
      ok: true,
      synced: false,
      status: 'unconfigured',
      profile: localSaved,
      message: 'بخش آنلاین در این نسخه فعال نیست و اطلاعات شما به‌صورت آفلاین ذخیره شد.',
    };
  }

  try {
    // 1. Prefer SECURITY DEFINER RPC (safe with strict RLS on players table)
    const { data: rpcRow, error: rpcError } = await supabase.rpc('sync_player_profile', {
      p_player_id: localSaved.id,
      p_username: validation.cleaned,
      p_puzzles_solved: localSaved.puzzlesSolved,
    });

    if (!rpcError && rpcRow) {
      const syncedProfile: PlayerProfile = {
        id: rpcRow.id,
        username: rpcRow.username,
        avatarId: desiredAvatarId,
        rating: rpcRow.rating,
        wins: rpcRow.wins,
        losses: rpcRow.losses,
        puzzlesSolved: rpcRow.puzzles_solved,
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
        message: 'پروفایل و رکوردهای محلی شما با موفقیت با سرور همگام‌سازی شدند.',
      };
    }

    if (rpcError) {
      if (isDuplicateUsernameError(rpcError)) {
        return {
          ok: false,
          synced: false,
          duplicateUsername: true,
          status: 'error',
          profile: current.username ? { ...current, avatarId: desiredAvatarId } : localSaved,
          error: `نام کاربری «${validation.cleaned}» قبلاً توسط بازیکن دیگری ثبت شده است. لطفاً نام دیگری انتخاب کنید.`,
          suggestions: buildUsernameSuggestions(validation.cleaned),
        };
      }
      // If RPC doesn't exist in older schema, fallback to direct table lookup + insert
      const errMsg = (rpcError.message ?? '').toLowerCase();
      if (!errMsg.includes('could not find the function') && rpcError.code !== 'PGRST202') {
        throw rpcError;
      }
    }

    // 2. Fallback path for Phase-1-only table without RPCs
    const { data: takenRow, error: lookupError } = await supabase
      .from('players')
      .select('id, username')
      .eq('username', validation.cleaned)
      .maybeSingle();

    if (lookupError) {
      throw lookupError;
    }

    if (takenRow && takenRow.id !== localSaved.id) {
      return {
        ok: false,
        synced: false,
        duplicateUsername: true,
        status: 'error',
        profile: current.username ? { ...current, avatarId: desiredAvatarId } : localSaved,
        error: `نام کاربری «${validation.cleaned}» قبلاً توسط بازیکن دیگری ثبت شده است. لطفاً نام دیگری انتخاب کنید.`,
        suggestions: buildUsernameSuggestions(validation.cleaned),
      };
    }

    const { data: existingSelf, error: selfError } = await supabase
      .from('players')
      .select('id, username, rating, wins, losses, puzzles_solved')
      .eq('id', localSaved.id)
      .maybeSingle();

    if (selfError) {
      throw selfError;
    }

    if (existingSelf) {
      const syncedProfile: PlayerProfile = {
        id: existingSelf.id,
        username: localSaved.username || existingSelf.username,
        avatarId: desiredAvatarId,
        rating: existingSelf.rating,
        wins: existingSelf.wins,
        losses: existingSelf.losses,
        puzzlesSolved: Math.max(localSaved.puzzlesSolved, existingSelf.puzzles_solved),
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
        message: 'پروفایل شما با سرور همگام‌سازی شد.',
      };
    }

    const payload: SupabasePlayerRow = {
      id: localSaved.id,
      username: validation.cleaned,
      rating: 1000,
      wins: 0,
      losses: 0,
      puzzles_solved: localSaved.puzzlesSolved,
    };

    const { data: savedRow, error: insertError } = await supabase
      .from('players')
      .insert(payload)
      .select('id, username, rating, wins, losses, puzzles_solved')
      .single();

    if (insertError) {
      if (isDuplicateUsernameError(insertError)) {
        return {
          ok: false,
          synced: false,
          duplicateUsername: true,
          status: 'error',
          profile: localSaved,
          error: `نام کاربری «${validation.cleaned}» تکراری است و قبلاً استفاده شده. نام دیگری را امتحان کنید.`,
          suggestions: buildUsernameSuggestions(validation.cleaned),
        };
      }
      throw insertError;
    }

    const syncedProfile: PlayerProfile = {
      id: savedRow.id,
      username: savedRow.username,
      avatarId: desiredAvatarId,
      rating: savedRow.rating,
      wins: savedRow.wins,
      losses: savedRow.losses,
      puzzlesSolved: savedRow.puzzles_solved,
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
      message: 'پروفایل و رکوردهای محلی شما با موفقیت با سرور همگام‌سازی شدند.',
    };
  } catch (err) {
    const maybeErr = err as { code?: string; message?: string } | null;
    if (isDuplicateUsernameError(maybeErr)) {
      return {
        ok: false,
        synced: false,
        duplicateUsername: true,
        status: 'error',
        profile: localSaved,
        error: `نام کاربری «${validation.cleaned}» قبلاً ثبت شده است. لطفاً نام دیگری انتخاب کنید.`,
        suggestions: buildUsernameSuggestions(validation.cleaned),
      };
    }

    return {
      ok: true,
      synced: false,
      status: isNetworkOnline() ? 'error' : 'offline',
      profile: localSaved,
      message:
        'ارتباط با سرور برقرار نشد؛ پروفایل و رکوردهای شما به‌صورت آفلاین روی دستگاه ذخیره ماند.',
    };
  }
}

export function switchToNewGuestAccount(keepAvatarId = DEFAULT_AVATAR_ID): PlayerProfile {
  const fresh: PlayerProfile = {
    id: generatePlayerId(),
    username: '',
    avatarId: keepAvatarId,
    rating: 1000,
    wins: 0,
    losses: 0,
    puzzlesSolved: 0,
    pendingSync: false,
    lastSyncedAt: null,
    updatedAt: Date.now(),
  };
  persistPlayerProfile(fresh);
  return fresh;
}
