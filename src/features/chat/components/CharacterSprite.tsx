import { useEffect, useRef, useState } from 'react';
import type { CSSProperties } from 'react';
import { useBoundStore } from '../../../store/useBoundStore';
import type { Expression } from '../../../core/types/expression';
import { artSrc } from '../../../lib/artUrl';
import { frameFor, framesOf } from '../../../lib/generation/expressionFrames';
import type { Pose } from '../../../lib/generation/expressionFrames';
import { BODY_POSE, FLAP, LipTracker, amplitude, mouthFallbacks, nextGlanceMs } from '../../../lib/characterMotion';
import type { MouthShape } from '../../../lib/characterMotion';
import { voiceLevel } from '../../../lib/voice/levels';
import './characterMotion.css';

/** How fast the mouth moves when a reply lands without a voice. */
const FLAP_MS = 120;
/** How long the pose of a new expression takes to settle in. */
const SETTLE_MS = 600;

interface CharacterSpriteProps {
  characterId: string;
  /** Her one picture, shown until there are frames. */
  fallback: string | null;
  expression: Expression;
  /** Her voice is playing: the mouth follows it. */
  speaking: boolean;
  /** A reply just landed: the mouth moves for a moment, as if she says it. */
  justReplied: boolean;
  /** A drawn pose; the default one if she has no other (src/lib/generation/expressionFrames.ts). */
  pose?: Pose;
  /** Where it is and how big, in CSS. The movement is the sprite's own. */
  className: string;
  alt: string;
}

/** Steps through FLAP while on. */
function useFlap(on: boolean): MouthShape {
  const [step, setStep] = useState(-1);
  useEffect(() => {
    if (!on) {
      setStep(-1);
      return;
    }
    setStep(0);
    const timer = window.setInterval(() => setStep((n) => (n + 1) % FLAP.length), FLAP_MS);
    return () => window.clearInterval(timer);
  }, [on]);
  return step < 0 ? 'closed' : FLAP[step];
}

/** The mouth that follows the voice: smoothed, and a little late (Settings > Appearance > Lip-sync delay). */
function useVoiceMouth(on: boolean): MouthShape {
  const [shape, setShape] = useState<MouthShape>('closed');
  useEffect(() => {
    if (!on) {
      setShape('closed');
      return;
    }
    const tracker = new LipTracker();
    const unsubscribe = voiceLevel.subscribe((level) => tracker.push(performance.now(), level));
    let frame = 0;
    let last: MouthShape = 'closed';
    const tick = () => {
      // A re-render only when the mouth changes, not on every frame.
      const next = tracker.at(performance.now(), useBoundStore.getState().settings.ui.lipSyncDelayMs);
      if (next !== last) setShape((last = next));
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => {
      unsubscribe();
      cancelAnimationFrame(frame);
    };
  }, [on]);
  return shape;
}

/**
 * How her head moves with her voice: the loudness, smoothed (quick to rise on
 * a stressed syllable, slow to fall), written straight to the element's
 * `translate` (a compositor property), so it moves every frame without
 * re-rendering or restyling anything else. Only while she speaks.
 */
function useTalkMotion(element: React.RefObject<HTMLImageElement | null>, on: boolean, amp: number): void {
  useEffect(() => {
    const node = element.current;
    if (!node) return;
    if (!on) {
      node.style.translate = '';
      return;
    }
    let target = 0;
    let value = 0;
    let last = performance.now();
    // Speech is about 0.05 to 0.2; this is 0 to 1.
    const unsubscribe = voiceLevel.subscribe((level) => (target = Math.min(1, Math.max(0, (level - 0.02) / 0.14))));
    let frame = 0;
    const tick = (now: number) => {
      const dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      const rate = target > value ? 14 : 4;
      value += (target - value) * (1 - Math.exp(-rate * dt));
      node.style.translate = `0 ${(-value * 3 * amp).toFixed(2)}px`;
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => {
      unsubscribe();
      cancelAnimationFrame(frame);
      node.style.translate = '';
    };
  }, [element, on, amp]);
}

/** True for a moment each time `value` changes, and not at the start. */
function useJustChanged(value: unknown, ms: number): boolean {
  const [now, setNow] = useState(false);
  const [seen, setSeen] = useState(value);
  if (seen !== value) {
    setSeen(value);
    setNow(true);
  }
  useEffect(() => {
    if (!now) return;
    const timer = window.setTimeout(() => setNow(false), ms);
    return () => window.clearTimeout(timer);
  }, [now, ms]);
  return now;
}

/** Every so often, a small turn of the head while she has nothing else to do. */
function useGlance(on: boolean): boolean {
  const [glance, setGlance] = useState(false);
  useEffect(() => {
    if (!on) return;
    let timer: number;
    const schedule = () => {
      timer = window.setTimeout(() => {
        setGlance(true);
        timer = window.setTimeout(() => {
          setGlance(false);
          schedule();
        }, 1100);
      }, nextGlanceMs());
    };
    schedule();
    return () => window.clearTimeout(timer);
  }, [on]);
  return glance;
}

/**
 * A character who moves: the face of the moment, a body pose for it, lips that
 * follow her voice in three shapes, a glance now and then. Which of it is on is
 * Settings > Appearance > Character motion.
 */
export function CharacterSprite({ characterId, fallback, expression, speaking, justReplied, pose = 'default', className, alt }: CharacterSpriteProps) {
  // Only her own frames: other assets change all the time while things are made in the background.
  const frames = useBoundStore((s) => framesOf(s.generatedAssets, characterId));
  const motion = useBoundStore((s) => s.settings.ui.characterMotion);
  const reduce = useBoundStore((s) => s.settings.ui.reduceMotion);
  const voiceShape = useVoiceMouth(speaking);
  const flapShape = useFlap(justReplied && !speaking);
  const shape = speaking ? voiceShape : flapShape;

  const animated = motion !== 'off' && !reduce;
  const settling = useJustChanged(expression, SETTLE_MS);
  const glancing = useGlance(animated && expression === 'neutral' && !speaking);
  const body = useRef<HTMLImageElement>(null);
  useTalkMotion(body, animated && speaking, amplitude(motion));

  const path = frameFor(frames, characterId, expression, mouthFallbacks(shape), pose);
  /** Pictures that aren't on the disk any more: her one picture instead of a hole. */
  const [gone, setGone] = useState<string[]>([]);

  // Every frame of hers in the cache, so that switching is instant.
  useEffect(() => {
    const inPose = pose === 'default' ? /^frames:[^:]+:[^:]+:[^:]+$/ : new RegExp(`^frames:[^:]+:${pose}:`);
    const [own, rest] = [Object.keys(frames).filter((key) => inPose.test(key)), Object.values(frames)];
    for (const each of own.length ? own.map((key) => frames[key]) : rest) new Image().src = artSrc(each) ?? '';
  }, [frames, pose]);

  const drawn = path ? artSrc(path) : null;
  const src = drawn && !gone.includes(drawn) ? drawn : fallback;
  if (!src) return null;
  const classes = [
    className,
    'sprite',
    animated && `sprite--${BODY_POSE[expression]}`,
    animated && settling && 'sprite--settling',
    animated && glancing && 'sprite--glance',
    animated && speaking && 'sprite--speaking',
    animated && justReplied && 'sprite--replied',
  ];
  return <img ref={body} className={classes.filter(Boolean).join(' ')} style={{ '--amp': amplitude(motion) } as CSSProperties} src={src} alt={alt} draggable={false} onError={() => drawn && src === drawn && setGone((all) => [...all, drawn])} />;
}
