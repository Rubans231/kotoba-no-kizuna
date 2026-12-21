import { useEffect, useState } from 'react';
import { BookOpen, Gem, Gift, HeartHandshake, Repeat, Sparkles, UserPlus } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { useBoundStore } from '../../store/useBoundStore';
import type { ShopEffect } from '../../data/shop';
import { requestGeneration } from '../../lib/generation/queue';
import { ShopPicture } from './ShopPicture';
import { notify } from '../../lib/notify';
import { resolvePersona } from '../../lib/personaResolver';
import type { Offer } from '../../lib/shop';
import { inStock, nextMonthStart } from '../../lib/shop';
import { Modal } from '../shell/Modal';
import { effectStats } from '../../lib/shopDetails';
import { buy, currentOffers, refreshShop, whyNot } from '../../lib/shopActions';
import { addDays, dayKey, dayToDate, endOfDay } from '../../lib/study/day';
import { useNow } from '../../lib/useNow';
import { FeaturedLooks, LookCollection } from './ProfileShop';
import type { ShopTab } from '../../store/slices/createUiSlice';
import '../../panels.css';
import './shop.css';

const ICONS: Record<ShopEffect['kind'], LucideIcon> = {
  gift: Gift,
  giftAll: HeartHandshake,
  extraNew: BookOpen,
  currency: Repeat,
  companion: UserPlus,
};

function untilText(ms: number): string {
  const minutes = Math.max(1, Math.round(ms / 60_000));
  if (minutes < 60) return `${minutes} min`;
  if (minutes < 48 * 60) return `${Math.floor(minutes / 60)} h ${minutes % 60} min`;
  return `${Math.round(minutes / (24 * 60))} days`;
}

/** The companions a gift can go to, with the one in the chat first. */
function GiftTarget({ value, onChange }: { value: string | null; onChange: (instanceId: string) => void }) {
  const companions = useBoundStore((s) => s.companions);
  const generated = useBoundStore((s) => s.proceduralCharacters);
  return (
    <select className="field shop-offer__target" aria-label="Who it is for" value={value ?? ''} onChange={(e) => onChange(e.target.value)}>
      {Object.values(companions).map(({ instanceId, characterId }) => (
        <option key={instanceId} value={instanceId}>
          For {resolvePersona(characterId, generated)?.displayName ?? characterId}
        </option>
      ))}
    </select>
  );
}

function OfferCard({ offer }: { offer: Offer }) {
  const { item, price, deal } = offer;
  const activeCompanionId = useBoundStore((s) => s.activeCompanionId);
  const firstCompanion = useBoundStore((s) => Object.keys(s.companions)[0] ?? null);
  const left = useBoundStore((s) => inStock(offer, s.shopPurchases));
  // whyNot reads the store itself; these make the card check again when they change.
  useBoundStore((s) => s.profile);
  useBoundStore((s) => s.companions);
  const [giftTo, setGiftTo] = useState<string | null>(null);
  const [buying, setBuying] = useState(false);
  const [open, setOpen] = useState(false);
  const target = giftTo ?? activeCompanionId ?? firstCompanion;
  const problem = whyNot(offer, target);
  const Icon = ICONS[item.effect.kind];
  const details = effectStats(item.effect);
  const period = offer.period.startsWith('day:') ? 'today' : 'this month';

  const purchase = async () => {
    setBuying(true);
    try {
      notify({ id: `shop:${item.id}`, kind: 'reward', title: item.name, text: await buy(offer, target) });
    } catch (err) {
      notify({ id: `shop:${item.id}`, kind: 'error', title: `Couldn't buy ${item.name}`, text: err instanceof Error ? err.message : String(err) });
    } finally {
      setBuying(false);
    }
  };

  return (
    <article
      className={`shop-offer shop-offer--clickable ${left === 0 ? 'shop-offer--sold' : ''}`}
      onClick={(e) => !(e.target as HTMLElement).closest('button, select') && setOpen(true)}
    >
      <ShopPicture itemId={item.id} name={item.name} icon={Icon} />
      <header className="shop-offer__head">
        <Icon size={18} aria-hidden />
        <strong>{item.name}</strong>
        {deal && <span className="pill pill--new">Deal −25%</span>}
      </header>
      <p className="muted">{item.description}</p>
      {item.effect.kind === 'gift' && <GiftTarget value={target} onChange={setGiftTo} />}
      <footer className="shop-offer__foot">
        <span className="shop-offer__price">
          {price.currency === 'gems' ? <Gem size={14} aria-hidden /> : <Sparkles size={14} aria-hidden />}
          {deal && <s>{item.price.amount}</s>} {price.amount} {price.currency}
        </span>
        <span className="muted">{left === 0 ? 'Sold out' : `${left} left ${period}`}</span>
        <button className="btn btn--small btn--primary" disabled={Boolean(problem) || buying} title={problem ?? undefined} onClick={() => void purchase()}>
          {buying ? (item.effect.kind === 'companion' ? 'Creating...' : 'Buying...') : 'Buy'}
        </button>
      </footer>
      {open && (
        <Modal label={item.name} small onClose={() => setOpen(false)}>
          <div className="shop-detail">
            <ShopPicture itemId={item.id} name={item.name} icon={Icon} />
            <h3>{item.name} {deal && <span className="pill pill--new">Deal −25%</span>}</h3>
            <p>{item.description}</p>
            <p className="muted">{details.summary}</p>
            <dl className="shop-detail__stats">
              {details.stats.map((stat) => (
                <div key={stat.label}>
                  <dt>{stat.label}</dt>
                  <dd>{stat.value}</dd>
                </div>
              ))}
              <div><dt>Price</dt><dd>{deal && <s>{item.price.amount} </s>}{price.amount} {price.currency}</dd></div>
              <div><dt>Stock</dt><dd>{left === 0 ? 'Sold out' : `${left} of ${item.stock} left ${period}`}</dd></div>
            </dl>
            {item.effect.kind === 'gift' && <GiftTarget value={target} onChange={setGiftTo} />}
            {problem && <p className="muted">{problem}</p>}
            <div className="row row--between">
              <button className="btn" onClick={() => setOpen(false)}>Close</button>
              <button className="btn btn--primary" disabled={Boolean(problem) || buying} onClick={() => void purchase().then(() => setOpen(false))}>
                {buying ? 'Buying...' : 'Buy'}
              </button>
            </div>
          </div>
        </Modal>
      )}
    </article>
  );
}

