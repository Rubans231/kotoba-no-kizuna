# Stories and moments

## Stories

A page of short visual-novel stories that your companions act out about what you're
studying. Each is made entirely in the background while you use the app (group "Stories
and moments" in the generation bar), one step at a time, so there is always one ready:

1. **Script**: the language model writes 2–3 scenes about the next topic of your current
   subject (`Subject.topics`), or for a language, the next theme of its culture or of her own
   life (`src/data/storyThemes.ts`): whatever was told about least. It is told what was told
   before, and one with much the same title or words to learn is written again
   (`src/lib/story/variety.ts`). It stars up to two companions who have a
   picture, in their own personalities. It includes a question for you in each scene and
   3–5 flashcards of what was learned. `normalizeStory` (`src/lib/story/story.ts`, tested)
   makes whatever the model wrote safe to play. Who says a line is found however the model
   writes them: ID, name, either half of "Miyabi-chan (みやびちゃん)", with or without the
   honorific (`castMember` in `casting.ts`, tested). What nobody of the cast says is the
   narrator's, who is neither seen nor voiced; a story that is only that is written again.
2. **Places**: each is painted by ComfyUI (scenery, no people).
3. **Props**: things the story shows. Real things (an amoeba, a planet, a landmark) are
   photographs from Wikimedia Commons when **Settings > Network** allows the web
   (`find_photo`; freely licensed, credited on screen). Otherwise they are drawn and cut
   out. With neither, the prop's name is shown.
4. **Poses**: how each of the cast stands in stories, in the moods this one uses
   (`src/lib/story/poses.ts`): written for them once by the language model, drawn after their
   approved design (or their sprite) from the thighs up, and cut out. Kept, so that the next
   story has them already (`frames:<id>:story:...`); their lips are drawn once the story is
   ready. They have nothing to do with LoRA training or its images, and the chat sprites stay
   as they are. Until a pose is drawn, or if it can't be, the chat sprite stands in for it.
5. **Voices**: every line is spoken ahead into a file, in its speaker's voice.

Each step follows the last at once. A story finished without the voice engine, or with a line
that failed, gets its voices once there are any; at startup one waits to hear whether there are.
Older stories that were all narrated are written again with the cast in them, keeping their
places and props.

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

## In the language being learned

A language subject's stories and moments are told in the language, at the subject's level:
every line, the narration, the title, and each question and its explanation, with how it is
read (kana, pinyin) and its meaning in English under it once it is typed out. **かな / Pinyin**
and **EN** hide either (`settings.storyText`). A question's choices are in the language when
it asks how to say something, in English when it asks what something means; the lesson at the
end is in the language too. What slips into English is translated on its own, and a line is only
in the language if most of it is (one word of it in an English sentence isn't). Its words have the
chat's tools (**Words**, **Furigana**): point at one or click it for its meaning, a card or an
explanation, or select any passage; Auto waits while you look. Other subjects are told in English.

A story or moment that comes back mostly not in the language's script (the model slipped back
into English) is written again. Each keeps the language it is in: older stories in English are
written again in the background, one at a time, keeping their places and props; a moment is
shown in the chat of a subject in its language, and her older moments in English make way
once one in the language is ready.

Both are stored in `generated_assets` (`story:<id>`, `moment:<characterId>:<id>`) and
survive restarts; unfinished ones continue where they stopped.
