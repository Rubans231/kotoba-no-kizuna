# Stories and moments

## Stories

A page of short visual-novel stories that your companions act out about what you're
studying. Each is made entirely in the background while you use the app (group "Stories
and moments" in the generation bar), one step at a time, so there is always one ready:

1. **Script**: the language model writes 2–3 scenes about the next topic of your current
   subject (`Subject.topics`, round and round), starring up to two companions who have a
   picture, in their own personalities. It includes a question for you in each scene and
   3–5 flashcards of what was learned. `normalizeStory` (`src/lib/story/story.ts`, tested)
   makes whatever the model wrote safe to play.
2. **Places**: each is painted by ComfyUI (scenery, no people).
3. **Props**: things the story shows. Real things (an amoeba, a planet, a landmark) are
   photographs from Wikimedia Commons when **Settings > Network** allows the web
   (`find_photo`; freely licensed, credited on screen). Otherwise they are drawn and cut
   out. With neither, the prop's name is shown.
4. **Voices**: every line is spoken ahead into a file, in its speaker's voice.

The player (`src/features/story/StoryPlayer.tsx`) shows the place with a slow pan, the cast
standing in it with their faces and lip-sync (the one speaking lit, the others dimmed),
props popping up, the line typed out in a dialogue box, and the questions. Click or Space
to go on, Auto to go on by itself, Esc to close. At the end: the lesson, the takeaways,
**Keep as cards** (into the subject's deck), and 20 gems plus 5 per right answer the first
time.

Two unwatched stories are kept ready. **Make the next one now** asks for one at once.

## Moments

Short scenes of one companion in her own room (her chat background), 4–7 voiced lines:
she teases you, gets flustered, fusses over you, shows you something she found. One per
companion is kept ready. In chat, after she answers, sometimes (not before 4 replies, not
within 20 minutes of the last, then a 30% chance; `src/lib/story/moments.ts`), once she has
finished speaking, the app fades away and her moment plays full screen.

Turn them off in **Settings > Chat > Moments**.

Both are stored in `generated_assets` (`story:<id>`, `moment:<characterId>:<id>`) and
survive restarts; unfinished ones continue where they stopped.