/** Offers that change every study day, and others every month. */
const TABS: { id: ShopTab; label: string; hint: string }[] = [
  { id: 'daily', label: 'Daily offers', hint: 'Gifts, boosts and exchanges. New every study day.' },
  { id: 'monthly', label: 'Monthly offers', hint: 'Companions and big bundles. New every month.' },
  { id: 'featured', label: 'Featured looks', hint: 'Animated looks for your profile, for a short time.' },
  { id: 'collection', label: 'Look collection', hint: 'Looks for your profile that are always on sale.' },
];

export function ShopPage() {
  const tab = useBoundStore((s) => s.shopTab);
  const setTab = useBoundStore((s) => s.setShopTab);
  const profile = useBoundStore((s) => s.profile);
  const dayStartHour = useBoundStore((s) => s.settings.dayStartHour);
  const now = useNow(30_000);
  const day = dayKey(now, dayStartHour);
  const [loaded, setLoaded] = useState<string | null>(null);

  // Again when a new day starts while the shop is open.
  useEffect(() => {
    void refreshShop().then(() => setLoaded(day));
    // Pictures that are still missing are drawn now: they are what is on the page.
    requestGeneration();
  }, [day]);

  const { daily, monthly } = currentOffers();
  const nextMonth = nextMonthStart(day);
  const dayEnds = endOfDay(day, dayStartHour).getTime();
  const monthEnds = endOfDay(addDays(nextMonth, -1), dayStartHour).getTime();

  return (
    <div className="panel">
      <div className="row row--between">
        <h2>Shop</h2>
        <span className="shop__wallet">
          <Gem size={15} aria-hidden /> {profile?.gems ?? 0} gems
          <Sparkles size={15} aria-hidden /> {profile?.shards ?? 0} shards
        </span>
      </div>
      <div className="segmented" role="tablist" style={{ margin: '12px 0 4px' }}>
        {TABS.map((t) => (
          <button key={t.id} role="tab" aria-selected={tab === t.id} aria-pressed={tab === t.id} onClick={() => setTab(t.id)}>
            {t.label}
          </button>
        ))}
      </div>
      <p className="muted">{TABS.find((t) => t.id === tab)?.hint}</p>
      {loaded === day && (
        <>
          {tab === 'daily' && (
            <section>
              <div className="row row--between shop__section-head">
                <h3>Today</h3>
                <span className="muted">New offers in {untilText(dayEnds - now)}</span>
              </div>
              <div className="shop__grid">
                {daily.map((offer) => (
                  <OfferCard key={offer.period + offer.item.id} offer={offer} />
                ))}
              </div>
            </section>
          )}
          {tab === 'monthly' && (
            <section>
              <div className="row row--between shop__section-head">
                <h3>This month</h3>
                <span className="muted">
                  Renews on {dayToDate(nextMonth).toLocaleDateString(undefined, { day: 'numeric', month: 'long' })}, in {untilText(monthEnds - now)}
                </span>
              </div>
              <div className="shop__grid">
                {monthly.map((offer) => (
                  <OfferCard key={offer.period + offer.item.id} offer={offer} />
                ))}
              </div>
            </section>
          )}
          {tab === 'featured' && <FeaturedLooks day={day} untilDay={untilText(dayEnds - now)} untilMonth={untilText(monthEnds - now)} />}
          {tab === 'collection' && <LookCollection />}
        </>
      )}
    </div>
  );
}
