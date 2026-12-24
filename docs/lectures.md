# Lectures and homework

**Lecture** and **Homework** are two pages (sidebar, under Subjects). They use the local model only, like the rest of the app.

## A lecture
1. Pick a subject, a teacher (any companion you own), a topic and a length (short 3 parts, normal 5, long 8).
2. The teacher plans an outline: a title, what you will be able to do, and the parts. If the model's plan can't be read after one retry, a plain outline is used so the lecture still starts.
3. **Begin / Next** teaches one part at a time, in the teacher's own voice. She remembers what she has already said. The subject's notes and your learner findings are used when they exist.
4. After the last part, **Wrap up** gives a recap and sets homework. **Ask for homework** does the same at any time.
5. 🔊 on each turn reads it aloud with the teacher's voice.

### Raising a hand
**Raise hand** (or press **H**) opens a box at any moment, even while the teacher is still writing. Choose *A question* or *What I think*. Your words appear straight away; the teacher answers once the part she is on is finished (requests for one lecture run one at a time, so the model never gets two at once). Opinions get a real reply: she says where you are right and where you are not. Ctrl+Enter sends, Esc lowers the hand.

## Language subjects
When the subject has a language (Japanese, Spanish and so on), the teacher teaches **in that language**, at the subject's level, explaining new words with easier words of the same language (Japanese gets kana readings after kanji). After it she writes `=== ENGLISH ===` and the English translation. That covers lecture parts, answers to raised hands, the recap, homework instructions and grading feedback.

The **English on/off** button (lecture room and Homework page, remembered) shows or hides the English under each turn. The voice reads only the language being taught. Turns are stored whole, so toggling is instant and costs no model call. Language turns take more tokens because everything is said twice; the token limits are raised for them. A small local model may sometimes forget the marker; then the turn simply shows no English.

## Homework
- Comes from the end of a lecture, or **Ask for homework** (1 to 3 tasks on a topic).
- Kinds: written answer, translation, short answer and so on (`ASSIGNMENT_KINDS` in `src/core/types/lecture.ts`). Each has a due date.
- Write the answer, **Hand in**, and the teacher grades it: a score out of 100 and feedback. The grade is the local model's opinion, not a measurement. It is not fed into the learner model.
- If grading fails (model off), the work stays *Waiting for a grade* and **Grade it** retries. **Answer again** reopens a graded one.
- Late homework is shown as *Late*; nothing is taken away for it.

## Data
Migration `020_lectures.sql`: `lectures`, `lecture_turns`, `assignments`. Deleting a lecture removes its turns and homework; deleting a subject removes its lectures.

## Code
`src/lib/lecture/` (`parse.ts` pure parsing and ordering, `prompts.ts`, `db.ts`, `run.ts` queue and actions), slice `createLectureSlice.ts`, pages in `src/features/lecture/`.
