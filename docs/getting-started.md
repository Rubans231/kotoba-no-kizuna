# Getting started

The first time you open the app, after the setup, a short **tour** walks through the main pages. Skip it with the X or Esc; start it again from Settings > App ("Take the quick tour") or from the command palette (Ctrl+K, "Take the quick tour").

1. **Make a subject** (Subjects): what you want to learn, a goal and a level. The headmaster can help plan it.
2. **Chat with a companion**: voice, coloured words and furigana can be switched on above the chat. Words she teaches become flashcards.
3. **Review cards** (Home): the number due today is on the home page. A little every day.
4. **Attend a lecture** (Lecture): a companion teaches a topic part by part. Press **H** to raise a hand with a question or an opinion. See [lectures](lectures.md).
5. **Do the homework** (Homework): hand in an answer and get a grade with feedback.
6. **Summon and shop**: studying earns gems for banners and the shop. See [banners](banners.md) and [shop](shop.md).
7. **Make it yours**: Settings > Layout, Appearance, Keys and Language. See [customization](customization.md).

The steps of the tour are in `src/data/tour.ts`; their text is in `src/lib/i18n/messages.ts` under `tour.<step>.title` and `.body`.
