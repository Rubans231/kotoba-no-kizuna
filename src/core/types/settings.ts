import { DEFAULT_MALE_SHARE } from '../../lib/gender';
import type { QuestLog } from '../../lib/world/quests';
import type { Acquaintance } from '../../lib/world/city/people/talk';
import type { Tendencies } from '../../lib/world/city/people/tendencies';
import type { KeptSpots } from '../../lib/world/city/spot';
import type { Grudge } from '../../lib/conduct';
import { DEFAULT_COLLECTION } from '../../lib/collection';
import type { CollectionState } from '../../lib/collection';
import type { BoardState } from '../../lib/board';
import { DEFAULT_POMODORO, DEFAULT_STUDY_OPTIONS } from './study';
import type { PomodoroOptions, StudyOptions } from './study';
import type { EngineSettings } from './engine';
import type { VoiceSettings } from './voice';
import { DEFAULT_UI } from './ui';
import type { UiSettings } from './ui';
import { DEFAULT_PROFILE } from './profile';
import type { ProfileSettings } from './profile';
import { DEFAULT_VIDEO } from '../../lib/video';
import type { VideoSettings } from '../../lib/video';
import type { SubjectChoice } from '../../lib/schedule';

/** What may leave this computer. Nothing, unless `enabled`. */
export interface NetworkSettings {
  enabled: boolean;
  web: boolean;
  youtube: boolean;
  /** Where searches go. Exa needs a key; until there is one, DuckDuckGo. */
  searchProvider: SearchProvider;
  exaApiKey: string;
  /** The player's own SearXNG server, for searchProvider 'searxng'. */
  searxngUrl: string;
  /** Offer the model the tools of MCP servers. Off by default: small models handle extra tools poorly. */
  mcpEnabled: boolean;
  mcpServers: McpServerSettings[];
}

export type SearchProvider = 'exa' | 'searxng' | 'duckduckgo';

/** An MCP server: a web address (Streamable HTTP) or a command started on this computer (stdio). */
export interface McpServerSettings {
  id: string;
  name: string;
  enabled: boolean;
  transport: 'http' | 'stdio';
  url: string;
  /** "Name: value" lines, sent with each request. */
  headers: string;
  command: string;
  /** "NAME=value" lines for the command. */
  env: string;
  /** Tools the player switched off. */
  disabledTools: string[];
}

/** Reading aids in the chat, for languages. */
export interface ChatViewSettings {
  /** Colour words by kind, and show their meaning on hover. */
  words: boolean;
  furigana: boolean;
  /** Whether the chat has a switch for each. Without one, it is off. */
  wordsSwitch: boolean;
  furiganaSwitch: boolean;
}

