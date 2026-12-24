import { artSrc } from '../../lib/artUrl';
import { heroView } from '../../lib/heroMedia';
import { usePersona } from '../../lib/personaResolver';
import { useHeroChoices } from './useHero';
import { ClipPlayer } from '../video/ClipPlayer';
import { CharacterSprite } from '../chat/components/CharacterSprite';
import './profile.css';

/**
 * One character large at the right of the profile, fading into the background
 * and standing in a glow. Splash art fills the space; a sprite stands on a
 * platform, and can be the moving one.
 */
export function ProfileHero({ characterId }: { characterId: string }) {
  const { art, assets, choice } = useHeroChoices(characterId);
  const name = usePersona(characterId)?.displayName ?? '';
  const view = choice ? heroView(choice, art, assets, characterId) : null;
  if (!view) return <div className="pf-hero" aria-hidden />;
  const src = view.file ? artSrc(view.src) : view.src;

  return (
    <div className={`pf-hero ${view.cutout ? 'pf-hero--cutout' : 'pf-hero--fill'}`}>
      {view.cutout && <span className="pf-hero__platform" aria-hidden />}
      {view.kind === 'video' ? (
        <ClipPlayer src={src ?? ''} poster={art.splash} label={name} className="pf-hero__img" />
      ) : view.kind === 'animated' ? (
        <CharacterSprite characterId={characterId} fallback={src} expression={view.expression} speaking={false} justReplied={false} className="pf-hero__img" alt={name} />
      ) : (
        <img className="pf-hero__img" src={src ?? ''} alt={name} draggable={false} />
      )}
    </div>
  );
}
