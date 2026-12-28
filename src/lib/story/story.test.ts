import { describe, expect, it } from 'vitest';
import { NARRATOR, answerIndex, choicesOf, englishLines, guessSound, inLanguage, madeShare, momentPrompt, nextToMake, normalizeStory, outdatedMoments, readStory, stageOf, storyPrompt, translationPrompt, waitingMoment, wrongLanguage } from './story';
import type { Story } from './story';

const cast = [
  { id: 'aoi_grammar', name: 'Aoi' },
  { id: 'rin_slang', name: 'Rin' },
];
const meta = { id: 's1', kind: 'story' as const, subjectId: 'bio', createdAt: '2026-12-24' };

const draft = {
  title: 'The Blob That Ate Lunch',
  lesson: 'Amoebas move and eat with pseudopods.',
  places: [{ id: 'Science Lab', look: 'a bright school lab' }, { id: 'nowhere' }],
  props: [
    { id: 'amoeba', name: 'amoeba', real: true, look: 'an amoeba under a microscope' },
    { id: 'unused', name: 'spoon', look: 'a spoon' },
  ],
  scenes: [
    {
      place: 'science lab',
      beats: [
        { who: 'Aoi', say: 'Look at this little blob!', mood: 'happy', show: 'amoeba' },
        { who: 'rin_slang', say: 'It moves without legs?', mood: 'confused' },
        { who: 'a passing teacher', say: 'It stretches out pseudopods.', mood: 'neutral' },
        { quiz: 'How does an amoeba move?', choices: ['Legs', 'Pseudopods', 'Wings'], answer: 1, why: 'It flows into false feet.' },
        { quiz: 'Bad quiz', choices: ['a', 'b'], answer: 5 },
        { who: 'Aoi', say: '' },
      ],
    },
    { place: 'attic', beats: [{ who: 'Rin', say: 'Gross but cool.', mood: 'embarrassed' }] },
  ],
  takeaways: [{ front: 'Pseudopod', back: 'A "false foot" an amoeba moves with' }, { front: 'no back' }],
};

describe('a story from what the model wrote', () => {
  const story = normalizeStory(draft, cast, meta)!;

  it('maps the cast by name, and anyone else to the narrator', () => {
    const lines = story.scenes[0].beats.filter((b) => b.kind === 'line');
    expect(lines.map((b) => b.kind === 'line' && b.who)).toEqual(['aoi_grammar', 'rin_slang', NARRATOR]);
  });

  it('keeps moods it knows, and makes the rest neutral', () => {
    const [first, second] = story.scenes[0].beats;
    expect(first.kind === 'line' && first.mood).toBe('happy');
    expect(second.kind === 'line' && second.mood).toBe('neutral');
  });

  it('keeps only quizzes with a right answer among their choices', () => {
    const quizzes = story.scenes.flatMap((s) => s.beats).filter((b) => b.kind === 'quiz');
    expect(quizzes).toHaveLength(1);
    expect(quizzes[0].kind === 'quiz' && quizzes[0].answer).toBe(1);
  });

  it('drops what is undescribed or unused, and puts unknown places in a known one', () => {
    expect(story.places.map((p) => p.id)).toEqual(['science_lab']);
    expect(story.props.map((p) => p.id)).toEqual(['amoeba']);
    expect(story.props[0].real).toBe(true);
    expect(story.scenes[1].place).toBe('science_lab');
    expect(story.takeaways).toHaveLength(1);
  });

  it('refuses what only the narrator says: no one would be seen or heard', () => {
    const narrated = { ...draft, scenes: draft.scenes.map((s) => ({ ...s, beats: s.beats.map((b) => ('say' in b ? { ...b, who: 'narrator' } : b)) })) };
    expect(readStory(narrated, cast, meta)).toBe('nobody');
    // A moment is hers alone, whoever the model says it is.
    const moment = readStory({ ...narrated, places: [{ id: 'room', look: 'her room' }] }, cast.slice(0, 1), { ...meta, kind: 'moment' });
    expect(typeof moment !== 'string' && moment.scenes[0].beats.every((b) => b.kind !== 'line' || b.who === 'aoi_grammar')).toBe(true);
  });

  it('refuses what has nothing to play', () => {
    expect(normalizeStory({ title: 'x', scenes: [] }, cast, meta)).toBeNull();
    expect(normalizeStory({ ...draft, places: [] }, cast, meta)).toBeNull();
    expect(normalizeStory('nonsense' as never, cast, meta)).toBeNull();
  });

  it('makes places, then props, then voices, in order', () => {
    expect(nextToMake(story, true)).toEqual({ kind: 'place', place: story.places[0] });
    story.places[0].image = '/x/lab.png';
    expect(nextToMake(story, true)?.kind).toBe('prop');
    story.props[0].image = '/x/amoeba.jpg';
    expect(nextToMake(story, true)).toEqual({ kind: 'voice', scene: 0, beat: 0 });
    expect(nextToMake(story, false)).toBeNull();
    // Tried and not to be had: shown without it, not tried again.
    story.props[0].image = '';
    expect(nextToMake(story, false)).toBeNull();
    // A line whose voice couldn't be made is shown as text: the story goes on past it.
    const first = story.scenes[0].beats[0];
    if (first.kind === 'line') first.audio = '';
    expect(nextToMake(story, true)).not.toEqual({ kind: 'voice', scene: 0, beat: 0 });
  });

  it('counts how far along it is, without narration', () => {
    const story = normalizeStory(draft, cast, meta)!;
    expect(madeShare(story)).toBe(0);
    for (const thing of [...story.places, ...story.props]) thing.image = '';
    for (const beat of story.scenes.flatMap((s) => s.beats)) if (beat.kind === 'line' && beat.who !== NARRATOR) beat.audio = '/a.wav';
    expect(madeShare(story)).toBe(1);
  });
});

