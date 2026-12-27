import { LearnText } from '../../words/LearnText';
import { genderNote } from '../../../lib/gender';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { ArrowLeft, BookmarkPlus, CarTaxiFront, Check, ContactRound, Map as MapIcon, MessageCircle, Phone as PhoneIcon, PhoneOff, Search, Send, Smartphone, Users, X } from 'lucide-react';
import { useBoundStore } from '../../../store/useBoundStore';
import { builtInArt } from '../../../data/companionArt';
import { artSrc } from '../../../lib/artUrl';
import { canWrite } from '../../../lib/barScript';
import { getCurrentActivity } from '../../../lib/companionStatus';
import { saveProfile } from '../../../lib/db';
import { askModel } from '../../../lib/harness/model';
import { askInShape } from '../../../lib/world/city/people/shape';
import type { ModelMessage } from '../../../lib/harness/loop';
import { resolvePersona } from '../../../lib/personaResolver';
import { addFromChat } from '../../../lib/studyActions';
import { LANGUAGE_NAMES } from '../../../core/types/subject';
import type { Subject } from '../../../core/types/subject';
import type { Phrase } from '../../../lib/world/city/encounters';
import { searchPlaces } from '../../../lib/world/city/names';
import type { MapPlace } from '../../../lib/world/city/names';
import { busyAt, busyWith, cabFare, callPrompt, companionContacts, kerbNear, messagesFor, phoneLine, picksUp, readCall, townContacts } from '../../../lib/world/city/phone';
import type { Contact } from '../../../lib/world/city/phone';
import { describe } from '../../../lib/world/city/people/persona';
import { STRANGER } from '../../../lib/world/city/people/talk';
import type { PlayerState, Town } from '../../../lib/world/city/people/town';
import type { CityStatus } from './cityScene';
import type { SceneExtras } from './extras';
import type { CitySound } from './sound';
import { Said } from './CityMap';
import './phone.css';

/**
 * The player's phone (P, or the button): the map; a cab, to a place or a
 * district, that comes to the kerb and is paid by the distance; the
 * contacts (your companions, and the people of the city who gave you their
 * number), to call (in the language, with the language model, as who they
 * are: someone busy may not pick up) or to invite out: a person of the
 * town walks over and along with you, a companion appears beside you, and
 * you can go to a café or the park together; and the day's texts. The rules
 * are src/lib/world/city/phone.ts.
 */

type App = 'home' | 'cab' | 'contacts' | 'messages' | 'call';

interface Entry {
  from: 'them' | 'you' | 'note';
  phrase: Phrase;
  added?: boolean;
}

interface Convo {
  contact: Contact;
  /** On the phone, or together somewhere (its name, in English). */
  together: string | null;
  state: 'ringing' | 'talking' | 'missed';
  log: Entry[];
}

interface Hangout {
  contact: Contact;
  /** On the way (`sent`: walking up to you now), or with you. */
  phase: 'coming' | 'with';
  sent: boolean;
  /** Where they are going together. */
  to: MapPlace | null;
}

const DOING: Record<string, string> = {
  doing_home: 'at home',
  doing_work: 'at work',
  doing_school: 'at school',
  doing_thirst: 'out getting a drink',
  doing_hunger: 'out getting something to eat',
  doing_rest: 'taking a break',
  doing_shop: 'out shopping',
  doing_social: 'out with a friend',
  doing_lost: 'trying to find a place in town',
  doing_pickup: 'picking up something you dropped',
};

interface PhoneOptions {
  subject: Subject;
  town: Town;
  player: PlayerState;
  sound: CitySound | null;
  extras: SceneExtras;
  places: MapPlace[];
  status: CityStatus | null;
  onOpenMap: (mode: 'browse' | 'cab') => void;
  /** Somewhere after a fade (`to` null: just the fade), `label` on the screen. */
  onJourney: (to: { x: number; z: number } | null, label: string, ms?: number) => void;
  onDestination: (place: MapPlace | null) => void;
}

