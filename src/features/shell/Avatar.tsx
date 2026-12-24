import { useCompanionArt } from '../../lib/useCompanionArt';
import { usePersona } from '../../lib/personaResolver';

/** A companion's face, or her initial while there is no picture. */
export function Avatar({ characterId, size }: { characterId: string; size: number }) {
  const { avatar } = useCompanionArt(characterId);
  const name = usePersona(characterId)?.displayName ?? '';
  const style = { width: size, height: size, borderRadius: '50%', flexShrink: 0 } as const;
  if (avatar) return <img src={avatar} alt="" draggable={false} style={{ ...style, objectFit: 'cover', objectPosition: 'top' }} />;
  return (
    <span
      aria-hidden
      style={{ ...style, display: 'grid', placeItems: 'center', background: 'var(--surface-2)', color: 'var(--text-2)' }}
    >
      {name.slice(0, 1)}
    </span>
  );
}