describe('the stage', () => {
  const line = (who: string) => ({ kind: 'line' as const, who, say: 'x', mood: 'neutral' as const });
  it('puts one in the middle, two either side, in the order they speak; never the narrator', () => {
    expect(stageOf([line('a')])).toEqual({ a: 'center' });
    expect(stageOf([line('b'), line(NARRATOR), line('a'), line('b')])).toEqual({ b: 'left', a: 'right' });
    expect(stageOf([line('a'), line('b'), line('c'), line('d')])).toEqual({ a: 'left', b: 'center', c: 'right' });
  });
});

describe('the sound of a place', () => {
  it('is the one the model chose, or guessed from how it looks', () => {
    const story = normalizeStory({ ...draft, places: [{ id: 'lab', look: 'a bright school lab', sound: 'classroom' }, { id: 'cafe', look: 'a cozy coffee shop by the station' }, { id: 'x', look: 'a plain room', sound: 'disco' }] }, cast, meta)!;
    expect(story.places.map((p) => p.sound)).toEqual(['classroom', 'cafe', 'quiet']);
    expect([guessSound('a crowded subway platform'), guessSound('rainy street at dusk'), guessSound('a quiet library')]).toEqual(['train', 'rain', 'quiet']);
  });
});

describe('what a story is told from', () => {
  const base = { subject: { name: 'Japanese', level: 'beginner', language: 'ja' }, topic: 'greetings', cast: [{ id: 'rin', name: 'Rin', personality: 'Loud.', speechStyle: 'Slang.' }, { id: 'aoi', name: 'Aoi', personality: 'Kind.', speechStyle: 'Polite.' }], languageName: 'Japanese' };
  it("puts the player's material first, as the source", () => {
    const prompt = storyPrompt({ ...base, mode: 'lesson', grounding: { text: 'Ohayou means good morning.', from: 'material' } });
    expect(prompt).toContain("the reader's own study material");
    expect(prompt).toContain('Ohayou means good morning.');
    expect(prompt).toContain("Rin's story: she hosts it, and Aoi is her guest");
  });
  it('for a language, is about its culture or her own life', () => {
    expect(storyPrompt({ ...base, mode: 'culture', grounding: null })).toContain('culture of Japanese');
    const personal = storyPrompt({ ...base, mode: 'personal', grounding: null, hostLife: 'Hunting for a vintage camera.' });
    expect(personal).toContain("Rin's own");
    expect(personal).toContain('Hunting for a vintage camera.');
    expect(personal).not.toContain('SOURCE');
  });
});

