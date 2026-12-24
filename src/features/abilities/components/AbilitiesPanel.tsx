import { useState } from 'react';
import { useBoundStore } from '../../../store/useBoundStore';
import { saveProfile } from '../../../lib/db';
import { resolvePersona } from '../../../lib/personaResolver';
import { talentsFor } from '../../../lib/talentActions';
import { MAX_RANK, globalTalentId, rankEffect, rankOf } from '../../../lib/talents';
import { useCompanionArt } from '../../../lib/useCompanionArt';
import { TalentTree } from '../../collection/TalentTree';
import '../../collection/collection.css';

function Face({ characterId }: { characterId: string }) {
  const art = useCompanionArt(characterId);
  const face = art.avatar ?? art.sprite;
  return face ? <img className="talents-page__face" src={face} alt="" draggable={false} /> : <span className="talents-page__face" />;
}

/**
 * Everyone's talents: each companion's three, how far they have grown, and
 * the signatures every companion has taken on (which can be switched off).
 */
export function AbilitiesPanel() {
  const profile = useBoundStore((s) => s.profile);
  const companions = useBoundStore((s) => s.companions);
  const state = useBoundStore((s) => s.settings.collection.talents);
  const generated = useBoundStore((s) => s.proceduralCharacters);
  useBoundStore((s) => s.generatedAssets);
  const toggleAbility = useBoundStore((s) => s.toggleAbility);
  const [open, setOpen] = useState<string | null>(null);
  if (!profile) return null;

  const ids = [...new Set(Object.values(companions).map((c) => c.characterId))].sort((a, b) => (state.earned[b] ?? 0) - (state.earned[a] ?? 0));
  const shared = ids.flatMap((id) => {
    const signature = talentsFor(id).find((t) => t.kind === 'signature');
    return signature && rankOf(state, id, 'signature') >= MAX_RANK ? [{ id, signature }] : [];
  });
  const toggle = (id: string) => {
    toggleAbility(id);
    const updated = useBoundStore.getState().profile;
    if (updated) void saveProfile(updated);
  };

  return (
    <div className="talents-page">
      <h2>Talents</h2>
      <p className="muted">
        Every companion has three talents of her own: her signature way of teaching, her heart, and her fortune. They grow over five ranks with resonance, which only
        time with her gives: talking, studying while she&rsquo;s your companion, her stories, copies of her. It takes a long time; a fully awakened signature is
        taken on by every companion.
      </p>

      {shared.length > 0 && (
        <section className="card">
          <h3>Taken on by everyone</h3>
          {shared.map(({ id, signature }) => {
            const on = profile.enabledAbilities.includes(globalTalentId(id));
            return (
              <label key={id} className="setting">
                <span>
                  {signature.name} <small>{resolvePersona(id, generated)?.displayName}: {rankEffect(signature, MAX_RANK)}</small>
                </span>
                <input type="checkbox" checked={on} onChange={() => toggle(globalTalentId(id))} />
              </label>
            );
          })}
        </section>
      )}

      <div className="talents-page__list">
        {ids.map((id) => {
          const persona = resolvePersona(id, generated);
          if (!persona) return null;
          return (
            <button key={id} className="talents-page__row" onClick={() => setOpen(id)}>
              <Face characterId={id} />
              <span className="talents-page__who">
                <strong>{persona.displayName}</strong>
                <small className="muted">{state.resonance[id] ?? 0} resonance</small>
              </span>
              <span className="talents-page__talents">
                {talentsFor(id).map((t) => {
                  const rank = rankOf(state, id, t.kind);
                  return (
                    <span key={t.kind} className={`talents-page__talent ${rank ? '' : 'muted'}`} title={t.description}>
                      {t.name}
                      <small>{rank ? `rank ${rank}` : t.kind}</small>
                    </span>
                  );
                })}
              </span>
            </button>
          );
        })}
        {ids.length === 0 && <p className="muted">No companions yet.</p>}
      </div>
      {open && <TalentTree characterId={open} onClose={() => setOpen(null)} />}
    </div>
  );
}
