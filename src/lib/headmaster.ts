import { replyLanguage } from './i18n';
import { useBoundStore } from '../store/useBoundStore';
import { currentFindings, findingsForPrompt } from './learner/known';
import type { ChatMessage, Proposal, Source } from '../core/types/chat';
import { LANGUAGE_NAMES } from '../core/types/subject';
import type { Subject } from '../core/types/subject';
import { putMessage, textForModel } from './chatMessages';
import { earlierTalk, isHeadmasterChat } from './headmasterChats';
import { charsFor, newestThatFit, estimateTokens } from './harness/budget';
import { runLoop, toolSchema } from './harness/loop';
import type { ModelMessage, Tool } from './harness/loop';
import { askModel, contextTokens } from './harness/model';
import { webTools } from './harness/webTools';
import type { Page } from './harness/webTools';
import { loadMcpTools } from './harness/mcpTools';
import type { McpServerTools } from './harness/mcpTools';
import { resolvePersona } from './personaResolver';
import { describeSlot } from './schedule';
import { findDuplicates, newCard, saveCards } from './studyActions';
import { today } from './today';
import { addDays } from './study/day';
import { subtreeIds } from './study/decks';
import { deckProgress, summarize, trickyCards } from './study/stats';
import { activeSubject, addMaterial, createSubject } from './subjectActions';
import { plainMath } from './text/plainMath';
import { excerpt, rankPassages, splitPassages } from './text/passages';
import { levelWords, slippedIntoEnglish } from './immersion';
import { ENGLISH_MARKER, splitTranslation } from './lecture/translation';

/**
 * The headmaster plans what to learn and answers questions about everything
 * learned so far. He works with tools; anything he wants to create is only
 * proposed, and done when the player accepts it.
 */
export const HEADMASTER_NAME = 'Headmaster Kuze';

const ANSWER_TOKENS = 700;
const MAX_HISTORY_SHARE = 0.3;
const NOTES_SHARE = 0.12;
const EARLIER_SHARE = 0.06;

function findSubject(name: unknown): Subject {
  const { subjects } = useBoundStore.getState();
  const wanted = String(name ?? '').trim().toLowerCase();
  const found = subjects.find((s) => s.name.toLowerCase() === wanted) ?? subjects.find((s) => wanted && s.name.toLowerCase().includes(wanted));
  if (!found) throw new Error(`There is no subject "${String(name)}". Subjects: ${subjects.map((s) => s.name).join(', ')}.`);
  return found;
}

function cardsOf(subject: Subject) {
  const { decks, cards } = useBoundStore.getState();
  const ids = subtreeIds(decks, subject.deckId);
  return Object.values(cards).filter((card) => ids.has(card.deckId));
}

/**
 * Immersion: while the learner studies a language, he speaks it to them, at
 * their level, with the English after a marker line (shown as the message's
 * translation). Empty when the active subject isn't a language. Pure.
 */
export function immersionRule(subject: Pick<Subject, 'language' | 'level'> | undefined): string {
  if (!subject?.language) return '';
  const language = LANGUAGE_NAMES[subject.language] ?? subject.language;
  return `THE LEARNER IS LEARNING ${language.toUpperCase()}: speak to them in ${language}, in its own script${subject.language === 'ja' ? ' (never romaji)' : ''}, ${levelWords(subject.level)}. Names of subjects, tools and what you propose stay as they are. After your ${language}, put a line containing exactly ${ENGLISH_MARKER} and below it the same in English.`;
}