describe('a question in a story', () => {
  const choices = ['Legs', 'Pseudopods', 'Wings'];
  it('knows the right answer however the model wrote it', () => {
    expect([answerIndex(1, choices), answerIndex('1', choices), answerIndex('B', choices), answerIndex('(b)', choices), answerIndex('Pseudopods', choices), answerIndex('pseudopods.', choices), answerIndex(3, choices)]).toEqual([1, 1, 1, 1, 1, 1, 2]);
    expect([answerIndex(7, choices), answerIndex('Fins', choices), answerIndex(null, choices), answerIndex('E', choices)]).toEqual([-1, -1, -1, -1]);
  });
  it('is kept when the answer is written as the choice, and a story without one is written again', () => {
    const withText = { ...draft, scenes: [{ place: 'science lab', beats: [{ who: 'Aoi', say: 'Quiz time!' }, { who: 'Rin', say: 'Go on.' }, { quiz: 'How does it move?', choices, answer: 'Pseudopods', why: 'False feet.' }] }] };
    expect(normalizeStory(withText, cast, meta)?.scenes[0].beats.at(-1)).toMatchObject({ kind: 'quiz', answer: 1 });
    const broken = { ...withText, scenes: [{ place: 'science lab', beats: [{ who: 'Aoi', say: 'Quiz time!' }, { who: 'Rin', say: 'Go on.' }, { quiz: 'How?', choices, answer: 'Fins' }] }] };
    expect(normalizeStory(broken, cast, meta)).toBeNull();
    // A moment has no questions.
    expect(normalizeStory({ scenes: [{ place: 'room', beats: [{ who: 'Aoi', say: 'Hi!' }, { who: 'Aoi', say: 'Bye!' }] }] }, cast, { ...meta, kind: 'moment' })).not.toBeNull();
  });
});

describe('a question written another way', () => {
  const say = [{ who: 'Aoi', say: 'Quiz time!' }, { who: 'Rin', say: 'Go on.' }];
  const quiz = { question: 'How does it move?', choices: ['A) Legs', 'B) Pseudopods'], answer: 'B' };
  const told = (scene: object, more: object = {}) => normalizeStory({ ...draft, scenes: [{ place: 'science lab', ...scene }], ...more }, cast, meta)?.scenes[0].beats.at(-1);
  const right = { kind: 'quiz', question: 'How does it move?', choices: ['Legs', 'Pseudopods'], answer: 1 };
  it('is found in an object of its own, beside the lines, or beside the scenes', () => {
    expect(told({ beats: [...say, { quiz }] })).toMatchObject(right);
    expect(told({ beats: [...say, { type: 'quiz', ...quiz }] })).toMatchObject(right);
    expect(told({ beats: say, quiz })).toMatchObject(right);
    expect(told({ beats: say, quizzes: [quiz] })).toMatchObject(right);
    expect(told({ beats: say }, { quizzes: [quiz] })).toMatchObject(right);
  });
  it('has its choices as a list or by letter', () => {
    expect(choicesOf({ A: 'Legs', B: 'Wings' })).toEqual(['Legs', 'Wings']);
    expect(choicesOf([{ text: '1. Legs' }, 'A big one'])).toEqual(['Legs', 'A big one']);
    expect(choicesOf('Legs')).toEqual([]);
  });
  it('is made from what the story teaches when none works', () => {
    const takeaways = [{ front: '駅', reading: 'えき', back: 'station' }, { front: '電車', reading: 'でんしゃ', back: 'train' }, { front: '切符', back: 'ticket' }];
    const beats = [{ who: 'Aoi', say: '駅はどこ？', meaning: 'Where is the station?' }, { who: 'Rin', say: 'あそこ！', meaning: 'Over there!' }];
    const story = normalizeStory({ ...draft, scenes: [{ place: 'science lab', beats }], takeaways }, cast, { ...meta, language: 'ja' })!;
    const made = story.scenes[0].beats.at(-1)!;
    expect(made).toMatchObject({ kind: 'quiz', question: '「駅」はどういう意味ですか？', questionReading: '「えき」はどういういみですか？', questionMeaning: 'What does “駅” mean?' });
    expect(made.kind === 'quiz' && made.choices[made.answer]).toBe('station');
    expect(made.kind === 'quiz' && [...made.choices].sort()).toEqual(['station', 'ticket', 'train']);
    // Cut off before the takeaways: from the lines.
    const cut = normalizeStory({ ...draft, scenes: [{ place: 'science lab', beats }], takeaways: undefined }, cast, { ...meta, language: 'ja' })!;
    const last = cut.scenes[0].beats.at(-1)!;
    expect(last.kind === 'quiz' && last.choices[last.answer]).toBe('Where is the station?');
  });
});

