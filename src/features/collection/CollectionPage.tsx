import { useState } from 'react';
import { useBoundStore } from '../../store/useBoundStore';
import { COLLECTION_LIMIT, copiesOf } from '../../lib/collection';
import { ownedCount, quote, setAutoSell } from '../../lib/collectionActions';
import { usePersona } from '../../lib/personaResolver';
import { useCompanionArt } from '../../lib/useCompanionArt';
import { SellDialog } from './SellDialog';
import { TalentTree } from './TalentTree';
import { CharacterSheet } from './CharacterSheet';
import './collection.css';

function Card({ characterId, picked, onPick, onSkills, onOpen }: { characterId: string; picked: boolean; onPick: () => void; onSkills: () => void; onOpen: () => void }) {
  const persona = usePersona(characterId);
  const { sprite, avatar } = useCompanionArt(characterId);
  const collection = useBoundStore((s) => s.settings.collection);
  const copies = copiesOf(collection, characterId);
  const auto = collection.autoSell.includes(characterId);
  const resonance = useBoundStore((s) => s.settings.collection.talents.resonance[characterId] ?? 0);
  if (!persona) return null;
  const image = avatar ?? sprite;
  return (
    <div className={`ccard ${picked ? 'ccard--picked' : ''}`}>
      <input className="ccard__pick" type="checkbox" checked={picked} onChange={onPick} aria-label={`Select ${persona.displayName}`} />
      {copies > 1 && <span className="ccard__copies">x{copies}</span>}
      <button className="ccard__open" onClick={onOpen} aria-label={`About ${persona.displayName}`}>
        <div className="ccard__art">{image ? <img src={image} alt="" draggable={false} /> : <span>{persona.displayName.slice(0, 1)}</span>}</div>
        <div className="ccard__meta" style={{ width: '100%' }}>
          <strong>{persona.displayName}</strong>
          <span>{'★'.repeat(persona.rarity)}</span>
        </div>
      </button>
      <div className="ccard__meta muted">
        <span>Sells for {quote(characterId, 1)}</span>
        <span>{resonance > 0 ? `${resonance} resonance` : ''}</span>
      </div>
      <div className="ccard__actions">
        <button className="btn btn--small" onClick={onSkills}>
          Talents
        </button>
      </div>
      <label className="row" style={{ cursor: 'pointer', fontSize: 12 }} title="Whenever she is pulled again she is sold at once for shards">
        <input type="checkbox" checked={auto} onChange={(e) => setAutoSell(characterId, e.target.checked)} />
        Sell automatically when pulled
      </label>
    </div>
  );
}

/** Everyone the player has: sell, auto-sell, and spend skill points from copies. */
export function CollectionPage() {
  const companions = useBoundStore((s) => s.companions);
  const [picked, setPicked] = useState<string[]>([]);
  const [selling, setSelling] = useState<string[] | null>(null);
  const [skills, setSkills] = useState<string | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const ids = [...new Set(Object.values(companions).map((c) => c.characterId))];
  const count = ownedCount();
  const toggle = (id: string) => setPicked((now) => (now.includes(id) ? now.filter((p) => p !== id) : [...now, id]));

  return (
    <div className="collection">
      <div className="collection__head">
        <h2 style={{ margin: 0 }}>Collection</h2>
        <span className={count >= COLLECTION_LIMIT ? 'collection__count--full' : 'muted'}>
          {count} / {COLLECTION_LIMIT} characters
        </span>
        <span className="row">
          <button className="btn btn--small" onClick={() => setPicked(picked.length === ids.length ? [] : ids)}>
            {picked.length === ids.length && ids.length > 0 ? 'Select none' : 'Select all'}
          </button>
          <button className="btn btn--small btn--danger" disabled={picked.length === 0} onClick={() => setSelling(picked)}>
            Sell selected ({picked.length})
          </button>
        </span>
      </div>
      <p className="muted" style={{ marginBottom: 12 }}>
        Each companion has talents of her own that grow with time spent with her. Pulling someone you already have gives a copy: resonance for her talents, and a spare to sell. Selling pays shards, more for each spare copy.
      </p>
      <div className="collection__grid">
        {ids.map((id) => (
          <Card key={id} characterId={id} picked={picked.includes(id)} onPick={() => toggle(id)} onSkills={() => setSkills(id)} onOpen={() => setOpen(id)} />
        ))}
      </div>
      {selling && (
        <SellDialog
          characterIds={selling}
          onClose={() => {
            setSelling(null);
            setPicked([]);
            // Sold or not, back to the collection.
            setOpen(null);
          }}
        />
      )}
      {open && !skills && !selling && (
        <CharacterSheet
          characterId={open}
          onClose={() => setOpen(null)}
          onSkills={() => setSkills(open)}
          onSell={() => setSelling([open])}
        />
      )}
      {skills && <TalentTree characterId={skills} onClose={() => setSkills(null)} />}
    </div>
  );
}
