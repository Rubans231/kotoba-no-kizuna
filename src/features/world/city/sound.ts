import { invoke, isTauri } from '@tauri-apps/api/core';
import * as THREE from 'three';
import { useBoundStore } from '../../../store/useBoundStore';
import { canVoice } from '../../../lib/barScript';
import { spokenLines } from '../../../lib/voice/player';
import type { SpokenLine } from '../../../core/types/voice';
import type { EngineStatus } from '../../../core/types/engine';

/**
 * The city heard: people's voices where they stand, moving with them as they
 * walk past, their footsteps, and the noises of the street. The listener is
 * the camera. Voices are made one or two at a time, nearest first; a line that
 * is ready too late, or too far, isn't played.
 *
 * In the app it all plays through the backend (src-tauri/src/city_sound.rs),
 * like every other sound: the webview's Web Audio needs GStreamer plugins that
 * the AppImage doesn't carry, and stayed silent. Web Audio is only the
 * fallback in a browser (the dev lab).
 */

/** Heard up to here, m. */
export const HEARD = 30;
/** Made at most this many at once. */
const MAKING = 2;
/** A line not ready after this long isn't said any more, s. */
export const STALE = 7;
const KEPT = 80;
/** Where the ears and the voices are is passed on at most this often, s. */
export const UPDATE_EVERY = 1 / 15;
/** After the backend couldn't play a sound, it isn't asked again for this long, s. */
const RETRY_AFTER = 5;

type At = { x: number; y: number; z: number };
type Where = () => At | null;
type Effect = 'honk' | 'thud' | 'clang' | 'coin' | 'knock' | 'can';

interface Wanted {
  id: number;
  key: string;
  lines: SpokenLine[];
  where: Where;
  asked: number;
  /** The player's own conversation: played however far. */
  near: boolean;
  done?: (played: boolean) => void;
}

/** Whether a line made by now is still worth saying: not too late, not out of earshot. */
export function stillWanted(near: boolean, waited: number, distance: number, grace = 0): boolean {
  return near || (waited <= STALE + grace && distance <= HEARD);
}

/** The Voices button's tooltip: what it does, and what it needs if that is missing. */
export function voicesTitle(on: boolean, voice: EngineStatus | undefined): string {
  if (!on) return 'People’s words only. Click to hear them speak.';
  if (!voice || (voice.problem && voice.state !== 'external')) {
    return 'Voices need the voice model: Settings > Models > Voices. Until then, their words show over them. Click for words only.';
  }
  return 'People speak aloud. Click for their words only.';
}

export function useVoicesTitle(on: boolean): string {
  const voice = useBoundStore((s) => s.engines.voice);
  return voicesTitle(on, voice);
}

/** Where the sound comes out. `Made`: a line ready to play. */
interface Output<Made> {
  make(lines: SpokenLine[]): Promise<Made>;
  play(id: number, made: Made, where: Where, done?: (played: boolean) => void): void;
  footstep(x: number, y: number, z: number, loud: number): void;
  effect(kind: Effect, x: number, z: number): void;
  /** Every frame: the ears, and the voices that are being made or played. */
  listen(ear: THREE.Vector3, forward: THREE.Vector3, voices: Map<number, Where>): void;
  setVolume(volume: number): void;
  wake(): void;
  hush(): void;
  dispose(): void;
}

const point = (at: At): [number, number, number] => [at.x, at.y, at.z];

/** The app's own audio: the backend places and plays everything (city_sound.rs). */
class Backend implements Output<SpokenLine[]> {
  private sent = -Infinity;
  private failedAt = -Infinity;
  private readonly now: () => number;

  constructor(now: () => number) {
    this.now = now;
  }

  private quiet(): boolean {
    return this.now() - this.failedAt < RETRY_AFTER;
  }

  private fire(command: string, args: Record<string, unknown>) {
    if (this.quiet()) return;
    invoke(command, args).catch(() => (this.failedAt = this.now()));
  }

  async make(lines: SpokenLine[]): Promise<SpokenLine[]> {
    // Made and kept by the backend (ai::voice), so that city_say finds them ready.
    await Promise.all(lines.map((line) => invoke('prepare_speech', { line })));
    return lines;
  }

