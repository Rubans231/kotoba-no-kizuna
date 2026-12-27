import { useState } from 'react';
import type { ReactNode } from 'react';
import { useBoundStore } from '../store/useBoundStore';
import { changeUi } from '../lib/uiSettings';
import type { Effects3d } from '../lib/scene3d/quality';
import { SummonAnimation } from '../features/summon/SummonAnimation';
import type { SummonOutcome } from '../lib/summon/slides';
import { GachaScreen } from '../features/gacha/components/GachaScreen';
import { BoardLab } from './BoardLab';
import { HERO_LAB } from './heroScene';
import { SceneLab } from './SceneLab';
import { BarScene } from '../features/randomBanner/components/BarScene';
import { BarStaging } from '../features/randomBanner/components/BarStaging';
import { COMPANIONS } from '../data/companions';
import { StoryPlayer } from '../features/story/StoryPlayer';
import { StoriesPage } from '../features/story/StoriesPage';
import { SpriteLab } from './SpriteLab';
import { SellScene } from '../features/collection/SellScene';
import { StorageSettings } from '../features/settings/components/StorageSettings';
import { MissingArtDialog } from '../features/shell/MissingArtDialog';
import { emptyCharacterArt } from '../core/types/characterArt';

/**
 * Development only (pnpm dev, then /animation-lab.html): plays every summon
 * and farewell scene without spending anything or needing the backend.
 * Not part of the built app. `?q=high|low|off` sets the tier, `?play=<id>`
 * starts one at once, `?hold=1` keeps it on screen at the end, and
 * `window.__scene3dTime = seconds` holds the 3D scenes at that time, and
 * `window.__revealTime` the summon reel (for screenshots).
 */
type Case = { id: string; label: string; make: (done: () => void) => ReactNode };

const reveal = (outcome: SummonOutcome, pulled?: string) => (done: () => void) => <SummonAnimation kind="reveal" outcome={outcome} ready={Promise.resolve()} pulled={Promise.resolve(pulled)} onDone={done} />;