/** What he has to be reminded of. Small models describe a step instead of taking it, or slip back into English. */
export function reviewAnswer(answer: string, used: string[], language = ''): string | null {
  if (slippedIntoEnglish(splitTranslation(answer).main, language)) {
    return `You answered in English. Say it again in ${LANGUAGE_NAMES[language] ?? language}, at the learner's level, with the English after a line containing exactly ${ENGLISH_MARKER}.`;
  }
  const listed = answer.match(/^\s*(\d+[.)]|[-*•])\s/gm)?.length ?? 0;
  if (listed >= 3 && /\btopics?\b/i.test(answer) && /\b(goal|level|plan)\b/i.test(answer) && !used.includes('propose_subject') && !used.includes('progress_report')) {
    return 'You wrote the plan as text, where the learner cannot accept it. If they have already told you what they want, call propose_subject with it now. If not, ask your next question without a list.';
  }
  if (/\b(search|records?|notes) (shows?|says?|indicates?)\b|\bI('ve| have)? (just )?(searched|looked (it up|through)|checked)\b/i.test(answer) && used.length === 0) {
    return 'You did not look anything up. Use a tool now, or answer from the notes you were given without claiming a search.';
  }
  return null;
}

function systemPrompt(notes: string, earlier: string): string {
  const { subjects, settings, profile } = useBoundStore.getState();
  const list = subjects.map((s) => {
    const { learned, total } = deckProgress(cardsOf(s));
    const times = s.schedule.map(describeSlot).join('; ');
    return `- ${s.name} (${s.level || 'level not set'}; ${learned} of ${total} cards learned${times && `; ${times}`})`;
  });
  const immersion = immersionRule(activeSubject());
  return `You are ${HEADMASTER_NAME}, the head of a small academy: warm, calm, dry humour, genuinely curious about people. ${immersion || 'You speak plain English unless told otherwise.'} You help ${profile?.username.replace(/_/g, ' ') ?? 'the learner'} decide what to learn and answer questions about what they learned. Companions do the daily teaching.

Now: ${new Date().toLocaleString('en', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false })}. Internet: ${settings.network.enabled ? 'allowed' : 'not allowed (the learner can allow it in Settings, Network)'}.
Subjects so far:
${list.join('\n')}

A NEW SUBJECT: first talk it over, one or two questions at a time: why they want it, what they know already, which parts matter and which don't, which material to stick to. Suggest things; don't interrogate. Once they have answered, or say to go ahead, call propose_subject: it shows the plan with a button to accept it. Never write the plan out yourself.
QUESTIONS ABOUT THE PAST: answer from the notes below and from search_learned or progress_report (which knows the hardest cards); never invent what was learned. Quote what you find.
FACTS: if you are not sure or it may have changed, look it up when the internet is allowed, else say so.
Answer briefly, in plain text without markdown. Don't introduce yourself.${replyLanguage() && `\n${replyLanguage().replace('The student reads', 'The learner reads')}`}${findingsForPrompt(currentFindings())}${earlier && `\n\nEARLIER CHATS with this learner, which are over. Go by them for what they want and how they like to learn; do not carry on their topics unless asked:\n${earlier}`}${notes && `\n\nNOTES that may have to do with the last message, from the learner's cards and chats:\n${notes}`}`;
}

