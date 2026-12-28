import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode, RefObject } from 'react';
import { BookmarkPlus, FastForward, Pause, Play, Volume2, VolumeX, X } from 'lucide-react';
import { changeSettings } from '../../lib/settings';
import { invoke } from '@tauri-apps/api/core';
import { useBoundStore } from '../../store/useBoundStore';
import type { Expression } from '../../core/types/expression';
import { mediaSrc } from '../../lib/artUrl';
import { useCompanionArt } from '../../lib/useCompanionArt';
import { resolvePersona } from '../../lib/personaResolver';
import { NARRATOR, READ_ALOUD, inLanguage, stageOf } from '../../lib/story/story';
import type { Slot } from '../../lib/story/story';
import type { Story } from '../../lib/story/story';
import { saveStory } from '../../lib/story/producer';
import { newCard, saveCards } from '../../lib/studyActions';
import { saveProfile } from '../../lib/db';
import { playSfx } from '../../lib/summon/sfx';
import { effectsFor, giveResonance } from '../../lib/talentActions';
import { RESONANCE } from '../../lib/talents';
import { stopSpeaking } from '../../lib/voice/player';
import { LearnText } from '../words/LearnText';
import { WordSwitches } from '../words/WordSwitches';
import { STORY_POSE } from '../../lib/generation/expressionFrames';
import { CharacterSprite } from '../chat/components/CharacterSprite';
import './story.css';

/** What watching a story to the end gives, once. */
const STORY_GEMS = 20;
/** And each right answer to its questions. */
const QUIZ_GEMS = 5;
const VOICE_ID = 'story';

/** Memoized: the player re-renders for every line and answer; she only when her own part changes. */
const Actor = memo(function Actor({ characterId, slot, mood, speaking, active }: { characterId: string; slot: Slot; mood: Expression; speaking: boolean; active: boolean }) {
  const art = useCompanionArt(characterId);
  const generated = useBoundStore((s) => s.proceduralCharacters);
  const name = resolvePersona(characterId, generated)?.displayName ?? '';
  const picture = art.sprite ?? art.splash;
  return (
    <>
      <div className={`story__ground story__ground--${slot}`} />
      <div className={`story__actor story__actor--${slot} ${active ? 'story__actor--active' : ''}`}>
        {picture ? (
          <CharacterSprite characterId={characterId} fallback={picture} expression={mood} speaking={speaking} justReplied={active && !speaking} pose={STORY_POSE} className="story__sprite" alt={name} />
        ) : (
          <div className="story__nobody">{name.slice(0, 1)}</div>
        )}
      </div>
    </>
  );
});

/** Characters typed per tick, and the tick. */
const TYPE_STEP = 2;
const TYPE_MS = 22;

/**
 * A line typed out, and once it is out, what comes `after` it (its reading
 * and meaning). Its own component, so that typing re-renders only the text,
 * not the whole scene (the cast, their sprites, the controls); the timer
 * stops when the line is out. `done` tells the player whether a click
 * finishes the line or goes on. Remount it (key) for each line.
 */
function TypedLine({ text, language, whole, done, after, onLook }: { text: string; language: string; whole: boolean; done: RefObject<boolean>; after?: ReactNode; onLook: (looking: boolean) => void }) {
  const [typed, setTyped] = useState(0);
  useEffect(() => {
    if (whole) return;
    const timer = window.setInterval(
      () =>
        setTyped((n) => {
          if (n + TYPE_STEP >= text.length) window.clearInterval(timer);
          return Math.min(text.length, n + TYPE_STEP);
        }),
      TYPE_MS,
    );
    return () => window.clearInterval(timer);
  }, [text, whole]);
  const shown = whole ? text.length : typed;
  useEffect(() => {
    done.current = shown >= text.length;
  }, [done, shown, text]);
  return (
    <>
      {/* Once it is out, its words can be looked at. */}
      <p>{shown >= text.length ? <LearnText text={text} language={language} onLook={onLook} /> : text.slice(0, shown)}</p>
      {shown >= text.length && after}
    </>
  );
}

