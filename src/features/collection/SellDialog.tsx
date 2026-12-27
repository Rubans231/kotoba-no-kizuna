import { useMemo, useState } from 'react';
import { useBoundStore } from '../../store/useBoundStore';
import { COLLECTION_LIMIT, copiesOf } from '../../lib/collection';
import { quote, sell } from '../../lib/collectionActions';
import type { ChatFate, Sale } from '../../lib/collectionActions';
import { frameKey } from '../../lib/generation/expressionFrames';
import { asset } from '../../lib/generation/assets';
import { artSrc } from '../../lib/artUrl';
import { resolvePersona } from '../../lib/personaResolver';
import { builtInArt } from '../../data/companionArt';
import { Modal } from '../shell/Modal';
import { SellScene } from './SellScene';
import type { Leaving } from './SellScene';
import './collection.css';

interface Row {
  characterId: string;
  count: number;
  fate: 'stash' | 'transfer' | 'delete';
  to: string;
}

interface Props {
  characterIds: string[];
  /** At least this many must go entirely: the collection is over its limit. Cannot be closed until done. */
  need?: number;
  onClose: () => void;
}

/** Choose how many to sell and what happens to the chats, then the farewell. */
export function SellDialog({ characterIds, need = 0, onClose }: Props) {
  const companions = useBoundStore((s) => s.companions);
  const generated = useBoundStore((s) => s.proceduralCharacters);
  const collection = useBoundStore((s) => s.settings.collection);
  const [ids, setIds] = useState(characterIds);
  const [rows, setRows] = useState<Record<string, Row>>({});
  const [scene, setScene] = useState<{ leaving: Leaving[]; shards: number } | null>(null);
  const [busy, setBusy] = useState(false);

  const owned = useMemo(() => Object.values(companions), [companions]);
  const name = (id: string) => resolvePersona(id, generated)?.displayName ?? id;
  const rowOf = (id: string): Row => rows[id] ?? { characterId: id, count: copiesOf(collection, id), fate: 'stash', to: '' };
  const change = (id: string, patch: Partial<Row>) => setRows((now) => ({ ...now, [id]: { ...rowOf(id), ...patch } }));

  const selling = ids.map(rowOf);
  const leavingEntirely = selling.filter((r) => r.count >= copiesOf(collection, r.characterId)).length;
  const total = selling.reduce((sum, r) => sum + quote(r.characterId, r.count), 0);
  const enough = leavingEntirely >= need && selling.length > 0;
  // Chats can go to anyone who stays.
  const staying = owned.filter((c) => !selling.some((r) => r.characterId === c.characterId && r.count >= copiesOf(collection, r.characterId)));

  const confirm = async () => {
    setBusy(true);
    const sales: Sale[] = selling.map((r) => {
      const target = staying.find((c) => c.instanceId === r.to) ?? staying[0];
      const chats: ChatFate = r.fate === 'transfer' && target ? { kind: 'transfer', to: target.instanceId } : r.fate === 'delete' ? { kind: 'delete' } : { kind: 'stash' };
      return { characterId: r.characterId, count: r.count, chats };
    });
    const leaving: Leaving[] = selling.map((r) => {
      const art = builtInArt(r.characterId);
      const sprite = art?.sprite ?? artSrc(useBoundStore.getState().characterArt[r.characterId]?.spriteImagePath);
      const sadPath = asset(frameKey(r.characterId, 'sad', 'closed'));
      return { name: name(r.characterId), image: sprite ?? null, sad: sadPath ? artSrc(sadPath) : null, persona: resolvePersona(r.characterId, useBoundStore.getState().proceduralCharacters) };
    });
    const shards = await sell(sales);
    setScene({ leaving, shards });
  };

  if (scene) return <SellScene leaving={scene.leaving} shards={scene.shards} onDone={onClose} />;

  return (
    <Modal label="Sell companions" onClose={need > 0 ? () => {} : onClose}>
      <div className="sell">
        <h3>{need > 0 ? 'Your collection is full' : 'Sell companions'}</h3>
        {need > 0 && (
          <p className="muted">
            You can keep {COLLECTION_LIMIT} different companions and have {owned.length}. Choose at least {need} to let go.
          </p>
        )}
        <div className="sell__rows">
          {need > 0 && (
            <div className="row" style={{ flexWrap: 'wrap' }}>
              {owned.map((c) => (
                <label key={c.characterId} className="row" style={{ cursor: 'pointer' }}>
                  <input
                    type="checkbox"
                    checked={ids.includes(c.characterId)}
                    onChange={(e) => setIds((now) => (e.target.checked ? [...now, c.characterId] : now.filter((id) => id !== c.characterId)))}
                  />
                  {name(c.characterId)}
                </label>
              ))}
            </div>
          )}
          {selling.map((r) => {
            const copies = copiesOf(collection, r.characterId);
            return (
              <div key={r.characterId} className="sell__row">
                <strong>{name(r.characterId)}</strong>
                <span>{quote(r.characterId, r.count)} shards</span>
                <div className="row" style={{ flexWrap: 'wrap' }}>
                  {copies > 1 && (
                    <label className="row">
                      Copies
                      <select className="field" value={r.count} onChange={(e) => change(r.characterId, { count: Number(e.target.value) })}>
                        {Array.from({ length: copies }, (_, i) => i + 1).map((n) => (
                          <option key={n} value={n}>
                            {n === copies ? `all ${n}` : n}
                          </option>
                        ))}
                      </select>
                    </label>
                  )}
                  {r.count >= copies && (
                    <label className="row">
                      The chats
                      <select className="field" value={r.fate} onChange={(e) => change(r.characterId, { fate: e.target.value as Row['fate'] })}>
                        <option value="stash">Stash (back if they return)</option>
                        <option value="transfer" disabled={staying.length === 0}>Give to another companion</option>
                        <option value="delete">Delete</option>
                      </select>
                    </label>
                  )}
                  {r.count >= copies && r.fate === 'transfer' && (
                    <select className="field" aria-label="Who gets the chats" value={r.to || staying[0]?.instanceId} onChange={(e) => change(r.characterId, { to: e.target.value })}>
                      {staying.map((c) => (
                        <option key={c.instanceId} value={c.instanceId}>
                          {name(c.characterId)}
                        </option>
                      ))}
                    </select>
                  )}
                </div>
              </div>
            );
          })}
        </div>
        <div className="row row--end">
          <strong style={{ marginRight: 'auto' }}>Total: {total} shards</strong>
          {need === 0 && (
            <button className="btn" onClick={onClose} disabled={busy}>
              Keep them
            </button>
          )}
          <button className="btn btn--danger" disabled={!enough || busy} onClick={() => void confirm()}>
            Sell
          </button>
        </div>
      </div>
    </Modal>
  );
}