const CASES: Case[] = [
  { id: 'reveal3', label: 'Reveal ★3 (Rin)', make: reveal({ rarity: 3 }, 'rin_slang') },
  { id: 'reveal4', label: 'Reveal ★4 (Aoi)', make: reveal({ rarity: 4 }, 'aoi_grammar') },
  { id: 'reveal5', label: 'Reveal ★5 (featured, speaks)', make: reveal({ rarity: 5 }, 'yui_kanji') },
  { id: 'revealNew', label: 'Reveal ★4 (no art yet)', make: reveal({ rarity: 4 }) },
  { id: 'item', label: 'Reveal: item', make: reveal({ rarity: null, glyph: '💎', message: '💎 60 gems' }) },
  { id: 'lights', label: 'Seasonal run ★4', make: (done) => <SummonAnimation kind="lights" outcome={{ rarity: 4 }} ready={new Promise((r) => setTimeout(r, 6500))} colors={['#7fb2e5', '#1d2c4d']} onDone={done} /> },
  { id: 'lightsMiss', label: 'Seasonal run: item', make: (done) => <SummonAnimation kind="lights" outcome={{ rarity: null, glyph: '🎁', message: '🎁 Wish strip' }} ready={Promise.resolve()} colors={['#f4a6c0', '#3b2745']} onDone={done} /> },
  {
    id: 'lightsScene',
    label: 'Seasonal scene (scripted)',
    make: () => <SceneLab load={() => import('../features/scene3d/scenes/lights').then((m) => m.lightsScene)} initial={{ slide: { id: 'line', light: 'red' as const, progress: 0 }, colors: ['#f4a6c0', '#3b2745'] as [string, string], waiting: false }} />,
  },
  { id: 'barStaging', label: 'Random: getting the bar ready', make: (done) => <BarStaging persona={COMPANIONS.rin_slang} onReady={() => done()} onLeave={() => done()} /> },
  { id: 'bar', label: 'Random: duel (win)', make: (done) => <BarScene fate="you" opponent={{ characterId: 'rin_slang', name: 'Rin', persona: COMPANIONS.rin_slang }} stakes="Outdrink her and she comes home with you." onDone={() => done()} /> },
  {
    id: 'barScene',
    label: 'Random: bar (scripted)',
    make: () => <SceneLab load={() => import('../features/scene3d/scenes/bar').then((m) => m.barScene)} initial={{ drunk: { you: 0, her: 0 }, pulse: null }} />,
  },
  { id: 'sell', label: 'Sell: farewell', make: (done) => <SellScene leaving={[{ name: 'Aoi', image: '/characters/aoi_grammar/sprite.webp', sad: null }]} shards={45} onDone={done} /> },
  {
    id: 'sellScene',
    label: 'Sell (scripted)',
    make: () => <SceneLab load={() => import('../features/scene3d/scenes/sell').then((m) => m.sellScene)} initial={{ step: 0, leaving: [{ name: 'Aoi', image: '/characters/aoi_grammar/sprite.webp', sad: null }] }} />,
  },
  { id: 'storage', label: 'Settings: Storage', make: () => <div style={{ maxWidth: 640 }}><StorageSettings /></div> },
  {
    id: 'missing',
    label: 'Startup: missing pictures',
    make: () => {
      // Two companions whose pictures were deleted.
      useBoundStore.setState((s) => ({
        companions: { a: { instanceId: 'a', characterId: 'mio' }, b: { instanceId: 'b', characterId: 'kai' } } as unknown as typeof s.companions,
        proceduralCharacters: { mio: { characterId: 'mio', displayName: 'Mio' }, kai: { characterId: 'kai', displayName: 'Kai' } } as unknown as typeof s.proceduralCharacters,
        characterArt: { mio: { ...emptyCharacterArt('mio'), spriteImagePath: '/x/mio-sprite.png', splashImagePath: '/x/mio-splash.png' }, kai: { ...emptyCharacterArt('kai'), chatBackgroundImagePath: '/x/kai-scene.png' } },
        generatedAssets: { 'frames:mio:happy:open': '/x/f1.png', 'frames:mio:sad:open': '/x/f2.png', 'shop:tea': '/x/tea.png' },
      }));
      void import('../lib/generation').then((m) => m.startGeneration());
      return <MissingArtDialog />;
    },
  },
  {
    id: 'story',
    label: 'Story (Aoi & Rin)',
    make: () => {
      const story = {
        id: 'lab1', kind: 'story', subjectId: null, title: 'The Blob That Ate Lunch', lesson: 'Amoebas move and eat with pseudopods.',
        cast: ['aoi_grammar', 'rin_slang'], createdAt: '2026-12-24', status: 'ready', seen: false,
        places: [{ id: 'lab', look: 'a lab', image: '/characters/aoi_grammar/scene.webp' }],
        props: [{ id: 'amoeba', name: 'Amoeba proteus', real: true, look: '', image: '/characters/rin_slang/avatar.webp', credit: 'Photo: Someone, CC BY-SA 4.0, Wikimedia Commons' }],
        scenes: [{ place: 'lab', beats: [
          { kind: 'line', who: 'narrator', say: 'After school, the science club has a visitor under the microscope.', mood: 'neutral' },
          { kind: 'line', who: 'aoi_grammar', say: 'Rin, look! This little blob is chasing a crumb.', mood: 'happy', show: 'amoeba' },
          { kind: 'line', who: 'rin_slang', say: "It's got no legs, though. How is it even moving?", mood: 'surprised' },
          { kind: 'quiz', question: 'How does an amoeba move?', choices: ['Tiny legs', 'Pseudopods: it flows into "false feet"', 'It swims with a tail'], answer: 1, why: 'It pushes its cytoplasm out into pseudopods and flows after them.' },
        ] }],
        takeaways: [{ front: 'Pseudopod', back: 'A "false foot": how an amoeba moves and eats' }],
      };
      useBoundStore.setState((s) => ({ generatedAssets: { ...s.generatedAssets, 'story:lab1': JSON.stringify(story) }, playingStory: 'story:lab1' }));
      return <StoryPlayer />;
    },
  },
  {
    id: 'storyJa',
    label: 'Story in Japanese (Rin & Yui)',
    make: () => {
      const story = {
        id: 'lab2', kind: 'story', subjectId: 'lab-ja', language: 'ja', title: 'My Profile Blew Up', lesson: 'Talking about social media in simple Japanese.',
        cast: ['rin_slang', 'yui_kanji'], host: 'rin_slang', createdAt: '2026-12-24', status: 'ready', seen: false,
        places: [{ id: 'classroom', look: 'a classroom', image: '/characters/aoi_grammar/scene.webp' }],
        // Not drawn: shown as its name.
        props: [{ id: 'chat_icon', name: 'chat icon', word: 'アイコン', reading: 'あいこん', real: false, look: '', image: '' }],
        scenes: [{ place: 'classroom', beats: [
          { kind: 'line', who: 'rin_slang', say: 'もう、先生！プロフィールを変えたら、すごいことになっちゃった！', reading: 'もう、せんせい！プロフィールをかえたら、すごいことになっちゃった！', meaning: 'Ugh, sensei! I changed my profile and it blew up!', mood: 'embarrassed', show: 'chat_icon' },
          { kind: 'line', who: 'yui_kanji', say: '落ち着いて。何が起きたの？', reading: 'おちついて。なにがおきたの？', meaning: 'Calm down. What happened?', mood: 'neutral' },
          { kind: 'quiz', question: 'What does 変えたら mean here?', choices: ['when I changed it', 'when I saw it', 'when I posted it'], answer: 0, why: '変える is "to change"; 〜たら is "when / after".' },
        ] }],
        takeaways: [{ front: '変える', reading: 'かえる', back: 'to change' }],
      };
      useBoundStore.setState((s) => ({
        subjects: [{ id: 'lab-ja', name: 'Japanese', description: '', level: 'N5', topics: [], language: 'ja', deckId: 'd', schedule: [], createdAt: '' }],
        generatedAssets: { ...s.generatedAssets, 'story:lab2': JSON.stringify(story) },
        playingStory: 'story:lab2',
      }));
      return <StoryPlayer />;
    },
  },
  { id: 'hero', label: 'World: main character', make: () => <SceneLab load={() => import('./heroScene').then((m) => m.heroScene)} initial={{ ...HERO_LAB, who: (new URLSearchParams(location.search).get('who') ?? HERO_LAB.who) as typeof HERO_LAB.who }} /> },
  {
    id: 'sprite',
    label: 'Chat sprite: poses and talking',
    make: () => <SpriteLab />,
  },
  { id: 'stories', label: 'Stories page', make: () => <StoriesPage /> },
  { id: 'board', label: 'Board (scripted)', make: () => <BoardLab /> },
  { id: 'gacha', label: 'Summon page', make: () => <GachaScreen /> },
];

