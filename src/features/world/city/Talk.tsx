import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { BookmarkPlus, Check, Send, Volume2, X } from 'lucide-react';
import { useBoundStore } from '../../../store/useBoundStore';
import { LANGUAGE_NAMES } from '../../../core/types/subject';
import type { Subject } from '../../../core/types/subject';
import { saveProfile } from '../../../lib/db';
import { canWrite } from '../../../lib/barScript';
import { askModel } from '../../../lib/harness/model';
import type { ModelMessage } from '../../../lib/harness/loop';
import { parseModelJson } from '../../../lib/modelJson';
import { notify } from '../../../lib/notify';
import { changeSettings } from '../../../lib/settings';
import { subtreeIds } from '../../../lib/study/decks';
import { CORRECTION_TAG, addFromChat } from '../../../lib/studyActions';
import type { Phrase } from '../../../lib/world/city/encounters';
import { line, speaksLanguage } from '../../../lib/world/city/people/lines';
import { describe } from '../../../lib/world/city/people/persona';
import { placeName } from '../../../lib/world/city/people/places';
import { STRANGER, choicesFor, helpReply, nameReply, opening, personPrompt, playerLine, readReply, remember } from '../../../lib/world/city/people/talk';
import type { Acquaintance, Choice } from '../../../lib/world/city/people/talk';
import type { PlayerState, Town, TownEvent } from '../../../lib/world/city/people/town';
import type { CityPlan } from '../../../lib/world/city/plan';
import type { CitySound } from './sound';

/**
 * Talking with the people of the city. E on someone stops them; they open
 * as they would (busy, wary, glad to see you, asking the way); the player
 * picks something to say (in the language, with its meaning) or types
 * anything, which the language model answers in their character, and what
 * is said can change what they do. They remember the player (per subject
 * and city, settings.world.people). Helping them pays a little, like a
 * quest: XP, shards.
 */

const HELP_XP = 15;
const HELP_SHARDS = 4;

interface Entry {
  from: 'them' | 'you';
  phrase: Phrase;
  added?: boolean;
}

interface Options {
  subject: Subject;
  plan: CityPlan;
  town: Town;
  player: PlayerState;
  sound: CitySound | null;
  /** The drink the player holds, if any. */
  drink: Phrase | null;
  onDrinkGiven: () => void;
  /** Talking to someone counts for the quests ("ask three people"). */
  onTalked: () => void;
}

const CHOICE_LABEL: Record<Choice, string> = {
  hello: 'Say hello',
  help: 'Offer to help',
  insist: 'Insist',
  guide: 'Show them the way',
  dontKnow: 'Say you don’t know',
  drink: 'Offer your drink',
  doing: 'Ask what they’re doing',
  name: 'Ask their name',
  bye: 'Say goodbye',
};

