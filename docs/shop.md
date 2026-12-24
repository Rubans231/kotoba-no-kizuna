# Shop

**Shop** in the sidebar sells gifts, study boosts, currency and companions for
[gems and shards](banners.md). Defined in `src/data/shop.ts`. With ComfyUI, every item gets
a picture, made in the [background](art-and-lora.md#background-generation): what is on sale now is drawn first, opening the shop asks for what is missing, and until a picture exists its place shows the kind of item and where it is (drawing, waiting, paused, or that ComfyUI is needed), so the page does not jump or look empty. Looks for the profile are drawn in code and never wait for a picture.

## Today

Six offers, drawn from the list below, change when the [study day](study.md#streak)
starts. They are the same all day, also after a restart. The first is the day's deal, at
25% off. Each has a stock for the day.

| Item | Price | Stock | Does |
|---|---|---|---|
| Matcha set | 40 gems | 2 | Gift: comfort +4, trust +2 |
| Taiyaki | 30 gems | 3 | Gift: friendship +4 |
| Bunch of flowers | 50 gems | 2 | Gift: affection +5 |
| Study notebook | 45 gems | 2 | Gift: respect +3, study compatibility +3 |
| Hairpin | 12 shards | 1 | Gift: affection +6, comfort +3 |
| Festival tickets | 20 shards | 1 | Gift: shared memories +5, friendship +3 |
| Study boost | 40 gems | 2 | 10 new cards today on top of the limit, in the subject you study now |
| Shards | 100 gems | 3 | 15 shards |
| Gems | 15 shards | 3 | 70 gems |

A gift goes to the companion you choose on it; the one in the chat is chosen first. It also
gives bond experience, and can unlock [abilities](abilities.md). For comparison, a
conversation moves these points by 0 to 2 a reply.

## This month

The same every month, with fresh stock on the first study day of the month.

| Item | Price | Stock | Does |
|---|---|---|---|
| Companion of the month, ★4 | 150 shards | 1 | A new [generated companion](companions.md#generated-companions), always ★4 |
| Companion of the month, ★5 | 600 shards | 1 | The same, always ★5 |
| Bouquet for everyone | 250 gems | 1 | Gift to every companion: affection +4, friendship +3 |
| Shard chest | 300 gems | 2 | 60 shards |

A companion of the month is made like a [Random banner](banners.md#random-banner) hit:
the language model invents her, and her design waits for your review in the Studio. She
counts towards the 12 generated companions. If the model can't be reached, you get the
shards back.

The Random banner takes about 90 shards for a companion on average, and about 1,300 for
a ★5. No trade turns gems into more gems.

## Changing it

Items, prices and stock are in `src/data/shop.ts`; what an item can do is `ShopEffect`, and
`src/lib/shopActions.ts` carries it out. Purchases are counted per day and month in the
`shop_purchases` table. `pnpm test` checks that every item appears in the daily offers,
and that trading can't create gems.