/** What the reading of a language is called, on its button. */
const READING_LABEL: Record<string, string> = { ja: 'かな', zh: 'Pīnyīn' };

/**
 * A story or moment, full screen: the place behind, the cast standing in it
 * with their faces and lips, the props shown as they come up, every line in
 * its speaker's voice. Click or Space goes on; Auto goes on by itself.
 */
export function StoryPlayer() {
  const key = useBoundStore((s) => s.playingStory);
  const raw = useBoundStore((s) => (s.playingStory ? s.generatedAssets[s.playingStory] : undefined));
  const setPlayingStory = useBoundStore((s) => s.setPlayingStory);
  const story = useMemo(() => {
    try {
      return raw ? (JSON.parse(raw) as Story) : null;
    } catch {
      return null;
    }
    // Only the story it started with: the background may still update it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  const speakingNow = useBoundStore((s) => s.speaking?.id === VOICE_ID && s.speaking.state === 'playing');
  const [at, setAt] = useState({ scene: 0, beat: 0 });
  /** The line shown whole at once (a click while it was being typed). */
  const [whole, setWhole] = useState(false);
  const typedOut = useRef(false);
  const [auto, setAuto] = useState(true);
  const [ended, setEnded] = useState(false);
  const [answer, setAnswer] = useState<number | null>(null);
  const [right, setRight] = useState(0);
  const [kept, setKept] = useState(false);
  const [shown, setShown] = useState<string | null>(null);
  const moods = useRef<Record<string, Expression>>({});
  const [skipped, setSkipped] = useState(false);
  const sound = useBoundStore((s) => s.settings.storySound);
  const aids = useBoundStore((s) => s.settings.storyText);
  const close = () => {
    stopSpeaking();
    void invoke('stop_ambience').catch(() => {});
    setPlayingStory(null);
  };

  const scene = story?.scenes[at.scene];
  const beat = scene?.beats[at.beat];
  const stage = useMemo(() => (scene ? stageOf(scene.beats) : {}), [scene]);
  const place = story?.places.find((p) => p.id === scene?.place);
  const moment = story?.kind === 'moment';

  // The place is heard too, softly: a café's murmur, a train. Quieter while someone speaks (the backend ducks it).
  const placeSound = ended ? 'quiet' : (place?.sound ?? 'quiet');
  const heard = sound.muted ? 0 : sound.volume;
  useEffect(() => {
    void invoke('play_ambience', { kind: heard > 0 ? placeSound : 'quiet', volume: heard }).catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [placeSound, heard > 0]);
  useEffect(() => {
    void invoke('set_ambience_volume', { volume: heard }).catch(() => {});
  }, [heard]);
  useEffect(() => () => void invoke('stop_ambience').catch(() => {}), []);
  const changeSound = (patch: Partial<typeof sound>) => changeSettings({ storySound: { ...useBoundStore.getState().settings.storySound, ...patch } });
  const toggleAid = (aid: keyof typeof aids) => changeSettings({ storyText: { ...useBoundStore.getState().settings.storyText, [aid]: !aids[aid] } });

  const next = () => {
    if (!story || !scene) return;
    stopSpeaking();
    setAnswer(null);
    setWhole(false);
    typedOut.current = false;
    if (at.beat + 1 < scene.beats.length) setAt({ scene: at.scene, beat: at.beat + 1 });
    else if (at.scene + 1 < story.scenes.length) {
      setShown(null);
      setAt({ scene: at.scene + 1, beat: 0 });
    } else finish();
  };

  /** The end. Gems for watching it through, not for skipping to it. */
  const finish = (skipping = false) => {
    if (!story || ended) return;
    setEnded(true);
    setSkipped(skipping);
    if (!story.seen && !skipping) {
      // Unless it was replaced meanwhile (written again in its language): that one is kept as it is.
      // As it is now: it may have got its voices since it began.
      const now = key ? useBoundStore.getState().generatedAssets[key] : undefined;
      if (now) void saveStory({ ...(JSON.parse(now) as Story), seen: true });
      if (story.kind === 'story') {
        // Her stories grow her talents, and a story fortune pays more.
        const host = story.host ?? story.cast[0];
        const bonus = host ? effectsFor(host).storyBonus : 0;
        giveGems(Math.round((STORY_GEMS + right * QUIZ_GEMS) * (1 + bonus)));
        for (const who of story.cast) giveResonance(who, (who === host ? RESONANCE.storyHost : RESONANCE.storyGuest) + right * RESONANCE.storyAnswer);
      }
    }
    // A moment just ends: the app comes back.
    if (moment) window.setTimeout(close, 900);
  };

  // Each line: its face, its prop, its voice, its text typed out.
  useEffect(() => {
    if (!beat || beat.kind !== 'line' || ended) return;
    if (beat.who !== NARRATOR) moods.current[beat.who] = beat.mood;
    // Quietly: a story is people talking, not a game, so no sound between lines.
    if (beat.show) setShown(beat.show);
    let live = true;
    const { settings, setSpeaking } = useBoundStore.getState();
    const read = () => new Promise<void>((resolve) => window.setTimeout(resolve, 1200 + beat.say.length * 45));
    const ends: Promise<void> = beat.audio
      ? (setSpeaking({ id: VOICE_ID, state: 'playing' }),
        invoke<void>('play_voice_file', { path: beat.audio, volume: settings.voice.volume, speed: settings.voice.speed ?? 1 })
          .finally(() => live && setSpeaking(null))
          // It couldn't be played: time to read it, not on to the next at once.
          .catch(read))
      : read();
    void ends.then(() => {
      // Not while a word is being looked at: when it no longer is.
      const goOn = () => {
        if (!live || !autoRef.current) return;
        if (looking.current) window.setTimeout(goOn, 400);
        else nextRef.current();
      };
      if (live && autoRef.current) window.setTimeout(goOn, 650);
    });
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [at, ended]);
  const looking = useRef(false);
  const look = useCallback((now: boolean) => void (looking.current = now), []);
  const autoRef = useRef(auto);
  autoRef.current = auto;
  const nextRef = useRef(next);
  nextRef.current = next;

  const advance = () => {
    if (ended) return;
    if (beat?.kind === 'quiz' && answer === null) return;
    if (beat?.kind === 'line' && !typedOut.current) return setWhole(true);
    next();
  };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === ' ' || e.key === 'Enter') {
        e.preventDefault();
        advance();
      } else if (e.key === 'Escape') close();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });
  useEffect(() => () => stopSpeaking(), []);

  if (!story || !scene) return null;
  const prop = story.props.find((p) => p.id === shown);
  const speaker = beat?.kind === 'line' ? beat.who : null;
  const speakerName = speaker && speaker !== NARRATOR ? (resolvePersona(speaker, useBoundStore.getState().proceduralCharacters)?.displayName ?? '') : '';
  const background = mediaSrc(place?.image);
  // A language story: the reading (Japanese, Chinese) and meaning of each line, each shown or not.
  const language = story.language ?? '';
  const reads = Boolean(READ_ALOUD[language]);
  const aidsFor = (reading?: string, meaning?: string) =>
    (aids.reading && reading) || (aids.meaning && meaning) ? (
      <div className="story__aids">
        {aids.reading && reading && (
          <p className="story__reading" lang={language}>
            {reading}
          </p>
        )}
        {aids.meaning && meaning && <p className="story__meaning">{meaning}</p>}
      </div>
    ) : null;
  const lineAids = beat?.kind === 'line' ? aidsFor(beat.reading, beat.meaning) : null;

  const pick = (i: number) => {
    if (beat?.kind !== 'quiz' || answer !== null) return;
    setAnswer(i);
    const good = i === beat.answer;
    playSfx(good ? 'win' : 'miss');
    if (good) setRight((n) => n + 1);
    // The cast reacts.
    for (const who of Object.keys(stage)) moods.current[who] = good ? 'happy' : 'surprised';
  };

  const keep = () => {
    const subject = useBoundStore.getState().subjects.find((s) => s.id === story.subjectId);
    if (!subject) return;
    saveCards(story.takeaways.map((t) => newCard(subject.deckId, { front: t.front, back: t.back, reading: t.reading ?? '', notes: `From the story "${story.title}"`, mnemonic: '', tags: ['story'] }, story.cast[0] ?? null)));
    setKept(true);
  };

  return (
    <div className={`story ${moment ? 'story--moment' : ''}`} role="dialog" aria-modal="true" aria-label={story.title} onClick={advance}>
      <div className="story__place" key={`place-${at.scene}`}>
        {background ? <img src={background} alt="" draggable={false} /> : <div className="story__glow" />}
      </div>
      <div className="story__bar story__bar--top" />
      {!moment && at.scene === 0 && at.beat === 0 && (
        <div className="story__title" lang={language || undefined}>
          {story.title}
          {aidsFor(story.titleReading, story.titleMeaning)}
        </div>
      )}

      {Object.entries(stage).map(([who, slot]) => (
        <Actor key={`${at.scene}-${who}`} characterId={who} slot={slot} mood={moods.current[who] ?? 'neutral'} speaking={speaker === who && speakingNow} active={speaker === who} />
      ))}

      {prop && (
        // A prop that couldn't be drawn or found is its name only: a small card, not an empty picture frame.
        <figure className={`story__prop ${prop.image ? '' : 'story__prop--word'}`} key={prop.id}>
          {prop.image && <img src={mediaSrc(prop.image) ?? ''} alt={prop.name} draggable={false} />}
          <figcaption>
            {prop.word ? (
              <>
                <span className="story__prop-word" lang={language}>
                  {prop.word}
                </span>
                {prop.reading && aids.reading && <span className="story__reading">{prop.reading}</span>}
                {aids.meaning && <span className="story__meaning">{prop.name}</span>}
              </>
            ) : (
              prop.name
            )}
            {prop.credit && <small>{prop.credit}</small>}
          </figcaption>
        </figure>
      )}

      {!ended && beat?.kind === 'line' && (
        <div className={`story__box ${speaker === NARRATOR ? 'story__box--narrator' : ''}`}>
          {speakerName && <div className="story__name">{speakerName}</div>}
          <TypedLine key={`${at.scene}-${at.beat}`} text={beat.say} language={language} onLook={look} whole={whole} done={typedOut} after={lineAids} />
        </div>
      )}
      {!ended && beat?.kind === 'quiz' && (
        <div className="story__quiz" onClick={(e) => e.stopPropagation()}>
          <p className="story__question" lang={language || undefined}>
            <LearnText text={beat.question} language={language} />
          </p>
          {aidsFor(beat.questionReading, beat.questionMeaning)}
          <div className="story__choices">
            {beat.choices.map((choice, i) => (
              <button
                key={i}
                className={`story__choice ${answer !== null && i === beat.answer ? 'story__choice--right' : ''} ${answer === i && i !== beat.answer ? 'story__choice--wrong' : ''}`}
                disabled={answer !== null}
                onClick={() => pick(i)}
              >
                {choice}
              </button>
            ))}
          </div>
          {answer !== null && (
            <p className="story__why">
              {answer === beat.answer ? 'Right! ' : 'Not quite. '}
              <LearnText text={beat.why} language={language} />
              <button className="btn btn--small" onClick={next} style={{ marginLeft: 10 }}>
                Go on
              </button>
            </p>
          )}
          {answer !== null && aidsFor(beat.whyReading, beat.whyMeaning)}
        </div>
      )}

      {ended && !moment && (
        <div className="story__end" onClick={(e) => e.stopPropagation()}>
          <h2>
            <LearnText text={story.title} language={language} />
          </h2>
          {aidsFor(story.titleReading, story.titleMeaning)}
          {story.lesson && (
            <p className="story__lesson">
              {/* Before lessons were in the language too, they were in English. */}
              <LearnText text={story.lesson} language={inLanguage(story.lesson, language) ? language : undefined} />
            </p>
          )}
          {aidsFor(story.lessonReading, story.lessonMeaning)}
          {story.takeaways.length > 0 && (
            <ul>
              {story.takeaways.map((t) => (
                <li key={t.front}>
                  <strong lang={language || undefined}>{t.front}</strong>
                  {t.reading && <span className="story__reading"> ({t.reading})</span>}: {t.back}
                </li>
              ))}
            </ul>
          )}
          {story.sources && story.sources.length > 0 && (
            <p className="story__sources">
              {story.sources[0].from === 'material' ? 'From your material: ' : 'Facts from: '}
              {story.sources.map((source, i) => (
                <span key={source.title}>
                  {i > 0 && ', '}
                  {source.title}
                </span>
              ))}
            </p>
          )}
          {!story.seen && !skipped && <p className="story__reward">+{Math.round((STORY_GEMS + right * QUIZ_GEMS) * (1 + (story.host ?? story.cast[0] ? effectsFor(story.host ?? story.cast[0]).storyBonus : 0)))} gems</p>}
          <div className="row" style={{ justifyContent: 'center' }}>
            {story.takeaways.length > 0 && story.subjectId && (
              <button className="btn" disabled={kept} onClick={keep}>
                <BookmarkPlus size={14} /> {kept ? 'Added to your deck' : `Keep ${story.takeaways.length} as cards`}
              </button>
            )}
            <button className="btn btn--primary" onClick={close}>
              Close
            </button>
          </div>
        </div>
      )}

      <div className="story__bar story__bar--bottom" />
      <div className="story__controls" onClick={(e) => e.stopPropagation()}>
        {!moment && (
          <span className="story__sound" title="The sound of the place">
            <button className="btn btn--small btn--icon" onClick={() => changeSound({ muted: !sound.muted })} aria-label={sound.muted ? 'Turn the background sound on' : 'Mute the background sound'} aria-pressed={sound.muted}>
              {sound.muted || sound.volume === 0 ? <VolumeX size={13} /> : <Volume2 size={13} />}
            </button>
            <input
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={sound.muted ? 0 : sound.volume}
              aria-label="Background sound volume"
              onChange={(e) => changeSound({ volume: Number(e.target.value), muted: Number(e.target.value) === 0 })}
            />
          </span>
        )}
        {language && <WordSwitches language={language} className="btn btn--small story__aid" />}
        {language && reads && (
          <button className="btn btn--small story__aid" onClick={() => toggleAid('reading')} aria-pressed={aids.reading} title="How each line is read">
            {READING_LABEL[language] ?? 'Reading'}
          </button>
        )}
        {language && (
          <button className="btn btn--small story__aid" onClick={() => toggleAid('meaning')} aria-pressed={aids.meaning} title="What each line means, in English">
            EN
          </button>
        )}
        <button className="btn btn--small" onClick={() => setAuto((a) => !a)} aria-pressed={auto} title="Go on by itself after each line">
          {auto ? <Pause size={13} /> : <Play size={13} />} Auto
        </button>
        <button className="btn btn--small" onClick={() => finish(true)} title="To the end (no gems for skipping)">
          <FastForward size={13} /> Skip
        </button>
        <button className="btn btn--small" onClick={close} title="Close (Esc)">
          <X size={13} />
        </button>
      </div>
    </div>
  );
}

function giveGems(gems: number): void {
  const { addGems } = useBoundStore.getState();
  addGems(gems);
  const profile = useBoundStore.getState().profile;
  if (profile) void saveProfile(profile);
}
