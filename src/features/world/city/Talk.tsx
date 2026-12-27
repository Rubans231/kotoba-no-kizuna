import { LearnText } from '../../words/LearnText';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { BookmarkPlus, Check, Send, Volume2, X } from 'lucide-react';
import { useBoundStore } from '../../../store/useBoundStore';
import { LANGUAGE_NAMES } from '../../../core/types/subject';
import type { Subject } from '../../../core/types/subject';
import { saveProfile } from '../../../lib/db';
import { canWrite } from '../../../lib/barScript';
import { askModel } from '../../../lib/harness/model';
import type { ModelMessage } from '../../../lib/harness/loop';
import { askInShape } from '../../../lib/world/city/people/shape';
import { notify } from '../../../lib/notify';
import { subtreeIds } from '../../../lib/study/decks';
import { CORRECTION_TAG, addFromChat } from '../../../lib/studyActions';
import type { Phrase } from '../../../lib/world/city/encounters';
import { line, speaksLanguage } from '../../../lib/world/city/people/lines';
import { describe } from '../../../lib/world/city/people/persona';
import { placeName } from '../../../lib/world/city/people/places';
import { STRANGER, choicesFor, helpReply, nameReply, opening, personPrompt, playerLine, readReply, willGiveNumber } from '../../../lib/world/city/people/talk';
import type { Choice, ModelReply } from '../../../lib/world/city/people/talk';
import { KINDS, thingName } from '../../../lib/world/city/people/things';
import type { PlayerState, Request, Town, TownEvent } from '../../../lib/world/city/people/town';
import type { CityPlan } from '../../../lib/world/city/plan';
import type { CitySound } from './sound';

/**
 * Talking with the people of the city. E on someone stops them; someone
 * who came up to the player (to ask the way, for a hand, for their things
 * back, to tell them off, for a chat) waits for an answer, and E answers.
 * They open as they would, by who they are and what they think of the
 * player. The choices fit the moment (what they asked, what the player
 * holds, a heavy load, a dog); each is said in the language. Anything else
 * typed is answered by the language model in their character, knowing what
 * they saw the player do, and may change what they do. They remember
 * (town.memory, kept by CityView). Helping pays a little: XP, shards.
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
  /** Talking to someone counts for the quests ("ask three people"). */
  onTalked: () => void;
}

const CHOICE_LABEL: Record<Choice, string> = {
  yes: 'Yes, sure',
  no: 'Sorry, no',
  carry: 'Offer to carry it',
  guide: 'Show them the way',
  dontKnow: 'Say you don’t know',
  give: 'Give it to them',
  giveBack: 'Give it back',
  yours: 'Ask if it’s theirs',
  sorry: 'Say sorry',
  pay: 'Pay the fine',
  number: 'Ask for their number',
  part: 'Part ways here',
  dog: 'Ask to pet the dog',
  hello: 'Say hello',
  doing: 'Ask what they’re doing',
  name: 'Ask their name',
  bye: 'Say goodbye',
};

/** Why someone came up to the player, in English, for the language model. */
function wantsOf(town: Town, request: Request | null): string | null {
  if (!request) return null;
  switch (request.kind) {
    case 'carry':
      return 'what you carry is too heavy and you hoped they would help';
    case 'way':
      return `you are lost and asked them the way to ${placeName(request.place, [])}`;
    case 'thing':
      return `you wanted ${thingName(request.want, 'en').meaning} and hoped they had some`;
    case 'back':
      return `they took your ${thingName(town.things.all[request.thing].kind, 'en').meaning} and you want it back`;
    case 'yours':
      return `you found their ${thingName(town.things.all[request.thing].kind, 'en').meaning} and are giving it back`;
    case 'scold':
      return `you saw them do something wrong (${request.why}) and told them so`;
    case 'regular':
      return 'you see them often at this spot';
    case 'police':
      return `you are a police officer; someone reported that they ${request.why === 'kept' ? 'ran off with someone’s things' : request.why}`;
    default:
      return 'you felt like a chat';
  }
}

