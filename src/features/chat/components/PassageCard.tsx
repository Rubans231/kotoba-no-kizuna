import { useEffect, useState } from 'react';
import { Check, ListPlus, MessageCircleQuestion, Quote as QuoteIcon, TextQuote } from 'lucide-react';
import { useBoundStore } from '../../../store/useBoundStore';
import type { ChatMessage } from '../../../core/types/chat';
import type { CompanionPersona } from '../../../core/types/companion';
import type { Subject } from '../../../core/types/subject';
import { lookUpWord } from '../../../lib/dictionary';
import type { DictionaryEntry } from '../../../lib/dictionary';
import { explainPassage, sentenceOf } from '../../../lib/explain';
import { sentenceAt } from '../../../lib/text/japanese';
import type { Word } from '../../../lib/text/japanese';
import { addFromChat, findDuplicates } from '../../../lib/studyActions';

export interface Passage {
  start: number;
  end: number;
  word: Word | null;
}

const KIND_NAMES: Record<Word['kind'], string> = {
  noun: 'noun',
  verb: 'verb',
  adjective: 'adjective',
  adverb: 'adverb',
  particle: 'particle',
  other: '',
  symbol: '',
};

interface PassageCardProps {
  message: Pick<ChatMessage, 'id' | 'text'>;
  passage: Passage;
  subject: Subject | undefined;
  persona: CompanionPersona | null;
  /** Ask for the explanation at once, instead of offering it. */
  explainNow: boolean;
  /** Where one can't ask about it, there is no button for it. */
  onQuote?: (start: number, end: number) => void;
}

/** What a word or passage means, what was explained about it, and what to do with it. */
export function PassageCard({ message, passage, subject, persona, explainNow, onQuote }: PassageCardProps) {
  const { start, end, word } = passage;
  const language = subject?.language || 'ja';
  const annotations = useBoundStore((s) => s.annotations);
  const [entry, setEntry] = useState<DictionaryEntry | null | undefined>(undefined);
  const [explaining, setExplaining] = useState<'passage' | 'sentence' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [added, setAdded] = useState<string | null>(null);

  useEffect(() => {
    if (!word) return;
    let current = true;
    lookUpWord(word, language).then(
      (found) => current && setEntry(found),
      () => current && setEntry(null),
    );
    return () => {
      current = false;
    };
  }, [word, language]);

  const text = message.text.slice(start, end);
  const sentence = sentenceAt(message.text, start);
  const isSentence = start <= sentence.start && end >= sentence.end;
  const here = annotations.filter((a) => a.messageId === message.id && a.start < end && a.end > start).sort((a, b) => a.end - a.start - (b.end - b.start));
  const own = here.find((a) => a.start === start && a.end === end);
  const ofSentence = here.find((a) => a.start === sentence.start && a.end === sentence.end);

  const explain = async (what: 'passage' | 'sentence') => {
    setError(null);
    setExplaining(what);
    try {
      return what === 'passage'
        ? await explainPassage(message, start, end, subject)
        : await explainPassage(message, sentence.start, sentence.end, subject);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      return null;
    } finally {
      setExplaining(null);
    }
  };
  useEffect(() => {
    if (explainNow) void explain('passage');
    // Once, for the passage it was opened with.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const front = word ? word.base : text.trim();
  const inDeck = subject ? findDuplicates(front, subject.deckId).length > 0 : false;

  const addToDeck = async () => {
    if (!subject) return;
    // Without a dictionary entry the meaning has to come from the model.
    const explanation = own ?? (entry ? null : await explain('passage'));
    const back = entry ? entry.senses.slice(0, 2).join('; ') : explanation?.meaning;
    if (!back) return;
    const from = isSentence ? '' : `From: ${sentenceOf(message, start)}`;
    const { deckId, isNew } = addFromChat(
      {
        front,
        reading: entry && entry.reading !== front ? entry.reading : '',
        back,
        notes: [explanation?.context, from].filter(Boolean).join('\n'),
        mnemonic: '',
        tags: [],
      },
      subject,
      persona,
    );
    const name = useBoundStore.getState().decks[deckId]?.name ?? subject.name;
    setAdded(isNew ? `Added to ${name}` : `Already in ${name}`);
  };

  return (
    <>
      <div className="passage-card__head">
        <strong lang={word ? language : undefined}>{word ? word.base : text.length > 60 ? `${text.slice(0, 60)}...` : text}</strong>
        {word && entry && entry.reading !== word.base && <span lang="ja">{entry.reading}</span>}
        {word && <small>{entry?.wordClass || KIND_NAMES[word.kind]}</small>}
      </div>
      {word && word.surface !== word.base && (
        <p className="muted" lang="ja">
          here: {word.surface}
        </p>
      )}
      {entry && (
        <ol className="passage-card__senses">
          {entry.senses.map((sense) => (
            <li key={sense}>{sense}</li>
          ))}
        </ol>
      )}
      {word && entry === null && !own && <p className="muted">{language === 'ja' ? 'Not in the dictionary. The model can explain it.' : 'The model can explain it here.'}</p>}

      {here.map((annotation) => (
        <div key={annotation.id} className="passage-card__explanation">
          {annotation !== own && (
            <p className="muted" lang="ja">
              {message.text.slice(annotation.start, annotation.end)}
            </p>
          )}
          <p>{annotation.meaning}</p>
          <p className="passage-card__context">{annotation.context}</p>
        </div>
      ))}
      {explaining && <p className="muted">Thinking about {explaining === 'sentence' ? 'the sentence' : 'it'}...</p>}
      {error && <p className="error-text">{error}</p>}

      <div className="row passage-card__actions">
        {subject &&
          (added || inDeck ? (
            <span className="muted row">
              <Check size={14} /> {added ?? 'In your deck'}
            </span>
          ) : (
            <button className="btn btn--small" disabled={explaining !== null} onClick={() => void addToDeck()}>
              <ListPlus size={14} /> Add to deck
            </button>
          ))}
        {!own && (
          <button className="btn btn--small" disabled={explaining !== null} onClick={() => void explain('passage')}>
            <MessageCircleQuestion size={14} /> Explain here
          </button>
        )}
        {!isSentence && !ofSentence && (
          <button className="btn btn--small" disabled={explaining !== null} onClick={() => void explain('sentence')}>
            <TextQuote size={14} /> Explain the sentence
          </button>
        )}
        {onQuote && (
          <button className="btn btn--small" onClick={() => onQuote(start, end)}>
            <QuoteIcon size={14} /> Ask about it
          </button>
        )}
      </div>
    </>
  );
}