/** The tools he has, for one answer. What he proposes and reads is collected. */
function headmasterTools(conversation: string, message: ChatMessage, proposals: Proposal[], sources: Source[], mcp: McpServerTools[]): Tool[] {
  const { settings, conversations } = useBoundStore.getState();
  const pages = new Map<string, Page>();
  const propose = (proposal: Proposal) => {
    proposals.push(proposal);
    return 'Shown to the learner, who can accept it with a button. Say in one or two sentences what you proposed and that it is up to them.';
  };
  const subjectParameter = { subject: { type: 'string', description: 'name of an existing subject' } };
  const strings = (value: unknown) => (Array.isArray(value) ? value.map(String).filter(Boolean) : []);

  const tools: Tool[] = [
    {
      name: 'search_learned',
      description: 'Search flashcards and all past chats with the companions.',
      parameters: { query: { type: 'string', description: 'words to look for; Japanese too' } },
      status: (args) => `Looking through your notes for "${args.query}"`,
      run: async (args, { maxChars }) => searchLearned(String(args.query), maxChars, conversation) || 'Nothing about that in the cards or chats.',
    },
    {
      name: 'progress_report',
      description: 'Numbers for a subject: cards known, retention, time spent, what is due, the hardest and the newest cards.',
      parameters: subjectParameter,
      status: (args) => `Checking your progress in ${args.subject}`,
      run: async (args) => progressReport(findSubject(args.subject)),
    },
    {
      name: 'propose_subject',
      description: 'Propose a new subject with its own deck, after talking it over.',
      parameters: {
        name: { type: 'string', description: 'short' },
        goal: { type: 'string', description: 'what they want to reach, and which material to stick to, in 1-3 sentences' },
        level: { type: 'string', description: 'what they know already' },
        topics: { type: 'array', items: { type: 'string' }, description: '4 to 10, in the order to learn them' },
        language: { type: 'string', description: 'code like ja or es if the subject is a foreign language, else empty' },
      },
      status: () => 'Writing up the plan',
      run: async (args) => {
        const name = String(args.name ?? '').trim();
        if (!name) return 'A name is needed.';
        if (useBoundStore.getState().subjects.some((s) => s.name.toLowerCase() === name.toLowerCase())) return `${name} exists already.`;
        const code = String(args.language ?? '').toLowerCase().slice(0, 2);
        return propose({
          id: crypto.randomUUID(),
          status: 'open',
          type: 'subject',
          name,
          description: String(args.goal ?? ''),
          level: String(args.level ?? ''),
          topics: strings(args.topics).slice(0, 12),
          language: LANGUAGE_NAMES[code] ? code : '',
        });
      },
    },
    {
      name: 'propose_cards',
      description: 'Propose up to 8 flashcards for a subject: one fact each, short answers.',
      parameters: {
        ...subjectParameter,
        cards: {
          type: 'array',
          items: { type: 'object', properties: { front: { type: 'string' }, back: { type: 'string' }, notes: { type: 'string' } }, required: ['front', 'back', 'notes'] },
        },
      },
      status: () => 'Writing flashcards',
      run: async (args) => {
        const subject = findSubject(args.subject);
        const cards = (Array.isArray(args.cards) ? (args.cards as Record<string, unknown>[]) : [])
          .map((card) => ({ front: String(card.front ?? '').trim(), reading: '', back: String(card.back ?? '').trim(), notes: String(card.notes ?? '').trim() }))
          .filter((card) => card.front && card.back && findDuplicates(card.front, subject.deckId).length === 0)
          .slice(0, 8);
        if (cards.length === 0) return 'None of these cards is new and complete.';
        return propose({ id: crypto.randomUUID(), status: 'open', type: 'cards', subjectId: subject.id, cards });
      },
    },
  ];

  const { materials } = useBoundStore.getState();
  if (materials.length > 0) {
    tools.push({
      name: 'search_material',
      description: "Search the learner's own material for a subject.",
      parameters: { ...subjectParameter, query: { type: 'string' } },
      status: (args) => `Looking in your material for "${args.query}"`,
      run: async (args, { maxChars }) => {
        const subject = findSubject(args.subject);
        const passages = materials
          .filter((m) => m.subjectId === subject.id)
          .flatMap((m) => splitPassages(m.text).map((text) => ({ source: m, text })));
        const found = rankPassages(passages, String(args.query), 4);
        for (const { source } of found) if (!sources.some((s) => s.title === source.title)) sources.push({ title: source.title, url: source.url });
        return found.map(({ source, text }) => `${source.title}: ${text}`).join('\n\n').slice(0, maxChars) || 'Nothing about that in the material.';
      },
    });
  }

  const playerText = (conversations[conversation] ?? []).filter((m) => m.sender === 'player').slice(-6).map((m) => m.text).join('\n');
  const web = webTools({ network: settings.network, question: message.text, language: '', playerText, sources, mcp, onPage: (page) => pages.set(page.url, page) });
  if (web.length > 0) {
    tools.push(...web, {
      name: 'propose_material',
      description: 'Propose to keep a page or video you read with read_link as material for a subject.',
      parameters: { ...subjectParameter, url: { type: 'string' } },
      status: () => 'Setting the material aside',
      run: async (args) => {
        const subject = findSubject(args.subject);
        const page = pages.get(String(args.url));
        if (!page) return 'Read it with read_link first.';
        return propose({ id: crypto.randomUUID(), status: 'open', type: 'material', subjectId: subject.id, ...page });
      },
    });
  }
  return tools;
}

