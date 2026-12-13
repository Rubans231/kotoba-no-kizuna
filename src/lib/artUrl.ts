import { convertFileSrc } from '@tauri-apps/api/core';

/**
 * Turns a generated image's filesystem path into a URL the webview can load.
 * Needs the asset protocol enabled for `$APPDATA/generated_images/**` in
 * tauri.conf.json (it is) - plain file paths are blocked by the webview.
 */
export function artSrc(path: string | null | undefined): string | null {
  return path ? convertFileSrc(path) : null;
}
