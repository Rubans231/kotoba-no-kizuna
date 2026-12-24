import type { StateCreator } from 'zustand';

export interface ShopSlice {
  /** Purchases of the current day and month, by "period/itemId" (src/lib/shop.ts). */
  shopPurchases: Record<string, number>;
  setShopPurchases: (purchases: Record<string, number>) => void;
  countShopPurchase: (key: string) => void;
}

export const createShopSlice: StateCreator<ShopSlice> = (set) => ({
  shopPurchases: {},
  setShopPurchases: (shopPurchases) => set({ shopPurchases }),
  countShopPurchase: (key) => set((s) => ({ shopPurchases: { ...s.shopPurchases, [key]: (s.shopPurchases[key] ?? 0) + 1 } })),
});
