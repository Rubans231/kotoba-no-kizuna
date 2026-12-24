import { useState } from 'react';
import type { CSSProperties } from 'react';
import { Check, Gem, Sparkles } from 'lucide-react';
import { useBoundStore } from '../../store/useBoundStore';
import { KIND_LABEL } from '../../data/cosmetics';
import type { Cosmetic, CosmeticKind } from '../../data/cosmetics';
import { dailyCosmetics, monthlyCosmetics, owns, permanentCosmetics, whyNotCosmetic } from '../../lib/cosmetics';
import { notify } from '../../lib/notify';
import { buyCosmetic, equipCosmetic, isWearable } from '../../lib/profileActions';
import { LookPreviewSwitch } from '../profile/ProfileMock';
import { Modal } from '../shell/Modal';
import { monthOf } from '../../lib/shop';
import '../profile/profile.css';

/** The item shown as what it is. */
function Preview({ item }: { item: Cosmetic }) {
  const accent = { '--pf-accent': 'var(--accent)' } as CSSProperties;
  if (item.kind === 'background') return <span className={`cosmetic__preview pf-bg--${item.id}`} style={{ ...accent, width: '100%' }} />;
  if (item.kind === 'frame') {
    return (
      <span className="cosmetic__preview" style={{ width: '100%' }}>
        <span className={`pf-avatar pf-frame--${item.id}`} style={{ ...accent, width: 64, height: 64, padding: 5 }}>
          <span className="pf-avatar__initial" />
        </span>
      </span>
    );
  }
  if (item.kind === 'cardStyle') {
    return (
      <span className="cosmetic__preview pf-bg--dusk" style={{ ...accent, width: '100%' }}>
        <span className={`pf-card pf-card--${item.id}`} style={{ ...accent, width: '70%', height: 44, padding: 8, margin: 0 }} />
      </span>
    );
  }
  if (item.kind === 'title') {
    return (
      <span className="cosmetic__preview pf-bg--dusk" style={{ ...accent, width: '100%' }}>
        <span className={`pf-title ${item.rotation === 'monthly' ? 'pf-title--shine' : ''}`}>{item.text}</span>
      </span>
    );
  }
  return <span className="cosmetic__preview muted" style={{ width: '100%' }}>{KIND_LABEL[item.kind]}</span>;
}

function CosmeticCard({ item, fancy }: { item: Cosmetic; fancy?: boolean }) {
  const profile = useBoundStore((s) => s.settings.profile);
  const user = useBoundStore((s) => s.profile);
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState(false);
  const has = owns(profile, item.id);
  const problem = whyNotCosmetic(item, profile, { gems: user?.gems ?? 0, shards: user?.shards ?? 0 });
  const canEquip = isWearable(item);

  const buy = async () => {
    setBusy(true);
    try {
      await buyCosmetic(item);
      notify({ id: `cosmetic:${item.id}`, kind: 'reward', title: item.name, text: canEquip ? 'Yours now. Equip it from here or on your profile.' : 'Yours now.' });
    } catch (err) {
      notify({ id: `cosmetic:${item.id}`, kind: 'error', title: `Couldn't buy ${item.name}`, text: err instanceof Error ? err.message : String(err) });
    } finally {
      setBusy(false);
    }
  };

  return (
    <article
      className={`cosmetic ${fancy ? 'cosmetic--fancy' : ''}`}
      onClick={(e) => !(e.target as HTMLElement).closest('button') && setOpen(true)}
    >
      <Preview item={item} />
      <strong>
        {item.name} {item.animated && <span className="pill pill--new">Animated</span>}
      </strong>
      {item.description && <p className="muted">{item.description}</p>}
      <footer className="cosmetic__foot">
        <span className="shop-offer__price">
          {item.price?.currency === 'gems' ? <Gem size={14} aria-hidden /> : <Sparkles size={14} aria-hidden />} {item.price?.amount} {item.price?.currency}
        </span>
        {has ? (
          canEquip ? (
            <button className="btn btn--small" onClick={() => equipCosmetic(item)}>
              <Check size={13} /> Use
            </button>
          ) : (
            <span className="muted">Owned</span>
          )
        ) : (
          <button className="btn btn--small btn--primary" disabled={Boolean(problem) || busy} title={problem ?? undefined} onClick={() => void buy()}>
            {busy ? 'Buying...' : 'Buy'}
          </button>
        )}
      </footer>
      {!has && problem && <p className="cosmetic__why">{problem}</p>}
      {open && (
        <Modal label={item.name} small onClose={() => setOpen(false)}>
          <div className="shop-detail cosmetic-detail">
            <LookPreviewSwitch item={item} />
            <h3>{item.name} {item.animated && <span className="pill pill--new">Animated</span>}</h3>
            {item.description && <p>{item.description}</p>}
            <dl className="shop-detail__stats">
              <div><dt>Kind</dt><dd>{KIND_LABEL[item.kind]}</dd></div>
              <div><dt>Price</dt><dd>{item.price ? `${item.price.amount} ${item.price.currency}` : 'Free'}</dd></div>
              <div><dt>Status</dt><dd>{has ? 'Owned' : problem ?? 'Available'}</dd></div>
            </dl>
            <div className="row row--between">
              <button className="btn" onClick={() => setOpen(false)}>Close</button>
              {has ? (
                canEquip && <button className="btn btn--primary" onClick={() => { equipCosmetic(item); setOpen(false); }}>Use</button>
              ) : (
                <button className="btn btn--primary" disabled={Boolean(problem) || busy} onClick={() => void buy().then(() => setOpen(false))}>{busy ? 'Buying...' : 'Buy'}</button>
              )}
            </div>
          </div>
        </Modal>
      )}
    </article>
  );
}

/** Animated looks that rotate: two every day and two every month. */
export function FeaturedLooks({ day, untilDay, untilMonth }: { day: string; untilDay: string; untilMonth: string }) {
  const daily = dailyCosmetics(day);
  const monthly = monthlyCosmetics(monthOf(day));
  return (
    <>
      <div className="row row--between shop__section-head">
        <h3>Today's featured looks</h3>
        <span className="muted">Change in {untilDay}</span>
      </div>
      <div className="shop__grid">
        {daily.map((item) => (
          <CosmeticCard key={item.id} item={item} fancy />
        ))}
      </div>
      <div className="row row--between shop__section-head">
        <h3>This month's featured looks</h3>
        <span className="muted">Change in {untilMonth}</span>
      </div>
      <div className="shop__grid">
        {monthly.map((item) => (
          <CosmeticCard key={item.id} item={item} fancy />
        ))}
      </div>
      <p className="muted" style={{ marginTop: 12 }}>Looks you buy are yours for good, and are worn from your profile.</p>
    </>
  );
}

/** Looks that are always on sale, by kind. */
export function LookCollection() {
  const permanent = permanentCosmetics();
  const kinds = [...new Set(permanent.map((c) => c.kind))] as CosmeticKind[];
  return (
    <>
      {kinds.map((kind) => (
        <div key={kind}>
          <div className="shop__section-head">
            <h3>{KIND_LABEL[kind]}</h3>
          </div>
          <div className="shop__grid">
            {permanent.filter((c) => c.kind === kind).map((item) => (
              <CosmeticCard key={item.id} item={item} />
            ))}
          </div>
        </div>
      ))}
    </>
  );
}
