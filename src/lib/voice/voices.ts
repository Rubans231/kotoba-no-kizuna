import { useBoundStore } from '../../store/useBoundStore';
import { isHeadmasterChat } from '../headmasterChats';
import type { ChatMessage } from '../../core/types/chat';
import type { ProceduralCharacterPersona } from '../../core/types/proceduralCharacter';
import type { CompanionPersona } from '../../core/types/companion';
import type { StudyCard } from '../../core/types/study';
import type { Voice, VoiceSettings } from '../../core/types/voice';
import type { EngineSlice } from '../../store/slices/createEngineSlice';
import { ARCHETYPE_VOICES, BUILT_IN_VOICES, HEADMASTER_VOICE, MALE_ARCHETYPE_VOICES, cardVoice } from '../../data/voices';
import { genderOf } from '../gender';
import { resolvePersona } from '../personaResolver';
import { changeSettings } from '../settings';
import { subtreeIds } from '../study/decks';
import { speak, stopSpeaking } from './player';

/** A voice that suits what kind of person they are. */
const kindVoice = (persona: CompanionPersona | undefined): Voice => (genderOf(persona) === 'male' ? MALE_ARCHETYPE_VOICES : ARCHETYPE_VOICES)[persona?.archetype ?? 'professor'];

/** A character's voice: the player's choice, else her own, else one that suits her kind. */
export function voiceOf(characterId: string, chosen: Record<string, Voice>, generated: Record<string, ProceduralCharacterPersona>): Voice {
  const own = chosen[characterId] ?? BUILT_IN_VOICES[characterId];
  if (own) return own;
  return kindVoice(resolvePersona(characterId, generated));
}

/** The voice of someone who may not be a companion yet (the one across the bar): her own if known, else her kind's. */
export function voiceForPersona(persona: CompanionPersona | null | undefined): Voice {
  if (!persona) return ARCHETYPE_VOICES.big_sister;
  const chosen = useBoundStore.getState().settings.voice.voices;
  return chosen[persona.characterId] ?? BUILT_IN_VOICES[persona.characterId] ?? kindVoice(persona);
}

export function changeVoiceSettings(patch: Partial<VoiceSettings>): void {
  changeSettings({ voice: { ...useBoundStore.getState().settings.voice, ...patch } });
}

/** Whether there is anything to speak with. */
function canSpeak({ engines: { voice } }: Pick<EngineSlice, 'engines'>): boolean {
  return Boolean(voice && (!voice.problem || voice.state === 'external'));
}
export const useCanSpeak = () => useBoundStore(canSpeak);

/** Whether there is anything to recognize speech with. */
function canHear({ engines: { hearing } }: Pick<EngineSlice, 'engines'>): boolean {
  return Boolean(hearing && (!hearing.problem || hearing.state === 'external'));
}
export const useCanHear = () => useBoundStore(canHear);

/** Whether the player is in a spoken conversation in this chat. */
export function talksIn(conversation: string): boolean {
  const { listening } = useBoundStore.getState();
  return listening?.mode === 'conversation' && listening.conversationId === conversation;
}

/** Whether replies are spoken as they arrive. */
export function readsReplies(): boolean {
  const state = useBoundStore.getState();
  return state.settings.voice.autoRead && state.settings.voice.autoReadSwitch && canSpeak(state);
}

/** Speaks a message in the voice of who wrote it. */
export function speakMessage(message: ChatMessage): void {
  const { settings, companions, subjects, proceduralCharacters } = useBoundStore.getState();
  const [subjectId, instanceId] = message.conversationId.split(':');
  const headmaster = isHeadmasterChat(message.conversationId);
  const characterId = headmaster ? HEADMASTER_VOICE : companions[instanceId]?.characterId;
  if (!characterId) return;
  void speak({
    id: message.id,
    text: message.text,
    voice: voiceOf(characterId, settings.voice.voices, proceduralCharacters),
    language: headmaster ? '' : (subjects.find((s) => s.id === subjectId)?.language ?? ''),
    delivery: message.details.delivery,
  });
}

/** The side in the language that is learned, by a native speaker. */
export function speakCard(card: StudyCard): void {
  const { subjects, decks } = useBoundStore.getState();
  const language = subjects.find((s) => subtreeIds(decks, s.deckId).has(card.deckId))?.language ?? '';
  // Kanji can have several readings; kana have one.
  const text = language === 'ja' && card.reading ? card.reading : card.front;
  void speak({ id: card.id, text, voice: cardVoice(language), language });
}

/** For a button that starts and stops. */
export function toggleSpeech(id: string, start: () => void): void {
  if (useBoundStore.getState().speaking?.id === id) stopSpeaking();
  else start();
}

/** Speaks a text in the voice of a character (a lecture). */
export function speakText(id: string, text: string, characterId: string, subjectId: string): void {
  const { settings, proceduralCharacters, subjects } = useBoundStore.getState();
  void speak({
    id,
    text,
    voice: voiceOf(characterId, settings.voice.voices, proceduralCharacters),
    language: subjects.find((s) => s.id === subjectId)?.language ?? '',
  });
}
