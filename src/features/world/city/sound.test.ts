import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';

const invoke = vi.fn<(command: string, args?: Record<string, unknown>) => Promise<unknown>>();
vi.mock('@tauri-apps/api/core', () => ({ invoke: (command: string, args?: Record<string, unknown>) => invoke(command, args), isTauri: () => true }));
const state = { settings: { voice: { volume: 0.6 }, world: { voices: true } }, engines: {} };
vi.mock('../../../store/useBoundStore', () => ({ useBoundStore: Object.assign(() => undefined, { getState: () => state }) }));
let voiceable = true;
vi.mock('../../../lib/barScript', () => ({ canVoice: () => voiceable }));
vi.mock('../../../lib/voice/player', () => ({
  spokenLines: (text: string, voice: { speaker: string }, language: string) => [{ text, speaker: voice.speaker, language, delivery: '', seed: 1 }],
}));

let clock = 0;
vi.stubGlobal('performance', { now: () => clock * 1000 });
const { CitySound, stillWanted, voicesTitle, UPDATE_EVERY, HEARD, STALE } = await import('./sound');

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));
const calls = (command: string) => invoke.mock.calls.filter(([c]) => c === command).map(([, args]) => args!);
const VOICE = { speaker: 'ono_anna', style: '' };

function camera(x = 0, z = 0) {
  const c = new THREE.PerspectiveCamera();
  c.position.set(x, 5, z);
  c.updateMatrixWorld();
  return c;
}

beforeEach(() => {
  invoke.mockReset();
  invoke.mockImplementation(async (command) => (command === 'city_say' ? true : null));
  clock = 100;
  voiceable = true;
});

