import { sqlCommand } from './sqlStub';

// Outside Tauri there is no backend: the sounds and the like just do nothing.
// Imported first, since some modules reach for it as they load. A few
// commands answer with made-up data so their screens can be looked at.
const NOW = Date.now();
(window as unknown as { __invoked?: string[] }).__invoked = [];
const fake = (name: string, mb: number, minutesAgo = 60) => ({ path: `/home/you/.local/share/app/generated_images/${name}`, bytes: mb * 1e6, modified: NOW - minutesAgo * 60_000 });
const ANSWERS: Record<string, (args: Record<string, unknown>) => unknown> = {
  scan_media: () => ({
    images: [...Array.from({ length: 140 }, (_, i) => fake(`${i}-left.png`, 1.8)), fake('fresh.png', 2, 1)],
    comfy: Array.from({ length: 300 }, (_, i) => ({ path: `/home/you/ComfyUI/output/kotoba_app/kotoba_${i}.png`, bytes: 1.6e6, modified: NOW - 3_600_000 })),
    comfyDir: '/home/you/ComfyUI/output',
  }),
  delete_media: (args) => ({ files: (args.paths as string[]).length, bytes: (args.paths as string[]).length * 1.7e6 }),
  // The startup check: everything it asks about is missing.
  missing_files: (args) => args.paths,
  engine_status: () => [],
  find_models: () => [],
  model_catalog: () => ({ models: [], presets: [], artBytes: 0 }),
  setup_info: () => ({ complete: false, modelsDir: '/models', comfyuiInstalled: false }),
};
const w = window as unknown as { __TAURI_INTERNALS__?: unknown };
w.__TAURI_INTERNALS__ ??= {
  invoke: (cmd: string, args: Record<string, unknown>) => ((window as unknown as { __invoked?: string[] }).__invoked?.push(cmd),
    cmd.startsWith('plugin:sql|') ? sqlCommand(cmd, args ?? {}) : Promise.resolve(ANSWERS[cmd] ? ANSWERS[cmd](args ?? {}) : null)),
  transformCallback: () => 0,
  convertFileSrc: (p: string) => p,
  metadata: { currentWindow: { label: 'main' }, currentWebview: { windowLabel: 'main', label: 'main' } },
};
export {};
