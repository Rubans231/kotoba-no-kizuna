import { genderNote } from './gender';
import { maybeMoment } from './story/moments';
import { changeSettings } from './settings';
import { CONDUCT_RULES, enforceConduct, grudgeBlock, nextGrudge } from './conduct';
import { diaryOf, lastTalkedAt, lifeBlock } from './life';
import { BRACKET_RULES, CONVERSATION_RULES } from './autoTalk';
import { invoke } from '@tauri-apps/api/core';
import { useBoundStore } from '../store/useBoundStore';
import { buildSystemPrompt } from '../core/types/companion';
import type { CompanionReply, Correction, VocabIntroduced } from '../core/types/companion';
import { conversationId } from '../core/types/chat';
import { earlierChatsWith } from './collection';
import { effectsFor, giveResonance } from './talentActions';
import { RESONANCE } from './talents';
import { isHeadmasterChat } from './headmasterChats';
import { currentHeadmasterChat, openHeadmasterChat } from './headmasterActions';
import type { ChatMessage, Source } from '../core/types/chat';
import type { StudyCard } from '../core/types/study';
import type { Subject } from '../core/types/subject';
import { advanceCommission } from './commissions';
import { insertObservation, upsertCompanion } from './db';
import { currentFindings, findingsForPrompt } from './learner/known';
import { observe } from './learner/observations';
import type { Observation } from './learner/observations';
import { charsFor, estimateTokens, newestThatFit } from './harness/budget';
import { askModel, contextTokens, fittingContext } from './harness/model';
import { runLoop } from './harness/loop';
import { webTools } from './harness/webTools';
import { loadMcpTools } from './harness/mcpTools';
import { putMessage, rememberShared, removeMessage, sharedWith, textForModel } from './chatMessages';
import { HEADMASTER_NAME, askHeadmaster } from './headmaster';
import { parseModelJson } from './modelJson';
import { notify } from './notify';
import { resolvePersona } from './personaResolver';
import { CORRECTION_TAG, correctionsIn, learnCorrection, learnWord, removeCards } from './studyActions';
import { subtreeIds } from './study/decks';
import { activeSubject, chooseSubject } from './subjectActions';
import { plainMath } from './text/plainMath';
import { overlap } from './text/overlap';
import { readsReplies, speakMessage, talksIn } from './voice/voices';
import { isExpression } from '../core/types/expression';
import { replyLanguage } from './i18n';
import { withoutRomaji } from './romaji';
import { inTheLanguage, slippedIntoEnglish } from './immersion';
import { LANGUAGE_NAMES } from '../core/types/subject';
import { excerpt, rankPassages, splitPassages } from './text/passages';

/** What backend calls set aside for a companion's reply. */
const REPLY_TOKENS = 1024;
const RESEARCH_TOKENS = 500;
/** How much of the context the references may take. */
const REFERENCE_SHARE = 0.25;
const MAX_PASSAGES = 4;
/** What a picture takes of the context, about, once the model has looked at it. */
const TOKENS_PER_PICTURE = 1100;
/** How far back in the chat, and how many unlearned cards, count as taught lately. */
const TAUGHT_IN_LAST_MESSAGES = 30;
const MAX_RECENTLY_TAUGHT = 40;
/**
 * Checked against the player's message, since a model can mix up turns: a
 * correction must quote it (most of `said` is in it), and a mistake counts
 * as got right only if its right form shares some wording with it.
 */
const QUOTES_IT = 0.6;
const USES_IT = 0.2;
/** How many of the player's mistakes being practised she is told of, the newest. */
const MAX_PRACTISING = 8;

/**
 * Sends what is in the draft of a conversation, with its quote. Runs in the
 * background: the chat can be left while the reply is written.
 */