export function usePhone({ subject, town, player, sound, extras, places, status, onOpenMap, onJourney, onDestination }: PhoneOptions) {
  const language = subject.language;
  const [open, setOpen] = useState(false);
  const [app, setApp] = useState<App>('home');
  const [convo, setConvo] = useState<Convo | null>(null);
  const [thinking, setThinking] = useState(false);
  const [typed, setTyped] = useState('');
  const [hang, setHang] = useState<Hangout | null>(null);
  const [cab, setCab] = useState<{ place: MapPlace; fare: number } | null>(null);
  /** In the cab, on the way there. */
  const [riding, setRiding] = useState<MapPlace | null>(null);
  const [query, setQuery] = useState('');
  const [answered, setAnswered] = useState<Record<string, 'yes' | 'no'>>({});
  const [hint, setHint] = useState<string | null>(null);
  const history = useRef<ModelMessage[]>([]);
  // For what happens later (a timer, an effect): what is now.
  const hangRef = useRef(hang);
  hangRef.current = hang;
  const convoRef = useRef(convo);
  convoRef.current = convo;
  const timers = useRef<number[]>([]);
  const later = useCallback((ms: number, fn: () => void) => {
    timers.current.push(window.setTimeout(fn, ms));
  }, []);
  useEffect(() => () => timers.current.forEach((t) => window.clearTimeout(t)), []);
  useEffect(() => {
    if (!hint) return;
    const t = window.setTimeout(() => setHint(null), 3500);
    return () => window.clearTimeout(t);
  }, [hint]);

  // --- Who is in the contacts. ---
  const owned = useBoundStore((s) => s.companions);
  const procedural = useBoundStore((s) => s.proceduralCharacters);
  const characterArt = useBoundStore((s) => s.characterArt);
  const companions = useMemo(
    () =>
      Object.values(owned).flatMap((c) => {
        const persona = resolvePersona(c.characterId, procedural);
        if (!persona) return [];
        const art = builtInArt(c.characterId);
        return [{ instanceId: c.instanceId, name: persona.displayName, characterId: c.characterId, persona, sprite: art?.sprite ?? artSrc(characterArt[c.characterId]?.spriteImagePath), avatar: art?.avatar ?? artSrc(characterArt[c.characterId]?.spriteImagePath) }];
      }),
    [owned, procedural, characterArt],
  );
  const companionOf = (contact: Contact) => companions.find((c) => c.instanceId === contact.instance);
  // The town's memory changes as the player plays: read again when the phone opens.
  const contacts = useMemo(
    () => [...companionContacts(companions), ...townContacts(town.memory, town.people, (p) => describe(p.persona))],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [companions, town, open, app],
  );

  // --- Saying things. ---
  const voice = useCallback(
    (contact: Contact, phrase: Phrase) => {
      if (contact.person === undefined) return;
      const p = town.people[contact.person];
      sound?.say(phrase.say, p.persona.voice, language, () => ({ x: player.x, y: 1.6, z: player.z }), { near: true });
    },
    [town, sound, language, player],
  );
  const push = (entry: Entry) => setConvo((c) => (c ? { ...c, log: [...c.log, entry] } : c));
  const theySay = (contact: Contact, phrase: Phrase) => {
    push({ from: 'them', phrase });
    history.current.push({ role: 'assistant', content: phrase.say });
    voice(contact, phrase);
  };
  const youSay = (phrase: Phrase) => {
    push({ from: 'you', phrase });
    history.current.push({ role: 'user', content: phrase.say });
  };

  const busyOf = useCallback(
    (contact: Contact) => (contact.person !== undefined ? busyWith(town.purpose(contact.person)) : busyAt(new Date().getHours())),
    [town],
  );

  // --- Hanging out. ---
  const startHangout = useCallback(
    (contact: Contact) => {
      setHang({ contact, phase: 'coming', to: null, sent: false });
      if (contact.person !== undefined) {
        const id = contact.person;
        // From across the city they come by bus: off it round the corner, then up to you on foot.
        later(6000, () => {
          if (hangRef.current?.contact.key !== contact.key) return;
          const p = town.people[id];
          if (Math.hypot(p.x - player.x, p.z - player.z) > 40) {
            const back = { x: player.x - Math.sin(player.facing) * 22, z: player.z - Math.cos(player.facing) * 22 };
            const at = town.streets.point(town.streets.nearest(back.x, back.z));
            p.x = at.x;
            p.z = at.z;
          }
          town.push(id, [
            { do: 'approach', who: 'player', request: { kind: 'say', phrase: phoneLine(language, 'arrived') }, until: town.now + 120 },
            { do: 'follow', who: 'player', until: town.now + 1200 },
          ]);
          setHang((h) => (h?.contact.key === contact.key ? { ...h, sent: true } : h));
        });
      } else {
        const her = companionOf(contact);
        // She is on her way: there in a moment.
        later(2500, () => {
          extras.guest = { id: contact.key, name: contact.name, characterId: her?.characterId ?? '', sprite: her?.sprite ?? null };
          setHang((h) => (h?.contact.key === contact.key ? { ...h, phase: 'with' } : h));
          setHint(`${contact.name} is here.`);
        });
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [town, language, extras, later, companions, player],
  );

  const endHangout = useCallback(
    (sayBye: boolean) => {
      const h = hangRef.current;
      setHang(null);
      extras.more = [];
      if (!h) return;
      if (h.contact.person !== undefined) {
        const id = h.contact.person;
        // They stop walking with you (and stop coming, if they were on their way).
        town.stopFollowing(id, player);
        town.people[id].goals = town.people[id].goals.filter((g) => !(g.do === 'approach' && g.who === 'player'));
        if (sayBye) {
          town.sayPhrase(id, phoneLine(language, 'bye'));
          town.remember(id, { fondness: 0.3, met: true, note: 'we spent some time together' });
        }
      } else {
        extras.guest = null;
        if (sayBye) setHint(`${h.contact.name}: “${phoneLine(language, 'bye').say}”`);
      }
    },
    [town, language, extras, player],
  );

  // Someone of the town on their way, then with you; gone if they gave up or lost you.
  useEffect(() => {
    if (!hang || hang.contact.person === undefined || !hang.sent) return;
    const p = town.people[hang.contact.person];
    const coming = p.goals.some((g) => g.do === 'approach' && g.who === 'player');
    const following = p.goals.some((g) => g.do === 'follow' && g.who === 'player');
    if (hang.phase === 'coming' && !coming) {
      if (following) setHang({ ...hang, phase: 'with' });
      else {
        setHint(`${hang.contact.name} couldn’t make it.`);
        endHangout(false);
      }
    } else if (hang.phase === 'with' && !following && !convo?.together) {
      setHint(`${hang.contact.name} went on their way.`);
      endHangout(false);
    }
  }, [status, hang, town, convo, endHangout]);

  // Where to go together: E there goes in.
  useEffect(() => {
    const to = hang?.to;
    extras.more = to ? [{ id: 'together', label: to.kind === 'park' ? 'Walk in the park together' : `Go in together: ${to.name.say}`, x: to.door.x, z: to.door.z, within: 7 }] : [];
  }, [hang, extras]);

  const goTogether = (kind: 'cafe' | 'park') => {
    if (!hang) return;
    const from = status ?? player;
    const near = places.filter((p) => p.kind === kind).sort((a, b) => Math.hypot(a.x - from.x, a.z - from.z) - Math.hypot(b.x - from.x, b.z - from.z))[0];
    if (!near) return;
    setHang({ ...hang, to: near });
    onDestination(near);
    const line = phoneLine(language, kind);
    setHint(`You: “${line.say}” (${line.meaning})`);
  };

  // --- A conversation: on the phone, or together. ---
  const factsFor = (contact: Contact, together: string | null) => {
    const languageName = LANGUAGE_NAMES[language] ?? 'English';
    if (contact.person !== undefined) {
      const p = town.people[contact.person].persona;
      const m = town.memory[contact.person] ?? STRANGER;
      return {
        name: `${p.name.latin}${p.name.say !== p.name.latin ? ` (${p.name.say})` : ''}`,
        about: `A ${p.age}-year-old ${p.gender === 'f' ? 'woman' : 'man'} in the city: ${p.life}. You are ${p.temper}.`,
        doing: together ? 'having a nice time' : (DOING[town.purpose(contact.person)] ?? 'going about your day'),
        memory: `You have met the player ${m.met} time(s); ${m.fondness >= 2 ? 'you like them' : 'you find them nice'}.${m.notes.length ? ` You remember: ${m.notes.join('; ')}.` : ''}`,
        languageName,
        english: !language,
        subject: subject.name,
        together,
      };
    }
    const her = companionOf(contact);
    return {
      name: contact.name,
      about: her ? `${her.persona.personality} The way you speak: ${her.persona.speechStyle}${genderNote(her.persona)}` : '',
      doing: together ? 'out with the player' : her ? getCurrentActivity(her.persona.dailyRoutine).replace(/^you are /i, '').replace(/\.$/, '') : 'at home',
      memory: 'The player is someone you know well and care about.',
      languageName,
      english: !language,
      subject: subject.name,
      together,
    };
  };

  /** Calls them; `inviting`: to ask them out as soon as they pick up. */
  const dial = (contact: Contact, inviting = false) => {
    history.current = [];
    setConvo({ contact, together: null, state: 'ringing', log: [] });
    setApp('call');
    later(1800 + Math.random() * 1200, () => {
      const fond = contact.person !== undefined ? (town.memory[contact.person]?.fondness ?? 0) : 3;
      const c = convoRef.current;
      if (!c || c.contact.key !== contact.key || c.state !== 'ringing') return;
      if (!picksUp(busyOf(contact), fond, Math.random())) {
        setConvo({ ...c, state: 'missed' });
        return;
      }
      const hello = phoneLine(language, 'hello');
      history.current.push({ role: 'assistant', content: hello.say });
      voice(contact, hello);
      setConvo({ ...c, state: 'talking', log: [{ from: 'them', phrase: hello }] });
      if (inviting) later(900, () => inviteTo(contact));
    });
  };

  const hangUp = () => {
    setConvo(null);
    setTyped('');
    setApp((a) => (a === 'call' ? 'contacts' : a));
  };

  /** Asking them to come out now: yes if they are free enough. */
  const inviteTo = (contact: Contact) => {
    if (convoRef.current?.contact.key !== contact.key) return;
    youSay(phoneLine(language, 'invite'));
    const fond = contact.person !== undefined ? (town.memory[contact.person]?.fondness ?? 0) : 3;
    const yes = !hangRef.current && busyOf(contact) < 0.7 && Math.random() < 0.55 + fond * 0.12;
    later(900, () => {
      theySay(contact, phoneLine(language, yes ? 'accept' : 'decline'));
      if (yes) {
        startHangout(contact);
        later(3200, hangUp);
      }
    });
  };

  const say = async () => {
    const text = typed.trim();
    if (!convo || !text || thinking) return;
    const { contact, together } = convo;
    setTyped('');
    youSay({ say: text, meaning: '' });
    setThinking(true);
    try {
      const prompt = callPrompt(factsFor(contact, together));
      // Asked again if it just talked instead of answering in the shape; at worst, its plain words.
      const reply = await askInShape(
        async (again) => (await askModel([{ role: 'system', content: prompt }, ...history.current.slice(-10), ...(again ? [{ role: 'user' as const, content: again }] : [])], [], 400)).content ?? '',
        readCall,
        (words) => ({ phrase: { say: words, meaning: '' }, action: 'none' as const }),
      );
      if (!reply) throw new Error('They said nothing.');
      theySay(contact, reply.phrase);
      if (contact.person !== undefined) town.remember(contact.person, { note: together ? `we were at ${together} together` : undefined });
      if (reply.action === 'come' && !hang && !together) {
        startHangout(contact);
        later(3200, hangUp);
      } else if (reply.action === 'bye') later(2000, together ? () => leaveTogether() : hangUp);
    } catch (err) {
      push({ from: 'note', phrase: { say: '…', meaning: `(No answer: ${err instanceof Error ? err.message : String(err)})` } });
    } finally {
      setThinking(false);
    }
  };

  const leaveTogether = () => {
    setConvo(null);
    setHang((h) => (h ? { ...h, to: null } : h));
    onDestination(null);
  };

  // --- The cab. ---
  const callCab = useCallback(
    (place: MapPlace) => {
      const kerb = kerbNear(player.x, player.z);
      extras.taxi = { from: { x: kerb.x - Math.sin(kerb.turn) * 70, z: kerb.z - Math.cos(kerb.turn) * 70 }, to: kerb, start: null, waiting: false };
      setCab({ place, fare: cabFare(kerb, place.door) });
      setOpen(false);
      setApp('home');
    },
    [player, extras],
  );
  const cancelCab = useCallback(() => {
    extras.taxi = null;
    setCab(null);
  }, [extras]);

  /** E on something of the phone's in the street: true if it was. */
  const onExtra = (id: string): boolean => {
    if (id === 'taxi' && cab) {
      if (!useBoundStore.getState().spendShards(cab.fare)) {
        setHint(`The fare is ${cab.fare} shards: not enough.`);
        return true;
      }
      const { profile } = useBoundStore.getState();
      if (profile) void saveProfile(profile);
      // In the back: it drives you there through the streets (extras.ts).
      const taxi = extras.taxi;
      extras.taxi = null;
      setCab(null);
      if (hang?.contact.person !== undefined) setHint(`${hang.contact.name} will catch you up later.`);
      const { door } = cab.place;
      if (!taxi) {
        onJourney(door, `In the cab to ${cab.place.name.say} · ${cab.fare} shards`, 2600);
        return true;
      }
      setRiding(cab.place);
      extras.ride = { from: taxi.to, to: kerbNear(door.x, door.z), door, onArrive: () => setRiding(null) };
      return true;
    }
    if (id === 'ride-skip') {
      if (extras.ride) extras.ride.skip = true;
      return true;
    }
    if (id === 'guest-bye') {
      endHangout(true);
      return true;
    }
    if (id === 'together' && hang?.to) {
      const friend = hang.contact.person !== undefined ? town.people[hang.contact.person] : extras.guestAt;
      if (!friend || Math.hypot(friend.x - player.x, friend.z - player.z) > 14) {
        setHint(`Wait for ${hang.contact.name} to catch up.`);
        return true;
      }
      const where = hang.to.kind === 'park' ? 'the park' : `a café called “${hang.to.name.say}” (${hang.to.name.meaning})`;
      onJourney(null, hang.to.kind === 'park' ? 'A walk in the park together…' : `Inside ${hang.to.name.say} together…`, 1800);
      later(1900, () => {
        history.current = [];
        const first = phoneLine(language, 'together');
        history.current.push({ role: 'assistant', content: first.say });
        setConvo({ contact: hang.contact, together: where, state: 'talking', log: [{ from: 'them', phrase: first }] });
        if (hang.contact.person !== undefined) town.remember(hang.contact.person, { fondness: 0.5, note: `we went to ${hang.to?.kind === 'park' ? 'the park' : 'a café'} together` });
        setHang((h) => (h ? { ...h, to: null } : h));
        onDestination(null);
      });
      return true;
    }
    return false;
  };

  // P opens and closes it; Escape closes it.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const el = event.target as HTMLElement | null;
      if (el && (el.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(el.tagName))) return;
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      if (event.key.toLowerCase() === 'p') setOpen((o) => !o);
      else if (event.key === 'Escape' && open) setOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);

  const day = Math.floor(Date.now() / 86_400_000);
  const texts = useMemo(() => messagesFor(contacts, day, language), [contacts, day, language]);

  const addCard = (k: number) => {
    if (!convo) return;
    const entry = convo.log[k];
    addFromChat({ front: entry.phrase.say, reading: entry.phrase.reading ?? '', back: entry.phrase.meaning, notes: 'Heard on the phone in the city.', mnemonic: '', tags: ['world'] }, subject, null);
    setConvo({ ...convo, log: convo.log.map((e, i) => (i === k ? { ...e, added: true } : e)) });
  };

  // --- Drawing it. ---
  const avatar = (contact: Contact, big = false) => {
    const src = contact.instance ? companionOf(contact)?.avatar : null;
    return (
      <span className={`city-phone__avatar${big ? ' city-phone__avatar--big' : ''}${contact.kind === 'companion' ? ' city-phone__avatar--companion' : ''}`}>
        {src ? <img src={src} alt="" /> : contact.name.slice(0, 1)}
      </span>
    );
  };
  const writes = canWrite();

  const conversation = (c: Convo, inPhone: boolean) => (
    <div className={inPhone ? 'city-phone__call' : 'city-dialog city-talk city-together'} role={inPhone ? undefined : 'dialog'} aria-label={inPhone ? undefined : `With ${c.contact.name}`}>
      {!inPhone && (
        <button className="city-dialog__close" aria-label="Close" onClick={leaveTogether}>
          <X size={15} />
        </button>
      )}
      <div className="city-phone__who">
        {avatar(c.contact, inPhone)}
        <div>
          <strong>{c.contact.name}</strong>
          {c.contact.native && <span className="muted" lang={language || undefined}> · {c.contact.native}</span>}
          <div className="muted city-phone__state">
            {c.together ? `Together at ${c.together.replace(/ called .*/, '')}` : c.state === 'ringing' ? 'Calling…' : c.state === 'missed' ? 'No answer.' : `${c.contact.name} picked up.`}
          </div>
        </div>
      </div>
      {c.state === 'missed' && <p className="muted city-phone__missed">{c.contact.name} must be busy{c.contact.person !== undefined && town.purpose(c.contact.person) === 'doing_work' ? ' at work' : ''}. Try again later.</p>}
      <div className="city-talk__log">
        {c.log.map((entry, k) => (
          <div key={k} className={`city-talk__line city-talk__line--${entry.from === 'you' ? 'you' : 'them'}`}>
            <p className="city-dialog__say" lang={entry.from === 'them' ? language || undefined : undefined}>
              <LearnText text={entry.phrase.say} language={entry.from === 'them' ? language : undefined} />
            </p>
            {entry.phrase.reading && entry.phrase.reading !== entry.phrase.say && <p className="city-dialog__reading">{entry.phrase.reading}</p>}
            {entry.phrase.meaning && entry.phrase.meaning !== entry.phrase.say && <p className="muted">{entry.phrase.meaning}</p>}
            {entry.from === 'them' && entry.phrase.meaning !== entry.phrase.say && (
              <span className="city-talk__tools">
                <button className="btn btn--ghost btn--small" disabled={entry.added} title="Add to my deck" onClick={() => addCard(k)}>
                  {entry.added ? <Check size={12} /> : <BookmarkPlus size={12} />}
                </button>
              </span>
            )}
          </div>
        ))}
        {thinking && <p className="muted city-talk__thinking">…</p>}
      </div>
      {c.state === 'talking' && (
        <>
          {!c.together && !hang && (
            <div className="city-dialog__choices">
              <button className="btn btn--small btn--primary" onClick={() => inviteTo(c.contact)} title={phoneLine(language, 'invite').say}>
                <Users size={13} /> Want to meet up?
              </button>
            </div>
          )}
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
              placeholder={writes ? `Say anything${language ? ` (in ${LANGUAGE_NAMES[language] ?? 'any language'}, or not)` : ''}…` : 'Start the language model to talk freely'}
              disabled={!writes || thinking}
              aria-label="Say something"
            />
            <button className="btn btn--small" type="submit" disabled={!writes || thinking || !typed.trim()} aria-label="Say it">
              <Send size={13} />
            </button>
          </form>
        </>
      )}
      <div className="city-dialog__actions">
        {c.together ? (
          <button className="btn btn--small" onClick={leaveTogether}>
            Head back out
          </button>
        ) : (
          <button className="btn btn--small city-phone__hangup" onClick={hangUp}>
            <PhoneOff size={13} /> {c.state === 'talking' ? 'Hang up' : 'Back'}
          </button>
        )}
      </div>
    </div>
  );

  let screen: ReactNode = null;
  if (app === 'home') {
    const appButton = (id: App | 'map', label: string, Icon: typeof MapIcon, colour: string, badge = 0) => (
      <button
        key={id}
        className="city-phone__app"
        onClick={() => {
          if (id === 'map') {
            setOpen(false);
            onOpenMap('browse');
          } else setApp(id);
        }}
      >
        <span className="city-phone__icon" style={{ background: colour }}>
          <Icon size={24} />
          {badge > 0 && <b>{badge}</b>}
        </span>
        {label}
      </button>
    );
    screen = (
      <div className="city-phone__home">
        {appButton('map', 'Map', MapIcon, '#2f9e6c')}
        {appButton('cab', 'Cab', CarTaxiFront, '#e3a41b')}
        {appButton('contacts', 'Contacts', ContactRound, '#4f86c9')}
        {appButton('messages', 'Messages', MessageCircle, '#3fbf5f', texts.filter((m) => !answered[m.from.key]).length)}
      </div>
    );
  } else if (app === 'cab') {
    const found = query.trim() ? searchPlaces(places, query, 6) : places.filter((p) => p.famous || p.kind === 'district');
    const from = status ?? player;
    screen = (
      <div className="city-phone__list">
        <h4>Where to?</h4>
        {cab && (
          <div className="city-phone__card">
            A cab is {extras.taxi?.waiting ? 'waiting at the kerb' : 'on its way'} to take you to <Said phrase={cab.place.name} language={language} /> · {cab.fare} shards
            <button className="btn btn--small" onClick={cancelCab}>
              Cancel it
            </button>
          </div>
        )}
        <label className="city-bigmap__search">
          <Search size={14} />
          <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="A place, 駅, a district…" aria-label="Where to" />
        </label>
        <button
          className="btn btn--small"
          onClick={() => {
            setOpen(false);
            onOpenMap('cab');
          }}
        >
          <MapIcon size={13} /> Choose on the map
        </button>
        {found.map((p) => (
          <button key={p.id} className="btn btn--small city-phone__row" onClick={() => callCab(p)}>
            <Said phrase={p.name} language={language} />
            <span className="muted">{cabFare(from, p.door)} ◆</span>
          </button>
        ))}
      </div>
    );
  } else if (app === 'contacts') {
    screen = (
      <div className="city-phone__list">
        <h4>Contacts</h4>
        {hang && (
          <div className="city-phone__card">
            Out with {hang.contact.name}.
            <button className="btn btn--small" onClick={() => endHangout(true)}>
              Say goodbye
            </button>
          </div>
        )}
        {contacts.map((c) => (
          <div key={c.key} className="city-phone__contact">
            {avatar(c)}
            <div className="city-phone__name">
              <strong>{c.name}</strong>
              <span className="muted">{c.kind === 'companion' ? 'Companion' : c.native ? <span lang={language || undefined}>{c.native}</span> : 'From the city'}</span>
            </div>
            <button className="btn btn--small" aria-label={`Call ${c.name}`} title="Call" onClick={() => dial(c)}>
              <PhoneIcon size={13} />
            </button>
            <button
              className="btn btn--small"
              title="Hang out: invite them"
              disabled={!!hang}
              onClick={() => dial(c, true)}
            >
              <Users size={13} />
            </button>
          </div>
        ))}
        {!contacts.some((c) => c.kind === 'person') && <p className="muted city-phone__empty">Nobody from the city yet. Talk to people and ask for their number: those who know you well give it more easily.</p>}
      </div>
    );
  } else if (app === 'messages') {
    screen = (
      <div className="city-phone__list">
        <h4>Messages</h4>
        {texts.length === 0 && <p className="muted city-phone__empty">No messages today.</p>}
        {texts.map((m) => (
          <div key={m.from.key} className="city-phone__text">
            <div className="city-phone__who">
              {avatar(m.from)}
              <strong>{m.from.name}</strong>
            </div>
            <div className="city-phone__bubble">
              <Said phrase={m.phrase} language={language} />
            </div>
            {answered[m.from.key] ? (
              <div className="city-phone__bubble city-phone__bubble--you">
                <Said phrase={answered[m.from.key] === 'yes' ? phoneLine(language, 'accept') : phoneLine(language, 'decline')} language={language} />
              </div>
            ) : (
              m.invite && (
                <div className="city-dialog__choices">
                  <button
                    className="btn btn--small btn--primary"
                    disabled={!!hang}
                    onClick={() => {
                      setAnswered((a) => ({ ...a, [m.from.key]: 'yes' }));
                      startHangout(m.from);
                    }}
                  >
                    Sure, let’s meet
                  </button>
                  <button className="btn btn--small" onClick={() => setAnswered((a) => ({ ...a, [m.from.key]: 'no' }))}>
                    Not today
                  </button>
                </div>
              )
            )}
          </div>
        ))}
      </div>
    );
  } else if (app === 'call' && convo && !convo.together) {
    screen = conversation(convo, true);
  }

  const clock = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  const shards = useBoundStore((s) => s.profile?.shards ?? 0);
  const panel: ReactNode = open ? (
    <div className="city-phone" role="dialog" aria-label="Phone">
      <div className="city-phone__bar">
        <span>{clock}</span>
        <span>{shards} ◆</span>
      </div>
      <div className="city-phone__screen">
        {app !== 'home' && (
          <button
            className="btn btn--ghost btn--small city-phone__back"
            onClick={() => {
              if (app === 'call') hangUp();
              else setApp('home');
            }}
          >
            <ArrowLeft size={13} /> Back
          </button>
        )}
        {screen}
      </div>
      <button className="city-phone__home-button" aria-label="Home" onClick={() => (app === 'home' ? setOpen(false) : setApp('home'))} />
    </div>
  ) : null;

  const hud: ReactNode =
    cab || riding || hang || hint ? (
      <div className="world-hud city-phone-hud" aria-live="polite">
        {riding && (
          <div>
            <CarTaxiFront size={13} /> In the cab to {riding.name.say} · <kbd>E</kbd> skip to the end
          </div>
        )}
        {cab && (
          <div>
            <CarTaxiFront size={13} /> {extras.taxi?.waiting ? 'Your cab is at the kerb: E to get in' : 'Your cab is coming…'} · to {cab.place.name.say} · {cab.fare} shards
            <button className="btn btn--ghost btn--small" onClick={cancelCab}>
              Cancel
            </button>
          </div>
        )}
        {hang && (
          <div>
            <Users size={13} /> {hang.phase === 'coming' ? `${hang.contact.name} is on the way…` : hang.to ? `With ${hang.contact.name}, off to ${hang.to.name.say}` : `With ${hang.contact.name}`}
            {hang.phase === 'with' && !hang.to && (
              <>
                <button className="btn btn--ghost btn--small" onClick={() => goTogether('cafe')}>
                  A café
                </button>
                <button className="btn btn--ghost btn--small" onClick={() => goTogether('park')}>
                  The park
                </button>
              </>
            )}
            <button className="btn btn--ghost btn--small" onClick={() => endHangout(true)}>
              Goodbye
            </button>
          </div>
        )}
        {hint && <div className="city-phone-hud__hint">{hint}</div>}
      </div>
    ) : null;

  const button = (
    <button className={`btn btn--small ${open ? 'btn--active' : ''}`} aria-pressed={open} onClick={() => setOpen((o) => !o)} title="Your phone: the map, a cab, your contacts (P)">
      <Smartphone size={13} /> Phone
    </button>
  );

  return { button, panel, hud, together: convo?.together ? conversation(convo, false) : null, onExtra, callCab, busy: open || !!convo?.together };
}