describe('a story that slipped into English', () => {
  const scenes = [{ place: 'science lab', beats: [{ who: 'Aoi', say: 'Good morning!' }, { who: 'Rin', say: 'おはよう！' }, { who: 'Aoi', line: 'It is cold.' }] }];
  it('is said to be, and its English lines are found, to be put right where they are', () => {
    const slipped = structuredClone({ ...draft, scenes });
    const ja = { ...meta, language: 'ja' };
    expect(readStory(slipped, cast, ja)).toBe('language');
    const lines = englishLines(slipped, 'ja');
    expect(lines.map((l) => l.say)).toEqual(['The Blob That Ate Lunch', 'Amoebas move and eat with pseudopods.', 'Good morning!', 'It is cold.']);
    expect(translationPrompt(lines.map((l) => l.say), 'ja', 'N5')).toContain('4. It is cold.');
    Object.assign(lines[2].holder, { say: 'おはようございます！', meaning: 'Good morning!' });
    Object.assign(lines[3].holder, { line: '寒いです。', meaning: 'It is cold.' });
    expect(readStory(slipped, cast, ja)).toMatchObject({ language: 'ja' });
    expect(englishLines('nonsense', 'ja')).toEqual([]);
  });
});

describe("a language subject's story", () => {
  const jaMeta = { ...meta, subjectId: 'ja', language: 'ja' };
  const lines = [
    { who: 'Rin', say: 'もう、先生！プロフィールを変えたら、すごいことになっちゃった！', reading: 'もう、せんせい！プロフィールをかえたら、すごいことになっちゃった！', meaning: 'Ugh, sensei! I changed my profile and it blew up!', mood: 'embarrassed', show: 'icon' },
    { who: 'Aoi', say: '落ち着いて。何が起きたの？', reading: '落ち着いて', meaning: 'Calm down. What happened?', mood: 'neutral' },
    { who: 'narrator', say: 'リンはスマホを見せた。', english: 'Rin showed her phone.' },
    { quiz: 'What does 変えたら mean?', choices: ['when I changed it', 'when I saw it'], answer: 0, why: '変える: to change.' },
  ];
  const jaDraft = {
    title: 'My Profile Blew Up',
    places: [{ id: 'classroom', look: 'a classroom with a chalkboard' }],
    props: [{ id: 'icon', name: 'chat icon', word: 'アイコン', reading: 'あいこん', look: 'a chat icon' }],
    scenes: [{ place: 'classroom', beats: lines }],
    takeaways: [{ front: '変える', reading: 'かえる', back: 'to change' }],
  };

  it('keeps each line as said, its reading and its meaning, and says which language it is in', () => {
    const story = normalizeStory(jaDraft, cast, jaMeta)!;
    expect(story.language).toBe('ja');
    const [rin, aoi, narration] = story.scenes[0].beats;
    expect(rin).toMatchObject({ say: lines[0].say, reading: lines[0].reading, meaning: lines[0].meaning, show: 'icon' });
    // A "reading" with kanji in it isn't one.
    expect(aoi).toMatchObject({ say: '落ち着いて。何が起きたの？', meaning: 'Calm down. What happened?' });
    expect(aoi.kind === 'line' && aoi.reading).toBeUndefined();
    expect(narration).toMatchObject({ who: NARRATOR, meaning: 'Rin showed her phone.' });
    expect(story.props[0]).toMatchObject({ name: 'chat icon', word: 'アイコン', reading: 'あいこん' });
    expect(story.takeaways[0]).toEqual({ front: '変える', reading: 'かえる', back: 'to change' });
  });

  it('keeps the title and a quiz in the language, with their reading and meaning', () => {
    const quiz = { quiz: '「変えたら」はどういう意味？', quiz_reading: '「かえたら」はどういういみ？', quiz_meaning: 'What does 変えたら mean?', choices: ['when I changed it', 'when I saw it'], answer: 0, why: '「変える」は change です。', why_reading: '「かえる」は change です。', why_meaning: '変える is "change".' };
    const story = normalizeStory({ ...jaDraft, title: 'プロフィールが大変！', title_reading: 'ぷろふぃーるがたいへん！', title_meaning: 'Trouble with my profile!', scenes: [{ place: 'classroom', beats: [...lines.slice(0, 3), quiz] }] }, cast, jaMeta)!;
    expect(story).toMatchObject({ title: 'プロフィールが大変！', titleReading: 'ぷろふぃーるがたいへん！', titleMeaning: 'Trouble with my profile!' });
    expect(story.scenes[0].beats[3]).toMatchObject({ kind: 'quiz', question: quiz.quiz, questionReading: quiz.quiz_reading, questionMeaning: quiz.quiz_meaning, why: quiz.why, whyReading: quiz.why_reading, whyMeaning: quiz.why_meaning });
    // Not for a subject that isn't a language.
    const english = normalizeStory({ ...draft, title_meaning: 'x' }, cast, meta)!;
    expect(english.titleMeaning).toBeUndefined();
  });

  it('is written again when the model slipped back into English', () => {
    const english = { ...jaDraft, scenes: [{ place: 'classroom', beats: [{ who: 'Rin', say: 'Ugh, Miyabi-sensei! My bio update is blowing up' }, { who: 'Aoi', say: 'Calm down.' }, lines[2], lines[3]] }] };
    expect(normalizeStory(english, cast, jaMeta)).toBeNull();
  });

  it('has no reading or meaning when the subject is not a language', () => {
    const story = normalizeStory(draft, cast, { ...meta, language: '' })!;
    expect(story.language).toBe('');
    const withExtras = normalizeStory({ ...draft, scenes: [{ place: 'science lab', beats: [{ who: 'Aoi', say: 'Look!', reading: 'x', meaning: 'y' }, ...draft.scenes[0].beats] }] }, cast, meta)!;
    expect(withExtras.scenes[0].beats[0]).toEqual({ kind: 'line', who: 'aoi_grammar', say: 'Look!', mood: 'neutral' });
    expect(story.props[0].word).toBeUndefined();
  });

  it('has a reading only in Japanese and Chinese', () => {
    const es = normalizeStory({ ...jaDraft, scenes: [{ place: 'classroom', beats: [{ who: 'Rin', say: '¡Hola!', reading: 'ola', meaning: 'Hi!' }, { who: 'Aoi', say: 'Buenos días.', meaning: 'Good morning.' }, lines[3]] }] }, cast, { ...meta, language: 'es' })!;
    expect(es.scenes[0].beats[0]).toMatchObject({ say: '¡Hola!', meaning: 'Hi!' });
    expect(es.scenes[0].beats[0].kind === 'line' && es.scenes[0].beats[0].reading).toBeUndefined();
  });

  it('tells a line in the language from one that is not', () => {
    expect([inLanguage('こんにちは', 'ja'), inLanguage('Hello', 'ja'), inLanguage('你好', 'zh'), inLanguage('안녕', 'ko'), inLanguage('Hello', 'ko'), inLanguage('Hola', 'es')]).toEqual([true, false, true, true, false, true]);
  });

  it('knows an old story in English is in the wrong language for a language subject, and only then', () => {
    const said = (say: string, over: object) => ({ kind: 'story' as const, scenes: [{ place: '', beats: [{ kind: 'line' as const, who: 'a', say, mood: 'neutral' as const }] }], ...over });
    const [ja, en] = ['お辞儀をしましょう。', 'Let us bow.'];
    expect(wrongLanguage(said(en, {}), 'ja')).toBe(true);
    expect(wrongLanguage(said(en, { language: '' }), 'ja')).toBe(true);
    expect(wrongLanguage(said(ja, { language: 'ja' }), 'ja')).toBe(false);
    expect(wrongLanguage(said(en, {}), '')).toBe(false);
    expect(wrongLanguage(said(ja, { language: 'ja' }), '')).toBe(true);
    // One that passed for Japanese because of a word of it.
    expect(wrongLanguage(said('Hontō ni... Rin-san, konnichiwa! (Really... Rin-san, hello!) Today, we shall explore the beautiful art of the お辞儀 (ojigi).', { language: 'ja' }), 'ja')).toBe(true);
    // Its subject gone, or a moment: left alone.
    expect(wrongLanguage(said(en, {}), undefined)).toBe(false);
    expect(wrongLanguage({ ...said(en, {}), kind: 'moment' }, 'ja')).toBe(false);
  });
});

