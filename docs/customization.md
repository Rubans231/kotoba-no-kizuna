# Customization

Everything here lives in Settings > Appearance, Layout and Keys, and is saved in `app_settings` under the key `ui` (`src/core/types/ui.ts`).

## Characters

Companions move in code on top of their generated frames (`src/lib/characterMotion.ts`, `CharacterSprite.tsx`, `characterMotion.css`):

- a body pose per expression (happy bounces, sad sinks, surprised jolts back, thinking leans, embarrassed fidgets, annoyed shakes);
- a settle when the expression changes, a glance now and then while idle, a bob while talking;
- three mouth shapes (closed, half, open) that follow the voice level, or run through a pattern when a reply lands without a voice. The `half` frames are a new frame kind (`frames:<id>:<expression>:half`), drawn by the background queue like the others, so existing companions get them over time; until then the sprite falls back to the closest shape it has.

Settings > Appearance > Character motion sets full, subtle or still. "Reduce motion" turns every animation off.

Settings > Appearance > Summon effects sets the summon and farewell scenes to 3D (Auto, High,
Low) or 2D (Off); see [Banners](banners.md#summon-animations).

Drawn poses (arms up, a hand on the cheek) are not generated yet. `frameKey` and `CharacterSprite` already take a `pose`; a producer would draw `frames:<id>:<pose>:<expression>:<mouth>` from its own base.

## Layout

Every page can be in the sidebar, under More, on the home page as a widget, several, or none. Home and Settings can never leave the sidebar. A page that is nowhere is still reachable from the command palette. Pages that cannot be widgets: Home, Settings, Headmaster; Chat is the Companion widget.

- Sidebar: Ctrl+B expanded/compact, Ctrl+Shift+B hides it, and the same key brings it back. Drag pages in the sidebar to reorder, or between the list and More.
- Home: "Customize" (or Alt+E): drag widgets, or use the arrow buttons; narrower/wider (1 to 4 columns), taller (page widgets), pin to the sidebar, remove, add. Drag a page from the sidebar onto the home page to add it.
- Settings > Layout does the same with a table, and "Restore the default layout".
- Notifications work like a phone's. A new one shows as a banner beside the bell for a few seconds (8 with a button, 12 for an error; pointing at it pauses it), at most three at once, then slides into the bell, whose badge counts the unread ones. The bell opens the notification centre: the work going on (background generation, the Studio, the bar getting ready) on top with its progress and Pause/Continue, then the rest, newest first, with when they came and their buttons. Each stays until dismissed: its ✕, or swiped sideways; "Clear all" leaves the work going on. **Queue**, at its top, lists everything waiting to be generated, group by group (what is being made, what failed and why): the arrows move a group earlier or later, which is kept (`settings.generationOrder`; "Usual order" goes back to the app's), and **Next** puts any one thing before everything else, after what is being made now. The Studio's characters and the characters' art have lines of their own there. Opening it marks them read; Escape or a click outside closes it. A ring round the bell shows work going on. The bell is there while there is something in the centre; drag it anywhere (a drag never opens it): it stays there (`settings.ui.toastPos`), inside the window when it gets smaller, and the banners and the centre open on the side with room. The centre keeps the last 50 (more while unread, never the work going on) and is not kept across a restart: the buttons (Repair, Claim, Open…) only mean something while the app runs. Settings > Appearance can leave the background work out; Settings > Notifications off leaves out all but errors; Reduce motion (or the system's) stops the slides and swipes animating. Logic: `src/lib/notificationCentre.ts` and `src/lib/notificationStack.ts` (tested).

Logic: `src/lib/layout.ts` (tested). Pages and their defaults: `src/data/pages.ts`.

## Keys

`src/lib/keybinds/`: `combo.ts` (key text, chord matcher, conflicts; tested), `actions.ts` (every action and its defaults), `useKeybinds.ts` (the listener).

- Two styles, chosen in Settings > Keys, each with its own changes: Normal (default: Alt+1..9 for pages, Ctrl+, settings, Ctrl+K search, Ctrl+B sidebar) and Vim (chords such as `g h`, `j`/`k` scroll, `i` or `/` to the text field, `?` help).
- Every action can be rebound, given several keys, or reset. Chords are several steps ("g h"). A key already used (or that begins another chord) is refused.
- "Search pages and commands" and "Go to Settings" always keep at least one key.
- Plain keys never fire while typing, nor in a study session (the rating keys are its own).

## Themes

`src/lib/theme.ts`: presets as sets of the CSS variables of `src/theme.css` (an unset variable keeps the default), plus own accent and background colours (ink and shade derived), corner roundness, and size of everything (webview zoom, needs the `core:webview:allow-set-webview-zoom` permission).

## Going back and forward

The side buttons of the mouse go back and forward through the pages you have been to, and the part of each that was open (the shop's tab, a deck, a settings section, the profile section). `Alt+Left` and `Alt+Right` do the same (Vim style: `Ctrl+O` and `Ctrl+I`). `src/lib/navHistory.ts`.


## Language
Settings > Language has two choices (`settings.language`, `src/lib/i18n/`):
- **Interface language**: page names, the sidebar, key-binding names and the Language page itself. English, Japanese, Spanish, French and German are translated so far; other pages stay English until their text is moved into `src/lib/i18n/messages.ts`. To add a language, add a column there and set `ui: true` in `languages.ts`. Missing keys fall back to English.
- **Language of the model**: one line (`replyLanguage()`) added to what the chat, the headmaster, lectures and homework are told, so they write to you in that language. Language subjects are still taught in the language being learned; the translation under it is in this language. In the chat, Japanese and Chinese are left out because the answer grammar bans Japanese characters in the translation fields (see AGENTS.md).
Card generation and the other grammar-constrained calls still write English fields.
