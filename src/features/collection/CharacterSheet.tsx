import { MessageCircle, Sparkles, Tag, Volume2, X } from 'lucide-react';
import { useBoundStore } from '../../store/useBoundStore';
import { copiesOf } from '../../lib/collection';
import { talentsFor } from '../../lib/talentActions';
import { rankOf } from '../../lib/talents';
import { quote } from '../../lib/collectionActions';
import { usePersona } from '../../lib/personaResolver';
import { useCompanionArt } from '../../lib/useCompanionArt';
import { HeartButton } from '../favourite/Favourite';
import { aboutHer, getCurrentActivity } from '../../lib/companionStatus';
import { diaryOf } from '../../lib/life';
import { SaidText } from '../shell/SaidText';
import { RELATIONSHIP_DIMENSIONS } from '../../lib/relationship';
import type { RelationshipStats } from '../../lib/relationship';
import type { TeachingArchetype } from '../../core/types/companion';
import { speak, stopSpeaking } from '../../lib/voice/player';
import { useCanSpeak, voiceForPersona } from '../../lib/voice/voices';
import { Modal } from '../shell/Modal';
import { FramesRedraw } from '../art/components/FramesRedraw';
import './collection.css';

const ARCHETYPES: Record<TeachingArchetype, string> = {
  professor: 'The professor',
  big_sister: 'The big sister',
  detective: 'The detective',
  idol: 'The idol',
  historian: 'The historian',
};

const STAT_NAMES: Record<keyof RelationshipStats, string> = {
  trust: 'Trust',
  respect: 'Respect',
  comfort: 'Comfort',
  friendship: 'Friendship',
  affection: 'Affection',
  studyCompatibility: 'Studying together',
  sharedMemories: 'Shared memories',
};

const SHEET_VOICE = 'character-sheet';


/**
 * Everything about one companion, from a card in the collection: her
 * picture, who she is, what she's doing now and has been up to, how close
 * you are, and what her copies bought.
 */
