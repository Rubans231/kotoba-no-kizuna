# Talents

Every companion has three talents of her own, each with five ranks:

| Talent | What it does |
|---|---|
| **Signature** | Her own way of teaching. Rank 1: she does it now and then; 2: often; 3: always. Rank 4: the other companions pick it up now and then. Rank 5: every companion does it always (a switch on the Talents page). |
| **Heart** | More bond from everything you share with her: +8%, +16%, +25%, +35%, +50%. At rank 5, everything you do with her counts double toward her resonance. |
| **Fortune** | One of: the stories she hosts pay more gems (+15% to +100%), studying cards while she's your companion earns gems (1 for every 25 cards, down to 1 for every 6), or she sells for more shards (+10% to +75%). |

The shipped companions' talents are written by hand (Rin's signature is Register Radar,
Sora's Context Booster, Aoi's Deep Teaching, Yui's Detective's Case File). A generated companion's
are written for her by the language model once she joins, from her personality and specialty;
until then she has plain ones. Her fortune follows her kind.

## Growing them

Ranks are bought with her **resonance**, which only time with her gives:

| | Resonance |
|---|---|
| Each of her replies | 3 |
| Each card reviewed while she's your companion | 1 |
| A story she hosts, watched to the end (a guest gets 10) | 20, +5 per right answer |
| Each extra copy of her | 200 |

Each rank costs 150, 400, 900, 1,800 and 3,500 resonance, and needs a bond (the average of her
relationship stats) of level 1 to 5. Ranks 4 and 5 also cost 300 and 800 gems. All three
talents at rank 5 are about 20,000 resonance: months of daily study with her.

## From the old rules

Skills and abilities of earlier versions turn into resonance once, on the first start: 200 for
every extra copy of a companion, and 1,500 to each companion whose ability was unlocked.

## For contributors

The rules are in `src/lib/talents.ts` (pure, tested), the shipped companions' talents in
`SHIPPED` there; `src/lib/talentActions.ts` earns, awakens and writes the generated ones.
