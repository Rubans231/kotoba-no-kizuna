import { useCallback, useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { MessageCircleQuestion, Quote as QuoteIcon, RotateCcw } from 'lucide-react';
import { useBoundStore } from '../../../store/useBoundStore';
import { IDLE } from '../../../store/slices/createChatSlice';
import type { ChatMessage } from '../../../core/types/chat';
import type { CompanionPersona } from '../../../core/types/companion';
import type { Subject } from '../../../core/types/subject';
import { reply } from '../../../lib/chat';
import { readSelection } from '../selection';
import type { TextSelection } from '../selection';
import { Composer } from './Composer';
import { Floating } from './Floating';
import { MessageBubble } from './MessageBubble';
import type { HoverTarget, ReadingAids } from './MessageText';
import { PassageCard } from './PassageCard';
import type { Passage } from './PassageCard';

interface ConversationProps {
  id: string;
  name: string;
  subject: Subject | undefined;
  persona: CompanionPersona | null;
  aids: ReadingAids;
  /** The player decides per message whether to look something up. The headmaster decides himself. */
  canLookUp: boolean;
  /** Shown while there are no messages. */
  empty: ReactNode;
}

interface OpenCard {
  message: ChatMessage;
  passage: Passage;
  anchor: DOMRect;
  /** Stays until something else is clicked. */
  pinned: boolean;
  explainNow: boolean;
}

const OPEN_DELAY = 180;
const CLOSE_DELAY = 250;
const NO_MESSAGES: ChatMessage[] = [];

/** Messages and the box to write one: for every companion and the headmaster. */
export function Conversation({ id, name, subject, persona, aids, canLookUp, empty }: ConversationProps) {
  // The draft, quote and files are the Composer's: typing must not re-render the messages.
  const messages = useBoundStore((s) => s.conversations[id] ?? NO_MESSAGES);
  const { busy, status, error } = useBoundStore((s) => s.activity[id] ?? IDLE);
  const modelIsOff = useBoundStore(({ settings, engines: { llm } }) =>
    Boolean(settings.engines.manage && llm && !llm.problem && (llm.state === 'stopped' || llm.state === 'starting')),
  );
  const setQuote = useBoundStore((s) => s.setQuote);
  const [card, setCard] = useState<OpenCard | null>(null);
  const [selection, setSelection] = useState<TextSelection | null>(null);
  const [lookUp, setLookUp] = useState(false);
  const input = useRef<HTMLTextAreaElement>(null);
  const bottom = useRef<HTMLDivElement>(null);
  const timer = useRef<number | undefined>(undefined);

  // To the newest message, but not when coming back to a chat that hasn't changed.
  useEffect(() => {
    bottom.current?.scrollIntoView({ block: 'end' });
  }, [id, messages.length, busy]);

  useEffect(() => {
    setCard(null);
    setSelection(null);
    return () => window.clearTimeout(timer.current);
  }, [id]);

  // A click elsewhere, Escape or scrolling closes what is open.
  useEffect(() => {
    const onPointerDown = (event: PointerEvent) => {
      if ((event.target as Element).closest?.('.passage-card, .selection-menu')) return;
      setCard(null);
      setSelection(null);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      setCard(null);
      setSelection(null);
    };
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, []);

  // What goes to the messages stays the same from render to render, so that
  // MessageBubble (memo) re-renders only when its own message changes.
  const later = useCallback((delay: number, action: () => void) => {
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(action, delay);
  }, []);
  const closeSoon = useCallback(() => later(CLOSE_DELAY, () => setCard((now) => (now?.pinned ? now : null))), [later]);
  const open = useCallback(
    (message: ChatMessage, { start, end, word, element }: HoverTarget, pinned: boolean) => {
      const show = () => {
        if (window.getSelection()?.isCollapsed === false) return;
        setCard((now) =>
          now?.pinned && !pinned ? now : { message, passage: { start, end, word }, anchor: element.getBoundingClientRect(), pinned, explainNow: false },
        );
      };
      if (pinned) {
        window.clearTimeout(timer.current);
        show();
      } else later(OPEN_DELAY, show);
    },
    [later],
  );
  const onHover = useCallback((message: ChatMessage, target: HoverTarget) => open(message, target, false), [open]);
  const onPick = useCallback((message: ChatMessage, target: HoverTarget) => open(message, target, true), [open]);

  /** Without the spaces and commas that a quick selection catches at its ends. */
  const trimSelection = (found: TextSelection | null): TextSelection | null => {
    const text = messages.find((m) => m.id === found?.messageId)?.text.slice(found?.start, found?.end);
    if (!found || !text) return null;
    const before = text.length - text.replace(/^[\s、，,。．.;:；：]+/u, '').length;
    const after = text.length - text.replace(/[\s、，,;:；：]+$/u, '').length;
    return before + after < text.length ? { ...found, start: found.start + before, end: found.end - after } : null;
  };

  const quoteText = useCallback(
    (messageId: string, text: string) => {
      setQuote(id, { messageId, text });
      setCard(null);
      setSelection(null);
      window.getSelection()?.removeAllRanges();
      input.current?.focus();
    },
    [id, setQuote],
  );
  const onReply = useCallback((message: ChatMessage) => quoteText(message.id, message.text), [quoteText]);
  const selected = selection && messages.find((m) => m.id === selection.messageId);

  return (
    <>
      <div
        className="conversation"
        data-scroll
        onScroll={() => {
          setCard(null);
          setSelection(null);
        }}
        onMouseUp={() => {
          // After the browser has updated the selection.
          window.setTimeout(() => {
            const next = trimSelection(readSelection());
            setSelection(next);
            if (next) setCard(null);
          });
        }}
      >
        {messages.length === 0 && <div className="conversation__empty">{empty}</div>}
        {messages.filter((message) => !message.details.hidden).map((message) => (
          <MessageBubble
            key={message.id}
            message={message}
            aids={aids}
            onHover={onHover}
            onLeave={closeSoon}
            onPick={onPick}
            onReply={onReply}
          />
        ))}
        {busy && (
          <p className="conversation__status" aria-live="polite">
            {status ?? (modelIsOff ? 'Starting the language model' : `${name} is writing`)}...
          </p>
        )}
        <div ref={bottom} />
      </div>

      {error && (
        <div className="conversation__error row">
          <span className="error-text">{error}</span>
          <button className="btn btn--small" onClick={() => void reply(id, { lookUp: canLookUp && lookUp })}>
            <RotateCcw size={13} /> Try again
          </button>
        </div>
      )}

      <Composer
        id={id}
        name={name}
        canAttach={Boolean(persona)}
        canLookUp={canLookUp}
        lookUp={lookUp}
        onLookUpChange={setLookUp}
        input={input}
      />

      {card && (
        <Floating
          key={`${card.message.id}:${card.passage.start}:${card.passage.end}`}
          anchor={card.anchor}
          className="passage-card"
          label="Meaning"
          onMouseEnter={() => window.clearTimeout(timer.current)}
          onMouseLeave={closeSoon}
        >
          <PassageCard
            message={card.message}
            passage={card.passage}
            subject={subject}
            persona={persona}
            explainNow={card.explainNow}
            onQuote={(start, end) => quoteText(card.message.id, card.message.text.slice(start, end))}
          />
        </Floating>
      )}
      {selection && selected && (
        <Floating anchor={selection.rect} className="selection-menu" label="Selected text">
          <button
            onClick={() => {
              setCard({
                message: selected,
                passage: { start: selection.start, end: selection.end, word: null },
                anchor: selection.rect,
                pinned: true,
                explainNow: true,
              });
              setSelection(null);
              window.getSelection()?.removeAllRanges();
            }}
          >
            <MessageCircleQuestion size={15} /> Explain
          </button>
          <button onClick={() => quoteText(selected.id, selected.text.slice(selection.start, selection.end))}>
            <QuoteIcon size={15} /> Quote
          </button>
          {subject && (
            <button
              onClick={() => {
                setCard({
                  message: selected,
                  passage: { start: selection.start, end: selection.end, word: null },
                  anchor: selection.rect,
                  pinned: true,
                  explainNow: false,
                });
                setSelection(null);
                window.getSelection()?.removeAllRanges();
              }}
            >
              More
            </button>
          )}
        </Floating>
      )}
    </>
  );
}
