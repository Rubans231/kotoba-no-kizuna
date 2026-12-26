import Database from '@tauri-apps/plugin-sql';
import type { Observation } from './learner/observations';
import { appConfigDir, join } from '@tauri-apps/api/path';
import type {
  UserProfile,
  CompanionInstance,
  DailyCommission,
} from '../core/types/database';
import type { ProceduralCharacterPersona } from '../core/types/proceduralCharacter';
import type { ArtSource, CharacterArt } from '../core/types/characterArt';
import type { CharacterImage } from '../core/types/characterImage';
import type { StudioState } from '../core/types/studio';
import { mergeUi } from '../core/types/ui';
import { mergeVideo } from './video';
import { mergeProfile } from '../core/types/profile';
import { DEFAULT_SETTINGS } from '../core/types/settings';
import type { AppSettings, NetworkSettings } from '../core/types/settings';
import { defaultRelationshipStats } from '../lib/relationship';

// Must match the "sqlite:kotoba.db" identifier registered with the
// migrations in src-tauri/src/main.rs.
const DB_URL = 'sqlite:kotoba.db';

let dbPromise: Promise<Database> | null = null;

export function getDb(): Promise<Database> {
  if (!dbPromise) {
    dbPromise = Database.load(DB_URL);
  }
  return dbPromise;
}

/**
 * Backs the database up next to itself, then empties it. The tables stay, so
 * this works while it is open; reload the page afterwards. The result is the
 * same as scripts/reset-dev-db.sh.
 */
export async function resetDatabase(): Promise<void> {
  const db = await getDb();
  const [{ stamp }] = await db.select<{ stamp: string }[]>(
    "SELECT strftime('%Y%m%d-%H%M%S', 'now', 'localtime') AS stamp",
  );
  await db.execute('VACUUM INTO ?', [await join(await appConfigDir(), `kotoba.db.backup-${stamp}`)]);

  const tables = await db.select<{ name: string }[]>(
    "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND name <> '_sqlx_migrations'",
  );
  // One statement list, so that it happens in full or not at all.
  const deletes = tables.map(({ name }) => `DELETE FROM "${name}";`).join(' ');
  await db.execute(`BEGIN; ${deletes} COMMIT;`);
}

// ---------------------------------------------------------------------------
// Settings
// ---------------------------------------------------------------------------

export async function loadSettings(): Promise<AppSettings> {
  const db = await getDb();
  const rows = await db.select<{ key: string; value: string }[]>('SELECT key, value FROM app_settings', []);
  const saved = Object.fromEntries(rows.map((r) => [r.key, JSON.parse(r.value)])) as Partial<AppSettings>;
  return {
    ...DEFAULT_SETTINGS,
    ...saved,
    // Options added in a later version are missing from what was saved.
    study: { ...DEFAULT_SETTINGS.study, ...saved.study },
    pomodoro: { ...DEFAULT_SETTINGS.pomodoro, ...saved.pomodoro },
    network: mergeNetwork(saved.network),
    chatView: { ...DEFAULT_SETTINGS.chatView, ...saved.chatView },
    engines: {
      ...DEFAULT_SETTINGS.engines,
      ...saved.engines,
      idleMinutes: { ...DEFAULT_SETTINGS.engines.idleMinutes, ...saved.engines?.idleMinutes },
    },
    voice: { ...DEFAULT_SETTINGS.voice, ...saved.voice },
    world: { ...DEFAULT_SETTINGS.world, ...saved.world },
    cheers: { ...DEFAULT_SETTINGS.cheers, ...saved.cheers },
    language: { ...DEFAULT_SETTINGS.language, ...saved.language },
    video: mergeVideo(saved.video),
    ui: mergeUi(saved.ui),
    profile: mergeProfile(saved.profile),
    headmaster: { ...DEFAULT_SETTINGS.headmaster, ...saved.headmaster },
    summon: { ...DEFAULT_SETTINGS.summon, ...saved.summon },
    storySound: { ...DEFAULT_SETTINGS.storySound, ...saved.storySound },
    storyText: { ...DEFAULT_SETTINGS.storyText, ...saved.storyText },
    collection: {
      ...DEFAULT_SETTINGS.collection,
      ...saved.collection,
      chats: { ...DEFAULT_SETTINGS.collection.chats, ...saved.collection?.chats },
      talents: { ...DEFAULT_SETTINGS.collection.talents, ...saved.collection?.talents },
    },
  };
}