describe('moments', () => {
  const moment = (over: Partial<Story>): Story => ({ ...normalizeStory({ scenes: [{ place: 'room', beats: [{ who: 'Aoi', say: 'やあ！' }, { who: 'Aoi', say: 'またね。' }] }] }, cast, { ...meta, kind: 'moment', subjectId: null })!, status: 'ready', ...over });
  const aoi = { id: 'aoi_grammar', name: 'Aoi', personality: 'Calm.', speechStyle: 'Polite.' };

  it('are asked for in the language of the subject, at the level, with a reading and the meaning', () => {
    const prompt = momentPrompt(aoi, 'teases the reader', 'Japanese', { language: 'ja', level: 'N5' });
    expect(prompt).toContain('Everything she says is in Japanese');
    expect(prompt).toContain('level "N5"');
    expect(prompt).toContain('very short and simple');
    expect(prompt).toContain('"say": "in Japanese", "reading": "...", "meaning": "in English"');
    const english = momentPrompt(aoi, 'teases the reader', 'History');
    expect(english).not.toContain('"meaning"');
    expect(english).toContain('"say": "..."');
  });

  it('a moment that slipped back into English is written again', () => {
    const draftOf = (say: string[]) => ({ scenes: [{ place: 'room', beats: say.map((s) => ({ who: 'Aoi', say: s, meaning: 'x' })) }] });
    const momentMeta = { ...meta, kind: 'moment' as const, subjectId: null, language: 'ja' };
    expect(normalizeStory(draftOf(['Hey you!', 'Studying again?']), cast, momentMeta)).toBeNull();
    expect(normalizeStory(draftOf(['ねえ！', 'また勉強？']), cast, momentMeta)?.scenes[0].beats[0]).toMatchObject({ say: 'ねえ！', meaning: 'x' });
  });

  it('the one shown is in the language of the chat; those from before, in English, go once one in it is ready', () => {
    const old = moment({ id: 'old' });
    delete old.language;
    const ja = moment({ id: 'ja', language: 'ja' });
    const drawing = moment({ id: 'drawing', language: 'ja', status: 'drawing' });
    expect(waitingMoment([old, ja], 'aoi_grammar', 'ja')?.id).toBe('ja');
    expect(waitingMoment([old], 'aoi_grammar', 'ja')).toBeUndefined();
    // Not a language: the old ones were in English, and still do.
    expect(waitingMoment([old], 'aoi_grammar', '')?.id).toBe('old');
    expect(waitingMoment([drawing], 'aoi_grammar', 'ja')).toBeUndefined();
    expect(waitingMoment([drawing], 'aoi_grammar', 'ja', false)?.id).toBe('drawing');
    expect(outdatedMoments([old, drawing], 'aoi_grammar', 'ja')).toEqual([]);
    expect(outdatedMoments([old, ja], 'aoi_grammar', 'ja').map((m) => m.id)).toEqual(['old']);
    expect(outdatedMoments([old, ja], 'aoi_grammar', '')).toEqual([]);
  });
});