export interface AppSettings {
  /** Experimental: train a LoRA per generated companion and draw her with it instead of her reference images. */
  loraEnabled: boolean;
  /** Approve designs and image sets without asking, and fix nothing by hand. Off unless the player turned it on. */
  autoStudio: boolean;
  /** Set by the pause button; survives a restart. */
  loraPaused: boolean;
  /** For every deck that doesn't set its own. */
  study: StudyOptions;
  pomodoro: PomodoroOptions;
  /** The hour at which a new study day starts. */
  dayStartHour: number;
  /** Whether one missed day a week keeps the streak. */
  restDay: boolean;
  /** New cards allowed on top of the limit, on one day only. */
  extraNew: { day: string; decks: Record<string, number> };
  /** The last subject the player picked by hand. */
  subjectChoice: SubjectChoice | null;
  network: NetworkSettings;
  chatView: ChatViewSettings;
  engines: EngineSettings;
  voice: VoiceSettings;
  /** Tell the player what happened elsewhere, in the corner. Errors always show. */
  notifications: boolean;
  /** A popup in the chat, or a page in the sidebar. */
  commissionsIn: 'chat' | 'page';
  /** Look, layout and keys. */
  ui: UiSettings;
  /** The profile page and the cosmetics bought for it. */
  profile: ProfileSettings;
  /** The headmaster's chats: the one open, and the names the player gave (src/lib/headmasterChats.ts). */
  headmaster: { current: string; names: Record<string, string> };
  /** Copies, skills, auto-sell and the chats of each companion (src/lib/collection.ts). */
  collection: CollectionState;
  /** The Standard Summon's board and the seasonal banner's pity, kept between visits. */
  summon: { board: BoardState | null; seasonalPity: number };
  /** Cutscene videos of characters (src/lib/video.ts). */
  video: VideoSettings;
  /** The first-run tour was seen (or skipped); it can still be started from Settings or the palette. */
  tourDone: boolean;
  /** The language of the interface and the one the model writes to the player in (codes of src/lib/i18n/languages.ts). */
  language: { ui: string; model: string };
  /** Whether the first-run setup was done or skipped. */
  setupDone: boolean;
  /** The player stopped the background generation; it waits until they start it again. */
  generationPaused: boolean;
  /** Of the companions made for the player, how many are men: 0 to 1 (lib/gender.ts). */
  maleShare: number;
  /** The groups of the background generation in the order the player gave them; empty: the app's (lib/generation/order.ts). */
  generationOrder: string[];
  /** Auto conversation: she goes on by herself, and chases an answer to her questions (src/lib/autoTalk.ts). */
  autoTalk: boolean;
  /** Companions still upset with the player, by instance ID (src/lib/conduct.ts). */
  grudges: Record<string, Grudge>;
  /** Companions have little scenes of their own now and then in chat (src/lib/story/moments.ts). */
  moments: boolean;
  /** The sound of the place behind a story (a café, a train): how loud, and whether at all. */
  storySound: { volume: number; muted: boolean };
  /** Under each line of a language story: how it is read (Japanese, Chinese), and what it means in English. */
  storyText: { reading: boolean; meaning: boolean };
  /** The world of each subject: its seed, by subject ID, once the player asked for another (src/features/world/). */
  /** quests: by subject ID, the city's quests (src/lib/world/quests.ts). */
  /** voices: the city's people speak aloud (off: their words only). people: by subject ID, what they remember of the player, for the city with that seed (src/lib/world/city/people/talk.ts). tendencies: by subject ID, what the player tends to do there (tendencies.ts). imagine: the language model may propose what happens (off: the rules only). positions: by subject ID, where the player left the city (src/lib/world/city/spot.ts). walking: going at a walk instead of a jog. */
  world: { seeds: Record<string, number>; land: 'city' | 'countryside'; quests?: Record<string, QuestLog>; voices?: boolean; people?: Record<string, { seed: number; known: Record<string, Acquaintance> }>; tendencies?: Record<string, Tendencies>; imagine?: boolean; positions?: KeptSpots; walking?: boolean };
  /** The favourite companion's greetings and cheers (src/lib/cheers.ts): at all, in reviews, and spoken. */
  cheers: { enabled: boolean; inReviews: boolean; voice: boolean };
  /** What was chosen in the first-run setup (or from a preset since): Restore downloads it again if it's gone. */
  setupChoice: { tier: string; art: boolean; gpu: string } | null;
  /** Fix known problems (a missing model, say) by itself, downloading what is needed. Off until the player ticks it (src/lib/recover.ts). */
  autoFix: boolean;
}

export const DEFAULT_SETTINGS: AppSettings = {
  loraEnabled: false,
  autoStudio: false,
  loraPaused: false,
  study: DEFAULT_STUDY_OPTIONS,
  pomodoro: DEFAULT_POMODORO,
  dayStartHour: 4,
  restDay: true,
  extraNew: { day: '', decks: {} },
  subjectChoice: null,
  network: { enabled: false, web: true, youtube: true, searchProvider: 'exa', exaApiKey: '', searxngUrl: '', mcpEnabled: false, mcpServers: [] },
  chatView: { words: false, furigana: false, wordsSwitch: true, furiganaSwitch: true },
  // The language model stays longest: conversations have pauses. ComfyUI takes the most memory.
  engines: { manage: true, idleMinutes: { llm: 10, comfy: 2, voice: 5, hearing: 5 }, models: {}, modelFolders: [], context: null },
  voice: { autoRead: false, autoReadSwitch: true, volume: 0.9, speed: 1, voices: {}, inputLanguage: '', headphones: false, feelings: true, murmurs: 'normal' },
  notifications: true,
  commissionsIn: 'chat',
  ui: DEFAULT_UI,
  profile: DEFAULT_PROFILE,
  headmaster: { current: 'headmaster', names: {} },
  summon: { board: null, seasonalPity: 0 },
  collection: DEFAULT_COLLECTION,
  video: DEFAULT_VIDEO,
  tourDone: false,
  language: { ui: 'en', model: 'en' },
  setupDone: false,
  generationPaused: false,
  maleShare: DEFAULT_MALE_SHARE,
  generationOrder: [],
  autoFix: false,
  setupChoice: null,
  moments: true,
  storySound: { volume: 0.5, muted: false },
  storyText: { reading: true, meaning: true },
  world: { seeds: {}, land: 'city' },
  cheers: { enabled: true, inReviews: true, voice: true },
  autoTalk: false,
  grudges: {},
};
