import { genderNote } from './gender';
import { useBoundStore } from '../store/useBoundStore';
import type { CompanionPersona } from '../core/types/companion';
import { ABILITY_DEFINITIONS } from '../data/abilities';
import { copiesOf, skillById } from './collection';
import type { CollectionState } from './collection';
import { saveProfile } from './db';
import { askModel } from './harness/model';
import { parseModelJson } from './modelJson';
import { notify } from './notify';
import { resolvePersona } from './personaResolver';
import { overallBondLevel } from './relationship';
import { changeSettings } from './settings';
import { recordAsset } from './generation/assets';
import type { Producer } from './generation/queue';
import { waitForQuiet } from './generation/quiet';
import { RESONANCE, awakened, cleanTalents, nextRank, rankOf, talentEffects, talentPrompt, talentsOf, withResonance } from './talents';
import type { Talent, TalentKind, TalentState } from './talents';

/** The talents of the companions in the app's state: earning, awakening, and what they do. */

const collection = (): CollectionState => useBoundStore.getState().settings.collection;
const talentState = (): TalentState => collection().talents;
const save = (talents: TalentState) => changeSettings({ collection: { ...collection(), talents } });

const writtenKey = (characterId: string) => `talents:${characterId}`;

/** Her talents, as written for her or plain until then. */
export function talentsFor(characterId: string): Talent[] {
  const { proceduralCharacters, generatedAssets } = useBoundStore.getState();
  const persona = resolvePersona(characterId, proceduralCharacters);
  if (!persona) return [];
  let written: Talent[] | null = null;
  try {
    written = JSON.parse(generatedAssets[writtenKey(characterId)] ?? 'null') as Talent[] | null;
  } catch {
    written = null;
  }
  return talentsOf(persona, written);
}

const owned = () => [...new Set(Object.values(useBoundStore.getState().companions).map((c) => c.characterId))];

/** What her talents do now, with what the others share. */
export function effectsFor(characterId: string) {
  const everyone = owned().map((id) => ({ characterId: id, talents: talentsFor(id) }));
  return talentEffects(talentState(), characterId, talentsFor(characterId), everyone, useBoundStore.getState().profile?.enabledAbilities ?? []);
}

/** Time spent with her counts. */
export function giveResonance(characterId: string, amount: number): void {
  if (!characterId || amount <= 0) return;
  save(withResonance(talentState(), characterId, amount));
}

/** Who the player studies with now. */
function activeCharacter(): string | null {
  const { activeCompanionId, companions } = useBoundStore.getState();
  return activeCompanionId ? (companions[activeCompanionId]?.characterId ?? null) : null;
}

/** A card reviewed: resonance for her, and a gem now and then if her fortune is study. */
export function reviewedWith(): void {
  const id = activeCharacter();
  if (!id) return;
  const every = effectsFor(id).studyEvery;
  let state = withResonance(talentState(), id, RESONANCE.review);
  if (Number.isFinite(every)) {
    const studied = (state.studied[id] ?? 0) + 1;
    const gem = studied >= every;
    state = { ...state, studied: { ...state.studied, [id]: gem ? 0 : studied } };
    if (gem) {
      useBoundStore.getState().addGems(1);
      const { profile } = useBoundStore.getState();
      if (profile) void saveProfile(profile);
    }
  }
  save(state);
}

/** Her bond level now, for what a rank needs. */
export function bondOf(characterId: string): number {
  const instance = Object.values(useBoundStore.getState().companions).find((c) => c.characterId === characterId);
  return instance ? overallBondLevel(instance.relationshipStats) : 0;
}

/** What the next rank of a talent needs, and whether it can be had. */
export function nextRankOf(characterId: string, kind: TalentKind) {
  return nextRank(talentState(), characterId, kind, bondOf(characterId), useBoundStore.getState().profile?.gems ?? 0);
}

/** Awakens the next rank, paying for it. False if it can't be had. */
export function awaken(characterId: string, kind: TalentKind): boolean {
  const next = nextRankOf(characterId, kind);
  if (!next || next.missing) return false;
  const store = useBoundStore.getState();
  if (next.gems > 0 && !store.spendGems(next.gems)) return false;
  save(awakened(talentState(), characterId, kind));
  const talent = talentsFor(characterId).find((t) => t.kind === kind);
  const name = resolvePersona(characterId, store.proceduralCharacters)?.displayName ?? '';
  if (kind === 'signature' && next.rank === 5) {
    // Everyone takes it on: on unless the player turns it off.
    store.unlockAbility(`talent:${characterId}:signature`);
  }
  notify({ id: `talent:${characterId}:${kind}`, kind: 'reward', title: `${talent?.name ?? 'A talent'}, rank ${next.rank}`, text: `${name}'s ${kind} grows.` });
  const { profile } = useBoundStore.getState();
  if (profile) void saveProfile(profile);
  return true;
}

/**
 * Once: what was earned under the old rules becomes resonance, so nobody
 * loses what they had: every extra copy, and every ability unlocked.
 */
export function convertOldProgress(): void {
  const state = collection();
  if (state.talentsFrom === 'old-rules') return;
  let talents = state.talents;
  const ids = new Set([...Object.keys(state.copies), ...Object.keys(state.skills)]);
  for (const id of ids) {
    const copies = copiesOf(state, id) - 1;
    // Spent points were copies too; unspent ones count the same.
    const spentOnly = (state.skills[id] ?? []).reduce((sum, skill) => sum + (skillById(skill)?.cost ?? 0), 0);
    const points = Math.max(copies, spentOnly);
    if (points > 0) talents = withResonance(talents, id, points * RESONANCE.copy);
  }
  for (const abilityId of useBoundStore.getState().profile?.unlockedAbilities ?? []) {
    const ability = ABILITY_DEFINITIONS.find((a) => a.abilityId === abilityId);
    if (ability) talents = withResonance(talents, ability.characterId, RESONANCE.oldAbility);
  }
  changeSettings({ collection: { ...state, talents, talentsFrom: 'old-rules' } });
}

/** The ranks she has, for showing. */
export const ranksOf = (characterId: string) => Object.fromEntries((['signature', 'heart', 'fortune'] as TalentKind[]).map((kind) => [kind, rankOf(talentState(), characterId, kind)]));

async function writeTalents(persona: CompanionPersona): Promise<void> {
  await waitForQuiet();
  const reply = await askModel([{ role: 'system', content: talentPrompt(persona) + genderNote(persona) }, { role: 'user', content: 'Write them.' }], [], 700);
  const talents = cleanTalents(parseModelJson(reply.content ?? ''));
  if (!talents) throw new Error('The model wrote no usable talents');
  await recordAsset(writtenKey(persona.characterId), JSON.stringify(talents));
}

/** Each generated companion's own talents, written once she has joined. */
export const talentWriter: Producer = {
  group: 'Their talents',
  available: () => {
    const llm = useBoundStore.getState().engines.llm;
    return Boolean(llm && (!llm.problem || llm.state === 'external'));
  },
  missing: () => {
    const { proceduralCharacters, generatedAssets } = useBoundStore.getState();
    return owned()
      .filter((id) => proceduralCharacters[id] && !generatedAssets[writtenKey(id)])
      .map((id) => ({ key: writtenKey(id), label: `${proceduralCharacters[id].displayName}'s talents`, run: () => writeTalents(proceduralCharacters[id]) }));
  },
};
