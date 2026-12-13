# Banners and currency

A new profile starts with 300 gems and 60 shards.

| Currency | Spent on | Earned from |
|---|---|---|
| Gems | Standard Summon | [Commissions](commissions.md), duplicate refunds |
| Shards | Random banner | Nothing yet; see [Known gap](#known-gap) |

## Standard Summon

Pulls a [built-in companion](companions.md#built-in-companions). Configured in
`src/data/gachaBanner.ts`.

| | |
|---|---|
| Cost | 100 gems |
| Rates | ★3 70%, ★4 25%, ★5 5% |
| Pity | Every 10th pull without a ★5 is a guaranteed ★5 |
| Duplicate | Refunds 20 gems |

## Random banner

Generates a new [companion](companions.md#generated-companions). Configured in
`src/lib/randomBanner.ts`.

| | |
|---|---|
| Cost | 15 shards, refunded if generation fails |
| Chance of a companion | 1 in 6 |
| Rarity when successful | ★3 68%, ★4 25%, ★5 7% |
| Limit | 12 generated companions. Discard or wager one to make room |

## Known gap

Nothing awards shards yet. The starting 60 cover four attempts.
