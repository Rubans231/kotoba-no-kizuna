// Outside Tauri there is no backend: the sounds and the like just do nothing.
// Imported first, since some modules reach for it as they load.
const w = window as unknown as { __TAURI_INTERNALS__?: unknown };
w.__TAURI_INTERNALS__ ??= { invoke: (cmd: string) => Promise.resolve(cmd.endsWith('execute') ? [0, 0] : cmd.endsWith('select') ? [] : null), transformCallback: () => 0, convertFileSrc: (p: string) => p };
export {};
