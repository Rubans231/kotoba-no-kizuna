import { configDefaults, defineConfig, mergeConfig } from 'vitest/config'
import viteConfig from './vite.config'

export default mergeConfig(
  viteConfig,
  defineConfig({
    test: {
      // Only this copy of the repository: not the ones tools keep in .claude/ (worktrees), nor the vendored crates.
      exclude: [...configDefaults.exclude, '.claude/**', 'src-tauri/**'],
    },
  }),
)