  play(id: number, lines: SpokenLine[], where: Where, done?: (played: boolean) => void) {
    const at = where();
    if (!at) return done?.(false);
    invoke<boolean>('city_say', { id, lines, at: point(at) }).then(
      (played) => done?.(played),
      () => done?.(false),
    );
  }

  footstep(x: number, y: number, z: number, loud: number) {
    this.fire('city_footstep', { at: [x, y, z], loud });
  }

  effect(kind: Effect, x: number, z: number) {
    this.fire('city_effect', { kind, at: [x, 1, z] });
  }

  listen(ear: THREE.Vector3, forward: THREE.Vector3, voices: Map<number, Where>) {
    const now = this.now();
    // (A millisecond short: at 60 frames a second, every fourth frame.)
    if (now - this.sent < UPDATE_EVERY - 0.001) return;
    this.sent = now;
    const placed: [number, [number, number, number]][] = [];
    for (const [id, where] of voices) {
      const at = where();
      if (at) placed.push([id, point(at)]);
    }
    invoke('city_sound_update', { ear: [ear.x, ear.y, ear.z], forward: [forward.x, forward.y, forward.z], voices: placed }).catch(() => {});
  }

  setVolume(volume: number) {
    invoke('city_sound_volume', { volume: Math.max(0, Math.min(1, volume)) }).catch(() => {});
  }

  wake() {}

  hush() {
    invoke('city_sound_hush').catch(() => {});
  }

  dispose() {
    invoke('city_sound_stop').catch(() => {});
  }
}

/** Web Audio, in a browser: placed with HRTF panners, the effects made here. */
class WebAudio implements Output<AudioBuffer[]> {
  private readonly master: GainNode;
  private readonly playing: { panner: PannerNode; where: Where; sources: AudioBufferSourceNode[] }[] = [];
  private readonly step: AudioBuffer;
  private readonly context: AudioContext;

  constructor(context: AudioContext) {
    this.context = context;
    this.master = context.createGain();
    this.master.connect(context.destination);
    this.step = this.makeStep();
  }

  wake() {
    if (this.context.state === 'suspended') void this.context.resume();
  }

  setVolume(volume: number) {
    this.master.gain.value = Math.max(0, Math.min(1, volume));
  }

  make(lines: SpokenLine[]): Promise<AudioBuffer[]> {
    return Promise.all(
      lines.map(async (line) => {
        const wav = await invoke<ArrayBuffer | number[]>('speech_audio', { line });
        return this.context.decodeAudioData(wav instanceof ArrayBuffer ? wav : new Uint8Array(wav).buffer);
      }),
    );
  }

  private panner(): PannerNode {
    const panner = this.context.createPanner();
    panner.panningModel = 'HRTF';
    panner.distanceModel = 'inverse';
    panner.refDistance = 2;
    panner.rolloffFactor = 1.3;
    panner.maxDistance = HEARD;
    panner.connect(this.master);
    return panner;
  }

  /** Moves a panner, smoothly where the browser can. */
  private place(panner: PannerNode, at: At | null, smooth: boolean) {
    if (!at) return;
    if (!panner.positionX) return panner.setPosition(at.x, at.y, at.z);
    const t = this.context.currentTime;
    for (const [param, value] of [[panner.positionX, at.x], [panner.positionY, at.y], [panner.positionZ, at.z]] as const) {
      if (smooth) param.setTargetAtTime(value, t, 0.05);
      else param.value = value;
    }
  }

  play(_id: number, buffers: AudioBuffer[], where: Where, done?: (played: boolean) => void) {
    const panner = this.panner();
    const voice = { panner, where, sources: [] as AudioBufferSourceNode[] };
    let at = this.context.currentTime + 0.05;
    for (const buffer of buffers) {
      const source = this.context.createBufferSource();
      source.buffer = buffer;
      source.connect(panner);
      source.start(at);
      at += buffer.duration;
      voice.sources.push(source);
    }
    this.place(panner, where(), false);
    this.playing.push(voice);
    voice.sources[voice.sources.length - 1].onended = () => {
      panner.disconnect();
      this.playing.splice(this.playing.indexOf(voice), 1);
      done?.(true);
    };
  }

  footstep(x: number, y: number, z: number, loud: number) {
    const context = this.context;
    if (context.state !== 'running') return;
    const source = context.createBufferSource();
    source.buffer = this.step;
    source.playbackRate.value = 0.8 + Math.random() * 0.5;
    const gain = context.createGain();
    gain.gain.value = loud * 0.35;
    const panner = this.panner();
    panner.refDistance = 1;
    panner.rolloffFactor = 1.8;
    this.place(panner, { x, y, z }, false);
    source.connect(gain).connect(panner);
    source.onended = () => panner.disconnect();
    source.start();
  }

