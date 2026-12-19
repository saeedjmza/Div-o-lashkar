import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import path from 'path';
import {defineConfig, loadEnv} from 'vite';
import {VitePWA} from 'vite-plugin-pwa';

export default defineConfig(({mode}) => {
  const fileEnv = loadEnv(mode, process.cwd(), '');
  const pkgVersion = (() => {
    try {
      const pkg = JSON.parse(fs.readFileSync(path.resolve(__dirname, 'package.json'), 'utf8')) as {
        version?: string;
      };
      return pkg.version?.trim() || '1.1.15';
    } catch {
      return '1.1.15';
    }
  })();

  const resolvedAppVersion = (
    process.env.VITE_APP_VERSION ||
    process.env.APP_VERSION_NAME ||
    fileEnv.VITE_APP_VERSION ||
    pkgVersion
  ).trim();
  const resolvedVersionCode =
    Number.parseInt(
      process.env.VITE_APP_VERSION_CODE ||
        process.env.APP_VERSION_CODE ||
        fileEnv.VITE_APP_VERSION_CODE ||
        '215',
      10
    ) || 215;
  const normalizeGithubRepo = (raw: string): string => {
    const trimmed = raw.trim();
    if (!trimmed) return '';
    const repoPrefixMatch = trimmed.match(
      /^repo:([A-Za-z0-9_.-]+)(?:@\d+)?\/([A-Za-z0-9_.-]+)(?:@\d+)?$/i
    );
    if (repoPrefixMatch) {
      return `${repoPrefixMatch[1]}/${repoPrefixMatch[2]}`;
    }
    const urlOrSlugMatch = trimmed.match(
      /(?:github\.com\/)?([A-Za-z0-9_.-]+)(?:@\d+)?\/([A-Za-z0-9_.-]+?)(?:@\d+)?(?:\.git|\/)?$/i
    );
    return urlOrSlugMatch ? `${urlOrSlugMatch[1]}/${urlOrSlugMatch[2]}` : '';
  };

  const resolvedGithubRepo =
    normalizeGithubRepo(fileEnv.VITE_GITHUB_REPO || '') ||
    normalizeGithubRepo(process.env.VITE_GITHUB_REPO || '');

  return {
    define: {
      __APP_VERSION__: JSON.stringify(resolvedAppVersion),
      __APP_VERSION_CODE__: JSON.stringify(resolvedVersionCode),
      __GITHUB_REPO__: JSON.stringify(resolvedGithubRepo),
    },
    plugins: [
      react(),
      tailwindcss(),
      // Copies src/assets into dist/ so root-relative URLs like
      // "/src/assets/images/..." (e.g. generate_image output) still resolve
      // in production builds. Do not remove.
      {
        name: 'copy-unbundled-src-assets',
        apply: 'build',
        closeBundle(error?: Error): void {
          if (error) {
            return;
          }
          const distDir = path.resolve(__dirname, 'dist');
          const srcAssets = path.resolve(__dirname, 'src/assets');
          const distAssets = path.resolve(distDir, 'src/assets');
          if (fs.existsSync(distDir) && fs.existsSync(srcAssets)) {
            fs.cpSync(srcAssets, distAssets, {recursive: true, force: true});
          }
        },
      },
      VitePWA({
        registerType: 'autoUpdate',
        includeAssets: [
          'favicon.ico',
          'apple-touch-icon.png',
          'icon.svg',
          'pwa-192x192.png',
          'pwa-512x512.png',
          'pwa-maskable-512x512.png',
        ],
        manifest: {
          id: '/',
          name: 'دیو و لشکر — بازی سنتی زواره',
          short_name: 'دیو و لشکر',
          description:
            'بازی فکری و سنتی شهر زواره؛ نبرد استراتژیک ۲۵ مهره لشکر برای محاصره ۳ دیو با ۵۰ مرحله و هوش مصنوعی آفلاین.',
          theme_color: '#24160e',
          background_color: '#FAF6EE',
          display: 'standalone',
          orientation: 'any',
          dir: 'rtl',
          lang: 'fa',
          start_url: '/',
          scope: '/',
          icons: [
            {
              src: '/pwa-192x192.png',
              sizes: '192x192',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: '/pwa-512x512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: '/pwa-maskable-512x512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'maskable',
            },
          ],
        },
        workbox: {
          globPatterns: ['**/*.{js,css,html,ico,png,jpg,jpeg,webp,svg,woff,woff2}'],
          globIgnores: ['**/Screenshot_*'],
          maximumFileSizeToCacheInBytes: 5 * 1024 * 1024,
          cleanupOutdatedCaches: true,
          navigateFallback: '/index.html',
        },
        devOptions: {
          // Disabled in dev because vite-plugin-pwa calls import.meta.hot.send()
          // synchronously on load, which throws SendBeforeConnectError in Vite 8
          // (especially when HMR is disabled or hasn't connected yet).
          // Production builds (`npm run build`) still generate the full PWA SW.
          enabled: false,
          type: 'module',
        },
      }),
    ],
    // Pre-bundle pre-installed React hook libraries at boot so lazy discovery
    // with HMR disabled cannot split React across mismatched .vite/deps hashes.
    optimizeDeps: {
      include: ['react', 'react-dom', 'react-dom/client', 'lucide-react'],
    },
    resolve: {
      dedupe: ['react', 'react-dom'],
      alias: {
        '@': path.resolve(__dirname, '.'),
      },
    },
    server: {
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
