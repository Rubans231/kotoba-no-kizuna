import { describe, expect, it } from 'vitest';
import { GRACE_MS, fileName, planTrim, totalBytes } from './storage';

const NOW = 1_800_000_000_000;
const old = NOW - GRACE_MS - 1;
const file = (path: string, bytes = 10, modified = old) => ({ path, bytes, modified });

describe('storage trim', () => {
  const scan = {
    images: [
      file('/d/generated_images/aaa.png'),
      file('/d/generated_images/bbb.png', 20),
      file('/d/generated_images/ccc_cutout.png', 30),
      file('/d/generated_images/ccc.png', 40),
      file('/d/generated_images/new.png', 50, NOW - 1000),
      file('C:\\d\\generated_images\\win.png', 5),
    ],
    comfy: [file('/c/output/kotoba_app/kotoba_x.png'), file('/c/output/kotoba_app/kotoba_y.png', 10, NOW)],
    comfyDir: '/c/output',
  };
  // Paths are in the database as JSON: backslashes doubled, so names are what is searched for.
  const text = JSON.stringify([{ sprite_image_path: '/d/generated_images/aaa.png' }, { value: '{"path":"C:\\\\d\\\\generated_images\\\\win.png"}' }, { path: '/d/generated_images/ccc_cutout.png' }]);
  const plan = planTrim(scan, text, new Set(['/d/generated_images/bbb.png']), NOW);

  it('keeps what the database uses, on any system', () => {
    expect(plan.used.map((f) => fileName(f.path))).toEqual(expect.arrayContaining(['aaa.png', 'win.png', 'ccc_cutout.png']));
  });

  it('tells a cutout from the render it was cut from', () => {
    expect(plan.unused.map((f) => fileName(f.path))).toContain('ccc.png');
  });

  it('puts what only the Archive knows in the Archive', () => {
    expect(plan.archive.map((f) => fileName(f.path))).toEqual(['bbb.png']);
  });

  it('never touches a file that may still be on its way in', () => {
    expect(plan.used.map((f) => fileName(f.path))).toContain('new.png');
    expect(plan.comfy.map((f) => fileName(f.path))).toEqual(['kotoba_x.png']);
  });

  it('adds up sizes', () => {
    expect(totalBytes(plan.unused)).toBe(40);
  });
});
