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

/** A picture that is either shipped with the app (a URL such as /characters/...) or a generated file. */
export function mediaSrc(path: string | null | undefined): string | null {
  if (!path) return null;
  if (path.startsWith('/characters/') || path.startsWith('data:') || /^https?:/.test(path)) return path;
  return artSrc(path);
}
