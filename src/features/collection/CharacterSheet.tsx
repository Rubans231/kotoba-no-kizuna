import { MessageCircle, Sparkles, Tag, Volume2, X } from 'lucide-react';
import { useBoundStore } from '../../store/useBoundStore';
import { copiesOf, skillPoints, SKILLS } from '../../lib/collection';
import { quote } from '../../lib/collectionActions';
import { usePersona } from '../../lib/personaResolver';
import { useCompanionArt } from '../../lib/useCompanionArt';
import { aboutHer, getCurrentActivity } from '../../lib/companionStatus';
import { diaryOf } from '../../lib/life';
import { RELATIONSHIP_DIMENSIONS } from '../../lib/relationship';
import type { RelationshipStats } from '../../lib/relationship';
import type { TeachingArchetype } from '../../core/types/companion';
import { speak, stopSpeaking } from '../../lib/voice/player';
import { useCanSpeak, voiceForPersona } from '../../lib/voice/voices';
import { Modal } from '../shell/Modal';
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
  const points = skillPoints(collection, characterId);
  const learned = (collection.skills[characterId] ?? []).flatMap((id) => SKILLS.find((s) => s.id === id) ?? []);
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
            <h2>{persona.displayName}</h2>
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
              <Sparkles size={14} /> Skills{points > 0 ? ` (${points})` : ''}
            </button>
            <button className="btn btn--small btn--danger" onClick={onSell}>
              <Tag size={14} /> Sell for {quote(characterId, 1)}
            </button>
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
                  <small className="muted">{new Date(`${d.day}T12:00:00`).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' })}</small> {d.text}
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
            <h4>In your collection</h4>
            <p>
              {copies} cop{copies === 1 ? 'y' : 'ies'} · {points} skill point{points === 1 ? '' : 's'} to spend
            </p>
            {learned.length > 0 && (
              <ul className="csheet__skills">
                {learned.map((s) => (
                  <li key={s.id} title={s.description}>
                    {s.name}
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      </div>
    </Modal>
  );
}
