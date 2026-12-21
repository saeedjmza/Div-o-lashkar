import { Capacitor, registerPlugin } from '@capacitor/core';

export interface AppInfo {
  packageName: string;
  versionName: string;
  versionCode: number;
}

interface AppUpdaterNativePlugin {
  getAppInfo(): Promise<AppInfo>;
  getDeviceId(): Promise<{ deviceId: string }>;
  openExternalUrl(options: { url: string }): Promise<{ opened: boolean }>;
  exitApp(): Promise<void>;
}

const AppUpdaterNative = registerPlugin<AppUpdaterNativePlugin>('AppUpdater');

export interface UpdateReleaseInfo {
  version: string;
  tagName: string;
  title: string;
  notes: string;
  publishedAt?: string;
  htmlUrl: string;
  apkUrl?: string;
  apkName?: string;
  apkSizeBytes?: number;
}

export type UpdateCheckResult =
  | {
      status: 'update-available';
      channel: 'android-apk' | 'pwa';
      currentVersion: string;
      release?: UpdateReleaseInfo;
    }
  | {
      status: 'up-to-date';
      currentVersion: string;
      release?: UpdateReleaseInfo;
      message?: string;
    }
  | {
      status: 'offline';
      currentVersion: string;
      message: string;
    }
  | {
      status: 'unconfigured';
      currentVersion: string;
      message: string;
    }
  | {
      status: 'error';
      currentVersion: string;
      message: string;
      releasesUrl?: string;
    };

const SESSION_CHECK_KEY = 'div_lashkar_update_checked_v2';
const SILENT_CACHE_TTL_MS = 2 * 60 * 1000;

export function isNativeAndroidApp(): boolean {
  return Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android';
}

export function getBuildVersion(): string {
  const fromEnv =
    typeof import.meta.env?.VITE_APP_VERSION === 'string'
      ? import.meta.env.VITE_APP_VERSION.trim()
      : '';
  const fromDefine = typeof __APP_VERSION__ === 'string' ? __APP_VERSION__.trim() : '';
  return fromEnv || fromDefine || '1.1.18';
}

export function getBuildVersionCode(): number {
  const fromEnv =
    typeof import.meta.env?.VITE_APP_VERSION_CODE === 'string'
      ? Number.parseInt(import.meta.env.VITE_APP_VERSION_CODE, 10)
      : NaN;
  if (Number.isFinite(fromEnv) && fromEnv > 0) return fromEnv;
  const value = typeof __APP_VERSION_CODE__ === 'number' ? __APP_VERSION_CODE__ : 218;
  return Number.isFinite(value) ? value : 218;
}

export function normalizeGithubRepo(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  // Accept AI Studio linked format: "repo:owner@12345/repo@67890"
  const repoPrefixMatch = trimmed.match(
    /^repo:([A-Za-z0-9_.-]+)(?:@\d+)?\/([A-Za-z0-9_.-]+)(?:@\d+)?$/i
  );
  if (repoPrefixMatch) {
    return `${repoPrefixMatch[1]}/${repoPrefixMatch[2]}`;
  }
  // Accept either "owner/repo" or "https://github.com/owner/repo"
  const match = trimmed.match(
    /(?:github\.com\/)?([A-Za-z0-9_.-]+)(?:@\d+)?\/([A-Za-z0-9_.-]+?)(?:@\d+)?(?:\.git|\/)?$/i
  );
  return match ? `${match[1]}/${match[2]}` : '';
}

export function getConfiguredGithubRepo(): string {
  const fromDefine =
    typeof __GITHUB_REPO__ === 'string' ? normalizeGithubRepo(__GITHUB_REPO__) : '';
  const fromEnv =
    typeof import.meta.env?.VITE_GITHUB_REPO === 'string'
      ? normalizeGithubRepo(import.meta.env.VITE_GITHUB_REPO)
      : '';
  return fromDefine || fromEnv;
}

