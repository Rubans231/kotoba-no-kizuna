import { useCallback, useState } from 'react';
import { invoke } from '@tauri-apps/api/core';
import { useBoundStore } from '../../../store/useBoundStore';
import { buildSystemPrompt } from '../../../core/types/companion';
import type { CompanionReply } from '../../../core/types/companion';
import { appendConversationLog, upsertCompanion, upsertCommission, saveProfile } from '../../../lib/db';
import { ABILITY_DEFINITIONS } from '../../../data/abilities';
import { checkForNewUnlocks } from '../../../lib/abilityUnlocks';
import { resolvePersona } from '../../../lib/personaResolver';
import { parseModelJson } from '../../../lib/modelJson';
import { JAPANESE_DECK_ID, learnWord } from '../../../lib/studyActions';
import { subtreeIds } from '../../../lib/study/decks';

export function useCompanionChat(instanceId: string) {
  const [isSending, setIsSending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const companions = useBoundStore((s) => s.companions);
  const conversations = useBoundStore((s) => s.conversations);
  const appendMessage = useBoundStore((s) => s.appendMessage);
  const updateAffection = useBoundStore((s) => s.updateAffection);
  const updateRelationshipStats = useBoundStore((s) => s.updateRelationshipStats);
  const incrementCommission = useBoundStore((s) => s.incrementCommission);
  const profile = useBoundStore((s) => s.profile);
  const unlockAbility = useBoundStore((s) => s.unlockAbility);
  const setHasUnseenAbilityUnlock = useBoundStore((s) => s.setHasUnseenAbilityUnlock);

  const sendMessage = useCallback(
    async (userText: string) => {
      const instance = companions[instanceId];
      if (!instance) {
        setError('No active companion instance.');
        return;
      }
      const persona = resolvePersona(instance.characterId, useBoundStore.getState().proceduralCharacters);
      if (!persona) {
        setError(`Unknown persona for character ${instance.characterId}`);
        return;
      }

      setIsSending(true);
      setError(null);

      const history = conversations[instanceId] || [];
      const playerMsg = {
        messageId: crypto.randomUUID(),
        instanceId,
        sender: 'player' as const,
        rawText: userText,
        timestamp: new Date().toISOString(),
      };
      appendMessage(instanceId, playerMsg);
      void appendConversationLog(playerMsg);

      const { decks, cards } = useBoundStore.getState();
      const japanese = subtreeIds(decks, JAPANESE_DECK_ID);
      const knownVocab = Object.values(cards)
        .filter((card) => card.state !== 'new' && japanese.has(card.deckId))
        .map((card) => card.front);

      const enabledEffects = (profile?.enabledAbilities ?? [])
        .map((id) => ABILITY_DEFINITIONS.find((d) => d.abilityId === id)?.effect)
        .filter((e): e is NonNullable<typeof e> => Boolean(e));

      const systemPrompt = buildSystemPrompt(persona, {
        relationshipStats: instance.relationshipStats,
        knownVocab,
        targetLevel: 'N5',
        enabledEffects,
      });

      const historyForApi = history.map((m) => ({
        role: m.sender === 'player' ? 'user' : 'assistant',
        content: m.rawText,
      }));

      try {
        const raw = await invoke<string>('send_chat_message', {
          systemPrompt,
          history: historyForApi,
          userMessage: userText,
        });

        const parsed = parseModelJson<CompanionReply>(raw);

        const companionMsg = {
          messageId: crypto.randomUUID(),
          instanceId,
          sender: 'companion' as const,
          rawText: parsed.speech,
          japaneseTokens: JSON.stringify(parsed.vocab_introduced),
          timestamp: new Date().toISOString(),
        };
        appendMessage(instanceId, companionMsg);
        void appendConversationLog(companionMsg);

        for (const word of parsed.vocab_introduced) learnWord(word, persona);

        updateAffection(instanceId, parsed.relationship_delta.affection);
        updateRelationshipStats(instanceId, {
          affection: parsed.relationship_delta.affection,
          trust: parsed.relationship_delta.trust,
          respect: parsed.relationship_delta.respect,
          comfort: parsed.relationship_delta.comfort,
          friendship: parsed.relationship_delta.friendship,
          studyCompatibility: parsed.relationship_delta.study_compatibility,
          sharedMemories: parsed.relationship_delta.shared_memories,
        });
        const updatedInstance = useBoundStore.getState().companions[instanceId];
        if (updatedInstance) void upsertCompanion(updatedInstance);

        // Check whether reaching a new bond level with this (or any)
        // companion just unlocked a global ability passive.
        const currentProfile = useBoundStore.getState().profile;
        if (currentProfile) {
          const newlyUnlocked = checkForNewUnlocks(
            useBoundStore.getState().companions,
            currentProfile.unlockedAbilities,
          );
          if (newlyUnlocked.length > 0) {
            for (const abilityId of newlyUnlocked) {
              unlockAbility(abilityId);
            }
            setHasUnseenAbilityUnlock(true);
            const profileAfterUnlock = useBoundStore.getState().profile;
            if (profileAfterUnlock) void saveProfile(profileAfterUnlock);
          }
        }

        const talkProgress = incrementCommission('daily_talk', 1);
        if (talkProgress) void upsertCommission(talkProgress);

        if (parsed.vocab_introduced.length > 0) {
          const learnProgress = incrementCommission(
            'daily_learn_words',
            parsed.vocab_introduced.length,
          );
          if (learnProgress) void upsertCommission(learnProgress);
        }

        return parsed;
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        setError(message);
        return undefined;
      } finally {
        setIsSending(false);
      }
    },
    [instanceId, companions, conversations, appendMessage, updateAffection, updateRelationshipStats, incrementCommission, profile, unlockAbility, setHasUnseenAbilityUnlock],
  );

  return { sendMessage, isSending, error };
}