export function usePersonTalk({ subject, plan, town, player, sound, drink, onDrinkGiven, onTalked }: Options) {
  const language = subject.language;
  const [talking, setTalking] = useState<number | null>(null);
  const [log, setLog] = useState<Entry[]>([]);
  const [greeted, setGreeted] = useState(false);
  const [typed, setTyped] = useState('');
  const [thinking, setThinking] = useState(false);
  const [, redraw] = useState(0);
  const history = useRef<ModelMessage[]>([]);
  const closeTimer = useRef<number | null>(null);

  // What they remember: for this subject's city with this seed.
  const known = useBoundStore((s) => {
    const mine = s.settings.world.people?.[subject.id];
    return mine && mine.seed === plan.seed ? mine.known : null;
  });
  const memoryOf = useCallback((id: number): Acquaintance => known?.[id] ?? STRANGER, [known]);
  const saveMemory = useCallback(
    (id: number, change: Parameters<typeof remember>[1]) => {
      const { world } = useBoundStore.getState().settings;
      const mine = world.people?.[subject.id];
      const all = mine && mine.seed === plan.seed ? mine.known : {};
      const next = remember(all[id] ?? STRANGER, change);
      changeSettings({ world: { ...world, people: { ...world.people, [subject.id]: { seed: plan.seed, known: { ...all, [id]: next } } } } });
    },
    [subject.id, plan.seed],
  );
  const nameOf = useCallback((id: number) => (memoryOf(id).knowName ? town.people[id]?.persona.name.latin ?? null : null), [memoryOf, town]);

  const person = talking !== null ? town.people[talking] : null;
  const memory = talking !== null ? memoryOf(talking) : STRANGER;

  /** They say it: in the log, and aloud, from where they stand. */
  const theySay = useCallback(
    (id: number, phrase: Phrase) => {
      setLog((l) => [...l, { from: 'them', phrase }]);
      const p = town.people[id];
      sound?.say(phrase.say, p.persona.voice, language, () => ({ x: p.x, y: 1.6, z: p.z }), { near: true });
    },
    [town, sound, language],
  );

  const close = useCallback(() => {
    if (closeTimer.current) window.clearTimeout(closeTimer.current);
    closeTimer.current = null;
    if (talking !== null) {
      town.hold(talking, 0);
      saveMemory(talking, { met: true });
    }
    setTalking(null);
    setLog([]);
    setTyped('');
    history.current = [];
  }, [talking, town, saveMemory]);

  /** Ends it a moment after their last words, so they can be read. */
  const closeSoon = useCallback(
    (ms = 2200) => {
      if (closeTimer.current) window.clearTimeout(closeTimer.current);
      closeTimer.current = window.setTimeout(close, ms);
    },
    [close],
  );

  const open = useCallback(
    (id: number) => {
      const p = town.people[id];
      if (!p) return;
      setTalking(id);
      setGreeted(false);
      history.current = [];
      onTalked();
      const first = opening(language, p, memoryOf(id), town.goalPhrase(id));
      setLog([{ from: 'them', phrase: first.phrase }]);
      sound?.say(first.phrase.say, p.persona.voice, language, () => ({ x: p.x, y: 1.6, z: p.z }), { near: true });
      history.current.push({ role: 'assistant', content: first.phrase.say });
      if (first.busy) {
        // In a hurry: they walk on.
        town.hold(id, 2.5);
        window.setTimeout(() => {
          saveMemory(id, { met: true });
          setTalking((t) => (t === id ? null : t));
          setLog([]);
        }, 2500);
      }
    },
    [town, language, memoryOf, sound, onTalked, saveMemory],
  );

  const reward = useCallback(
    (id: number, what: string) => {
      const store = useBoundStore.getState();
      store.addXp(HELP_XP);
      store.addShards(HELP_SHARDS);
      const { profile } = useBoundStore.getState();
      if (profile) void saveProfile(profile);
      saveMemory(id, { fondness: 1, helped: true, note: `the player helped me with ${what}` });
      const who = nameOf(id) ?? describe(town.people[id].persona);
      notify({ id: `helped-${id}`, kind: 'reward', title: `You helped ${who}`, text: `+${HELP_XP} XP · +${HELP_SHARDS} shards` });
    },
    [saveMemory, nameOf, town],
  );

  /** What the town tells the game: someone helped, someone gave up waiting. */
  const onTownEvent = useCallback(
    (event: TownEvent) => {
      if (event.kind === 'helped') reward(event.id, event.what === 'luggage' ? 'my suitcases' : event.what === 'spill' ? 'my dropped shopping' : 'finding my way');
      else if (event.kind === 'gaveUp') {
        saveMemory(event.id, { fondness: -2, note: 'the player walked off with my suitcase' });
        notify({ id: `gaveup-${event.id}`, kind: 'message', title: 'They left without it', text: 'You took too long with the suitcase: they drove off.' });
      }
    },
    [reward, saveMemory],
  );

  const choose = (choice: Choice) => {
    if (talking === null || !person) return;
    const id = talking;
    const mine = playerLine(language, choice);
    setLog((l) => [...l, { from: 'you', phrase: mine }]);
    history.current.push({ role: 'user', content: mine.say });
    const fondness = memory.fondness;
    let reply: Phrase;
    switch (choice) {
      case 'hello':
        setGreeted(true);
        reply = line(language, 'greet', 0);
        break;
      case 'help':
      case 'insist':
      case 'guide': {
        const answer = town.offerHelp(id, fondness);
        reply = person.situation?.kind === 'lost' && answer.yes ? line(language, 'lostFollow', 0) : helpReply(language, answer, person.persona.seed);
        if (answer.yes) {
          saveMemory(id, { fondness: 1, note: 'the player offered to help me' });
          if (person.situation?.kind === 'luggage') player.carrying = { id };
          theySay(id, reply);
          history.current.push({ role: 'assistant', content: reply.say });
          closeSoon();
          return;
        }
        break;
      }
      case 'dontKnow':
        reply = line(language, 'dontKnowReply', 0);
        theySay(id, reply);
        closeSoon();
        return;
      case 'drink': {
        const yes = town.offerDrink(id, fondness);
        reply = line(language, yes ? 'drinkYes' : 'drinkNo', 0);
        if (yes) {
          onDrinkGiven();
          saveMemory(id, { fondness: 1, note: 'the player gave me a drink' });
        }
        break;
      }
      case 'doing':
        reply = line(language, town.purpose(id), 0);
        break;
      case 'name':
        reply = nameReply(language, person.persona);
        saveMemory(id, { knowName: true });
        break;
      case 'bye':
        reply = line(language, 'bye', Math.floor(person.persona.seed * 3));
        theySay(id, reply);
        closeSoon(1600);
        return;
    }
    theySay(id, reply);
    history.current.push({ role: 'assistant', content: reply.say });
    redraw((n) => n + 1);
  };

  /** Anything the player types: the language model answers as them. */
  const say = async () => {
    const text = typed.trim();
    if (!text || talking === null || !person || thinking) return;
    const id = talking;
    setTyped('');
    setLog((l) => [...l, { from: 'you', phrase: { say: text, meaning: '' } }]);
    setThinking(true);
    town.hold(id, 600);
    const { cards, decks } = useBoundStore.getState();
    const inDeck = subtreeIds(decks, subject.deckId);
    const words = Object.values(cards)
      .filter((c) => inDeck.has(c.deckId) && !c.tags.includes(CORRECTION_TAG))
      .slice(-40)
      .sort(() => Math.random() - 0.5)
      .slice(0, 6)
      .map((c) => c.front);
    const goal = town.goalPhrase(id);
    const prompt = personPrompt({
      persona: person.persona,
      memory,
      doing: town.purpose(id),
      goal: goal?.meaning || goal?.say || null,
      languageName: LANGUAGE_NAMES[language] ?? 'English',
      english: !language,
      subject: subject.name,
      words,
      placeName: person.errand ? placeName(person.errand.place, plan.districts) : null,
    });
    history.current.push({ role: 'user', content: text });
    try {
      const answer = await askModel([{ role: 'system', content: prompt }, ...history.current.slice(-10)], [], 500);
      const reply = readReply(parseModelJson(answer.content ?? ''));
      if (!reply) throw new Error('They didn’t make sense of it.');
      history.current.push({ role: 'assistant', content: reply.phrase.say });
      theySay(id, reply.phrase);
      saveMemory(id, { fondness: reply.feeling, note: reply.note || undefined, knowName: reply.action === 'tell_name' });
      const s = person.situation;
      switch (reply.action) {
        case 'accept_help':
        case 'decline_help':
          if (s) {
            const yes = reply.action === 'accept_help';
            town.offerHelp(id, memory.fondness, yes);
            if (yes && s.kind === 'luggage') player.carrying = { id };
            if (yes) closeSoon(3000);
          }
          break;
        case 'follow':
          town.follow(id);
          closeSoon(3000);
          break;
        case 'go':
          if (reply.place) town.sendTo(id, reply.place);
          closeSoon(3000);
          break;
        case 'sit':
          town.sendTo(id, 'bench');
          closeSoon(3000);
          break;
        case 'leave':
          closeSoon(2600);
          break;
        default:
          break;
      }
    } catch (err) {
      setLog((l) => [...l, { from: 'them', phrase: { say: '…', meaning: `(No answer: ${err instanceof Error ? err.message : String(err)})` } }]);
    } finally {
      setThinking(false);
    }
  };

  // Escape lets them go.
  useEffect(() => {
    if (talking === null) return;
    const onKey = (event: KeyboardEvent) => event.key === 'Escape' && close();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [talking, close]);
  useEffect(() => () => {
    if (closeTimer.current) window.clearTimeout(closeTimer.current);
  }, []);

  const scroller = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    scroller.current?.scrollTo({ top: scroller.current.scrollHeight });
  }, [log, thinking]);

  const writes = canWrite();
  const choices = person ? choicesFor(person, memory, { hasDrink: drink !== null, greeted }) : [];
  const title = person ? (memory.knowName ? person.persona.name.latin : describe(person.persona).replace(/^./, (c) => c.toUpperCase())) : '';
  const addCard = (k: number) => {
    const entry = log[k];
    addFromChat({ front: entry.phrase.say, reading: entry.phrase.reading ?? '', back: entry.phrase.meaning, notes: 'Heard in the city.', mnemonic: '', tags: ['world'] }, subject, null);
    setLog((l) => l.map((e, i) => (i === k ? { ...e, added: true } : e)));
  };

  const panel: ReactNode =
    person && talking !== null ? (
      <div className="city-dialog city-talk" role="dialog" aria-label={`Talking with ${title}`}>
        <button className="city-dialog__close" aria-label="Close" onClick={close}>
          <X size={15} />
        </button>
        <div className="city-dialog__title">
          {title}
          {memory.knowName && <span className="muted" lang={language || undefined}> · {person.persona.name.say}</span>}
        </div>
        <div className="city-talk__log" ref={scroller}>
          {log.map((entry, k) => (
            <div key={k} className={`city-talk__line city-talk__line--${entry.from}`}>
              <p className="city-dialog__say" lang={entry.from === 'them' || speaksLanguage(language) ? language || undefined : undefined}>
                {entry.phrase.say}
              </p>
              {entry.phrase.reading && entry.phrase.reading !== entry.phrase.say && <p className="city-dialog__reading">{entry.phrase.reading}</p>}
              {entry.phrase.meaning && entry.phrase.meaning !== entry.phrase.say && <p className="muted">{entry.phrase.meaning}</p>}
              {entry.from === 'them' && entry.phrase.meaning && entry.phrase.meaning !== entry.phrase.say && (
                <span className="city-talk__tools">
                  <button className="btn btn--ghost btn--small" title="Hear it again" onClick={() => sound?.say(entry.phrase.say, person.persona.voice, language, () => ({ x: person.x, y: 1.6, z: person.z }), { near: true })}>
                    <Volume2 size={12} />
                  </button>
                  <button className="btn btn--ghost btn--small" disabled={entry.added} title="Add to my deck" onClick={() => addCard(k)}>
                    {entry.added ? <Check size={12} /> : <BookmarkPlus size={12} />}
                  </button>
                </span>
              )}
            </div>
          ))}
          {thinking && <p className="muted city-talk__thinking">…</p>}
        </div>
        <div className="city-dialog__choices">
          {choices.map((choice) => (
            <button key={choice} className={`btn btn--small ${choice === 'help' || choice === 'guide' || choice === 'drink' ? 'btn--primary' : ''}`} onClick={() => choose(choice)} title={playerLine(language, choice).say}>
              {CHOICE_LABEL[choice]}
            </button>
          ))}
        </div>
        <form
          className="city-talk__say"
          onSubmit={(event) => {
            event.preventDefault();
            void say();
          }}
        >
          <input
            value={typed}
            onChange={(event) => setTyped(event.target.value)}
            placeholder={writes ? `Say anything${language ? ` (in ${LANGUAGE_NAMES[language] ?? 'any language'}, or not)` : ''}…` : 'Start the language model to say anything you like'}
            disabled={!writes || thinking}
            aria-label="Say something"
          />
          <button className="btn btn--small" type="submit" disabled={!writes || thinking || !typed.trim()} aria-label="Say it">
            <Send size={13} />
          </button>
        </form>
      </div>
    ) : null;

  // The beacon: to the car with their suitcase, or where the one you guide is going.
  const guided = town.people.findIndex((p) => p.following === 'player' && p.situation?.kind === 'lost');
  const carryTo = player.carrying ? town.people[player.carrying.id]?.situation : null;
  const target = useMemo(() => {
    if (carryTo?.kind === 'luggage') return { x: carryTo.car.x, z: carryTo.car.z };
    const s = guided >= 0 ? town.people[guided].situation : null;
    return s?.kind === 'lost' ? { x: s.goal.x, z: s.goal.z } : null;
  }, [carryTo, guided, town]);

  return { open, panel, talkingTo: talking, onTownEvent, nameOf, target, close };
}
