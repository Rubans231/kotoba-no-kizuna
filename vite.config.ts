import { homedir } from 'node:os'
import { join } from 'node:path'
import { defineConfig, searchForWorkspaceRoot } from 'vite'
import react from '@vitejs/plugin-react'
import tauriConfig from './src-tauri/tauri.conf.json' with { type: 'json' }

/** The app's data folder, as Tauri's app_data_dir resolves it on each system. */
function appDataDir(): string {
  const id = tauriConfig.identifier
  if (process.platform === 'win32') return join(process.env.APPDATA ?? join(homedir(), 'AppData', 'Roaming'), id)
  if (process.platform === 'darwin') return join(homedir(), 'Library', 'Application Support', id)
  return join(process.env.XDG_DATA_HOME ?? join(homedir(), '.local', 'share'), id)
}

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  server: {
    fs: {
      // Generated images, which src/lib/artUrl.ts loads through Vite in development.
      allow: [searchForWorkspaceRoot(process.cwd()), join(appDataDir(), 'generated_images')],
    },
  },
})
