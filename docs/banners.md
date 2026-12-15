# Banners and currency

A new profile starts with 300 gems and 60 shards.

| Currency | Spent on | Earned from |
|---|---|---|
| Gems | Standard Summon, the [Shop](shop.md) | [Commissions](commissions.md), duplicate refunds, the Shop |
| Shards | Random banner, the Shop | Every [Standard Summon](#standard-summon) pull, the Shop |

## Standard Summon

Pulls a [built-in companion](companions.md#built-in-companions). Configured in
`src/data/gachaBanner.ts`.

| | |
|---|---|
| Cost | 100 gems |
| Rates | ★3 70%, ★4 25%, ★5 5% |
| Pity | Every 10th pull without a ★5 is a guaranteed ★5 |
| Shards per pull | ★3 5, ★4 15, ★5 45, also for duplicates |
| Duplicate | Refunds 20 gems |

## Random banner

Generates a new [companion](companions.md#generated-companions), whose design you then
review in the [Studio](art-and-lora.md#studio). Configured in
`src/lib/randomBanner.ts`.

| | |
|---|---|
| Cost | 15 shards, refunded if generation fails |
| Chance of a companion | 1 in 6 |
| Rarity when successful | ★3 68%, ★4 25%, ★5 7% |
| Limit | 12 generated companions. Discard or wager one to make room; they stay in the [Archive](art-and-lora.md#archive) |

A hit joins at once: at every start, and after every hit, the app has the language model
make two ★3 companions, one ★4 and one ★5 ahead, while you aren't chatting. If none of
the rarity is waiting, she is made on the spot, which takes a minute.
