# Profile

Click your picture at the top of the sidebar (or `Alt+0`, or `g u` in Vim style) to open your profile. It is a page like any other (`profile` in `src/data/pages.ts`): it can also be a widget on the home page, or in the sidebar from Settings > Layout.

## Layout

Like the profile of a game: sections on the left (Info, Companions, Collection, Activity), your picture, name, title and level at the top, a row of big stats under them, your cards below, and one character large on the right, fading into the background and standing in a glow. "More" has Edit profile, Change the look and Back to the default look.

- **The character** (Info): any companion you own, and what of her to show, from a dropdown of what she has: splash art (still), animated (the moving sprite, as in the chat, with an expression of your choice), sprite (still), a still face per expression, her chat scene. Splash art fills the space; sprites stand on a platform.
- **Collection**: all your splash arts; "Show on my profile" puts one on the right.

## Editing

Edit works on the profile itself, and every choice is a preview, not a list:

- Click the picture (companion faces, or an image from your computer: cut to a square, kept on this computer only, `src-tauri/src/profile.rs`), the title (title chips as they look), the stats under your name or on a card (tiles with your current numbers), the character, or a gallery card (tiles with their art).
- "Look": backgrounds, frames and card styles drawn as themselves, and your accent colour.
- Cards: add from a gallery of small live cards, move, make wider or narrower, remove. "About me" is written in place. Name: in place too.

Cards: Stats (up to eight of `PROFILE_STATS`, `src/lib/profileStats.ts`, all measured from your data), Splash gallery (three slots to start), About me, Closest companions, Activity. Four cards to start.

Settings are saved under the key `profile` in `app_settings` (`src/core/types/profile.ts`).

## Looks from the shop

All in `src/data/cosmetics.ts`. Free ones are yours from the start. The Shop has two profile sections:

The shop has four tabs: Daily offers, Monthly offers, Featured looks and Look collection.

- **Fancy and rotating** (Featured looks): animated backgrounds, frames and card styles, and titles, for shards. Two come in the daily offers and two in the monthly ones (picked by date, the same all day / month). Once bought they are yours for good.
- **Always here** (Look collection): static backgrounds, frames, card styles, titles for gems, and more room: gallery slots 4 to 6 and cards 5 and 6, which are bought in order.

Items you do not own show a lock. Clicking one says where it can be had (always on sale, today only, this month only, not today, or what you need first) and its price, and lets you buy and wear it right there, without going to the shop. If a bought item is ever missing (after a reset), the free look of its kind is used. "Reduce motion" (Settings > Appearance) stops the animated looks.

To add a look: an entry in `COSMETICS`, and CSS in `src/features/profile/profile.css` (`pf-bg--<id>`, `pf-frame--<id>` or `pf-card--<id>`). `pnpm test` checks the catalog and the rotation.
