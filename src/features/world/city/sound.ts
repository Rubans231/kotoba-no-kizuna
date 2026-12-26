import { invoke } from '@tauri-apps/api/core';
import * as THREE from 'three';
import { useBoundStore } from '../../../store/useBoundStore';
import { canVoice } from '../../../lib/barScript';
import { spokenLines } from '../../../lib/voice/player';
import type { SpokenLine } from '../../../core/types/voice';

/**
 * The city heard: people's voices where they stand, moving with them as they
 * walk past (the page plays them, placed in 3D, from the voice model's WAV:
 * the `speech_audio` command), their footsteps, and the street behind it all.
 * The listener is the camera. Voices are made one or two at a time, nearest
 * first; a line that is ready too late, or too far, isn't played.
 */

/** Heard up to here, m. */
const HEARD = 30;
/** Made at most this many at once. */
const MAKING = 2;
/** A line not ready after this long isn't said any more, s. */
const STALE = 7;
const KEPT = 80;

type Where = () => { x: number; y: number; z: number } | null;

interface Wanted {
  key: string;
  lines: SpokenLine[];
  where: Where;
  asked: number;
  /** The player's own conversation: played however far. */
  near: boolean;
  done?: (played: boolean) => void;
}

export class CitySound {
  private readonly context: AudioContext | null;
  private readonly master: GainNode | null;
  private readonly made = new Map<string, Promise<AudioBuffer[] | null>>();
  private readonly queue: Wanted[] = [];
  private making = 0;
  private readonly playing: { panner: PannerNode; where: Where; sources: AudioBufferSourceNode[] }[] = [];
  private step: AudioBuffer | null = null;
  private readonly forward = new THREE.Vector3();
  private closed = false;

  constructor() {
    const Context = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    this.context = Context ? new Context() : null;
    this.master = this.context ? this.context.createGain() : null;
    if (this.context && this.master) {
      this.master.connect(this.context.destination);
      this.step = this.makeStep(this.context);
    }
    this.setVolume(useBoundStore.getState().settings.voice.volume ?? 1);
  }

  /** Browsers start sound only after a key or a click: call on one. */
  wake(): void {
    if (this.context?.state === 'suspended') void this.context.resume();
  }

  setVolume(volume: number): void {
    if (this.master) this.master.gain.value = Math.max(0, Math.min(1, volume));
  }

  /** Can voices be made at all now? */
  get voiced(): boolean {
    return !!this.context && canVoice() && useBoundStore.getState().settings.world.voices !== false;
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
    this.queue.push({ key: `${voice.speaker}|${voice.style}|${text}`, lines, where, asked: this.now(), near: options.near ?? false, done: options.done });
    this.pump();
  }

  private now(): number {
    return performance.now() / 1000;
  }

  private listenerPosition(): THREE.Vector3 {
    const l = this.context?.listener;
    if (!l) return new THREE.Vector3();
    return l.positionX ? new THREE.Vector3(l.positionX.value, l.positionY.value, l.positionZ.value) : new THREE.Vector3();
  }

  /** Makes the next voices, nearest first; drops what is stale or out of earshot. */
  private pump() {
    const ear = this.listenerPosition();
    const distance = (w: Wanted) => {
      const at = w.where();
      return at ? ear.distanceTo(new THREE.Vector3(at.x, at.y, at.z)) : Infinity;
    };
    for (let k = this.queue.length - 1; k >= 0; k--) {
      const w = this.queue[k];
      if (!w.near && (this.now() - w.asked > STALE || distance(w) > HEARD)) {
        this.queue.splice(k, 1);
        w.done?.(false);
      }
    }
    while (this.making < MAKING && this.queue.length) {
      this.queue.sort((a, b) => Number(b.near) - Number(a.near) || distance(a) - distance(b));
      const w = this.queue.shift()!;
      this.making++;
      void this.make(w.key, w.lines)
        .then((buffers) => {
          const late = !w.near && (this.now() - w.asked > STALE + 4 || distance(w) > HEARD);
          if (buffers && !late && !this.closed) this.play(buffers, w.where, w.done);
          else w.done?.(false);
        })
        .finally(() => {
          this.making--;
          if (!this.closed) this.pump();
        });
    }
  }

  private make(key: string, lines: SpokenLine[]): Promise<AudioBuffer[] | null> {
    let made = this.made.get(key);
    if (!made) {
      const context = this.context!;
      made = Promise.all(
        lines.map(async (line) => {
          const wav = await invoke<ArrayBuffer>('speech_audio', { line });
          return context.decodeAudioData(wav instanceof ArrayBuffer ? wav : new Uint8Array(wav as unknown as number[]).buffer);
        }),
      ).catch(() => null);
      this.made.set(key, made);
      if (this.made.size > KEPT) this.made.delete(this.made.keys().next().value!);
    }
    return made;
  }