describe('how a story is asked for', () => {
  const people = [{ id: 'rin', name: 'Rin', personality: 'Loud.', speechStyle: 'Slang.' }];
  it('for a language, in the language at the level, with a reading and the meaning in English', () => {
    const prompt = storyPrompt({ subject: { name: 'Japanese', level: 'N5', language: 'ja' }, topic: 'social media', cast: people, mode: 'personal', grounding: null, languageName: 'Japanese' });
    expect(prompt).toContain('the story is told in Japanese, for a learner at level "N5"');
    expect(prompt).toContain('hiragana and katakana only');
    expect(prompt).toContain('"meaning": "in English"');
    expect(prompt).toContain('"reading": "..."');
    expect(prompt).not.toContain('Only English');
    // The title and quizzes too, each with a reading and meaning.
    expect(prompt).toContain('"title_reading": "...", "title_meaning": "in English"');
    expect(prompt).toContain('"quiz": "in Japanese", "quiz_reading": "...", "quiz_meaning": "in English"');
    expect(prompt).toContain('"why_meaning": "in English"');
  });
  it('for Spanish, without a reading', () => {
    const prompt = storyPrompt({ subject: { name: 'Spanish', level: 'A2', language: 'es' }, topic: 'food', cast: people, mode: 'culture', grounding: null, languageName: 'Spanish' });
    expect(prompt).toContain('told in Spanish');
    expect(prompt).not.toContain('"reading"');
  });
  it('for any other subject, in English', () => {
    const prompt = storyPrompt({ subject: { name: 'History', level: '', language: '' }, topic: 'the Meiji era', cast: people, mode: 'lesson', grounding: null });
    expect(prompt).toContain('- Only English.');
    expect(prompt).not.toContain('"meaning"');
    expect(prompt).not.toContain('"reading"');
  });
  it('to write an old story again: its script, and the same places and props', () => {
    const old = normalizeStory(draft, cast, meta)!;
    const prompt = storyPrompt({ subject: { name: 'Japanese', level: 'N5', language: 'ja' }, topic: old.lesson, cast: people, mode: 'culture', grounding: null, languageName: 'Japanese', retell: old });
    expect(prompt).toContain('WRITE THIS STORY AGAIN in Japanese');
    expect(prompt).toContain('aoi_grammar: Look at this little blob! [shows "amoeba"]');
    expect(prompt).toContain('place ids ("science_lab") and prop ids ("amoeba")');
  });
});
