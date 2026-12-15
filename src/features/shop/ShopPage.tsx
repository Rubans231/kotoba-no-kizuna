import { useEffect, useState } from 'react';
import { BookOpen, Gem, Gift, HeartHandshake, Repeat, Sparkles, UserPlus } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { useBoundStore } from '../../store/useBoundStore';
import type { ShopEffect } from '../../data/shop';
import { artSrc } from '../../lib/artUrl';
import { shopPictureKey } from '../../lib/generation/shopPictures';
import { notify } from '../../lib/notify';
import { resolvePersona } from '../../lib/personaResolver';
import type { Offer } from '../../lib/shop';
import { inStock, nextMonthStart } from '../../lib/shop';
import { buy, currentOffers, refreshShop, whyNot } from '../../lib/shopActions';
import { addDays, dayKey, dayToDate, endOfDay } from '../../lib/study/day';
import { useNow } from '../../lib/useNow';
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
  const picture = useBoundStore((s) => s.generatedAssets[shopPictureKey(item.id)]);
  // whyNot reads the store itself; these make the card check again when they change.
  useBoundStore((s) => s.profile);
  useBoundStore((s) => s.companions);
  const [giftTo, setGiftTo] = useState<string | null>(null);
  const [buying, setBuying] = useState(false);
  const target = giftTo ?? activeCompanionId ?? firstCompanion;
  const problem = whyNot(offer, target);
  const Icon = ICONS[item.effect.kind];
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
    <article className={`shop-offer ${left === 0 ? 'shop-offer--sold' : ''}`}>
      {picture && <img className="shop-offer__picture" src={artSrc(picture) ?? ''} alt="" draggable={false} />}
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
    </article>
  );
}

/** Offers that change every study day, and others every month. */
export function ShopPage() {
  const profile = useBoundStore((s) => s.profile);
  const dayStartHour = useBoundStore((s) => s.settings.dayStartHour);
  const now = useNow(30_000);
  const day = dayKey(now, dayStartHour);
  const [loaded, setLoaded] = useState<string | null>(null);

  // Again when a new day starts while the shop is open.
  useEffect(() => {
    void refreshShop().then(() => setLoaded(day));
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
      {loaded === day && (
        <>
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
        </>
      )}
    </div>
  );
}
