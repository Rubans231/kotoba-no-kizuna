import { invoke } from '@tauri-apps/api/core';
import { useBoundStore } from '../store/useBoundStore';
import type { Cosmetic } from '../data/cosmetics';
import type { ProfileSettings } from '../core/types/profile';
import { whyNotCosmetic } from './cosmetics';
import { saveProfile } from './db';
import { changeSettings } from './settings';

export const MAX_NAME = 24;

/** Changes the profile page's settings, and saves them. */
export function changeProfile(patch: Partial<ProfileSettings>): void {
  changeSettings({ profile: { ...useBoundStore.getState().settings.profile, ...patch } });
}

/** Renames the player. Blank names and long ones are tidied or refused. */
export function renameUser(name: string): void {
  const { profile, setProfile } = useBoundStore.getState();
  const clean = name.trim().replace(/\s+/g, ' ').slice(0, MAX_NAME);
  if (!profile || !clean || clean === profile.username) return;
  const next = { ...profile, username: clean };
  setProfile(next);
  void saveProfile(next);
}

/** Pays for a cosmetic and puts it in the player's collection. Throws if it cannot be bought. */
export async function buyCosmetic(item: Cosmetic): Promise<void> {
  const store = useBoundStore.getState();
  const { profile } = store;
  const wallet = { gems: profile?.gems ?? 0, shards: profile?.shards ?? 0 };
  const problem = whyNotCosmetic(item, store.settings.profile, wallet);
  if (problem || !item.price) throw new Error(`${problem ?? 'Not for sale'}.`);
  const paid = item.price.currency === 'gems' ? store.spendGems(item.price.amount) : store.spendShards(item.price.amount);
  if (!paid) throw new Error(`Not enough ${item.price.currency}.`);
  changeProfile({ owned: [...store.settings.profile.owned, item.id] });
  const after = useBoundStore.getState().profile;
  if (after) await saveProfile(after);
}

/** Reads any image the webview can show, and gives it as a square PNG of at most `side` pixels. */
async function asPng(file: File, side: number): Promise<number[]> {
  const bitmap = await createImageBitmap(file);
  const size = Math.min(bitmap.width, bitmap.height);
  const canvas = document.createElement('canvas');
  const out = Math.min(side, size);
  canvas.width = canvas.height = out;
  canvas.getContext('2d')!.drawImage(bitmap, (bitmap.width - size) / 2, (bitmap.height - size) / 2, size, size, 0, 0, out, out);
  bitmap.close();
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
  if (!blob) throw new Error("Couldn't read that image.");
  return Array.from(new Uint8Array(await blob.arrayBuffer()));
}

/** Uses an image of the player's computer as their profile picture. */
export async function uploadPicture(file: File): Promise<void> {
  const old = useBoundStore.getState().settings.profile.picture;
  const path = await invoke<string>('store_profile_picture', { bytes: await asPng(file, 512) });
  changeProfile({ picture: { kind: 'upload', path } });
  if (old.kind === 'upload') void invoke('remove_profile_picture', { path: old.path });
}

/** Wears a look the player owns. Slots and the like are not worn. */
export function equipCosmetic(item: Cosmetic): void {
  const field = ({ background: 'background', frame: 'frame', cardStyle: 'cardStyle', title: 'title' } as Record<string, keyof ProfileSettings>)[item.kind];
  if (field) changeProfile({ [field]: item.id });
}

export const isWearable = (item: Cosmetic): boolean => ['background', 'frame', 'cardStyle', 'title'].includes(item.kind);
