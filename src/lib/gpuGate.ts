/**
 * LoRA training takes over the GPU for a long stretch - generating images in
 * ComfyUI at the same time risks running out of VRAM for both. Training runs
 * inside runTrainingExclusive; art jobs call waitForTrainingIdle before each
 * generation so they pause for the duration and then carry on.
 *
 * Image generation alone doesn't need this: ComfyUI queues its own jobs, so
 * the pipeline's image stages and art jobs can safely overlap.
 */
let activeTraining: Promise<void> | null = null;

export async function runTrainingExclusive<T>(job: () => Promise<T>): Promise<T> {
  let release!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  activeTraining = gate;
  try {
    return await job();
  } finally {
    if (activeTraining === gate) activeTraining = null;
    release();
  }
}

export function isTrainingActive(): boolean {
  return activeTraining !== null;
}

export async function waitForTrainingIdle(): Promise<void> {
  while (activeTraining) await activeTraining;
}
