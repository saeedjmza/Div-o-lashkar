import { createClient, SupabaseClient } from '@supabase/supabase-js';

const DEFAULT_SUPABASE_URL = 'https://fvjexytfxvtctqucazhz.supabase.co';
const DEFAULT_SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_uAny_wnWun5pBy8MrTVy1Q_t7WCHFDb';

const envUrl = (import.meta.env.VITE_SUPABASE_URL as string | undefined)?.trim() ?? '';
const envAnonKey = (import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined)?.trim() ?? '';

const rawUrl = envUrl && !envUrl.includes('MY_') ? envUrl : DEFAULT_SUPABASE_URL;
const rawAnonKey =
  envAnonKey && !envAnonKey.startsWith('MY_') ? envAnonKey : DEFAULT_SUPABASE_PUBLISHABLE_KEY;

export const NETWORK_TIMEOUT_MS = 12000;

function isValidHttpUrl(value: string): boolean {
  if (!value) return false;
  try {
    const parsed = new URL(value);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export function isSupabaseConfigured(): boolean {
  return (
    isValidHttpUrl(rawUrl) &&
    rawAnonKey.length > 16 &&
    !rawAnonKey.startsWith('MY_') &&
    !rawUrl.includes('MY_')
  );
}

export function isNetworkOnline(): boolean {
  if (typeof navigator === 'undefined') return true;
  return navigator.onLine !== false;
}

export async function withNetworkTimeout<T>(
  promise: Promise<T>,
  timeoutMs = NETWORK_TIMEOUT_MS,
  timeoutMessage = 'پاسخ از سرور دریافت نشد؛ لطفاً اتصال اینترنت خود را بررسی کرده و دوباره تلاش کنید.'
): Promise<T> {
  let timerId: number | undefined;
  const timeoutPromise = new Promise<never>((_, reject) => {
    timerId = window.setTimeout(() => {
      reject(new Error(timeoutMessage));
    }, timeoutMs);
  });

  try {
    return await Promise.race([promise, timeoutPromise]);
  } finally {
    if (timerId !== undefined) {
      window.clearTimeout(timerId);
    }
  }
}

let cachedClient: SupabaseClient | null = null;

export function getSupabaseClient(): SupabaseClient | null {
  if (!isSupabaseConfigured()) return null;
  if (cachedClient) return cachedClient;

  cachedClient = createClient(rawUrl, rawAnonKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
    realtime: {
      params: {
        eventsPerSecond: 6,
      },
    },
  });
  return cachedClient;
}