export async function getCurrentAppVersion(): Promise<{
  versionName: string;
  versionCode: number;
}> {
  if (isNativeAndroidApp()) {
    try {
      const info = await AppUpdaterNative.getAppInfo();
      return {
        versionName: info.versionName || getBuildVersion(),
        versionCode: Number(info.versionCode) || getBuildVersionCode(),
      };
    } catch {
      // Fallback to build-time version if plugin info fails
    }
  }
  return {
    versionName: getBuildVersion(),
    versionCode: getBuildVersionCode(),
  };
}

/**
 * Normalizes tags such as "v1.1.13" or "v1.1.13-r1-1760000" into numeric parts [1, 1, 13].
 */
function parseVersionParts(version: string): number[] {
  const cleaned = version.trim().replace(/^v/i, '').split('-')[0];
  return cleaned
    .split('.')
    .map((part) => {
      const n = Number.parseInt(part.replace(/[^\d]/g, ''), 10);
      return Number.isFinite(n) ? n : 0;
    });
}

export function isVersionNewer(candidate: string, current: string): boolean {
  const a = parseVersionParts(candidate);
  const b = parseVersionParts(current);
  const len = Math.max(a.length, b.length, 3);
  for (let i = 0; i < len; i++) {
    const av = a[i] ?? 0;
    const bv = b[i] ?? 0;
    if (av > bv) return true;
    if (av < bv) return false;
  }
  return false;
}

export function formatBytesToMB(bytes?: number): string {
  if (!bytes || bytes <= 0) return '';
  return `${(bytes / (1024 * 1024)).toFixed(1)} مگابایت`;
}

interface RawGithubRelease {
  tag_name?: string;
  name?: string;
  body?: string;
  draft?: boolean;
  published_at?: string;
  html_url?: string;
  assets?: Array<{
    name?: string;
    browser_download_url?: string;
    size?: number;
  }>;
}

function extractSemver(tagName: string, title: string): string {
  const fromTag = tagName.trim().match(/v?(\d+\.\d+(?:\.\d+)?)/i);
  if (fromTag?.[1]) return fromTag[1];
  const fromTitle = title.trim().match(/v?(\d+\.\d+(?:\.\d+)?)/i);
  if (fromTitle?.[1]) return fromTitle[1];
  return tagName.replace(/^v/i, '').split('-')[0].trim() || tagName;
}

function mapGithubRelease(data: RawGithubRelease, repo: string): UpdateReleaseInfo {
  const tagName = (data.tag_name || '').trim();
  const title = (data.name || tagName).trim();
  const version = extractSemver(tagName, title);
  const apkAsset = (data.assets || []).find(
    (a) => typeof a.name === 'string' && a.name.toLowerCase().endsWith('.apk')
  );

  return {
    version,
    tagName,
    title: title || version,
    notes: (data.body || '').trim(),
    publishedAt: data.published_at,
    htmlUrl: data.html_url || `https://github.com/${repo}/releases`,
    apkUrl: apkAsset?.browser_download_url,
    apkName: apkAsset?.name,
    apkSizeBytes: apkAsset?.size,
  };
}

async function fetchLatestGithubRelease(repo: string): Promise<UpdateReleaseInfo> {
  const controller = new AbortController();
  const timeoutId = window.setTimeout(() => controller.abort(), 10000);
  try {
    const headers = { Accept: 'application/vnd.github+json' };
    const latestRes = await fetch(`https://api.github.com/repos/${repo}/releases/latest`, {
      method: 'GET',
      headers,
      cache: 'no-store',
      signal: controller.signal,
    });

    if (latestRes.ok) {
      const data = (await latestRes.json()) as RawGithubRelease;
      return mapGithubRelease(data, repo);
    }

    if (latestRes.status === 403 || latestRes.status === 429) {
      throw new Error('RATE_LIMITED');
    }

    // Fallback: if /releases/latest returns 404 (e.g. pre-releases only), check /releases list
    if (latestRes.status === 404) {
      const listRes = await fetch(`https://api.github.com/repos/${repo}/releases?per_page=10`, {
        method: 'GET',
        headers,
        cache: 'no-store',
        signal: controller.signal,
      });
      if (listRes.status === 403 || listRes.status === 429) {
        throw new Error('RATE_LIMITED');
      }
      if (!listRes.ok) {
        throw new Error('RELEASE_NOT_FOUND');
      }
      const list = (await listRes.json()) as RawGithubRelease[];
      const candidates = (Array.isArray(list) ? list : [])
        .filter((r) => !r.draft)
        .map((r) => mapGithubRelease(r, repo));
      if (candidates.length === 0) {
        throw new Error('RELEASE_NOT_FOUND');
      }
      candidates.sort((a, b) => {
        if (isVersionNewer(a.version, b.version)) return -1;
        if (isVersionNewer(b.version, a.version)) return 1;
        return 0;
      });
      return candidates[0];
    }

    throw new Error(`HTTP_${latestRes.status}`);
  } finally {
    window.clearTimeout(timeoutId);
  }
}