export async function sendDraft(conversation: string, options: { lookUp: boolean }): Promise<void> {
  const store = useBoundStore.getState();
  const text = (store.drafts[conversation] ?? '').trim();
  const pending = store.pending[conversation] ?? [];
  if ((!text && pending.length === 0) || store.activity[conversation]?.busy) return;
  const quote = store.quotes[conversation] ?? undefined;
  const message: ChatMessage = {
    id: crypto.randomUUID(),
    conversationId: conversation,
    sender: 'player',
    text,
    translation: '',
    details: {
      ...(quote && { quote }),
      ...(store.spokenDrafts[conversation] && { spoken: true }),
      ...(pending.length > 0 && { attachments: pending.map((p) => p.attachment) }),
    },
    createdAt: new Date().toISOString(),
  };
  if (pending.length > 0) rememberShared(message.id, pending);
  putMessage(message);
  store.setPending(conversation, []);
  store.setDraft(conversation, '');
  store.setQuote(conversation, null);
  await reply(conversation, options);
}

/**
 * Her reply to a note while it is being written, so that the player can cut
 * in (interruptNote). One per conversation at most: a note waits until she
 * isn't busy.
 */
interface NoteTurn {
  note: ChatMessage;
  /** For cancel_chat_message. */
  requestId: string;
  /** The player cut in: whatever comes back is dropped. */
  withdrawn: boolean;
  /** Her reply is in the chat: too late to cut in. */
  answered: boolean;
}
const noteTurns = new Map<string, NoteTurn>();

/**
 * A note of what is happening, not said by the player (silence, coming back:
 * src/lib/autoTalk.ts), and her reply to it. Not shown in the chat.
 */
export async function sendNote(conversation: string, note: string): Promise<void> {
  const message: ChatMessage = { id: crypto.randomUUID(), conversationId: conversation, sender: 'player', text: note, translation: '', details: { hidden: true }, createdAt: new Date().toISOString() };
  const turn: NoteTurn = { note: message, requestId: crypto.randomUUID(), withdrawn: false, answered: false };
  noteTurns.set(conversation, turn);
  putMessage(message);
  try {
    await reply(conversation, { lookUp: false }, turn);
  } finally {
    if (noteTurns.get(conversation) === turn) noteTurns.delete(conversation);
  }
}

/**
 * The player starts typing or speaking while she writes her reply to a note
 * (she is going on by herself, or chasing an answer): she stops and listens,
 * as a person would. The reply is called off and the note taken back, since
 * it said they were silent. Nothing if she is answering what they said.
 */
export function interruptNote(conversation: string): void {
  const turn = noteTurns.get(conversation);
  if (!turn || turn.withdrawn || turn.answered) return;
  turn.withdrawn = true;
  noteTurns.delete(conversation);
  void invoke('cancel_chat_message', { requestId: turn.requestId });
  // Also keeps the turns alternating: two of the player's in a row break some models' chat templates.
  removeMessage(turn.note);
  useBoundStore.getState().setActivity(conversation, { busy: false, status: null, error: null });
}

/** Answers the last message. Also used to try again after an error. `turn`: it is a note, which the player can cut into. */
export async function reply(conversation: string, options: { lookUp: boolean }, turn?: NoteTurn): Promise<void> {
  const { setActivity } = useBoundStore.getState();
  setActivity(conversation, { busy: true, status: null, error: null });
  try {
    // Too long for the server's context: learned, and asked again, shorter.
    if (isHeadmasterChat(conversation)) await fittingContext(() => askHeadmaster(conversation, (status) => setActivity(conversation, { status })));
    else await fittingContext(() => askCompanion(conversation, options.lookUp, (status) => setActivity(conversation, { status }), turn));
    // The player cut in: interruptNote has cleaned up, and they are writing.
    if (turn?.withdrawn) return;
    setActivity(conversation, { busy: false, status: null });
    const answer = useBoundStore.getState().conversations[conversation]?.at(-1);
    if (!isOpen(conversation)) announceReply(conversation);
    else if (answer && (readsReplies() || talksIn(conversation))) speakMessage(answer);
    // Now and then she has a moment of her own.
    if (answer && isOpen(conversation) && !isHeadmasterChat(conversation) && !talksIn(conversation)) {
      const [subjectId, instanceId] = conversation.split(':');
      const { companions, subjects } = useBoundStore.getState();
      const characterId = companions[instanceId]?.characterId;
      if (characterId) void maybeMoment(characterId, subjects.find((s) => s.id === subjectId)?.language ?? '');
    }
    // What the player said while the reply was written.
    if (talksIn(conversation)) await sendDraft(conversation, options);
  } catch (err) {
    if (turn?.withdrawn) return; // Cancelled on purpose: not an error.
    setActivity(conversation, { busy: false, status: null, error: err instanceof Error ? err.message : String(err) });
  }
}

