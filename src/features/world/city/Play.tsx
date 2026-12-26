import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { Bus, BookmarkPlus, Check, CupSoda, Flag, MessageCircle, ShoppingBag, Sparkles, TrainFront, X } from 'lucide-react';
import { useBoundStore } from '../../../store/useBoundStore';
import type { Subject } from '../../../core/types/subject';
import { saveProfile, upsertCompanion } from '../../../lib/db';
import { notify } from '../../../lib/notify';
import { changeSettings } from '../../../lib/settings';
import { subtreeIds } from '../../../lib/study/decks';
import { CORRECTION_TAG, addFromChat } from '../../../lib/studyActions';
import type { CityPlan } from '../../../lib/world/city/plan';
import { drinks, signPhrase } from '../../../lib/world/city/encounters';
import type { Phrase } from '../../../lib/world/city/encounters';
import { NO_QUESTS, advance, objective, questsFor, quizQuestion } from '../../../lib/world/quests';
import type { Quest, QuestEvent, QuestLog } from '../../../lib/world/quests';
import { hoverOf, questLine } from '../../../lib/world/questLines';
import type { QuestLine, Slot } from '../../../lib/world/questLines';
import { QuestText } from './QuestText';
import type { Said } from '../../../lib/immersion';
import type { WorldPerson } from '../worldScene';
import type { PlayerState, Town } from '../../../lib/world/city/people/town';
import { KINDS, thingName } from '../../../lib/world/city/people/things';
import type { ThingKind } from '../../../lib/world/city/people/things';
import { line } from '../../../lib/world/city/people/lines';
import { heldOptions } from '../../../lib/world/city/people/verbs';
import type { CityAction, CityStatus } from './cityScene';
import type { CitySound } from './sound';
import { usePersonTalk } from './Talk';
import { TRAIN_FARE } from '../../../lib/world/city/phone';
import { counterMenu, greeting } from '../../../lib/world/city/interior';
import type { InteriorKind, MenuItem } from '../../../lib/world/city/interior';

/**
 * Playing in the city: what happens when the player uses what is near
 * (CityStatus.action), and the quests the companions give. What the city
 * says is in the language being learned (src/lib/world/city/encounters.ts);
 * the quests' rules are src/lib/world/quests.ts.
 */

/** What a drink costs, in shards. */
const DRINK_PRICE = KINDS.can.price ?? 5;
/** What a kiosk sells. */
const KIOSK: ThingKind[] = ['food', 'newspaper', 'flowers', 'can'];
/** How long a drink keeps you running faster, ms. */
const BOOST_MS = 60_000;

type Dialog =
  | { kind: 'sign'; phrase: Phrase; added: boolean }
  | { kind: 'vending' }
  | { kind: 'kiosk' }
  /** At the counter inside a café, a restaurant or a shop: who serves says hello, and what there is. */
  | { kind: 'counter'; at: InteriorKind; title: string; greeting: Phrase | null; items: MenuItem[] }
  | { kind: 'bus' }
  | { kind: 'train'; from: string }
  | { kind: 'companion'; id: string; name: string }
  | { kind: 'offer'; quest: Quest }
  | { kind: 'quiz'; to: string; name: string; question: { front: string; choices: string[]; answer: number }; picked: number | null }
  | { kind: 'note'; title: string; text: string }
  /** Someone's words in the language, then a note. */
  | { kind: 'said'; title: string; phrase: Phrase; text: string }
  /** Something a companion says, in the language, with its reading and meaning. */
  | { kind: 'says'; title: string; said: Said };

interface PlayOptions {
  subject: Subject;
  plan: CityPlan;
  /** The companions waiting in the districts, the first in district 1 and so on. */
  people: WorldPerson[];
  status: CityStatus | null;
  /** To her chat. */
  onTalk: (instanceId: string) => void;
  /** The people of the city, the player among them, and their sound. */
  town: Town;
  player: PlayerState;
  sound: CitySound | null;
  /** Off somewhere at once (the bus). */
  onTravel: (to: { x: number; z: number }) => void;
  /** The train stations (civic.ts), and going from one to another after a wait. */
  stations?: { id: string; name: Phrase; x: number; z: number }[];
  onJourney?: (to: { x: number; z: number }, label: string) => void;
}