export async function saveSettings(patch: Partial<AppSettings>): Promise<void> {
  const db = await getDb();
  for (const [key, value] of Object.entries(patch)) {
    await db.execute(
      'INSERT INTO app_settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value',
      [key, JSON.stringify(value)],
    );
  }
}

// ---------------------------------------------------------------------------
// Profile
// ---------------------------------------------------------------------------

export async function loadProfile(id: string): Promise<UserProfile | null> {
  const db = await getDb();
  const rows = await db.select<any[]>('SELECT * FROM user_profile WHERE id = ?', [id]);
  if (!rows.length) return null;
  const r = rows[0];
  return {
    id: r.id,
    username: r.username,
    accountLevel: r.account_level,
    experiencePoints: r.experience_points,
    unlockedAbilities: JSON.parse(r.unlocked_abilities || '[]'),
    enabledAbilities: JSON.parse(r.enabled_abilities || '[]'),
    gems: r.gems,
    shards: r.shards,
    pityCounter: r.pity_counter,
    createdAt: r.created_at,
  };
}

export async function saveProfile(p: UserProfile): Promise<void> {
  const db = await getDb();
  await db.execute(
    `INSERT INTO user_profile (id, username, account_level, experience_points, unlocked_abilities, enabled_abilities, gems, shards, pity_counter)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(id) DO UPDATE SET
       username = excluded.username,
       account_level = excluded.account_level,
       experience_points = excluded.experience_points,
       unlocked_abilities = excluded.unlocked_abilities,
       enabled_abilities = excluded.enabled_abilities,
       gems = excluded.gems,
       shards = excluded.shards,
       pity_counter = excluded.pity_counter`,
    [
      p.id,
      p.username,
      p.accountLevel,
      p.experiencePoints,
      JSON.stringify(p.unlockedAbilities),
      JSON.stringify(p.enabledAbilities),
      p.gems,
      p.shards,
      p.pityCounter,
    ],
  );
}

// ---------------------------------------------------------------------------
// Companions
// ---------------------------------------------------------------------------

export async function loadCompanions(): Promise<CompanionInstance[]> {
  const db = await getDb();
  const rows = await db.select<any[]>('SELECT * FROM companions', []);
  return rows.map((r) => {
    let relationshipStats;
    try {
      relationshipStats = r.relationship_stats
        ? JSON.parse(r.relationship_stats)
        : defaultRelationshipStats();
    } catch {
      relationshipStats = defaultRelationshipStats();
    }
    return {
      instanceId: r.instance_id,
      characterId: r.character_id,
      affectionLevel: r.affection_level,
      affectionXp: r.affection_xp,
      relationshipStats,
      currentOutfitId: r.current_outfit_id,
      isFavorite: !!r.is_favorite,
      unlockedVoiceLines: JSON.parse(r.unlocked_voice_lines || '[]'),
      updatedAt: r.updated_at,
    };
  });
}

export async function upsertCompanion(c: CompanionInstance): Promise<void> {
  const db = await getDb();
  await db.execute(
    `INSERT INTO companions (instance_id, character_id, affection_level, affection_xp, relationship_stats, current_outfit_id, is_favorite, unlocked_voice_lines)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(instance_id) DO UPDATE SET
       affection_level = excluded.affection_level,
       affection_xp = excluded.affection_xp,
       relationship_stats = excluded.relationship_stats,
       current_outfit_id = excluded.current_outfit_id,
       is_favorite = excluded.is_favorite,
       unlocked_voice_lines = excluded.unlocked_voice_lines,
       updated_at = CURRENT_TIMESTAMP`,
    [
      c.instanceId,
      c.characterId,
      c.affectionLevel,
      c.affectionXp,
      JSON.stringify(c.relationshipStats),
      c.currentOutfitId,
      c.isFavorite ? 1 : 0,
      JSON.stringify(c.unlockedVoiceLines),
    ],
  );
}