/** Whether the player is looking at this chat. */
function isOpen(conversation: string): boolean {
  const { activeTab, activeCompanionId } = useBoundStore.getState();
  if (isHeadmasterChat(conversation)) return activeTab === 'headmaster' && conversation === currentHeadmasterChat();
  return activeTab === 'chat' && activeCompanionId !== null && activeConversation(activeCompanionId) === conversation;
}

function announceReply(conversation: string): void {
  const { conversations, companions, proceduralCharacters, setActiveTab, setActiveCompanion } = useBoundStore.getState();
  const text = conversations[conversation]?.at(-1)?.text;
  const [subjectId, instanceId] = conversation.split(':');
  const headmaster = isHeadmasterChat(conversation);
  const name = headmaster ? HEADMASTER_NAME : resolvePersona(companions[instanceId]?.characterId ?? '', proceduralCharacters)?.displayName;
  if (!text || !name) return;
  notify({
    id: `reply:${conversation}`,
    kind: 'message',
    title: `${name} answered`,
    text,
    action: {
      label: 'Open',
      run: () => {
        if (!headmaster) {
          setActiveCompanion(instanceId);
          if (subjectId !== activeSubject()?.id) chooseSubject(subjectId);
        }
        if (headmaster) openHeadmasterChat(conversation);
        setActiveTab(headmaster ? 'headmaster' : 'chat');
      },
    },
  });
}

/** Passages from the subject's material that fit the message. */
function findInMaterial(subject: Subject, question: string, maxChars: number): { title: string; text: string }[] {
  const passages = useBoundStore
    .getState()
    .materials.filter((m) => m.subjectId === subject.id)
    .flatMap((material) => splitPassages(material.text).map((text) => ({ source: material.title, text })));
  const found: { title: string; text: string }[] = [];
  let left = maxChars;
  for (const { source, text } of rankPassages(passages, question, MAX_PASSAGES)) {
    if (text.length > left) break;
    left -= text.length;
    found.push({ title: source, text });
  }
  return found;
}

/** Has the model look something up first, and write down what it found. */
async function research(question: string, subject: Subject, tokens: number, onStatus: (status: string | null) => void) {
  const { settings } = useBoundStore.getState();
  const sources: Source[] = [];
  const mcp = await loadMcpTools(settings.network);
  const tools = webTools({ network: settings.network, question, language: subject.language, playerText: question, sources, mcp });
  if (tools.length === 0) return { sources, notes: '' };
  const notes = await runLoop({
    messages: [
      {
        role: 'system',
        content: `You look things up for a teacher of ${subject.name}. Today is ${new Date().toDateString()}. Search, read one or two good pages, then write the facts that answer the question in at most 120 words. No introduction. If nothing useful was found, write: nothing found.`,
      },
      { role: 'user', content: question },
    ],
    tools,
    contextTokens: tokens,
    answerTokens: RESEARCH_TOKENS,
    ask: askModel,
    onStatus,
  });
  return { sources, notes };
}