async function checkServiceWorkerUpdate(): Promise<boolean> {
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) {
    return false;
  }
  try {
    const registration = await navigator.serviceWorker.getRegistration();
    if (!registration) return false;
    if (registration.waiting) return true;

    await registration.update();
    if (registration.waiting) return true;

    const installing = registration.installing;
    if (!installing) return false;

    return await new Promise<boolean>((resolve) => {
      const timer = window.setTimeout(() => resolve(false), 4000);
      installing.addEventListener('statechange', () => {
        if (installing.state === 'installed' && navigator.serviceWorker.controller) {
          window.clearTimeout(timer);
          resolve(true);
        } else if (installing.state === 'redundant' || installing.state === 'activated') {
          window.clearTimeout(timer);
          resolve(false);
        }
      });
    });
  } catch {
    return false;
  }
}

export async function applyWebUpdate(): Promise<void> {
  if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
    try {
      const registration = await navigator.serviceWorker.getRegistration();
      if (registration?.waiting) {
        registration.waiting.postMessage({ type: 'SKIP_WAITING' });
        await new Promise<void>((resolve) => {
          const timer = window.setTimeout(resolve, 1500);
          navigator.serviceWorker.addEventListener(
            'controllerchange',
            () => {
              window.clearTimeout(timer);
              resolve();
            },
            { once: true }
          );
        });
      }
    } catch {
      // Fallback to simple reload below
    }
  }
  window.location.reload();
}