  effect(kind: Effect, x: number, z: number) {
    const context = this.context;
    if (context.state !== 'running') return;
    const panner = this.panner();
    panner.refDistance = 3;
    this.place(panner, { x, y: 1, z }, false);
    const t = context.currentTime;
    const gain = context.createGain();
    gain.connect(panner);
    const tone = (type: OscillatorType, freq: number, from: number, length: number, level: number, slide = 1) => {
      const o = context.createOscillator();
      const g = context.createGain();
      o.type = type;
      o.frequency.setValueAtTime(freq, t + from);
      o.frequency.exponentialRampToValueAtTime(freq * slide, t + from + length);
      g.gain.setValueAtTime(0, t + from);
      g.gain.linearRampToValueAtTime(level, t + from + 0.01);
      g.gain.exponentialRampToValueAtTime(0.001, t + from + length);
      o.connect(g).connect(gain);
      o.start(t + from);
      o.stop(t + from + length + 0.05);
    };
    // The same noises as city_sound.rs makes.
    switch (kind) {
      // Two short blasts of a car horn.
      case 'honk':
        for (const at of [0, 0.32]) {
          tone('sawtooth', 415, at, 0.22, 0.18);
          tone('sawtooth', 523, at, 0.22, 0.12);
        }
        break;
      case 'clang':
        tone('triangle', 620, 0, 0.9, 0.25, 0.97);
        tone('sine', 1480, 0, 0.5, 0.12, 0.99);
        break;
      case 'thud':
        tone('sine', 110, 0, 0.18, 0.5, 0.5);
        break;
      case 'coin':
        tone('sine', 2100, 0, 0.25, 0.15);
        tone('sine', 2800, 0.08, 0.3, 0.12);
        break;
      case 'knock':
        for (const at of [0, 0.18, 0.36]) tone('square', 180, at, 0.06, 0.2, 0.6);
        break;
      case 'can':
        tone('triangle', 1300, 0, 0.15, 0.18, 0.8);
        tone('triangle', 900, 0.09, 0.12, 0.12, 0.8);
        break;
    }
    window.setTimeout(() => panner.disconnect(), 2000);
  }

  listen(ear: THREE.Vector3, forward: THREE.Vector3) {
    const l = this.context.listener;
    const t = this.context.currentTime;
    if (l.positionX) {
      l.positionX.setTargetAtTime(ear.x, t, 0.03);
      l.positionY.setTargetAtTime(ear.y, t, 0.03);
      l.positionZ.setTargetAtTime(ear.z, t, 0.03);
      l.forwardX.value = forward.x;
      l.forwardY.value = forward.y;
      l.forwardZ.value = forward.z;
      l.upX.value = 0;
      l.upY.value = 1;
      l.upZ.value = 0;
    } else {
      l.setPosition(ear.x, ear.y, ear.z);
      l.setOrientation(forward.x, forward.y, forward.z, 0, 1, 0);
    }
    for (const voice of this.playing) this.place(voice.panner, voice.where(), true);
  }

  hush() {
    for (const voice of this.playing) for (const source of voice.sources) source.stop();
  }

  dispose() {
    this.hush();
    void this.context.close();
  }

  /** A footstep: a short scuff of filtered noise. */
  private makeStep(): AudioBuffer {
    const length = Math.floor(this.context.sampleRate * 0.07);
    const buffer = this.context.createBuffer(1, length, this.context.sampleRate);
    const data = buffer.getChannelData(0);
    let low = 0;
    for (let i = 0; i < length; i++) {
      const fade = Math.exp((-i / length) * 7);
      low += (Math.random() * 2 - 1 - low) * 0.25;
      data[i] = low * fade * (i < 40 ? i / 40 : 1);
    }
    return buffer;
  }
}

function webAudio(): WebAudio | null {
  const Context = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  try {
    return Context ? new WebAudio(new Context()) : null;
  } catch {
    return null;
  }
}