async function askCompanion(conversation: string, lookUp: boolean, onStatus: (status: string | null) => void, turn?: NoteTurn): Promise<void> {
  const store = useBoundStore.getState();
  const [subjectId, instanceId] = conversation.split(':');
  const instance = Object.values(store.companions).find((c) => c.instanceId === instanceId);
  const subject = store.subjects.find((s) => s.id === subjectId);
  const persona = instance && resolvePersona(instance.characterId, store.proceduralCharacters);
  if (!instance || !persona || !subject) throw new Error('This companion or subject is gone.');

  const messages = store.conversations[conversation] ?? [];
  const last = messages[messages.length - 1];
  const question = [last.details.quote?.text, last.text].filter(Boolean).join('\n');
  const tokens = await contextTokens();
  const now = new Date();

  const referenceChars = charsFor(tokens * REFERENCE_SHARE);
  const found = lookUp ? await research(question, subject, tokens, onStatus) : { sources: [], notes: '' };
  const notes = found.notes && !/^nothing found/i.test(found.notes) ? [{ title: 'Looked up just now', text: excerpt(found.notes, question, referenceChars) }] : [];
  const material = findInMaterial(subject, question, referenceChars - (notes[0]?.text.length ?? 0));
  const sources = [...found.sources, ...[...new Set(material.map((m) => m.title))].map((title) => ({ title, url: '' }))];

  const inDeck = subtreeIds(store.decks, subject.deckId);
  // Numbered in the prompt; `fixed` in her reply names them by number.
  const practising = correctionsIn(inDeck, MAX_PRACTISING);
  const deckCards = Object.values(store.cards).filter((card) => inDeck.has(card.deckId) && !card.tags.includes(CORRECTION_TAG));
  const taughtHere = taughtInChat(messages);
  const recentlyTaught = recentlyTaughtWords(taughtHere, deckCards);
  const basePrompt = buildSystemPrompt(persona, {
    relationshipStats: instance.relationshipStats,
    knownVocab: deckCards.filter((card) => card.state !== 'new').map((card) => card.front),
    recentlyTaught,
    subject,
    references: [...notes, ...material],
    enabledEffects: effectsFor(instance.characterId).globalEffects,
    learnerBlock: findingsForPrompt(currentFindings()),
    practising: practising.map(({ said, card }) => ({ said, better: card.back })),
  });
  // Her talents are things she does; and she is the same in every chat, so a new one starts with what she knows of the player.
  const { teaching } = effectsFor(instance.characterId);
  const earlier = earlierChatsWith(store.conversations, subject.id, instance.instanceId, conversation, 1200);
  const systemPrompt =
    basePrompt +
    genderNote(persona) +
    (replyLanguage({ chat: true }) ? `\n\n${replyLanguage({ chat: true })}` : '') +
    (teaching.length ? `\n\nYOUR TALENTS (do these as often as they say):\n${teaching.map((l) => `- ${l}`).join('\n')}` : '') +
    (earlier ? `\n\nEARLIER CHATS WITH THIS PLAYER (you remember them; do not repeat yourself):\n${earlier}` : '') +
    `\n\n${CONVERSATION_RULES}` +
    `\n\n${CONDUCT_RULES}` +
    grudgeBlock(store.settings.grudges[instance.instanceId] ?? null, now) +
    lifeBlock(persona, now, lastTalkedAt(store.conversations, instance.instanceId, last.createdAt), diaryOf(instance.characterId)) +
    `\n\n${BRACKET_RULES}`;

  const shared = sharedWith(last.id);
  const files = shared.flatMap((item) => (item.text ? [item.text] : []));
  const media = shared.flatMap((item) => item.media);
  const userMessage = [textForModel(last), ...files].join('\n\n');
  const room = tokens - REPLY_TOKENS - estimateTokens(systemPrompt) - estimateTokens(userMessage) - media.length * TOKENS_PER_PICTURE;
  const history = room > 0 ? newestThatFit(messages.slice(0, -1), textForModel, room) : [];
  if (turn?.withdrawn) return;
  const ask = (reminder: string) =>
    invoke<string>('send_chat_message', {
      systemPrompt: reminder ? `${systemPrompt}\n\n${reminder}` : systemPrompt,
      history: history.map((m) => ({ role: m.sender === 'player' ? 'user' : 'assistant', content: textForModel(m) })),
      userMessage,
      media: media.length > 0 ? media : null,
      requestId: turn?.requestId ?? null,
    });
  let reply = tidy(parseModelJson<CompanionReply>(await ask('')), subject.language);
  // Immersion: a reply in a language subject that slipped into English is asked for again, once, in the language.
  if (slippedIntoEnglish(reply.speech, subject.language) && !turn?.withdrawn) {
    onStatus(`Asking again in ${LANGUAGE_NAMES[subject.language] ?? subject.language}`);
    // If that fails too, her first reply stands.
    const again = await ask(inTheLanguage(subject.language)).then((raw) => tidy(parseModelJson<CompanionReply>(raw), subject.language), () => null);
    if (again && !slippedIntoEnglish(again.speech, subject.language)) reply = again;
  }
  // Cut in while it was written, but it came back before the cancel did.
  if (turn?.withdrawn) return;
  // From here on nothing waits, so the player can't cut in before she has said it.
  if (turn) turn.answered = true;
  // An insult never gets a smile, and it costs (src/lib/conduct.ts).
  const parsed = enforceConduct(reply);
  const grudge = nextGrudge(store.settings.grudges[instance.instanceId] ?? null, parsed.player_tone, now);
  if (grudge !== (store.settings.grudges[instance.instanceId] ?? null)) {
    const grudges = { ...useBoundStore.getState().settings.grudges };
    if (grudge) grudges[instance.instanceId] = grudge;
    else delete grudges[instance.instanceId];
    changeSettings({ grudges });
  }
  putMessage({
    id: crypto.randomUUID(),
    conversationId: conversation,
    sender: 'companion',
    text: parsed.speech,
    translation: parsed.translation,
    details: {
      // "New in your deck" only for what is: not taught earlier in this chat, not a card already.
      vocab: newWords(parsed.vocab_introduced, taughtHere, deckCards),
      delivery: parsed.delivery,
      // Older models or replies without it stay neutral.
      expression: isExpression(parsed.expression) ? parsed.expression : 'neutral',
      ...(sources.length > 0 && { sources }),
    },
    createdAt: new Date().toISOString(),
  });
  for (const word of parsed.vocab_introduced) learnWord(word, subject, persona);
  // What she put right, and what they now get right, belong to what the player said: shown under
  // it. New mistakes become cards to practise; those they got right leave the deck. Never for a note of silence.
  if (last.sender === 'player' && !last.details.hidden) {
    const corrections = (parsed.corrections ?? []).filter(({ said }) => overlap(said, last.text) >= QUOTES_IT);
    const mastered = (parsed.fixed ?? []).flatMap((n) => practising[n - 1] ?? []).filter(({ card }) => overlap(card.back, last.text) >= USES_IT);
    if (corrections.length > 0 || mastered.length > 0) {
      putMessage({
        ...last,
        details: { ...last.details, ...(corrections.length > 0 && { corrections }), ...(mastered.length > 0 && { mastered: mastered.map(({ card }) => card.back) }) },
      });
    }
    if (mastered.length > 0) removeCards(mastered.map(({ card }) => card.id));
    for (const correction of corrections) learnCorrection(correction, subject, persona);
  }
  // A note of silence says nothing about how the player learns, and isn't talking with her.
  if (!last.details.hidden) recordObservations(observe(messages, parsed, { subjectId: subject.id, characterId: instance.characterId }, new Date()));
  recordLesson(instance.instanceId, parsed, !last.details.hidden);
}

