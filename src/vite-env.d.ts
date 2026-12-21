/// <reference types="vite/client" />
/// <reference types="vite-plugin-pwa/client" />

declare const __APP_VERSION__: string;
declare const __APP_VERSION_CODE__: number;
declare const __GITHUB_REPO__: string;

interface Window {
  __handleAppBack?: () => void;
}