  private panner(): PannerNode {
    const context = this.context!;
    const panner = context.createPanner();
    panner.panningModel = 'HRTF';
    panner.distanceModel = 'inverse';
    panner.refDistance = 2;
    panner.rolloffFactor = 1.3;
    panner.maxDistance = HEARD;
    panner.connect(this.master!);
    return panner;
  }

  private play(buffers: AudioBuffer[], where: Where, done?: (played: boolean) => void) {
    const context = this.context!;
    const panner = this.panner();
    const voice = { panner, where, sources: [] as AudioBufferSourceNode[] };
    let at = context.currentTime + 0.05;
    for (const buffer of buffers) {
      const source = context.createBufferSource();
      source.buffer = buffer;
      source.connect(panner);
      source.start(at);
      at += buffer.duration;
      voice.sources.push(source);
    }
    this.place(panner, where());
    this.playing.push(voice);
    voice.sources[voice.sources.length - 1].onended = () => {
      panner.disconnect();
      this.playing.splice(this.playing.indexOf(voice), 1);
      done?.(true);
    };
  }

  private place(panner: PannerNode, at: { x: number; y: number; z: number } | null) {
    if (!at) return;
    const t = this.context!.currentTime;
    panner.positionX.setTargetAtTime(at.x, t, 0.05);
    panner.positionY.setTargetAtTime(at.y, t, 0.05);
    panner.positionZ.setTargetAtTime(at.z, t, 0.05);
  }

  /** A footstep at (x, y, z), 0 to 1 loud. */
  footstep(x: number, y: number, z: number, loud: number): void {
    const context = this.context;
    if (!context || !this.step || context.state !== 'running') return;
    const source = context.createBufferSource();
    source.buffer = this.step;
    source.playbackRate.value = 0.8 + Math.random() * 0.5;
    const gain = context.createGain();
    gain.gain.value = loud * 0.35;
    const panner = this.panner();
    panner.refDistance = 1;
    panner.rolloffFactor = 1.8;
    panner.positionX.value = x;
    panner.positionY.value = y;
    panner.positionZ.value = z;
    source.connect(gain).connect(panner);
    source.onended = () => panner.disconnect();
    source.start();
  }

  /** A sound of the street, made here and placed: a horn, a clang, a thud, a coin, a knock, a can. */
  effect(kind: 'honk' | 'thud' | 'clang' | 'coin' | 'knock' | 'can', x: number, z: number): void {
    const context = this.context;
    if (!context || context.state !== 'running') return;
    const panner = this.panner();
    panner.refDistance = 3;
    panner.positionX.value = x;
    panner.positionY.value = 1;
    panner.positionZ.value = z;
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

  /** Every frame: the ears where the camera is, the voices where their people are. */
  update(camera: THREE.Camera): void {
    const context = this.context;
    if (!context) return;
    const l = context.listener;
    const t = context.currentTime;
    camera.getWorldDirection(this.forward);
    if (l.positionX) {
      l.positionX.setTargetAtTime(camera.position.x, t, 0.03);
      l.positionY.setTargetAtTime(camera.position.y, t, 0.03);
      l.positionZ.setTargetAtTime(camera.position.z, t, 0.03);
      l.forwardX.value = this.forward.x;
      l.forwardY.value = this.forward.y;
      l.forwardZ.value = this.forward.z;
      l.upX.value = 0;
      l.upY.value = 1;
      l.upZ.value = 0;
    } else {
      l.setPosition(camera.position.x, camera.position.y, camera.position.z);
      l.setOrientation(this.forward.x, this.forward.y, this.forward.z, 0, 1, 0);
    }
    for (const voice of this.playing) this.place(voice.panner, voice.where());
  }

  /** Stops what someone is saying (they were interrupted). */
  hush(): void {
    for (const voice of this.playing) for (const source of voice.sources) source.stop();
    for (const w of this.queue.splice(0)) w.done?.(false);
  }

  dispose(): void {
    this.closed = true;
    this.hush();
    void this.context?.close();
  }

  /** A footstep: a short scuff of filtered noise. */
  private makeStep(context: AudioContext): AudioBuffer {
    const length = Math.floor(context.sampleRate * 0.07);
    const buffer = context.createBuffer(1, length, context.sampleRate);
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