export function CharacterSheet({ characterId, onClose, onSkills, onSell }: { characterId: string; onClose: () => void; onSkills: () => void; onSell: () => void }) {
  const persona = usePersona(characterId);
  const art = useCompanionArt(characterId);
  const collection = useBoundStore((s) => s.settings.collection);
  const instance = useBoundStore((s) => Object.values(s.companions).find((c) => c.characterId === characterId));
  const voicing = useBoundStore((s) => s.speaking?.id === SHEET_VOICE);
  // Her diary lives in generated assets: re-read when a new day is written.
  useBoundStore((s) => s.generatedAssets);
  const canSpeak = useCanSpeak();
  if (!persona) return null;

  const picture = art.splash ?? art.sprite ?? art.avatar;
  const copies = copiesOf(collection, characterId);
  const resonance = collection.talents.resonance[characterId] ?? 0;
  const talents = talentsFor(characterId);
  const days = diaryOf(characterId).slice(-3).reverse();
  const arc = days[0]?.arc;
  const routine = persona.dailyRoutine;

  const close = () => {
    if (voicing) stopSpeaking();
    onClose();
  };
  const hear = () => {
    if (voicing) return stopSpeaking();
    void speak({ id: SHEET_VOICE, text: `Hi, I'm ${persona.displayName}. Shall we study ${persona.specialty} together?`, voice: voiceForPersona(persona), language: '' });
  };
  const chat = () => {
    const state = useBoundStore.getState();
    if (instance) state.setActiveCompanion(instance.instanceId);
    close();
    state.setActiveTab('chat');
  };

  return (
    <Modal label={`${persona.displayName}`} onClose={close}>
      <div className="csheet">
        <button className="btn btn--icon csheet__close" onClick={close} aria-label="Close">
          <X size={16} />
        </button>
        <div className="csheet__art">
          {picture ? <img src={picture} alt={persona.displayName} draggable={false} /> : <span>{persona.displayName.slice(0, 1)}</span>}
        </div>
        <div className="csheet__info">
          <header>
            <span className="csheet__stars">{'★'.repeat(persona.rarity)}</span>
            <h2>
              {persona.displayName} {instance && <HeartButton instanceId={instance.instanceId} size={17} />}
            </h2>
            <p className="muted">
              {ARCHETYPES[persona.archetype] ?? persona.archetype} · {persona.specialty}
            </p>
          </header>

          <div className="csheet__actions">
            <button className="btn btn--primary btn--small" onClick={chat}>
              <MessageCircle size={14} /> Talk with her
            </button>
            {canSpeak && (
              <button className="btn btn--small" onClick={hear}>
                <Volume2 size={14} /> {voicing ? 'Stop' : 'Hear her voice'}
              </button>
            )}
            <button className="btn btn--small" onClick={onSkills}>
              <Sparkles size={14} /> Talents
            </button>
            <button className="btn btn--small btn--danger" onClick={onSell}>
              <Tag size={14} /> Sell for {quote(characterId, 1)}
            </button>
            <FramesRedraw characterId={characterId} name={persona.displayName} queueName={persona.displayName} toggleClassName="btn btn--small" />
          </div>

          <section>
            <h4>Right now</h4>
            <p>{aboutHer(getCurrentActivity(routine, new Date()))}</p>
            {arc && <p className="muted">Lately: {arc}</p>}
          </section>

          <section>
            <h4>Who she is</h4>
            <p>{persona.personality}</p>
            <dl className="csheet__facts">
              <dt>How she teaches</dt>
              <dd>{persona.teachingPhilosophy}</dd>
              <dt>How she talks</dt>
              <dd>{persona.speechStyle}</dd>
            </dl>
          </section>

          <section>
            <h4>Her day</h4>
            <dl className="csheet__facts">
              <dt>Morning</dt>
              <dd>{aboutHer(routine.morning)}</dd>
              <dt>Afternoon</dt>
              <dd>{aboutHer(routine.afternoon)}</dd>
              <dt>Evening</dt>
              <dd>{aboutHer(routine.evening)}</dd>
              <dt>Late at night</dt>
              <dd>{aboutHer(routine.lateNight)}</dd>
            </dl>
          </section>

          {days.length > 0 && (
            <section>
              <h4>Her diary</h4>
              {days.map((d) => (
                <p key={d.day} className="csheet__diary">
                  <small className="muted">{new Date(`${d.day}T12:00:00`).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' })}</small>{' '}
                  <SaidText said={{ say: d.text, reading: d.reading, meaning: d.meaning }} language={d.language} as="span" />
                </p>
              ))}
            </section>
          )}

          {instance && (
            <section>
              <h4>You and her · bond level {instance.affectionLevel}</h4>
              <div className="csheet__stats">
                {RELATIONSHIP_DIMENSIONS.map((key) => {
                  const value = Math.round(instance.relationshipStats[key] ?? 0);
                  return (
                    <div key={key} className="csheet__stat">
                      <span>{STAT_NAMES[key]}</span>
                      <i>
                        <b style={{ width: `${Math.min(100, value)}%` }} />
                      </i>
                      <small>{value}</small>
                    </div>
                  );
                })}
              </div>
            </section>
          )}

          <section>
            <h4>Her talents · {resonance} resonance</h4>
            <ul className="csheet__talents">
              {talents.map((t) => (
                <li key={t.kind} title={t.description}>
                  <b>{t.name}</b> <small className="muted">{t.kind}</small>
                  <span className="csheet__rank">{'★'.repeat(rankOf(collection.talents, characterId, t.kind))}{'☆'.repeat(5 - rankOf(collection.talents, characterId, t.kind))}</span>
                </li>
              ))}
            </ul>
            <p className="muted">
              {copies} cop{copies === 1 ? 'y' : 'ies'} in your collection
            </p>
          </section>
        </div>
      </div>
    </Modal>
  );
}
