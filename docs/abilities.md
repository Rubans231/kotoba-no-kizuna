# Abilities

Abilities change how every companion teaches. Each unlocks when you own its
companion and reach the required [bond level](teaching.md#relationship).

| Ability | Companion | Bond level | Effect |
|---|---|---|---|
| Register Radar | Rin | 2 | Usage notes say whether a word is casual, neutral or formal |
| Context Booster | Sora | 2 | Memory hooks include an example sentence |
| Deep Teaching | Aoi | 3 | Every companion teaches at ★5 depth |
| Detective's Case File | Yui | 4 | Kanji words include a component breakdown |

Unlocks are permanent. Turn each ability on or off in the **Abilities** tab.

## Add an ability

1. Add the definition to `src/data/abilities.ts`.
2. Add its prompt text to `abilityInstructions` in `src/core/types/companion.ts`.
