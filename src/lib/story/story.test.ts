import { describe, expect, it } from 'vitest';
import { NARRATOR, answerIndex, guessSound, madeShare, nextToMake, normalizeStory, stageOf, storyPrompt } from './story';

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