export class CitySound {
  private readonly out: Output<unknown> | null;
  private readonly made = new Map<string, Promise<unknown>>();
  private readonly queue: Wanted[] = [];
  /** The voices being made or played, by id: their positions are followed. */
  private readonly voicing = new Map<number, Where>();
  private making = 0;
  private ids = 0;
  private readonly ear = new THREE.Vector3();
  private readonly forward = new THREE.Vector3(0, 0, -1);
  private closed = false;

  constructor() {
    this.out = isTauri() ? new Backend(() => this.now()) : webAudio();
    this.setVolume(useBoundStore.getState().settings.voice.volume ?? 1);
  }

  /** Browsers start sound only after a key or a click: call on one. */
  wake(): void {
    this.out?.wake();
  }

  setVolume(volume: number): void {
    this.out?.setVolume(volume);
  }

  /** Can voices be made at all now? */
  get voiced(): boolean {
    return !!this.out && canVoice() && useBoundStore.getState().settings.world.voices !== false;
  }

  /**
   * Says `text` in someone's voice, where `where` says they are (followed as
   * they move; null once they are gone). `near`: it is said to the player,
   * played wherever they are. `done`: when it has played, or won't.
   */
  say(text: string, voice: { speaker: string; style: string }, language: string, where: Where, options: { near?: boolean; delivery?: string; done?: (played: boolean) => void } = {}): void {
    if (!this.voiced || !text.trim()) {
      options.done?.(false);
      return;
    }
    const lines = spokenLines(text, voice, language, options.delivery ?? '');
    if (!lines.length) return options.done?.(false);
    this.queue.push({ id: ++this.ids, key: `${voice.speaker}|${voice.style}|${text}`, lines, where, asked: this.now(), near: options.near ?? false, done: options.done });
    this.pump();
  }

  private now(): number {
    return performance.now() / 1000;
  }

  private distance(where: Where): number {
    const at = where();
    return at ? this.ear.distanceTo(new THREE.Vector3(at.x, at.y, at.z)) : Infinity;
  }

  /** Makes the next voices, nearest first; drops what is stale or out of earshot. */
  private pump() {
    for (let k = this.queue.length - 1; k >= 0; k--) {
      const w = this.queue[k];
      if (!stillWanted(w.near, this.now() - w.asked, this.distance(w.where))) {
        this.queue.splice(k, 1);
        w.done?.(false);
      }
    }
    while (this.out && this.making < MAKING && this.queue.length) {
      const out = this.out;
      this.queue.sort((a, b) => Number(b.near) - Number(a.near) || this.distance(a.where) - this.distance(b.where));
      const w = this.queue.shift()!;
      this.making++;
      this.voicing.set(w.id, w.where);
      const finished = (played: boolean) => {
        this.voicing.delete(w.id);
        w.done?.(played);
      };
      void this.make(w.key, w.lines)
        .then((made) => {
          if (made && !this.closed && stillWanted(w.near, this.now() - w.asked, this.distance(w.where), 4)) out.play(w.id, made, w.where, finished);
          else finished(false);
        })
        .finally(() => {
          this.making--;
          if (!this.closed) this.pump();
        });
    }
  }

  private make(key: string, lines: SpokenLine[]): Promise<unknown> {
    let made = this.made.get(key);
    if (!made) {
      made = this.out!.make(lines).catch(() => null);
      this.made.set(key, made);
      if (this.made.size > KEPT) this.made.delete(this.made.keys().next().value!);
    }
    return made;
  }

  /** A footstep at (x, y, z), 0 to 1 loud. */
  footstep(x: number, y: number, z: number, loud: number): void {
    if (!this.closed) this.out?.footstep(x, y, z, loud);
  }

  /** A sound of the street, placed: a horn, a clang, a thud, a coin, a knock, a can. */
  effect(kind: Effect, x: number, z: number): void {
    if (!this.closed) this.out?.effect(kind, x, z);
  }

  /** Every frame: the ears where the camera is, the voices where their people are. */
  update(camera: THREE.Camera): void {
    if (this.closed) return;
    camera.getWorldDirection(this.forward);
    this.ear.copy(camera.position);
    this.out?.listen(this.ear, this.forward, this.voicing);
  }

  /** Stops what someone is saying (they were interrupted). */
  hush(): void {
    this.out?.hush();
    for (const w of this.queue.splice(0)) w.done?.(false);
  }

  dispose(): void {
    this.hush();
    this.closed = true;
    this.out?.dispose();
  }
}
