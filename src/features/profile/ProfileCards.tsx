import type { ReactNode } from 'react';
import { useBoundStore } from '../../store/useBoundStore';
import { showcaseSlots } from '../../lib/cosmetics';
import { usePersona } from '../../lib/personaResolver';
import { overallBondLevel } from '../../lib/relationship';
import { statById } from '../../lib/profileStats';
import type { StatInput } from '../../lib/profileStats';
import type { ProfileCard } from '../../core/types/profile';
import { SplashArt } from '../art/components/SplashArt';
import { Avatar } from '../shell/Avatar';
import { Heatmap } from '../home/Heatmap';
import { HeartButton } from '../favourite/Favourite';

function StatsCard({ items, input }: { items: string[]; input: StatInput }) {
  const stats = items.map(statById).filter((s) => !!s);
  if (stats.length === 0) return <p className="muted">No stats chosen. Use ⋯ on this card, then Choose the stats.</p>;
  return (
    <div className="pf-stats">
      {stats.map((stat) => (
        <div key={stat!.id} className="pf-stat">
          <span className="pf-stat__value">{stat!.value(input)}</span>
          <span className="pf-stat__label">{stat!.label}</span>
        </div>
      ))}
    </div>
  );
}

function ShowcaseCard({ items }: { items: string[] }) {
  const owned = useBoundStore((s) => s.settings.profile);
  const companions = useBoundStore((s) => s.companions);
  const here = Object.values(companions).map((c) => c.characterId);
  const picks = items.slice(0, showcaseSlots(owned)).filter((id) => id && here.includes(id));
  if (picks.length === 0) return <p className="muted">Nothing on show yet. Use ⋯ on this card, then Choose the art.</p>;
  return (
    <div className="pf-showcase">
      {picks.map((id) => (
        <SplashArt key={id} characterId={id} width={150} />
      ))}
    </div>
  );
}

function BondRow({ characterId, instanceId, level }: { characterId: string; instanceId: string; level: number }) {
  const persona = usePersona(characterId);
  return (
    <li className="pf-bond">
      <Avatar characterId={characterId} size={36} />
      <span className="pf-bond__text">
        <span className="pf-bond__name">{persona?.displayName ?? characterId}</span>
        <span className="pf-bond__bar" aria-hidden>
          <i style={{ width: `${Math.min(100, level)}%` }} />
        </span>
      </span>
      <span className="muted">Lv {level}</span>
      <HeartButton instanceId={instanceId} size={14} />
    </li>
  );
}

export function BondsCard({ all = false }: { all?: boolean }) {
  const companions = useBoundStore((s) => s.companions);
  const top = Object.values(companions)
    .map((c) => ({ characterId: c.characterId, instanceId: c.instanceId, level: overallBondLevel(c.relationshipStats) }))
    .sort((a, b) => b.level - a.level)
    .slice(0, all ? 99 : 4);
  if (top.length === 0) return <p className="muted">No companions yet.</p>;
  return (
    <ul className="pf-bonds">
      {top.map((t) => (
        <BondRow key={t.characterId} {...t} />
      ))}
    </ul>
  );
}

export function CardBody({ card, input, bio }: { card: ProfileCard; input: StatInput; bio: string }): ReactNode {
  switch (card.kind) {
    case 'stats':
      return <StatsCard items={card.items} input={input} />;
    case 'showcase':
      return <ShowcaseCard items={card.items} />;
    case 'bonds':
      return <BondsCard />;
    case 'activity':
      return <Heatmap />;
    case 'bio':
      return bio ? <p className="pf-bio">{bio}</p> : <p className="muted">Nothing written yet.</p>;
  }
}