export function useCityPlay({ subject, plan, people, status, onTalk, town, player, sound, onTravel, stations = [], onJourney }: PlayOptions) {
  const world = useBoundStore((s) => s.settings.world);
  const log: QuestLog = world.quests?.[subject.id] ?? NO_QUESTS;
  const quests = useMemo(
    () => questsFor(subject.id, plan.districts, people.map((p, i) => ({ id: p.id, name: p.name, district: i + 1 })), subject.language),
    [subject.id, subject.language, plan.districts, people],
  );
  const active = quests.find((q) => q.id === log.active?.id) ?? null;
  const [dialog, setDialog] = useState<Dialog | null>(null);
  const [boostUntil, setBoostUntil] = useState(0);
  // What the player holds (a mutable thing of the town; read at each render, every status).
  const holding = player.holding !== null ? town.things.all[player.holding] : null;

  const saveLog = useCallback(
    (next: QuestLog) => {
      const { world: now } = useBoundStore.getState().settings;
      changeSettings({ world: { ...now, quests: { ...now.quests, [subject.id]: next } } });
    },
    [subject.id],
  );

  /** Something happened: the active quest moves on, and pays when done. */
  const happened = useCallback(
    (event: QuestEvent) => {
      const now = useBoundStore.getState().settings.world.quests?.[subject.id] ?? NO_QUESTS;
      const quest = quests.find((q) => q.id === now.active?.id);
      if (!quest || !now.active) return;
      const result = advance(quest, now.active, event);
      if (!result.changed) return;
      if (!result.done) return saveLog({ ...now, active: result.progress });
      saveLog({ active: null, done: [...new Set([...now.done, quest.id])] });
      const store = useBoundStore.getState();
      store.addXp(quest.reward.xp);
      store.addShards(quest.reward.shards);
      store.updateAffection(quest.giver, quest.reward.bond);
      const { profile, companions } = useBoundStore.getState();
      if (profile) void saveProfile(profile);
      if (companions[quest.giver]) void upsertCompanion(companions[quest.giver]);
      notify({ id: 'quest', kind: 'reward', title: `Quest done: ${quest.title.meaning ?? quest.title.say}`, text: `+${quest.reward.xp} XP · +${quest.reward.shards} shards · ${quest.giverName} is closer to you.` });
    },
    [quests, subject.id, saveLog],
  );

  const district0 = status?.district ?? null;
  const talk = usePersonTalk({
    subject,
    plan,
    town,
    player,
    sound,
    // Talking to anyone counts, for "ask three people".
    onTalked: () => happened({ kind: 'asked', district: district0 }),
  });

  // Arriving in a district counts (a quest may send you there).
  const district = status?.district ?? null;
  const lastDistrict = useRef<number | null>(null);
  useEffect(() => {
    if (district !== null && district !== lastDistrict.current) happened({ kind: 'arrived', district });
    lastDistrict.current = district;
  }, [district, happened]);

  const onAction = useCallback(
    (action: CityAction) => {
      switch (action.kind) {
        case 'talk':
          setDialog({ kind: 'companion', id: action.id, name: action.name });
          break;
        case 'person':
          setDialog(null);
          talk.open(action.id);
          break;
        case 'buy':
          setDialog({ kind: action.from === 'kiosk' ? 'kiosk' : 'vending' });
          break;
        case 'used':
          // A drink: running faster for a while.
          if (action.was === 'can') setBoostUntil(Date.now() + BOOST_MS);
          break;
        case 'bus':
          setDialog({ kind: 'bus' });
          break;
        case 'note':
          setDialog({ kind: 'note', title: action.title ?? 'In the city', text: action.text });
          break;
        case 'stole': {
          const store = useBoundStore.getState();
          store.addShards(action.amount);
          const { profile } = useBoundStore.getState();
          if (profile) void saveProfile(profile);
          break;
        }
        case 'arrested':
        case 'hospital': {
          // Taken there: the police station, or the hospital (and its bill).
          const where = town.civic.find((c) => c.kind === (action.kind === 'arrested' ? 'police' : 'hospital'));
          const store = useBoundStore.getState();
          const cost = action.kind === 'arrested' ? action.fine : 15;
          const paid = Math.min(cost, store.profile?.shards ?? 0);
          if (paid > 0) store.spendShards(paid);
          const { profile } = useBoundStore.getState();
          if (profile) void saveProfile(profile);
          if (where) onTravel({ x: where.x, z: where.z });
          const place = where ? `${where.name.say}${where.name.meaning !== where.name.say ? ` (${where.name.meaning})` : ''}` : '';
          if (action.kind === 'arrested') setDialog({ kind: 'note', title: place || 'The police station', text: `You spent a while at the station, and paid a fine of ${paid} shards.` });
          else setDialog({ kind: 'said', title: place || 'The hospital', phrase: line(subject.language, 'nurse', 0), text: `${action.why === 'fight' ? 'You were knocked out in a fight.' : 'A car hit you.'} You were brought here, and you're fine. The bill: ${paid} shards.` });
          break;
        }
        case 'counter': {
          const hello = greeting(action.at, subject.language);
          const title = action.name ? `${action.name.say}${action.name.meaning !== action.name.say ? ` (${action.name.meaning})` : ''}` : '';
          const items = counterMenu(action.at, subject.language);
          if (items.length) setDialog({ kind: 'counter', at: action.at, title: title || (action.at === 'shop' ? 'The till' : 'The counter'), greeting: hello, items });
          else if (hello)
            setDialog({
              kind: 'said',
              title: title || (action.at === 'police' ? 'The front desk' : 'Reception'),
              phrase: hello,
              text: action.at === 'police' ? 'Nothing to report today? The officer nods: take care out there.' : 'No appointment needed: you’re fine. Rest on the benches a while if you like.',
            });
          break;
        }
        case 'read':
          setDialog({ kind: 'sign', phrase: signPhrase(action.text, subject.language), added: false });
          happened({ kind: 'read' });
          break;
        default:
          // Sitting down and standing up are the scene's.
          break;
      }
    },
    [subject.language, happened, talk, town, onTravel],
  );

  /** Bought: into the player's hands (if they are free), paid in shards. */
  const buy = (kind: ThingKind, variant: number, name: Phrase) => {
    const price = KINDS[kind].price ?? 1;
    if (player.holding !== null) {
      setDialog({ kind: 'note', title: 'Your hands are full', text: 'Put down (Q), give away or throw away (in a bin) what you hold first.' });
      return;
    }
    if (!useBoundStore.getState().spendShards(price)) {
      setDialog({ kind: 'note', title: 'Not enough shards', text: `It costs ${price} shards. Quests, reviews and helping people earn them.` });
      return;
    }
    const { profile } = useBoundStore.getState();
    if (profile) void saveProfile(profile);
    town.bought(player, kind, variant);
    if (kind === 'can') happened({ kind: 'bought' });
    const use = heldOptions(kind).find((o) => o.verb === 'use');
    setDialog({ kind: 'note', title: `${name.say}${name.reading ? ` (${name.reading})` : ''}`, text: `${name.meaning}: yours now.${use ? ` ${use.label} with ${use.key}${kind === 'can' ? ' (you run faster for a minute)' : ''}, or give it to someone.` : ' Give it to someone (G), or put it down (Q).'}` });
  };

  const quiz = (to: string, name: string) => {
    const { cards, decks } = useBoundStore.getState();
    const inDeck = subtreeIds(decks, subject.deckId);
    const question = quizQuestion(Object.values(cards).filter((c) => inDeck.has(c.deckId) && !c.tags.includes(CORRECTION_TAG)), Math.random);
    setDialog(question ? { kind: 'quiz', to, name, question, picked: null } : { kind: 'note', title: 'Nothing to ask yet', text: 'Add a few cards to this subject’s deck first: the quiz comes from them.' });
  };

  // Where the beacon stands.
  const target = useMemo(() => {
    if (!active || !log.active) return null;
    const where = objective(active, log.active, plan.districts, subject.language).target;
    if (!where) return null;
    if ('district' in where) return plan.districts[where.district] ?? null;
    if ('person' in where) return people.find((p) => p.id === where.person) ?? null;
    const from = status ?? { x: 0, z: 0 };
    const machines = plan.props.filter((p) => p.piece === 'vending');
    return machines.reduce<{ x: number; z: number } | null>((best, m) => (!best || Math.hypot(m.x - from.x, m.z - from.z) < Math.hypot(best.x - from.x, best.z - from.z) ? m : best), null);
    // Only when the quest moves on, or roughly when the player does (for the nearest machine).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active, log.active, plan, people, Math.round((status?.x ?? 0) / 20), Math.round((status?.z ?? 0) / 20)]);
  // Helping someone comes first: their car, or where you are taking them.
  const targetPoint = talk.target ?? (target ? { x: target.x, z: target.z } : null);

  // Inside the quests the text is in the language being learned, with its reading and meaning (questLines.ts).
  const lang = subject.language;
  const says = (key: QuestLine, slots?: Record<string, Slot | undefined>, under = false) => <QuestText said={questLine(lang, key, slots)} language={lang} under={under} />;
  const quest: ReactNode =
    active && log.active ? (
      <div className="world-hud city-quest" aria-live="polite">
        <span className="city-quest__title">
          <Flag size={12} /> <QuestText said={active.title} language={lang} />
        </span>
        <QuestText said={objective(active, log.active, plan.districts, lang).said} language={lang} under />
      </div>
    ) : null;
  // The quest, and what the player is doing for people, one under the other.
  const tracker: ReactNode =
    quest || talk.tracker ? (
      <div className="city-trackers">
        {quest}
        {talk.tracker}
      </div>
    ) : null;

  const close = () => setDialog(null);
  // Escape closes what the city said.
  useEffect(() => {
    if (!dialog) return;
    const onKey = (event: KeyboardEvent) => event.key === 'Escape' && setDialog(null);
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [dialog]);
  let panel: ReactNode = null;
  if (dialog) {
    const frame = (title: ReactNode, body: ReactNode, actions: ReactNode) => (
      <div className="city-dialog" role="dialog" aria-label="In the city">
        <button className="city-dialog__close" aria-label="Close" onClick={close}>
          <X size={15} />
        </button>
        <div className="city-dialog__title">{title}</div>
        <div className="city-dialog__body">{body}</div>
        {actions && <div className="city-dialog__actions">{actions}</div>}
      </div>
    );
    const said = (phrase: Phrase | Said) => (
      <>
        <p className="city-dialog__say" lang={subject.language || undefined}>
          {phrase.say}
        </p>
        {phrase.reading && phrase.reading !== phrase.say && <p className="city-dialog__reading">{phrase.reading}</p>}
        {phrase.meaning && phrase.meaning !== phrase.say && <p className="muted">{phrase.meaning}</p>}
      </>
    );
    switch (dialog.kind) {
      case 'sign':
        panel = frame(
          'A shop sign',
          said(dialog.phrase),
          <button
            className="btn btn--small"
            disabled={dialog.added}
            onClick={() => {
              addFromChat({ front: dialog.phrase.say, reading: dialog.phrase.reading ?? '', back: dialog.phrase.meaning, notes: 'Read on a shop sign in the city.', mnemonic: '', tags: ['world'] }, subject, null);
              setDialog({ ...dialog, added: true });
            }}
          >
            {dialog.added ? <Check size={13} /> : <BookmarkPlus size={13} />} {dialog.added ? 'In your deck' : 'Add to my deck'}
          </button>,
        );
        break;
      case 'vending':
        panel = frame(
          <>
            <CupSoda size={14} /> A vending machine · {DRINK_PRICE} shards
          </>,
          <div className="city-dialog__choices">
            {drinks(subject.language).map((drink, k) => (
              <button key={drink.say} className="btn btn--small" onClick={() => buy('can', k, drink)} title={drink.meaning}>
                <span lang={subject.language || undefined}>{drink.say}</span>
              </button>
            ))}
          </div>,
          <span className="muted">Which is which? Read them: hover for a hint.</span>,
        );
        break;
      case 'kiosk':
        panel = frame(
          <>
            <ShoppingBag size={14} /> A kiosk
          </>,
          <div className="city-dialog__choices">
            {KIOSK.map((kind, k) => {
              const name = kind === 'food' ? line(subject.language, 'items', k + 1) : thingName(kind, subject.language);
              return (
                <button key={kind} className="btn btn--small" onClick={() => buy(kind, k + 1, name)} title={name.meaning}>
                  <span lang={subject.language || undefined}>{name.say}</span> · {KINDS[kind].price} shards
                </button>
              );
            })}
          </div>,
          <span className="muted">Hover for what each is. Flowers make a nice present.</span>,
        );
        break;
      case 'counter':
        panel = frame(
          <>
            <ShoppingBag size={14} /> {dialog.title}
          </>,
          <>
            {dialog.greeting && said(dialog.greeting)}
            <div className="city-dialog__choices">
              {dialog.items.map((item) => (
                <button key={`${item.kind}${item.variant}`} className="btn btn--small" onClick={() => buy(item.kind, item.variant, item.name)} title={item.name.meaning}>
                  <span lang={subject.language || undefined}>{item.name.say}</span> · {KINDS[item.kind].price} shards
                </button>
              ))}
            </div>
          </>,
          <span className="muted">Hover for what each is.</span>,
        );
        break;
      case 'bus':
        panel = frame(
          <>
            <Bus size={14} /> The bus is here. Where to?
          </>,
          <div className="city-dialog__choices">
            {plan.districts.map((district) => (
              <button key={`${district.x},${district.z}`} className="btn btn--small" onClick={() => { onTravel(district.arrive); close(); }}>
                {district.name}
              </button>
            ))}
          </div>,
          <button className="btn btn--small" onClick={close}>Not now</button>,
        );
        break;
      case 'train': {
        const from = stations.find((s) => s.id === dialog.from);
        panel = frame(
          <>
            <TrainFront size={14} /> {from ? `${from.name.say}${from.name.reading && from.name.reading !== from.name.say ? ` (${from.name.reading})` : ''}` : 'The station'} · Where to? · {TRAIN_FARE} shards
          </>,
          <div className="city-dialog__choices">
            {stations
              .filter((s) => s.id !== dialog.from)
              .map((s) => (
                <button
                  key={s.id}
                  className="btn btn--small"
                  title={s.name.meaning}
                  onClick={() => {
                    if (!useBoundStore.getState().spendShards(TRAIN_FARE)) {
                      setDialog({ kind: 'note', title: 'Not enough shards', text: `A ticket costs ${TRAIN_FARE} shards. Quests, reviews and helping people earn them.` });
                      return;
                    }
                    const { profile } = useBoundStore.getState();
                    if (profile) void saveProfile(profile);
                    close();
                    const to = { x: s.x, z: s.z };
                    if (onJourney) onJourney(to, `The train to ${s.name.say}`);
                    else onTravel(to);
                  }}
                >
                  <span lang={subject.language || undefined}>{s.name.say}</span>
                  {s.name.reading && s.name.reading !== s.name.say && <span className="muted"> {s.name.reading}</span>} · {s.name.meaning}
                </button>
              ))}
          </div>,
          <button className="btn btn--small" onClick={close}>Not now</button>,
        );
        break;
      }
      case 'companion': {
        const mine = quests.find((q) => q.giver === dialog.id);
        const step = active && log.active ? active.steps[log.active.step] : null;
        const forHer = step && 'to' in step && step.to === dialog.id ? step : null;
        const options: ReactNode[] = [
          <button key="chat" className="btn btn--small" onClick={() => onTalk(dialog.id)}>
            <MessageCircle size={13} /> {says('chatWith', { name: dialog.name })}
          </button>,
        ];
        if (forHer?.kind === 'give') {
          options.unshift(
            <button
              key="give"
              className="btn btn--small btn--primary"
              disabled={holding?.kind !== 'can'}
              title={holding?.kind !== 'can' ? hoverOf(questLine(lang, 'buyFirst')) : undefined}
              onClick={() => {
                if (!holding) return;
                holding.gone = true;
                holding.heldBy = null;
                player.holding = null;
                happened({ kind: 'gave', to: dialog.id });
                setDialog({ kind: 'says', title: dialog.name, said: questLine(subject.language, 'thanks') });
              }}
            >
              <CupSoda size={13} /> {says('giveDrink')}
            </button>,
          );
        } else if (forHer?.kind === 'return') {
          options.unshift(
            <button key="back" className="btn btn--small btn--primary" onClick={() => { happened({ kind: 'talked', to: dialog.id }); setDialog({ kind: 'says', title: dialog.name, said: questLine(subject.language, 'didIt') }); }}>
              <Check size={13} /> {says('tellHow')}
            </button>,
          );
        } else if (forHer?.kind === 'quiz') {
          options.unshift(
            <button key="quiz" className="btn btn--small btn--primary" onClick={() => quiz(dialog.id, dialog.name)}>
              <Sparkles size={13} /> {says('quizMe')}
            </button>,
          );
        } else if (mine && !log.active && !log.done.includes(mine.id)) {
          options.unshift(
            <button key="need" className="btn btn--small btn--primary" onClick={() => setDialog({ kind: 'offer', quest: mine })}>
              <Flag size={13} /> {says('needAnything')}
            </button>,
          );
        }
        const busy = log.active && active && active.giver !== dialog.id ? <p className="muted">{says('busy', { title: active.title, name: active.giverName }, true)}</p> : null;
        const thanks = mine && log.done.includes(mine.id) ? <p className="muted">{says('helpedAlready', {}, true)}</p> : null;
        panel = frame(dialog.name, busy ?? thanks, options);
        break;
      }
      case 'offer':
        panel = frame(
          <>
            <Flag size={14} /> <QuestText said={dialog.quest.title} language={lang} under />
          </>,
          <>
            {said(dialog.quest.intro)}
            <p className="muted">{says('reward', { xp: dialog.quest.reward.xp, shards: dialog.quest.reward.shards }, true)}</p>
          </>,
          <>
            <button className="btn btn--small btn--primary" onClick={() => { saveLog({ ...log, active: { id: dialog.quest.id, step: 0, count: 0 } }); close(); }}>
              {says('accept')}
            </button>
            <button className="btn btn--small" onClick={close}>
              {says('notNow')}
            </button>
          </>,
        );
        break;
      case 'quiz': {
        const { question, picked } = dialog;
        panel = frame(
          <>
            <Sparkles size={14} /> {says('asks', { name: dialog.name })}
          </>,
          <>
            <p className="city-dialog__say" lang={subject.language || undefined}>
              {question.front}
            </p>
            <div className="city-dialog__choices">
              {question.choices.map((choice, i) => (
                <button
                  key={choice}
                  className={`btn btn--small ${picked !== null && i === question.answer ? 'btn--primary' : ''} ${picked === i && i !== question.answer ? 'city-dialog__wrong' : ''}`}
                  disabled={picked !== null}
                  onClick={() => {
                    setDialog({ ...dialog, picked: i });
                    happened({ kind: 'quizzed', to: dialog.to, right: i === question.answer });
                  }}
                >
                  {choice}
                </button>
              ))}
            </div>
          </>,
          picked !== null && (
            <button
              className="btn btn--small"
              onClick={() => {
                const still = useBoundStore.getState().settings.world.quests?.[subject.id]?.active;
                if (still) quiz(dialog.to, dialog.name);
                else close();
              }}
            >
              {says(picked === question.answer ? 'right' : 'notQuite')} {says('next')}
            </button>
          ),
        );
        break;
      }
      case 'note':
        panel = frame(dialog.title, <p>{dialog.text}</p>, <button className="btn btn--small" onClick={close}>OK</button>);
        break;
      case 'said':
        panel = frame(
          dialog.title,
          <>
            {said(dialog.phrase)}
            <p>{dialog.text}</p>
          </>,
          <button className="btn btn--small" onClick={close}>OK</button>,
        );
        break;
      case 'says':
        panel = frame(dialog.title, said(dialog.said), <button className="btn btn--small" onClick={close}>{says('ok')}</button>);
        break;
    }
  }

  if (!panel) panel = talk.panel;
  return {
    onAction,
    target: targetPoint,
    boostUntil,
    tracker,
    panel,
    dialogOpen: dialog !== null || talk.talkingTo !== null,
    closeDialog: () => {
      close();
      talk.close();
    },
    onTownEvent: talk.onTownEvent,
    nameOf: talk.nameOf,
    /** At a station: where to? */
    openTrain: (from: string) => setDialog({ kind: 'train', from }),
  };
}