export async function checkForAppUpdate(options?: {
  silent?: boolean;
}): Promise<UpdateCheckResult> {
  const { versionName: currentVersion } = await getCurrentAppVersion();

  if (options?.silent) {
    try {
      const rawCached = window.sessionStorage.getItem(SESSION_CHECK_KEY);
      if (rawCached) {
        const parsed = JSON.parse(rawCached) as {
          checkedAt?: number;
          version?: string;
          result?: UpdateCheckResult;
        };
        if (
          parsed?.result &&
          parsed.version === currentVersion &&
          typeof parsed.checkedAt === 'number' &&
          Date.now() - parsed.checkedAt < SILENT_CACHE_TTL_MS
        ) {
          return parsed.result;
        }
      }
    } catch {
      // Ignore storage failures
    }
  }

  const cacheResult = (result: UpdateCheckResult): UpdateCheckResult => {
    try {
      window.sessionStorage.setItem(
        SESSION_CHECK_KEY,
        JSON.stringify({
          checkedAt: Date.now(),
          version: currentVersion,
          result,
        })
      );
    } catch {
      // Ignore storage failures
    }
    return result;
  };

  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return {
      status: 'offline',
      currentVersion,
      message: 'اتصال اینترنت برقرار نیست. برای بررسی نسخه جدید به اینترنت متصل شوید.',
    };
  }

  const repo = getConfiguredGithubRepo();
  const releasesUrl = repo ? `https://github.com/${repo}/releases` : undefined;

  // 1. Web/PWA first check if a new service worker bundle is waiting
  if (!isNativeAndroidApp()) {
    const hasSWUpdate = await checkServiceWorkerUpdate();
    if (hasSWUpdate) {
      return cacheResult({
        status: 'update-available',
        channel: 'pwa',
        currentVersion,
      });
    }
  }

  // 2. Check GitHub Releases (required to actually compare against GitHub latest release)
  if (!repo) {
    return {
      status: 'unconfigured',
      currentVersion,
      message: isNativeAndroidApp()
        ? 'آدرس مخزن گیتهاب برای بررسی خودکار آپدیت در این بیلد تنظیم نشده است. با ساخت نسخه جدید از طریق GitHub Actions این اطلاعات به‌صورت خودکار ثبت می‌شود.'
        : 'آدرس مخزن گیتهاب (VITE_GITHUB_REPO) در این محیط تنظیم نشده است، بنابراین امکان مقایسه با آخرین Release گیتهاب وجود ندارد.',
    };
  }

  try {
    const release = await fetchLatestGithubRelease(repo);
    const newer = isVersionNewer(release.version, currentVersion);

    if (newer) {
      return cacheResult({
        status: 'update-available',
        channel: isNativeAndroidApp() ? 'android-apk' : 'pwa',
        currentVersion,
        release,
      });
    }

    return cacheResult({
      status: 'up-to-date',
      currentVersion,
      release,
      message: 'نسخه نصب‌شده شما کاملاً به‌روز است.',
    });
  } catch (err) {
    const raw = err instanceof Error ? err.message : '';
    if (raw === 'RELEASE_NOT_FOUND') {
      return cacheResult({
        status: 'up-to-date',
        currentVersion,
        message: 'هنوز نسخه جدیدتری در بخش Releases گیتهاب منتشر نشده است.',
      });
    }
    if (raw === 'RATE_LIMITED') {
      return {
        status: 'error',
        currentVersion,
        releasesUrl,
        message: 'محدودیت موقت درخواست به گیتهاب؛ لطفاً چند دقیقه دیگر دوباره بررسی کنید.',
      };
    }
    return {
      status: 'error',
      currentVersion,
      releasesUrl,
      message: 'بررسی نسخه جدید انجام نشد. اتصال اینترنت را بررسی کرده و دوباره تلاش کنید.',
    };
  }
}

export async function openExternalUpdateUrl(url: string): Promise<void> {
  if (!url || !url.startsWith('https://')) {
    throw new Error('آدرس دریافت فایل به‌روزرسانی معتبر نیست.');
  }
  if (isNativeAndroidApp()) {
    await AppUpdaterNative.openExternalUrl({ url });
    return;
  }
  window.open(url, '_blank', 'noopener,noreferrer');
}

export async function exitNativeApp(): Promise<void> {
  if (isNativeAndroidApp()) {
    try {
      await AppUpdaterNative.exitApp();
      return;
    } catch {
      // Fallback below
    }
  }
  try {
    window.close();
  } catch {
    // Browser tabs opened manually ignore window.close()
  }
}

let cachedAndroidDeviceId: string | null | undefined;

/**
 * Returns a stable, prefixed Android ID (Settings.Secure.ANDROID_ID) on native Android builds,
 * or null on web / unavailable devices. No runtime permissions are required.
 */
export async function getAndroidDeviceId(): Promise<string | null> {
  if (cachedAndroidDeviceId !== undefined) return cachedAndroidDeviceId;
  if (!isNativeAndroidApp()) {
    cachedAndroidDeviceId = null;
    return null;
  }
  try {
    const res = await AppUpdaterNative.getDeviceId();
    const raw = typeof res?.deviceId === 'string' ? res.deviceId.trim().toLowerCase() : '';
    // Ignore empty or legacy buggy Android 2.2 emulator ID
    if (!raw || raw.length < 8 || raw === '9774d56d682e549c' || !/^[a-f0-9_-]+$/i.test(raw)) {
      cachedAndroidDeviceId = null;
      return null;
    }
    cachedAndroidDeviceId = `and_${raw}`;
    return cachedAndroidDeviceId;
  } catch {
    cachedAndroidDeviceId = null;
    return null;
  }
}