export async function deleteCompanion(instanceId: string): Promise<void> {
  const db = await getDb();
  await db.execute('DELETE FROM companions WHERE instance_id = ?', [instanceId]);
}

// ---------------------------------------------------------------------------
// Daily commissions
// ---------------------------------------------------------------------------

/** What was seen about the player since `since` (src/lib/learner/observations.ts). */
export async function loadObservations(since: Date): Promise<Observation[]> {
  const db = await getDb();
  const rows = await db.select<{ id: string; at: string; subject_id: string; character_id: string; kind: Observation['kind']; value: Observation['value']; context: string }[]>(
    'SELECT * FROM learning_observations WHERE at >= ? ORDER BY at',
    [since.toISOString()],
  );
  return rows.map((r) => ({ id: r.id, at: r.at, subjectId: r.subject_id, characterId: r.character_id, kind: r.kind, value: r.value, context: JSON.parse(r.context) }));
}

export async function insertObservation(o: Observation): Promise<void> {
  const db = await getDb();
  await db.execute(
    'INSERT INTO learning_observations (id, at, subject_id, character_id, kind, value, context) VALUES (?, ?, ?, ?, ?, ?, ?)',
    [o.id, o.at, o.subjectId, o.characterId, o.kind, o.value, JSON.stringify(o.context)],
  );
}

/** Everything the background generation made, by key (src/lib/generation/). */
export async function loadGeneratedAssets(): Promise<Record<string, string>> {
  const db = await getDb();
  const rows = await db.select<{ key: string; value: string }[]>('SELECT key, value FROM generated_assets', []);
  return Object.fromEntries(rows.map((r) => [r.key, r.value]));
}

export async function saveGeneratedAsset(key: string, value: string): Promise<void> {
  const db = await getDb();
  await db.execute(
    `INSERT INTO generated_assets (key, value, created_at) VALUES (?, ?, ?)
     ON CONFLICT(key) DO UPDATE SET value = excluded.value, created_at = excluded.created_at`,
    [key, value, new Date().toISOString()],
  );
}

/** One generated asset, by its exact key. */
export async function deleteGeneratedAsset(key: string): Promise<void> {
  const db = await getDb();
  await db.execute('DELETE FROM generated_assets WHERE key = ?', [key]);
}

export async function deleteGeneratedAssets(keyPrefix: string): Promise<void> {
  const db = await getDb();
  await db.execute('DELETE FROM generated_assets WHERE key LIKE ?', [`${keyPrefix}%`]);
}

/** Shop purchases in these periods, by "period/itemId" (src/lib/shop.ts). */
export async function loadShopPurchases(periods: string[]): Promise<Record<string, number>> {
  if (periods.length === 0) return {};
  const db = await getDb();
  const rows = await db.select<{ period: string; item_id: string; count: number }[]>(
    `SELECT period, item_id, count FROM shop_purchases WHERE period IN (${periods.map(() => '?').join(', ')})`,
    periods,
  );
  return Object.fromEntries(rows.map((r) => [`${r.period}/${r.item_id}`, r.count]));
}

export async function recordShopPurchase(period: string, itemId: string): Promise<void> {
  const db = await getDb();
  await db.execute(
    `INSERT INTO shop_purchases (period, item_id, count) VALUES (?, ?, 1)
     ON CONFLICT(period, item_id) DO UPDATE SET count = count + 1`,
    [period, itemId],
  );
}

export async function loadCommissions(date: string): Promise<DailyCommission[]> {
  const db = await getDb();
  const rows = await db.select<any[]>('SELECT * FROM daily_commissions WHERE date = ?', [date]);
  return rows.map((r) => ({
    commissionId: r.commission_id,
    date: r.date,
    target: r.target,
    progress: r.progress,
    completed: !!r.completed,
    claimed: !!r.claimed,
    rewardGems: r.reward_gems,
  }));
}