function searchLearned(query: string, maxChars: number, now: string): string {
  const { cards, decks, conversations, companions, proceduralCharacters, subjects } = useBoundStore.getState();
  const nameOf = (conversation: string) => {
    if (isHeadmasterChat(conversation)) return 'the headmaster';
    const [subjectId, instanceId] = conversation.split(':');
    const persona = resolvePersona(companions[instanceId]?.characterId ?? '', proceduralCharacters);
    return `${persona?.displayName ?? 'a companion'}, ${subjects.find((s) => s.id === subjectId)?.name ?? 'an old subject'}`;
  };
  const foundCards = rankPassages(
    Object.values(cards).map((source) => ({ source, text: [source.front, source.reading, source.back, source.notes].join(' ') })),
    query,
    8,
  ).map(({ source: c }) => {
    const state = c.state === 'new' ? 'not studied yet' : `seen ${c.reps} times, forgotten ${c.lapses}, next ${c.due.slice(0, 10)}`;
    return `${c.front}${c.reading && ` (${c.reading})`} = ${c.back} [${decks[c.deckId]?.name ?? ''}; added ${c.createdAt.slice(0, 10)}; ${state}]`;
  });
  const foundChats = rankPassages(
    Object.entries(conversations)
      // What is said in this chat is in front of him already.
      .filter(([id]) => id !== now)
      .flatMap(([, messages]) => messages)
      .map((source) => ({ source, text: [source.text, source.translation, ...(source.details.vocab ?? []).map((v) => `${v.word} ${v.meaning}`)].join(' ') })),
    query,
    5,
  ).map(({ source: m, text }) => `${m.createdAt.slice(0, 10)} ${m.sender === 'player' ? 'learner to' : 'from'} ${nameOf(m.conversationId)}: ${excerpt(text, query, 260)}`);
  if (foundCards.length + foundChats.length === 0) return '';
  return `CARDS\n${foundCards.join('\n') || 'none'}\n\nCHATS\n${foundChats.join('\n') || 'none'}`.slice(0, maxChars);
}

function progressReport(subject: Subject): string {
  const { reviews, settings } = useBoundStore.getState();
  const mine = cardsOf(subject);
  const ids = new Set(mine.map((card) => card.id));
  const p = deckProgress(mine);
  const month = summarize(reviews.filter((r) => ids.has(r.cardId) && r.day >= addDays(today(), -29)));
  const now = new Date();
  const due = mine.filter((c) => c.state !== 'new' && !c.suspended && new Date(c.due) <= now).length;
  const names = (cards: typeof mine) => cards.map((c) => `${c.front} (${c.back || 'no meaning saved'})`).join(', ') || 'none';
  const newest = [...mine].sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 8);
  return [
    `${subject.name}: ${p.total} cards. Known well ${p.mature}, getting there ${p.young}, learning ${p.learning}, not studied ${p.fresh}. Due now: ${due}.`,
    `Last 30 days: ${month.cards} answers in ${Math.round(month.minutes)} minutes${month.retention === null ? '' : `, ${Math.round(month.retention * 100)}% remembered (goal ${Math.round(settings.study.desiredRetention * 100)}%)`}.`,
    `Hardest: ${names(trickyCards(mine, 6))}.`,
    `Newest: ${names(newest)}.`,
    subject.topics.length > 0 ? `Planned topics: ${subject.topics.join(', ')}.` : '',
  ].join('\n');
}

