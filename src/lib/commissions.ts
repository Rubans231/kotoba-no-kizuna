import { useBoundStore } from '../store/useBoundStore';
import type { DailyCommission } from '../core/types/database';
import { COMMISSION_DEFINITIONS } from '../data/commissions';
import { loadCommissions, saveProfile, upsertCommission } from './db';
import { notify } from './notify';
import { today } from './today';

let loading: Promise<void> | null = null;

async function load(date: string): Promise<void> {
  const saved = await loadCommissions(date);
  const missing = COMMISSION_DEFINITIONS.filter((def) => !saved.some((c) => c.commissionId === def.commissionId)).map(
    ({ commissionId, target, rewardGems }): DailyCommission => ({ commissionId, date, target, rewardGems, progress: 0, completed: false, claimed: false }),
  );
  for (const commission of missing) await upsertCommission(commission);
  useBoundStore.getState().setCommissions([...saved, ...missing]);
}

/** Today's commissions. Call now and then, because a new day can start while the app is open. */
export async function refreshCommissions(): Promise<void> {
  const date = today();
  if (Object.values(useBoundStore.getState().commissions).some((c) => c.date === date)) return;
  loading ??= load(date).finally(() => {
    loading = null;
  });
  await loading;
}

/** Counts towards a commission. The player hears about it when it is done. */
export async function advanceCommission(commissionId: string, amount: number): Promise<void> {
  try {
    await refreshCommissions();
    const commission = useBoundStore.getState().incrementCommission(commissionId, amount);
    if (!commission) return;
    await upsertCommission(commission);
    if (!commission.completed) return;
    notify({
      id: `commission:${commissionId}`,
      kind: 'reward',
      title: 'Commission done',
      text: `${COMMISSION_DEFINITIONS.find((def) => def.commissionId === commissionId)?.title}: ${commission.rewardGems} gems`,
      action: { label: 'Claim', run: () => claimCommission(commissionId) },
    });
  } catch (err) {
    useBoundStore.getState().addLog('error', `Couldn't save a commission: ${err instanceof Error ? err.message : String(err)}`);
  }
}

export function claimCommission(commissionId: string): void {
  const store = useBoundStore.getState();
  const commission = store.commissions[commissionId];
  if (!commission?.completed || commission.claimed) return;
  store.claimCommission(commissionId);
  store.addGems(commission.rewardGems);
  store.dismissNotification(`commission:${commissionId}`);
  const { commissions, profile } = useBoundStore.getState();
  void upsertCommission(commissions[commissionId]);
  if (profile) void saveProfile(profile);
}

/** How many can be claimed. */
export function claimable(commissions: Record<string, DailyCommission>): number {
  return Object.values(commissions).filter((c) => c.completed && !c.claimed).length;
}