export async function upsertCommission(c: DailyCommission): Promise<void> {
  const db = await getDb();
  await db.execute(
    `INSERT INTO daily_commissions (commission_id, date, target, progress, completed, claimed, reward_gems)
     VALUES (?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(commission_id, date) DO UPDATE SET
       progress = excluded.progress,
       completed = excluded.completed,
       claimed = excluded.claimed`,
    [
      c.commissionId,
      c.date,
      c.target,
      c.progress,
      c.completed ? 1 : 0,
      c.claimed ? 1 : 0,
      c.rewardGems,
    ],
  );
}

// ---------------------------------------------------------------------------
// Procedural characters (Random banner / rotating shop)
// ---------------------------------------------------------------------------

export async function loadProceduralCharacters(): Promise<ProceduralCharacterPersona[]> {
  const db = await getDb();
  const rows = await db.select<any[]>('SELECT * FROM procedural_characters', []);
  return rows.map((r) => ({
    characterId: r.character_id,
    displayName: r.display_name,
    archetype: r.archetype,
    specialty: r.specialty,
    rarity: r.rarity,
    personality: r.personality,
    teachingPhilosophy: r.teaching_philosophy,
    speechStyle: r.speech_style,
    dailyRoutine: {
      morning: r.daily_routine_morning,
      afternoon: r.daily_routine_afternoon,
      evening: r.daily_routine_evening,
      lateNight: r.daily_routine_late_night,
    },
    visualDesignPrompt: r.visual_design_prompt,
    visualTags: r.visual_tags,
    backgroundStyle: r.background_style,
    backgroundScenePrompt: r.background_scene_prompt,
    source: r.source,
    generatedAt: r.generated_at,
  }));
}

