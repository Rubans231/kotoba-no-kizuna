import { useEffect, useState } from 'react';
import { useBoundStore } from '../../store/useBoundStore';
import { COLLECTION_LIMIT } from '../../lib/collection';
import { dismissRoomNotice, sellAuto } from '../../lib/collectionActions';
import { notify } from '../../lib/notify';
import { resolvePersona } from '../../lib/personaResolver';
import { Modal } from '../shell/Modal';
import { SellDialog } from './SellDialog';

/**
 * Watches the collection. Sells who the player chose to sell on arrival; asks
 * them to make room when it is full; and when someone new pushes it over the
 * limit, makes them sell, as the notice can be dismissed but this cannot.
 */
export function RoomGuard() {
  const companions = useBoundStore((s) => s.companions);
  const dismissedAt = useBoundStore((s) => s.settings.collection.dismissedAt);
  const autoSell = useBoundStore((s) => s.settings.collection.autoSell);
  const loaded = useBoundStore((s) => s.profile !== null);
  const [selling, setSelling] = useState(false);
  const count = new Set(Object.values(companions).map((c) => c.characterId)).size;

  useEffect(() => {
    if (!loaded || !Object.values(companions).some((c) => autoSell.includes(c.characterId))) return;
    void sellAuto().then((sold) => {
      const generated = useBoundStore.getState().proceduralCharacters;
      for (const { characterId, shards } of sold) {
        notify({ kind: 'done', title: `${resolvePersona(characterId, generated)?.displayName ?? 'A companion'} was sold`, text: `+${shards} shards (set to sell automatically).` });
      }
    });
  }, [loaded, companions, autoSell]);

  if (!loaded) return null;
  const over = count - COLLECTION_LIMIT;
  if (over > 0) return <SellDialog key="forced" characterIds={[]} need={over} onClose={() => {}} />;
  if (count === COLLECTION_LIMIT && dismissedAt !== count && !selling) {
    return (
      <Modal label="Make room" onClose={dismissRoomNotice}>
        <h3>Your collection is full</h3>
        <p style={{ margin: '8px 0' }}>
          You have {COLLECTION_LIMIT} characters, the most you can keep. If you pull someone new you will have to sell someone to make room.
        </p>
        <p className="muted">Sell now, or sell the ones you do not need in the Collection page any time.</p>
        <div className="row row--end">
          <button className="btn" onClick={dismissRoomNotice}>
            Not now
          </button>
          <button className="btn btn--primary" onClick={() => setSelling(true)}>
            Make room
          </button>
        </div>
      </Modal>
    );
  }
  if (selling) return <SellDialog characterIds={[]} need={0} onClose={() => setSelling(false)} />;
  return null;
}
