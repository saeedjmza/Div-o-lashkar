import { BrainCloudWrapper } from '@braincloud/client';

const DEFAULT_SERVER_URL = 'https://api.braincloudservers.com/dispatcherv2';
const DEFAULT_APP_VERSION = '1.0.0';

export const LEADERBOARD_ID = 'div_o_lashkar_rating';
export const STAGES_LEADERBOARD_ID = 'div_o_lashkar_stages';
export const SOLO_LEADERBOARD_ID = 'div_o_lashkar_solo';
export const PLAYER_PROFILE_ENTITY_TYPE = 'div_lashkar_profile';
export const NETWORK_TIMEOUT_MS = 12000;

const WRAPPER_NAME = 'DivOLashkar';

function normalizeBrainCloudServerUrl(rawValue: string | undefined): string {
  const cleaned = (rawValue ?? '').trim().replace(/^["']|["']$/g, '');
  if (!cleaned) return DEFAULT_SERVER_URL;

  try {
    const parsed = new URL(cleaned);
    // Unwrap redirect links (e.g. https://www.google.com/url?sa=E&q=https%3A%2F%2F...)
    if (
      (parsed.hostname === 'www.google.com' || parsed.hostname === 'google.com') &&
      parsed.pathname === '/url'
    ) {
      const target = parsed.searchParams.get('q') || parsed.searchParams.get('url');
      if (target) {
        return normalizeBrainCloudServerUrl(target);
      }
      return DEFAULT_SERVER_URL;
    }
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return DEFAULT_SERVER_URL;
    }
    return cleaned;
  } catch {
    return DEFAULT_SERVER_URL;
  }
}

const appId = (import.meta.env.VITE_BRAINCLOUD_APP_ID as string | undefined)?.trim() ?? '';
const appSecret = (import.meta.env.VITE_BRAINCLOUD_APP_SECRET as string | undefined)?.trim() ?? '';
const appVersion =
  (import.meta.env.VITE_BRAINCLOUD_APP_VERSION as string | undefined)?.trim() || DEFAULT_APP_VERSION;
const serverUrl = normalizeBrainCloudServerUrl(
  import.meta.env.VITE_BRAINCLOUD_SERVER_URL as string | undefined
);

export interface BrainCloudResponse<T = any> {
  status: number;
  reason_code?: number;
  status_message?: string;
  severity?: string;
  data?: T;
}

export class BrainCloudApiError extends Error {
  status: number;
  reasonCode?: number;

  constructor(message: string, status = 0, reasonCode?: number) {
    super(message);
    this.name = 'BrainCloudApiError';
    this.status = status;
    this.reasonCode = reasonCode;
  }
}

function isValidHttpUrl(value: string): boolean {
  if (!value) return false;
  try {
    const parsed = new URL(value);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export function isBrainCloudConfigured(): boolean {
  return (
    appId.length >= 4 &&
    !appId.startsWith('MY_') &&
    appSecret.length >= 8 &&
    !appSecret.startsWith('MY_') &&
    isValidHttpUrl(serverUrl)
  );
}

export function isNetworkOnline(): boolean {
  if (typeof navigator === 'undefined') return true;
  return navigator.onLine !== false;
}

export async function withNetworkTimeout<T>(
  promise: Promise<T>,
  timeoutMs = NETWORK_TIMEOUT_MS,
  timeoutMessage = 'پاسخ از سرور brainCloud دریافت نشد؛ لطفاً اتصال اینترنت خود را بررسی کرده و دوباره تلاش کنید.'
): Promise<T> {
  let timerId: number | undefined;
  const timeoutPromise = new Promise<never>((_, reject) => {
    timerId = window.setTimeout(() => {
      reject(new BrainCloudApiError(timeoutMessage, 408));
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

let cachedWrapper: BrainCloudWrapper | null = null;
let initialized = false;
let authInFlight: Promise<BrainCloudWrapper | null> | null = null;

export function getBrainCloudWrapper(): BrainCloudWrapper | null {
  if (!isBrainCloudConfigured()) return null;

  if (!cachedWrapper) {
    cachedWrapper = new BrainCloudWrapper(WRAPPER_NAME);
  }

  if (!initialized) {
    cachedWrapper.initialize(appId, appSecret, appVersion, serverUrl);
    if (typeof cachedWrapper.brainCloudClient?.setPacketTimeouts === 'function') {
      cachedWrapper.brainCloudClient.setPacketTimeouts([10, 10, 10]);
    }
    initialized = true;
  }

  return cachedWrapper;
}

export function isBrainCloudAuthenticated(): boolean {
  const wrapper = cachedWrapper;
  if (!wrapper) return false;
  try {
    return Boolean(wrapper.brainCloudClient?.isAuthenticated?.());
  } catch {
    return false;
  }
}

export function getBrainCloudProfileId(): string | null {
  const wrapper = getBrainCloudWrapper();
  if (!wrapper) return null;
  try {
    const id =
      wrapper.brainCloudClient?.authentication?.profileId ||
      wrapper.getStoredProfileId?.() ||
      '';
    return typeof id === 'string' && id.trim().length > 0 ? id.trim() : null;
  } catch {
    return null;
  }
}

export async function callBrainCloud<T = any>(
  executor: (callback: (result: BrainCloudResponse<T>) => void) => void,
  timeoutMs = NETWORK_TIMEOUT_MS
): Promise<BrainCloudResponse<T>> {
  const promise = new Promise<BrainCloudResponse<T>>((resolve, reject) => {
    try {
      executor((result) => {
        if (result && result.status === 200) {
          resolve(result);
        } else {
          reject(
            new BrainCloudApiError(
              result?.status_message || 'درخواست به سرور brainCloud با خطا مواجه شد.',
              result?.status ?? 0,
              result?.reason_code
            )
          );
        }
      });
    } catch (err) {
      reject(err);
    }
  });

  return withNetworkTimeout(promise, timeoutMs);
}

export async function ensureBrainCloudAuthenticated(
  options: { forceReconnect?: boolean } = {}
): Promise<BrainCloudWrapper | null> {
  if (!isBrainCloudConfigured() || !isNetworkOnline()) return null;

  const wrapper = getBrainCloudWrapper();
  if (!wrapper) return null;

  if (!options.forceReconnect && isBrainCloudAuthenticated()) {
    return wrapper;
  }

  if (authInFlight) {
    return authInFlight;
  }

  authInFlight = (async () => {
    try {
      await callBrainCloud((cb) => {
        wrapper.authenticateAnonymous(cb);
      }, NETWORK_TIMEOUT_MS);
      return wrapper;
    } finally {
      authInFlight = null;
    }
  })();

  return authInFlight;
}

/**
 * Executes an authenticated brainCloud request and retries once if session expired (reason_code 40303).
 */
export async function callAuthenticatedBrainCloud<T = any>(
  executor: (wrapper: BrainCloudWrapper, callback: (result: BrainCloudResponse<T>) => void) => void,
  timeoutMs = NETWORK_TIMEOUT_MS
): Promise<BrainCloudResponse<T>> {
  const wrapper = await ensureBrainCloudAuthenticated();
  if (!wrapper) {
    throw new BrainCloudApiError(
      !isBrainCloudConfigured()
        ? 'تنظیمات اتصال به سرور brainCloud وارد نشده است.'
        : 'اتصال اینترنت برقرار نیست.',
      0
    );
  }

  try {
    return await callBrainCloud<T>((cb) => executor(wrapper, cb), timeoutMs);
  } catch (err) {
    const reasonCode = err instanceof BrainCloudApiError ? err.reasonCode : undefined;
    if (reasonCode === 40303 || reasonCode === 40304 || reasonCode === 40305) {
      const reauthed = await ensureBrainCloudAuthenticated({ forceReconnect: true });
      if (reauthed) {
        return callBrainCloud<T>((cb) => executor(reauthed, cb), timeoutMs);
      }
    }
    throw err;
  }
}

export async function resetBrainCloudSession(): Promise<void> {
  const wrapper = cachedWrapper;
  if (!wrapper) return;

  try {
    if (isBrainCloudAuthenticated() && isNetworkOnline()) {
      await withNetworkTimeout(
        new Promise<void>((resolve) => {
          wrapper.logout(true, () => resolve());
        }),
        4000
      );
    }
  } catch {
    // Ignore logout network errors on account switch
  }

  try {
    wrapper.resetStoredAnonymousId?.();
    wrapper.resetStoredProfileId?.();
    wrapper.resetStoredSessionId?.();
  } catch {
    // Ignore localStorage cleanup errors
  }
}

export function mapBrainCloudError(err: unknown, fallback: string): string {
  const status = err instanceof BrainCloudApiError ? err.status : 0;
  const reasonCode = err instanceof BrainCloudApiError ? err.reasonCode : undefined;
  const raw = err instanceof Error ? err.message : '';
  const lower = raw.toLowerCase();

  if (status === 408 || lower.includes('timeout') || lower.includes('پاسخ از سرور دریافت نشد')) {
    return 'پاسخ از سرور brainCloud دریافت نشد؛ احتمالاً اینترنت کند یا قطع است. لطفاً دوباره تلاش کنید.';
  }
  if (
    lower.includes('failed to fetch') ||
    lower.includes('networkerror') ||
    lower.includes('network') ||
    lower.includes('cannot connect')
  ) {
    return 'امکان برقراری ارتباط با سرور brainCloud وجود ندارد. لطفاً اتصال اینترنت خود را بررسی کنید.';
  }
  if (reasonCode === 40207 || (lower.includes('leaderboard') && lower.includes('not found'))) {
    return 'جدول امتیازات موردنظر هنوز در پنل brainCloud ساخته نشده است.';
  }
  if (reasonCode === 40209 || lower.includes('matchmaking')) {
    return 'سرویس حریف‌یابی (MatchMaking) در پنل brainCloud فعال نیست یا تنظیم نشده است.';
  }
  if (reasonCode === 40303 || reasonCode === 40304 || reasonCode === 40305) {
    return 'نشست آنلاین منقضی شده است؛ لطفاً دوباره تلاش کنید.';
  }
  if (reasonCode === 40400 || lower.includes('match not found')) {
    return 'اتاق مسابقه پیدا نشد یا بسته شده است.';
  }
  if (reasonCode === 40401 || lower.includes('not your turn') || lower.includes('version')) {
    return 'در حال حاضر نوبت حریف است یا وضعیت تخته به‌روزرسانی شده؛ چند لحظه صبر کنید.';
  }
  if (status === 400 && lower.includes('app secret')) {
    return 'کلید یا شناسه برنامه brainCloud معتبر نیست؛ متغیرهای محیطی را بررسی کنید.';
  }

  return fallback;
}
