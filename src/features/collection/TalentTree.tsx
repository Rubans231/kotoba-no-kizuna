import { aboutThem } from '../../lib/gender';
import { Heart, Coins, Sparkles } from 'lucide-react';
import { useBoundStore } from '../../store/useBoundStore';
import { resolvePersona } from '../../lib/personaResolver';
import { awaken, bondOf, nextRankOf, talentsFor } from '../../lib/talentActions';
import { MAX_RANK, RESONANCE, rankEffect, rankOf } from '../../lib/talents';
import type { TalentKind } from '../../lib/talents';
import { Modal } from '../shell/Modal';
import './collection.css';

const KIND: Record<TalentKind, { label: string; icon: typeof Heart }> = {
  signature: { label: 'Signature', icon: Sparkles },
  heart: { label: 'Heart', icon: Heart },
  fortune: { label: 'Fortune', icon: Coins },
};

/** One companion's talents: what they do at each rank, what the next costs, and awakening it. */
export function TalentTree({ characterId, onClose }: { characterId: string; onClose: () => void }) {
  const state = useBoundStore((s) => s.settings.collection.talents);
  useBoundStore((s) => s.generatedAssets);
  useBoundStore((s) => s.profile?.gems);
  useBoundStore((s) => s.companions);
  const generated = useBoundStore((s) => s.proceduralCharacters);
  const persona = resolvePersona(characterId, generated);
  const name = persona?.displayName ?? 'Her';
  const of = (text: string) => aboutThem(text, persona);
  const talents = talentsFor(characterId);
  const resonance = state.resonance[characterId] ?? 0;
  const earned = state.earned[characterId] ?? 0;

  return (
    <Modal label={`${name}'s talents`} onClose={onClose}>
      <div className="talents">
        <header className="talents__head">
          <div>
            <h3>{name}&rsquo;s talents</h3>
            <p className="muted">
              {of(
                `Hers alone. Each grows over five ranks with resonance, which only time with her gives: ${RESONANCE.reply} for each of her replies, ${RESONANCE.review} for each card you review while she’s your companion, ${RESONANCE.storyHost} for a story she hosts (${RESONANCE.storyAnswer} more for each right answer), ${RESONANCE.copy} for each copy of her.`,
              )}{' '}
              Higher ranks need a deeper bond, and the last two gems.
            </p>
          </div>
          <div className="talents__resonance" title={`${earned} earned in all`}>
            <strong>{resonance}</strong>
            <small>resonance</small>
            <small className="muted">bond level {bondOf(characterId)}</small>
          </div>
        </header>
        {talents.map((talent) => {
          const rank = rankOf(state, characterId, talent.kind);
          const next = nextRankOf(characterId, talent.kind);
          const { label, icon: Icon } = KIND[talent.kind];
          return (
            <section key={talent.kind} className={`talent talent--${talent.kind}`}>
              <div className="talent__top">
                <span className="talent__kind">
                  <Icon size={13} /> {label}
                </span>
                <span className="talent__pips" aria-label={`Rank ${rank} of ${MAX_RANK}`}>
                  {Array.from({ length: MAX_RANK }, (_, i) => (
                    <i key={i} className={i < rank ? 'talent__pip--on' : ''} />
                  ))}
                </span>
              </div>
              <h4>{talent.name}</h4>
              <p className="muted talent__about">{talent.description}</p>
              <p className="talent__now">
                <b>Now:</b> {rankEffect(talent, rank)}
              </p>
              {next && (
                <div className="talent__next">
                  <p>
                    <b>Rank {next.rank}:</b> {rankEffect(talent, next.rank)}
                  </p>
                  <div className="talent__cost">
                    <span>
                      {next.cost} resonance · bond {next.bond}
                      {next.gems ? ` · ${next.gems} gems` : ''}
                    </span>
                    <i className="talent__progress">
                      <b style={{ width: `${Math.min(100, (resonance / next.cost) * 100)}%` }} />
                    </i>
                    <button className="btn btn--small btn--primary" disabled={Boolean(next.missing)} title={next.missing ? `Needs ${next.missing}` : undefined} onClick={() => awaken(characterId, talent.kind)}>
                      Awaken
                    </button>
                  </div>
                  {next.missing && <small className="muted">Needs {next.missing}.</small>}
                </div>
              )}
              {!next && <p className="talent__max">Fully awakened.</p>}
            </section>
          );
        })}
        <div className="row row--end">
          <button className="btn" onClick={onClose}>
            Close
          </button>
        </div>
      </div>
    </Modal>
  );
}
