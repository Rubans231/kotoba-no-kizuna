import { useBoundStore } from '../../store/useBoundStore';
import { SKILLS, skillPoints, skillStatus } from '../../lib/collection';
import { buySkill } from '../../lib/collectionActions';
import { resolvePersona } from '../../lib/personaResolver';
import { Modal } from '../shell/Modal';
import './collection.css';

/** What extra copies of one companion buy. */
export function SkillTree({ characterId, onClose }: { characterId: string; onClose: () => void }) {
  const collection = useBoundStore((s) => s.settings.collection);
  const generated = useBoundStore((s) => s.proceduralCharacters);
  const name = resolvePersona(characterId, generated)?.displayName ?? 'Her';
  const points = skillPoints(collection, characterId);
  return (
    <Modal label={`${name}'s skills`} onClose={onClose}>
      <h3>{name}&rsquo;s skills</h3>
      <p className="muted">Every copy of her after the first is a skill point. Selling copies takes the last skills back.</p>
      <p>
        <strong>{points}</strong> point{points === 1 ? '' : 's'} to spend
      </p>
      <div className="skills">
        {SKILLS.map((skill) => {
          const status = skillStatus(collection, characterId, skill);
          return (
            <div key={skill.id} className={`skill skill--${status === 'bought' ? 'bought' : status === 'locked' ? 'locked' : 'open'}`} style={{ marginLeft: skill.requires.length * 14 }}>
              <strong>{skill.name}</strong>
              <button className="btn btn--small" disabled={status !== 'available'} onClick={() => buySkill(characterId, skill.id)}>
                {status === 'bought' ? 'Learned' : `${skill.cost} point${skill.cost === 1 ? '' : 's'}`}
              </button>
              <small className="muted">
                {skill.description}
                {status === 'locked' && ` Needs: ${skill.requires.map((id) => SKILLS.find((s) => s.id === id)?.name).join(', ')}.`}
              </small>
            </div>
          );
        })}
      </div>
      <div className="row row--end">
        <button className="btn" onClick={onClose}>
          Close
        </button>
      </div>
    </Modal>
  );
}