function tidy(reply: CompanionReply, language = ''): CompanionReply {
  return {
    ...reply,
    corrections: tidyCorrections(reply.corrections),
    fixed: [...new Set(Array.isArray(reply.fixed) ? reply.fixed.filter((n) => Number.isInteger(n) && n > 0) : [])],
    speech: (language === 'ja' ? withoutRomaji(plainMath(reply.speech)) : plainMath(reply.speech)).trim(),
    translation: plainMath(reply.translation).trim(),
    vocab_introduced: reply.vocab_introduced
      .filter((item) => item.word.trim())
      .map((item) => ({ ...item, meaning: plainMath(item.meaning), nuance: plainMath(item.nuance), mnemonic: plainMath(item.mnemonic) })),
  };
}

/** The words she taught in this chat lately (her "New in your deck"). Pure; exported for tests. */
export function taughtInChat(messages: ChatMessage[]): Set<string> {
  return new Set(messages.slice(-TAUGHT_IN_LAST_MESSAGES).flatMap((m) => (m.sender === 'companion' ? (m.details.vocab ?? []).map((v) => v.word) : [])));
}

/**
 * What she must not teach again: the words of this chat lately, then the
 * newest cards of the deck that aren't learned yet (knownVocab has the
 * learned ones). Without it she taught a word just added again and again,
 * since to her it wasn't known. Pure; exported for tests.
 */
