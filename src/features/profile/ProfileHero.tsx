import { aboutThem } from '../../lib/gender';
import { useMemo } from 'react';
import { Pencil } from 'lucide-react';
import { useBoundStore } from '../../store/useBoundStore';
import { artSrc } from '../../lib/artUrl';
import { cheerFor, greetingFor } from '../../lib/cheers';
import { SaidText } from '../shell/SaidText';
import { heroView } from '../../lib/heroMedia';
import { usePersona } from '../../lib/personaResolver';
import { overallBondLevel } from '../../lib/relationship';
import { useHeroChoices } from './useHero';
import { ClipPlayer } from '../video/ClipPlayer';
import { CharacterSprite } from '../chat/components/CharacterSprite';
import { HeartButton } from '../favourite/Favourite';
import './profile.css';

/**
 * Her stage on the profile: a framed panel of its own, so her art and the
 * profile's background never blur into each other. Splash art and scenes
 * fill it edge to edge; a sprite stands on a soft floor in the accent's
 * light. Under her, a name plate with her bond and the heart; over her, what
 * she says to you; and a Change button, always there.
 */
export function ProfileHero({ characterId, onChange }: { characterId: string; onChange: () => void }) {
  const { art, assets, choice } = useHeroChoices(characterId);
  const persona = usePersona(characterId);
  const instance = useBoundStore((s) => Object.values(s.companions).find((c) => c.characterId === characterId));
  // Only the favourite speaks here; again when she becomes it.
  const isFavourite = Boolean(instance?.isFavorite);
  const line = useMemo(() => (isFavourite && characterId ? cheerFor(greetingFor(new Date().getHours())) : null), [characterId, isFavourite]);
  const view = choice ? heroView(choice, art, assets, characterId) : null;
  const src = view ? (view.file ? artSrc(view.src) : view.src) : null;
  const name = persona?.displayName ?? '';

  return (
    <aside className={`pf-stage ${view?.cutout ? 'pf-stage--cutout' : 'pf-stage--fill'}`} aria-label={name ? `${name}, on your profile` : 'Your profile character'}>
      <div className="pf-stage__art">
        {!view ? (
          <p className="pf-stage__empty muted">{aboutThem('No art of her yet.', persona)} It is drawn in the background, or choose what to show.</p>
        ) : view.kind === 'video' ? (
          <ClipPlayer src={src ?? ''} poster={art.splash} label={name} className="pf-stage__img" />
        ) : view.kind === 'animated' ? (
          <CharacterSprite characterId={characterId} fallback={src} expression={view.expression} speaking={false} justReplied={false} className="pf-stage__img" alt={name} />
        ) : (
          <img className="pf-stage__img" src={src ?? ''} alt={name} draggable={false} />
        )}
        {view?.cutout && <span className="pf-stage__floor" aria-hidden />}
      </div>
      {line && <SaidText said={line.said} language={line.language} className="pf-stage__line" quoted />}
      <button className="btn btn--small pf-stage__change" onClick={onChange} title={aboutThem('Who stands here, and what of her', persona)}>
        <Pencil size={13} /> Change
      </button>
      {persona && (
        <div className="pf-stage__plate">
          <div>
            <strong>{name}</strong>
            <span>
              {'★'.repeat(persona.rarity)}
              {instance && ` · Bond Lv ${overallBondLevel(instance.relationshipStats)}`}
            </span>
          </div>
          {instance && <HeartButton instanceId={instance.instanceId} size={16} />}
        </div>
      )}
    </aside>
  );
}
