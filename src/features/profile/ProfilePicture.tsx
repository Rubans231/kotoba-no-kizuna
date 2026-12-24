import { useBoundStore } from '../../store/useBoundStore';
import { artSrc } from '../../lib/artUrl';
import { equipped } from '../../lib/cosmetics';
import { useCompanionArt } from '../../lib/useCompanionArt';
import { usePersona } from '../../lib/personaResolver';
import './profile.css';

/** The player's picture, in the frame they chose: a companion's face, or an image of their own. */
export function ProfilePicture({ size, framed = true, frame: frameOverride }: { size: number; framed?: boolean; frame?: string }) {
  const settings = useBoundStore((s) => s.settings.profile);
  const active = useBoundStore((s) => s.companions[s.activeCompanionId ?? '']?.characterId ?? '');
  const { picture } = settings;
  const characterId = picture.kind === 'companion' ? (picture.characterId ?? active) : '';
  const { avatar } = useCompanionArt(characterId);
  const name = usePersona(characterId)?.displayName ?? '';
  const src = picture.kind === 'upload' ? artSrc(picture.path) : avatar;
  const frame = frameOverride ?? (framed ? equipped(settings, 'frame', settings.frame).id : 'none');
  const ring = Math.max(3, Math.round(size / 16));

  return (
    <span className={`pf-avatar pf-frame--${frame}`} style={{ width: size, height: size, padding: frame === 'none' ? 0 : ring }}>
      {src ? (
        <img src={src} alt="" draggable={false} />
      ) : (
        <span className="pf-avatar__initial" aria-hidden>
          {name.slice(0, 1)}
        </span>
      )}
    </span>
  );
}