export function recentlyTaughtWords(taughtHere: Set<string>, deckCards: StudyCard[]): string[] {
  const unlearned = deckCards
    .filter((card) => card.state === 'new')
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .map((card) => card.front);
  return [...new Set([...taughtHere, ...unlearned])].slice(0, MAX_RECENTLY_TAUGHT);
}

/** Of the words she lists, those really new: not taught in this chat lately, and no card yet. Pure; exported for tests. */
export function newWords(words: VocabIntroduced[], taughtHere: Set<string>, deckCards: StudyCard[]): VocabIntroduced[] {
  const inDeck = new Set(deckCards.map((card) => card.front));
  return words.filter((word) => !taughtHere.has(word.word) && !inDeck.has(word.word));
}

/** Only real corrections: both sides there and different, at most two. Pure; exported for tests. */
export function tidyCorrections(corrections: unknown): Correction[] {
  if (!Array.isArray(corrections)) return [];
  return corrections
    .filter((c): c is Correction => typeof c?.said === 'string' && typeof c?.better === 'string')
    .map((c) => ({ said: c.said.trim(), better: plainMath(c.better).trim(), why: typeof c.why === 'string' ? plainMath(c.why).trim() : '' }))
    .filter((c) => c.said && c.better && c.said !== c.better)
    .slice(0, 2);
}

/** What the reply's judgement showed about the player, for src/lib/learner/. */
function recordObservations(seen: Observation[]): void {
  useBoundStore.getState().addObservations(seen);
  for (const observation of seen) void insertObservation(observation);
}

/** Bond, abilities and commissions. */
function recordLesson(instanceId: string, { relationship_delta: delta, vocab_introduced }: CompanionReply, talked = true): void {
  const store = useBoundStore.getState();
  const instanceNow = store.companions[instanceId];
  const bonus = instanceNow ? effectsFor(instanceNow.characterId).bondXp : 0;
  store.updateAffection(instanceId, delta.affection > 0 ? Math.round(delta.affection * (1 + bonus)) : delta.affection);
  store.updateRelationshipStats(instanceId, {
    affection: delta.affection,
    trust: delta.trust,
    respect: delta.respect,
    comfort: delta.comfort,
    friendship: delta.friendship,
    studyCompatibility: delta.study_compatibility,
    sharedMemories: delta.shared_memories,
  });
  const instance = useBoundStore.getState().companions[instanceId];
  if (instance) void upsertCompanion(instance);
  // Time spent with her grows her talents.
  if (talked && instanceNow) giveResonance(instanceNow.characterId, RESONANCE.reply);
  if (talked) void advanceCommission('daily_talk', 1);
  if (vocab_introduced.length > 0) void advanceCommission('daily_learn_words', vocab_introduced.length);
}

/** The chat with a companion about the active subject. */
export function activeConversation(instanceId: string): string | null {
  const subject = activeSubject();
  if (!subject) return null;
  const first = conversationId(subject.id, instanceId);
  return useBoundStore.getState().settings.collection.chats.current[first] ?? first;
}
