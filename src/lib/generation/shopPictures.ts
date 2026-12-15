import { invoke } from '@tauri-apps/api/core';
import { DAILY_POOL, MONTHLY_ITEMS } from '../../data/shop';
import type { ShopItem } from '../../data/shop';
import { BASE_NEGATIVE } from '../renderImage';
import { asset, canDraw, recordAsset, waitToDraw } from './assets';
import type { Producer } from './queue';

const SIZE = 768;
const STYLE = 'no humans, still life, centered, simple background, soft lighting, warm colors, highly detailed';
const NEGATIVE = `${BASE_NEGATIVE}, person, girl, boy, hands, text, logo, cropped`;

export const shopPictureKey = (itemId: string) => `shop:${itemId}`;

async function draw(item: ShopItem): Promise<void> {
  await waitToDraw();
  const path = await invoke<string>('generate_character_image', {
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
  });
  await recordAsset(shopPictureKey(item.id), path);
}

/** A picture for every item the shop sells. */
export const shopPictures: Producer = {
  group: 'Shop pictures',
  available: canDraw,
  missing: () =>
    [...DAILY_POOL, ...MONTHLY_ITEMS]
      .filter((item) => !asset(shopPictureKey(item.id)))
      .map((item) => ({ key: shopPictureKey(item.id), label: item.name, run: () => draw(item) })),
};
