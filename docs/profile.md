# Profile

Click your picture at the top of the sidebar (or `Alt+0`, or `g u` in Vim style) to open your profile. It is a page like any other (`profile` in `src/data/pages.ts`): it can also be a widget on the home page, or in the sidebar from Settings > Layout.

## Layout

Tabs on top (Overview, Companions, Collection, Activity), with **Look** and the reset arrow next
to them. On the left: your picture, name, title and level, a row of stats, and your cards. On
the right, **your favourite on her own stage**: a framed panel, so her art never blurs into the
page. Splash art and scenes fill it edge to edge; a sprite stands on a soft floor. Under her, a
name plate with her bond and the heart; over her, what she says to you today.

## Your favourite

The heart, on her card in the Collection, her character sheet, her chat, the stage or the
Companions tab, makes a companion your favourite (one at a time; click again to undo). She:

- stands on your profile;
- greets you at the top of the home page, with a line for the time of day, spoken once a day;
- pops in during reviews, in a corner: at the start, after 5 right in a row (then every 10
  more), when you miss 3 out of 4 (to lift you up), and at the end. Never more often than
  every 6 answers.

Her lines are written for her by the language model in her personality, voiced in her voice,
and three poses (waving, cheering, encouraging) are drawn from her sprite, each as she would
do it: all in the background, once (`src/lib/cheers.ts`). Until then, plain lines and her usual
sprite stand in. In a language subject (the active one) she says them in the language, at your
level, with the reading and meaning under them; they are written again when the active
subject's language changes, and the old ones are said until then. **Settings > Companions > Your favourite**: who, and whether she greets, pops
in during reviews and speaks.

## Editing

There is no edit mode: whatever can be changed shows a pencil or an outline when the pointer is
over it, and changes where it is.

- **Picture, name, title**: click them. The name is written in place (Enter to keep, Escape to
  undo).
- **Stats under your name**: click the row.
- **Cards**: each has a ⋯ menu: choose its stats or art, wider or narrower, move up or down,
  remove. "About me" is written in place: click it. **Add a card** is the last tile.
- **The stage**: **Change** chooses who stands there (she becomes your favourite) and what of
  her: splash art, animated (the moving sprite, with an expression of your choice), sprite, a
  still face per expression, her chat scene, a cutscene.
- **Look**: backgrounds, frames, card styles and your accent colour; the arrow next to it goes
  back to the default look.
- **Collection**: "Show on my profile" puts her splash art on the stage (she becomes your
  favourite).

Cards: Stats (up to eight of `PROFILE_STATS`, `src/lib/profileStats.ts`, all measured from your data), Splash gallery (three slots to start), About me, Closest companions, Activity. Four cards to start.

Settings are saved under the key `profile` in `app_settings` (`src/core/types/profile.ts`); the
favourite is saved with her (`is_favorite`).

## Looks from the shop

All in `src/data/cosmetics.ts`. Free ones are yours from the start. The Shop has two profile sections:

The shop has four tabs: Daily offers, Monthly offers, Featured looks and Look collection.

- **Fancy and rotating** (Featured looks): animated backgrounds, frames and card styles, and titles, for shards. Two come in the daily offers and two in the monthly ones (picked by date, the same all day / month). Once bought they are yours for good.
- **Always here** (Look collection): static backgrounds, frames, card styles, titles for gems, and more room: gallery slots 4 to 6 and cards 5 and 6, which are bought in order.

Items you do not own show a lock. Clicking one says where it can be had (always on sale, today only, this month only, not today, or what you need first) and its price, and lets you buy and wear it right there, without going to the shop. If a bought item is ever missing (after a reset), the free look of its kind is used. "Reduce motion" (Settings > Appearance) stops the animated looks.

To add a look: an entry in `COSMETICS`, and CSS in `src/features/profile/profile.css` (`pf-bg--<id>`, `pf-frame--<id>` or `pf-card--<id>`). `pnpm test` checks the catalog and the rotation.
