import { invoke } from '@tauri-apps/api/core';
import { drawing } from '../drawingGate';
import { DAILY_POOL, MONTHLY_ITEMS } from '../../data/shop';
import type { ShopItem } from '../../data/shop';
import { BASE_NEGATIVE } from '../renderImage';
import { dailyOffers, monthlyOffers, monthOf } from '../shop';
import { today } from '../today';
import { asset, canDraw, recordAsset, waitToDraw } from './assets';
import type { Producer } from './queue';

const SIZE = 768;
const STYLE = 'no humans, still life, centered, simple background, soft lighting, warm colors, highly detailed';
const NEGATIVE = `${BASE_NEGATIVE}, person, girl, boy, hands, text, logo, cropped`;

/** The name of the group in the progress bar. */
export const SHOP_PICTURES = 'Shop pictures';

export const shopPictureKey = (itemId: string) => `shop:${itemId}`;

async function draw(item: ShopItem): Promise<void> {
  await waitToDraw();
  const path = await drawing(() => invoke<string>('generate_character_image', {
    kind: 't2i_base',
    positivePrompt: `${item.picture}, ${STYLE}`,
    negativePrompt: NEGATIVE,
    referenceImagePaths: [],
    inputImagePath: null,
    maskPng: null,
    loraName: null,
    loraWeight: null,
    width: SIZE,
    height: SIZE,
    cutout: false,
    background: true,
  }));
  await recordAsset(shopPictureKey(item.id), path);
}

/**
 * Every item on sale now first, so that what is on the page is drawn before
 * what is only in the pool for other days.
 */
export function inOrder(onSale: ShopItem[], all: ShopItem[]): ShopItem[] {
  const seen = new Set<string>();
  return [...onSale, ...all].filter((item) => !seen.has(item.id) && !!seen.add(item.id));
}

/** A picture for every item the shop sells. */
export const shopPictures: Producer = {
  group: SHOP_PICTURES,
  available: canDraw,
  missing: () => {
    const day = today();
    const onSale = [...dailyOffers(day), ...monthlyOffers(monthOf(day))].map((offer) => offer.item);
    return inOrder(onSale, [...DAILY_POOL, ...MONTHLY_ITEMS])
      .filter((item) => !asset(shopPictureKey(item.id)))
      .map((item) => ({ key: shopPictureKey(item.id), label: item.name, run: () => draw(item) }));
  },
};