describe('the city heard through the app’s own audio', () => {
  it('has a voice made, then says it in the backend where its speaker is', async () => {
    const sound = new CitySound();
    expect(calls('city_sound_volume')).toEqual([{ volume: 0.6 }]);
    const done = vi.fn();
    sound.say('こんにちは', VOICE, 'ja', () => ({ x: 3, y: 1.6, z: 4 }), { done });
    await settle();
    expect(calls('prepare_speech')).toHaveLength(1);
    expect(calls('city_say')).toEqual([{ id: 1, lines: [expect.objectContaining({ text: 'こんにちは' })], at: [3, 1.6, 4] }]);
    await settle();
    expect(done).toHaveBeenCalledWith(true);
  });

  it('drops a voice too far to hear, or made too late, unless it is said to the player', async () => {
    const sound = new CitySound();
    sound.update(camera());
    const far = vi.fn();
    sound.say('遠い', VOICE, 'ja', () => ({ x: HEARD + 10, y: 1.6, z: 0 }), { done: far });
    expect(far).toHaveBeenCalledWith(false);
    const near = vi.fn();
    sound.say('遠いけど', VOICE, 'ja', () => ({ x: HEARD + 10, y: 1.6, z: 0 }), { near: true, done: near });
    await settle();
    await settle();
    expect(near).toHaveBeenCalledWith(true);
    // Made too late: the voice server took longer than it is worth waiting.
    let ready: () => void = () => {};
    invoke.mockImplementation((command) => (command === 'prepare_speech' ? new Promise((resolve) => (ready = () => resolve(null))) : Promise.resolve(true)));
    const late = vi.fn();
    sound.say('遅い', VOICE, 'ja', () => ({ x: 1, y: 1.6, z: 0 }), { done: late });
    clock += STALE + 5;
    ready();
    await settle();
    await settle();
    expect(late).toHaveBeenCalledWith(false);
    expect(calls('city_say').map((a) => a.id)).toEqual([2]);
  });

  it('says nothing without the voice model, or with voices turned off', () => {
    const sound = new CitySound();
    voiceable = false;
    const done = vi.fn();
    sound.say('はい', VOICE, 'ja', () => ({ x: 0, y: 0, z: 0 }), { done });
    expect(done).toHaveBeenCalledWith(false);
    expect(sound.voiced).toBe(false);
    voiceable = true;
    state.settings.world.voices = false;
    expect(sound.voiced).toBe(false);
    state.settings.world.voices = true;
    expect(sound.voiced).toBe(true);
  });

  it('passes the ears and the moving voices on at most 15 times a second', async () => {
    const sound = new CitySound();
    let x = 2;
    invoke.mockImplementation((command) => (command === 'city_say' ? new Promise(() => {}) : Promise.resolve(null)));
    sound.say('歩きながら', VOICE, 'ja', () => ({ x, y: 1.6, z: 0 }));
    await settle();
    // One second at 60 frames a second.
    for (let frame = 0; frame < 60; frame++) {
      clock += 1 / 60;
      x += 0.05;
      sound.update(camera(frame * 0.1));
    }
    const updates = calls('city_sound_update');
    expect(updates.length).toBeGreaterThanOrEqual(13);
    expect(updates.length).toBeLessThanOrEqual(Math.ceil(1 / UPDATE_EVERY) + 1);
    const last = updates[updates.length - 1] as { ear: number[]; forward: number[]; voices: [number, number[]][] };
    expect(last.ear[1]).toBe(5);
    expect(last.forward[2]).toBeCloseTo(-1);
    expect(last.voices[0][0]).toBe(1);
    expect(last.voices[0][1][0]).toBeGreaterThan(2);
  });

  it('plays footsteps and noises there, hushes, and stops all on leaving', async () => {
    const sound = new CitySound();
    sound.footstep(1, 0, 2, 0.5);
    sound.effect('honk', 4, 5);
    expect(calls('city_footstep')).toEqual([{ at: [1, 0, 2], loud: 0.5 }]);
    expect(calls('city_effect')).toEqual([{ kind: 'honk', at: [4, 1, 5] }]);
    sound.hush();
    expect(calls('city_sound_hush')).toHaveLength(1);
    sound.dispose();
    expect(calls('city_sound_stop')).toHaveLength(1);
    sound.footstep(1, 0, 2, 0.5);
    expect(calls('city_footstep')).toHaveLength(1);
  });

  it('stops asking for a while once the backend couldn’t play', async () => {
    const sound = new CitySound();
    invoke.mockImplementation(async () => {
      throw new Error("Couldn't open the sound device");
    });
    sound.footstep(0, 0, 0, 1);
    await settle();
    sound.footstep(0, 0, 0, 1);
    expect(calls('city_footstep')).toHaveLength(1);
    clock += 6;
    sound.footstep(0, 0, 0, 1);
    expect(calls('city_footstep')).toHaveLength(2);
  });
});

describe('which voices are still worth saying', () => {
  it('near enough and soon enough, or said to the player', () => {
    expect(stillWanted(false, 1, 10)).toBe(true);
    expect(stillWanted(false, 1, HEARD + 1)).toBe(false);
    expect(stillWanted(false, STALE + 1, 10)).toBe(false);
    expect(stillWanted(false, STALE + 1, 10, 4)).toBe(true);
    expect(stillWanted(true, 100, 1000)).toBe(true);
  });
});

describe('the Voices button', () => {
  it('says when the voice model is missing, and where to get it', () => {
    const missing = { engine: 'voice', state: 'stopped', busy: false, problem: 'No voice model found.', placement: 'card', gpuLayers: null, layers: null, memoryMb: null } as const;
    expect(voicesTitle(true, missing)).toContain('Settings > Models > Voices');
    expect(voicesTitle(true, undefined)).toContain('voice model');
    expect(voicesTitle(true, { ...missing, state: 'external' })).toBe('People speak aloud. Click for their words only.');
    expect(voicesTitle(true, { ...missing, problem: null })).toBe('People speak aloud. Click for their words only.');
    expect(voicesTitle(false, missing)).toContain('words only');
  });
});