const params = new URLSearchParams(location.search);
// For driving the lab from tests.
(window as unknown as { __store: typeof useBoundStore }).__store = useBoundStore;
// Someone to pay with, without a database.
useBoundStore.setState({
  profile: { id: 'lab', username: 'Lab', accountLevel: 1, experiencePoints: 0, unlockedAbilities: [], enabledAbilities: [], gems: 999_999, shards: 999_999, pityCounter: 0, createdAt: new Date().toISOString() },
});
const q = params.get('q') as Effects3d | null;
if (q) changeUi({ effects3d: q });

export function AnimationLab() {
  const effects = useBoundStore((s) => s.settings.ui.effects3d);
  const [playing, setPlaying] = useState<{ id: string; run: number } | null>(() => (params.get('play') ? { id: params.get('play')!, run: 0 } : null));
  const current = CASES.find((c) => c.id === playing?.id);
  return (
    <div style={{ padding: 24, display: 'flex', flexDirection: 'column', gap: 16, height: '100%', overflow: 'auto' }}>
      <h2 style={{ margin: 0 }}>Animation lab</h2>
      <label className="row" style={{ gap: 8 }}>
        Summon effects
        <select className="field" value={effects} onChange={(e) => changeUi({ effects3d: e.target.value as Effects3d })}>
          {['auto', 'high', 'low', 'off'].map((v) => (
            <option key={v}>{v}</option>
          ))}
        </select>
      </label>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
        {CASES.map((c) => (
          <button key={c.id} className="btn" onClick={() => setPlaying({ id: c.id, run: Date.now() })}>
            {c.label}
          </button>
        ))}
      </div>
      <div id="lab-state">{playing ? `playing ${playing.id}` : 'idle'}</div>
      {current && playing && <div key={playing.run}>{current.make(() => !params.get('hold') && setPlaying(null))}</div>}
    </div>
  );
}