export async function saveProceduralCharacter(p: ProceduralCharacterPersona): Promise<void> {
  const db = await getDb();
  await db.execute(
    `INSERT INTO procedural_characters
       (character_id, display_name, archetype, specialty, rarity, personality, teaching_philosophy, speech_style,
        daily_routine_morning, daily_routine_afternoon, daily_routine_evening, daily_routine_late_night,
        visual_design_prompt, visual_tags, background_style, background_scene_prompt, source)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      p.characterId,
      p.displayName,
      p.archetype,
      p.specialty,
      p.rarity,
      p.personality,
      p.teachingPhilosophy,
      p.speechStyle,
      p.dailyRoutine.morning,
      p.dailyRoutine.afternoon,
      p.dailyRoutine.evening,
      p.dailyRoutine.lateNight,
      p.visualDesignPrompt,
      p.visualTags,
      p.backgroundStyle,
      p.backgroundScenePrompt,
      p.source,
    ],
  );
}

// ---------------------------------------------------------------------------
// Character art (generated images)
// ---------------------------------------------------------------------------

function parseArtSource(value: unknown): ArtSource {
  return value === 'prompt' || value === 'ipadapter' || value === 'lora' ? value : 'none';
}

function rowToCharacterArt(r: any): CharacterArt {
  return {
    characterId: r.character_id,
    baseImagePath: r.base_image_path,
    bannerImagePath: r.banner_image_path,
    splashImagePath: r.splash_image_path,
    splashSource: parseArtSource(r.splash_source),
    chatBackgroundImagePath: r.chat_background_image_path,
    spriteImagePath: r.sprite_image_path ?? null,
    spriteSource: parseArtSource(r.sprite_source),
    generatedAt: r.generated_at,
  };
}

export async function loadCharacterArt(characterId: string): Promise<CharacterArt | null> {
  const db = await getDb();
  const rows = await db.select<any[]>('SELECT * FROM character_art WHERE character_id = ?', [characterId]);
  return rows.length ? rowToCharacterArt(rows[0]) : null;
}

export async function loadAllCharacterArt(): Promise<CharacterArt[]> {
  const db = await getDb();
  const rows = await db.select<any[]>('SELECT * FROM character_art', []);
  return rows.map(rowToCharacterArt);
}

export async function upsertCharacterArt(art: CharacterArt): Promise<void> {
  const db = await getDb();
  await db.execute(
    `INSERT INTO character_art (character_id, base_image_path, banner_image_path, splash_image_path, splash_source, chat_background_image_path, sprite_image_path, sprite_source)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(character_id) DO UPDATE SET
       base_image_path = excluded.base_image_path,
       banner_image_path = excluded.banner_image_path,
       splash_image_path = excluded.splash_image_path,
       splash_source = excluded.splash_source,
       chat_background_image_path = excluded.chat_background_image_path,
       sprite_image_path = excluded.sprite_image_path,
       sprite_source = excluded.sprite_source`,
    [
      art.characterId,
      art.baseImagePath,
      art.bannerImagePath,
      art.splashImagePath,
      art.splashSource,
      art.chatBackgroundImagePath,
      art.spriteImagePath,
      art.spriteSource,
    ],
  );
}

// ---------------------------------------------------------------------------
// Character images (the archive)
// ---------------------------------------------------------------------------

export async function loadCharacterImages(): Promise<CharacterImage[]> {
  const db = await getDb();
  const rows = await db.select<any[]>('SELECT * FROM character_images ORDER BY created_at, rowid', []);
  return rows.map((r) => ({
    path: r.path,
    characterId: r.character_id,
    kind: r.kind,
    prompt: r.prompt,
    createdAt: r.created_at,
  }));
}

export async function insertCharacterImage(image: CharacterImage): Promise<void> {
  const db = await getDb();
  await db.execute(
    'INSERT OR IGNORE INTO character_images (path, character_id, kind, prompt, created_at) VALUES (?, ?, ?, ?, ?)',
    [image.path, image.characterId, image.kind, image.prompt, image.createdAt],
  );
}

// ---------------------------------------------------------------------------
// Studio state (design, training images, LoRA)
// ---------------------------------------------------------------------------

export async function loadStudioStates(): Promise<StudioState[]> {
  const db = await getDb();
  const rows = await db.select<any[]>('SELECT * FROM character_lora_pipeline', []);
  return rows.map((r) => ({
    characterId: r.character_id,
    stage: r.stage,
    triggerWord: r.trigger_word,
    designPrompt: r.design_prompt,
    designTags: r.design_tags,
    baseImagePath: r.base_image_path,
    viewProfilePaths: JSON.parse(r.view_profile_paths || '[]'),
    trainingSetPaths: JSON.parse(r.training_set_paths || '[]'),
    loraPath: r.lora_path,
    errorMessage: r.error_message,
    updatedAt: r.updated_at,
  }));
}

export async function upsertStudioState(state: StudioState): Promise<void> {
  const db = await getDb();
  await db.execute(
    `INSERT INTO character_lora_pipeline
       (character_id, stage, trigger_word, design_prompt, design_tags, base_image_path, view_profile_paths, training_set_paths, lora_path, error_message, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP)
     ON CONFLICT(character_id) DO UPDATE SET
       stage = excluded.stage,
       trigger_word = excluded.trigger_word,
       design_prompt = excluded.design_prompt,
       design_tags = excluded.design_tags,
       base_image_path = excluded.base_image_path,
       view_profile_paths = excluded.view_profile_paths,
       training_set_paths = excluded.training_set_paths,
       lora_path = excluded.lora_path,
       error_message = excluded.error_message,
       updated_at = CURRENT_TIMESTAMP`,
    [
      state.characterId,
      state.stage,
      state.triggerWord,
      state.designPrompt,
      state.designTags,
      state.baseImagePath,
      JSON.stringify(state.viewProfilePaths),
      JSON.stringify(state.trainingSetPaths),
      state.loraPath,
      state.errorMessage,
    ],
  );
}

/**
 * Network settings saved by an older version: a SearXNG address entered
 * before there was a choice of search keeps being used. Pure.
 */
export function mergeNetwork(saved: Partial<NetworkSettings> | undefined): NetworkSettings {
  const merged = { ...DEFAULT_SETTINGS.network, ...saved };
  if (saved && !saved.searchProvider && saved.searxngUrl?.trim()) merged.searchProvider = 'searxng';
  return merged;
}