/** The real numbers, when the question is about how it is going. Guessing them is what a model does worst. */
function numbersFor(question: string): string {
  if (!/\b(forg[eo]t\w*|hard\w*|difficult|weak\w*|struggl\w*|mistakes?|leech\w*|progress|today|week|month|due|repeat|review\w*|how am i)\b/i.test(question)) return '';
  const { subjects } = useBoundStore.getState();
  const named = subjects.filter((s) => question.toLowerCase().includes(s.name.toLowerCase()));
  const current = activeSubject();
  return (named.length > 0 ? named : current ? [current] : []).slice(0, 2).map(progressReport).join('\n\n');
}

export async function askHeadmaster(conversation: string, onStatus: (status: string | null) => void): Promise<void> {
  const { conversations, settings } = useBoundStore.getState();
  const messages = conversations[conversation] ?? [];
  const last = messages[messages.length - 1];
  const proposals: Proposal[] = [];
  const sources: Source[] = [];
  const tools = headmasterTools(conversation, last, proposals, sources, await loadMcpTools(settings.network));
  const language = activeSubject()?.language ?? '';
  const tokens = await contextTokens();

  const notes = [numbersFor(last.text), searchLearned(last.text, charsFor(tokens * NOTES_SHARE), conversation)].filter(Boolean).join('\n\n');
  const earlier = earlierTalk(conversations, settings.headmaster.names, conversation, charsFor(tokens * EARLIER_SHARE));
  const system: ModelMessage = { role: 'system', content: systemPrompt(notes, earlier) };
  const fixed = estimateTokens(system.content ?? '') + estimateTokens(JSON.stringify(tools.map(toolSchema))) + ANSWER_TOKENS;
  // Leaves room for what the tools find.
  const history = newestThatFit(messages, textForModel, Math.max(200, Math.min(tokens * MAX_HISTORY_SHARE, tokens - fixed)));
  const text = await runLoop({
    messages: [system, ...history.map((m): ModelMessage => ({ role: m.sender === 'player' ? 'user' : 'assistant', content: textForModel(m) }))],
    tools,
    contextTokens: tokens,
    answerTokens: ANSWER_TOKENS,
    ask: askModel,
    onStatus,
    review: (answer, used) => reviewAnswer(answer, used, language),
  });
  // In a language, what he said and its English apart: the English is the message's translation.
  const { main, english } = language ? splitTranslation(text) : { main: text, english: '' };
  putMessage({
    id: crypto.randomUUID(),
    conversationId: conversation,
    sender: 'companion',
    text: plainMath(main),
    translation: plainMath(english),
    details: { ...(sources.length > 0 && { sources }), ...(proposals.length > 0 && { proposals }) },
    createdAt: new Date().toISOString(),
  });
}

/** Does what was proposed, or not. */
export function answerProposal(message: ChatMessage, proposal: Proposal, accepted: boolean): void {
  if (proposal.status !== 'open') return;
  if (accepted) {
    if (proposal.type === 'subject') {
      const { name, description, level, topics, language } = proposal;
      createSubject({ name, description, level, topics, language });
    } else {
      const subject = useBoundStore.getState().subjects.find((s) => s.id === proposal.subjectId);
      if (!subject) return;
      if (proposal.type === 'cards') saveCards(proposal.cards.map((card) => newCard(subject.deckId, { ...card, mnemonic: '', tags: [] })));
      else addMaterial(subject.id, proposal);
    }
  }
  const status = accepted ? 'accepted' : 'declined';
  putMessage({
    ...message,
    details: { ...message.details, proposals: message.details.proposals?.map((p) => (p.id === proposal.id ? { ...p, status } : p)) },
  });
}