export function usePersonTalk({ subject, plan, town, player, sound, onTalked }: Options) {
  const language = subject.language;
  const [talking, setTalking] = useState<number | null>(null);
  const [log, setLog] = useState<Entry[]>([]);
  const [greeted, setGreeted] = useState(false);
  const [wronged, setWronged] = useState(false);
  const [typed, setTyped] = useState('');
  const [thinking, setThinking] = useState(false);
  const [, redraw] = useState(0);
  const history = useRef<ModelMessage[]>([]);
  const closeTimer = useRef<number | null>(null);

  const memoryOf = useCallback((id: number) => town.memory[id] ?? STRANGER, [town]);
  const nameOf = useCallback((id: number) => (memoryOf(id).knowName ? town.people[id]?.persona.name.latin ?? null : null), [memoryOf, town]);
  const person = talking !== null ? town.people[talking] : null;
  const memory = talking !== null ? memoryOf(talking) : STRANGER;

  const voice = useCallback(
    (id: number, phrase: Phrase) => {
      const p = town.people[id];
      sound?.say(phrase.say, p.persona.voice, language, () => ({ x: p.x, y: 1.6, z: p.z }), { near: true });
    },
    [town, sound, language],
  );

  /** They say it: in the log, aloud. */
  const theySay = useCallback(
    (id: number, phrase: Phrase) => {
      setLog((l) => [...l, { from: 'them', phrase }]);
      voice(id, phrase);
      history.current.push({ role: 'assistant', content: phrase.say });
    },
    [voice],
  );
  const youSay = (phrase: Phrase) => {
    setLog((l) => [...l, { from: 'you', phrase }]);
    history.current.push({ role: 'user', content: phrase.say });
  };

  const close = useCallback(() => {
    if (closeTimer.current) window.clearTimeout(closeTimer.current);
    closeTimer.current = null;
    if (talking !== null) {
      town.hold(talking, 0);
      town.remember(talking, { met: true });
    }
    setTalking(null);
    setLog([]);
    setTyped('');
    history.current = [];
  }, [talking, town]);

  const closeSoon = useCallback(
    (ms = 2400) => {
      if (closeTimer.current) window.clearTimeout(closeTimer.current);
      closeTimer.current = window.setTimeout(close, ms);
    },
    [close],
  );

  /** Talks to someone: stopped by the player, or answering them (they came up with a request). */
  const open = useCallback(
    (id: number) => {
      const p = town.people[id];
      if (!p) return;
      setTalking(id);
      setGreeted(false);
      // The player just ran into them or hit them: they're not pleased.
      setWronged(town.happenings.some((h) => h.actor === 'player' && h.to === id && (h.what === 'bumped' || h.what === 'hit') && town.now - h.at < 30));
      history.current = [];
      onTalked();
      const said = town.lastWords.get(id);
      const asked = p.request && said && town.now - said.at < 20;
      town.hold(id, 600);
      if (asked) {
        // They asked already: that's where it starts.
        setLog([{ from: 'them', phrase: said.phrase }]);
        history.current.push({ role: 'assistant', content: said.phrase.say });
        return;
      }
      const errand = p.goals.find((g) => g.do === 'errand');
      const first = opening(language, { persona: p.persona, request: p.request, errandWhy: errand?.do === 'errand' ? errand.errand.why : undefined }, town.opinion(id, player.district), memoryOf(id).met > 0);
      setLog([{ from: 'them', phrase: first.phrase }]);
      voice(id, first.phrase);
      history.current.push({ role: 'assistant', content: first.phrase.say });
      if (first.busy) {
        // In a hurry, or not wanting to talk: they walk on.
        town.hold(id, 0);
        window.setTimeout(() => {
          town.remember(id, { met: true });
          setTalking((t) => (t === id ? null : t));
          setLog([]);
        }, 2600);
      }
    },
    [town, language, memoryOf, voice, onTalked, player],
  );

  /** What the town tells the game: someone helped, something to say. */
  const onTownEvent = useCallback(
    (event: TownEvent) => {
      if (event.kind === 'helped') {
        const store = useBoundStore.getState();
        store.addXp(HELP_XP);
        store.addShards(HELP_SHARDS);
        const { profile } = useBoundStore.getState();
        if (profile) void saveProfile(profile);
        const who = nameOf(event.id) ?? describe(town.people[event.id].persona);
        notify({ id: `helped-${event.id}`, kind: 'reward', title: `You helped ${who}`, text: `${event.what.replace(/^./, (c) => c.toUpperCase())}. +${HELP_XP} XP · +${HELP_SHARDS} shards` });
      } else if (event.kind === 'note') {
        notify({ id: `note-${event.text}`, kind: 'message', title: 'In the city', text: event.text });
      }
    },
    [nameOf, town],
  );

  const choose = (choice: Choice) => {
    if (talking === null || !person) return;
    const id = talking;
    const request = person.request;
    youSay(playerLine(language, choice));
    let reply: Phrase | null = null;
    let done = false;
    switch (choice) {
      case 'hello':
        setGreeted(true);
        reply = line(language, 'greet', 0);
        break;
      case 'yes':
        if (request?.kind === 'carry') {
          town.offerCarry(player, id, true);
          reply = line(language, 'accept', 1);
          done = true;
        } else reply = line(language, request?.kind === 'regular' ? 'again' : 'greet', 0);
        person.request = null;
        break;
      case 'no':
        reply = line(language, request?.kind === 'back' ? 'stop' : 'dontKnowReply', 0);
        if (request?.kind === 'back') town.remember(id, { fondness: -1.5, note: 'the player wouldn’t give back my things' });
        person.request = null;
        town.deed('declined', player);
        done = true;
        break;
      case 'carry': {
        const answer = town.offerCarry(player, id);
        reply = helpReply(language, answer, person.persona.seed);
        done = answer.yes;
        break;
      }
      case 'guide': {
        const yes = town.offerGuide(player, id);
        reply = yes ? line(language, 'lostFollow', 0) : line(language, 'declineWary', 0);
        done = true;
        break;
      }
      case 'dontKnow':
        reply = line(language, 'dontKnowReply', 0);
        person.request = null;
        done = true;
        break;
      case 'give':
      case 'yours': {
        const result = town.handTo(player, id);
        reply = result.phrase;
        done = result.taken;
        break;
      }
      case 'pay':
      case 'sorry':
      case 'giveBack': {
        if (request?.kind === 'police') {
          const result = town.police(player, id, choice);
          if (result.fine > 0 && choice === 'pay') {
            const store = useBoundStore.getState();
            // All they have, if it's not enough.
            store.spendShards(Math.min(result.fine, store.profile?.shards ?? result.fine));
            const { profile } = useBoundStore.getState();
            if (profile) void saveProfile(profile);
            notify({ id: 'fine', kind: 'message', title: 'Fined', text: `−${result.fine} shards` });
          }
          reply = result.phrase;
          done = result.done;
        } else if (choice === 'giveBack') {
          const result = town.handTo(player, id);
          reply = result.phrase;
          done = result.taken;
        } else if (choice === 'sorry') {
          const cross = town.opinion(id, player.district) < -2;
          reply = line(language, cross ? 'wary' : 'forgive', 0);
          if (!cross) town.remember(id, { fondness: 0.5, note: 'the player said sorry' });
          setWronged(false);
          person.request = null;
        }
        break;
      }
      case 'dog':
        town.pet(player, id);
        reply = town.lastWords.get(id)?.phrase ?? line(language, 'dogYes', 0);
        break;
      case 'doing':
        reply = line(language, town.purpose(id), 0);
        break;
      case 'name':
        reply = nameReply(language, person.persona);
        town.remember(id, { knowName: true });
        break;
      case 'number': {
        const yes = willGiveNumber(person.persona, memory, town.opinion(id, player.district));
        reply = line(language, yes ? 'numberYes' : 'numberNo', 0);
        if (yes) {
          town.remember(id, { number: true, knowName: true, note: 'I gave the player my phone number' });
          notify({ id: `number-${id}`, kind: 'done', title: 'New contact', text: `${person.persona.name.latin} is in your phone.` });
        }
        break;
      }
      case 'part':
        town.stopFollowing(id, player);
        reply = line(language, 'bye', 0);
        done = true;
        break;
      case 'bye':
        reply = line(language, 'bye', Math.floor(person.persona.seed * 3));
        done = true;
        break;
    }
    if (reply) theySay(id, reply);
    if (done) closeSoon(choice === 'bye' ? 1600 : 2600);
    redraw((k) => k + 1);
  };

  /** Anything the player types: the language model answers as them. */
  const say = async () => {
    const text = typed.trim();
    if (!text || talking === null || !person || thinking) return;
    const id = talking;
    setTyped('');
    youSay({ say: text, meaning: '' });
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
    const goal = town.lookingFor(id);
    const errand = person.goals.find((g) => g.do === 'errand');
    const prompt = personPrompt({
      persona: person.persona,
      memory,
      doing: town.purpose(id),
      goal: goal ? placeName(goal, plan.districts) : null,
      languageName: LANGUAGE_NAMES[language] ?? 'English',
      english: !language,
      subject: subject.name,
      words,
      placeName: errand?.do === 'errand' ? placeName(errand.errand.place, plan.districts) : null,
      theyHold: person.hands.map((t) => thingName(town.things.all[t].kind, 'en').meaning),
      playerHolds: player.holding !== null ? thingName(town.things.all[player.holding].kind, 'en').meaning : null,
      wants: wantsOf(town, person.request),
      recent: town.recentNear(id),
    });
    try {
      // Asked again if it just talked instead of answering in the shape; at worst, its plain words.
      const reply = await askInShape(
        async (again) => (await askModel([{ role: 'system', content: prompt }, ...history.current.slice(-10), ...(again ? [{ role: 'user' as const, content: again }] : [])], [], 500)).content ?? '',
        readReply,
        (words): ModelReply => ({ phrase: { say: words, meaning: '' }, action: 'none', place: null, feeling: 0, note: '' }),
      );
      if (!reply) throw new Error('They said nothing.');
      theySay(id, reply.phrase);
      town.remember(id, { fondness: reply.feeling, note: reply.note || undefined, knowName: reply.action === 'tell_name' });
      switch (reply.action) {
        case 'accept_help':
          if (town.lookingFor(id)) town.offerGuide(player, id, true);
          else if (player.holding === null) town.offerCarry(player, id, true);
          closeSoon(3000);
          break;
        case 'decline_help':
          if (person.request?.kind === 'carry') person.request = null;
          break;
        case 'follow':
          town.follow(id);
          closeSoon(3000);
          break;
        case 'stop_follow':
          town.stopFollowing(id, player);
          closeSoon(3000);
          break;
        case 'give_number':
          town.remember(id, { number: true, knowName: true });
          notify({ id: `number-${id}`, kind: 'done', title: 'New contact', text: `${person.persona.name.latin} is in your phone.` });
          break;
        case 'go':
          if (reply.place) town.sendTo(id, reply.place);
          closeSoon(3000);
          break;
        case 'ask_way':
          // They'd like to be shown: "Show them the way" is offered.
          if (reply.place) town.askWay(id, reply.place, player);
          break;
        case 'sit':
          town.sendTo(id, 'bench');
          closeSoon(3000);
          break;
        case 'give':
          town.giveToPlayer(player, id);
          break;
        case 'take':
          if (player.holding !== null) town.handTo(player, id);
          break;
        case 'drop':
          town.push(id, [{ do: 'drop' }]);
          town.hold(id, 600);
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

  useEffect(() => {
    if (talking === null) return;
    const onKey = (event: KeyboardEvent) => event.key === 'Escape' && close();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [talking, close]);
  useEffect(
    () => () => {
      if (closeTimer.current) window.clearTimeout(closeTimer.current);
    },
    [],
  );
  const scroller = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    scroller.current?.scrollTo({ top: scroller.current.scrollHeight });
  }, [log, thinking]);

  const writes = canWrite();
  const holdingThing = player.holding !== null ? town.things.all[player.holding] : null;
  const choices = person
    ? choicesFor(person, memory, {
        holding: holdingThing ? { kind: holdingThing.kind, theirs: holdingThing.owner === talking, someoneElses: typeof holdingThing.owner === 'number' && holdingThing.owner !== talking, litter: KINDS[holdingThing.kind].litter } : null,
        strain: talking !== null ? town.strain(talking) : 0,
        lookingFor: talking !== null && town.lookingFor(talking) !== null,
        greeted,
        wronged,
        hasDog: !!person.persona.look.dog,
        following: person.goals.some((g) => g.do === 'follow' && g.who === 'player'),
      })
    : [];
  const title = person ? (memory.knowName ? person.persona.name.latin : describe(person.persona).replace(/^./, (c) => c.toUpperCase())) : '';
  const addCard = (k: number) => {
    const entry = log[k];
    addFromChat({ front: entry.phrase.say, reading: entry.phrase.reading ?? '', back: entry.phrase.meaning, notes: 'Heard in the city.', mnemonic: '', tags: ['world'] }, subject, null);
    setLog((l) => l.map((e, i) => (i === k ? { ...e, added: true } : e)));
  };
  const label = (choice: Choice) => {
    if ((choice === 'give' || choice === 'giveBack' || choice === 'yours') && holdingThing) {
      const name = thingName(holdingThing.kind, language);
      return `${CHOICE_LABEL[choice]}: ${name.say}${name.meaning !== name.say ? ` (${name.meaning})` : ''}`;
    }
    return CHOICE_LABEL[choice];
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
                <LearnText text={entry.phrase.say} language={entry.from === 'them' || speaksLanguage(language) ? language : undefined} />
              </p>
              {entry.phrase.reading && entry.phrase.reading !== entry.phrase.say && <p className="city-dialog__reading">{entry.phrase.reading}</p>}
              {entry.phrase.meaning && entry.phrase.meaning !== entry.phrase.say && <p className="muted">{entry.phrase.meaning}</p>}
              {entry.from === 'them' && entry.phrase.meaning && entry.phrase.meaning !== entry.phrase.say && (
                <span className="city-talk__tools">
                  <button className="btn btn--ghost btn--small" title="Hear it again" onClick={() => voice(talking, entry.phrase)}>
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
          {choices.map((choice, k) => (
            <button key={choice} className={`btn btn--small ${k === 0 && choice !== 'doing' && choice !== 'bye' ? 'btn--primary' : ''}`} onClick={() => choose(choice)} title={playerLine(language, choice).say}>
              {label(choice)}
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

  // The beacon: where someone you carry for, or guide, is going.
  const carriedFor = town.carriedFor(player);
  const guided = town.people.findIndex((p) => p.goals.some((g) => g.do === 'follow' && g.who === 'player' && g.to));
  let target: { x: number; z: number } | null = null;
  if (carriedFor !== null) {
    const p = town.people[carriedFor];
    const errand = p.goals.find((g) => g.do === 'errand');
    target = errand?.do === 'errand' ? { x: errand.errand.place.x, z: errand.errand.place.z } : { x: p.x, z: p.z };
  } else if (guided >= 0) {
    const g = town.people[guided].goals.find((x) => x.do === 'follow');
    if (g?.do === 'follow' && g.to) target = { x: g.to.x, z: g.to.z };
  }

  // What the player is doing for people: in the language, its meaning under it.
  const tasks = town.tasks(player);
  const tracker: ReactNode = tasks.length ? (
    <div className="world-hud city-quest city-tasks" aria-live="polite">
      {tasks.map((task) => {
        const said =
          task.kind === 'guide' && task.place
            ? line(language, 'task_guide', 0, { place: town.placePhrase(task.place) })
            : line(language, task.kind === 'back' ? 'task_back' : 'task_carry', 0, { thing: thingName(task.thing ?? 'bag', language) });
        const who = nameOf(task.id) ?? describe(town.people[task.id].persona);
        return (
          <span key={`${task.kind}-${task.id}`} className="city-tasks__task" title={said.reading}>
            <span lang={language || undefined}>{said.say}</span>
            <small>
              {said.meaning} · {who}
            </small>
          </span>
        );
      })}
    </div>
  ) : null;

  return { open, panel, talkingTo: talking, onTownEvent, nameOf, target, close, tracker };
}
