import { convertFileSrc } from '@tauri-apps/api/core';

/**
 * Turns a generated image's filesystem path into a URL the webview can load.
 *
 * Installed, that is the asset protocol, enabled for
 * `$APPDATA/generated_images/**` in tauri.conf.json. In development the page
 * comes from Vite, and WebKitGTK never answers asset:// requests made from
 * it, so Vite serves the file instead (server.fs.allow in vite.config.ts).
 */
export function artSrc(path: string | null | undefined): string | null {
  if (!path) return null;
  if (import.meta.env.DEV) return `/@fs/${path.replace(/\\/g, '/').replace(/^\/+/, '')}`;
  return convertFileSrc(path);
}
