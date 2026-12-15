import { useCallback, useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { Globe, MessageCircleQuestion, Quote as QuoteIcon, RotateCcw, SendHorizontal, X } from 'lucide-react';
import { useBoundStore } from '../../../store/useBoundStore';
import { IDLE } from '../../../store/slices/createChatSlice';
import type { ChatMessage } from '../../../core/types/chat';
import type { CompanionPersona } from '../../../core/types/companion';
import type { Subject } from '../../../core/types/subject';
import { reply, sendDraft } from '../../../lib/chat';
import { readSelection } from '../selection';
import type { TextSelection } from '../selection';
import { Floating } from './Floating';
import { MessageBubble } from './MessageBubble';
import type { HoverTarget, ReadingAids } from './MessageText';
import { PassageCard } from './PassageCard';
import type { Passage } from './PassageCard';
import { ListeningStatus, VoiceButtons } from './VoiceInput';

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
  const messages = useBoundStore((s) => s.conversations[id] ?? NO_MESSAGES);
  const draft = useBoundStore((s) => s.drafts[id] ?? '');
  const quote = useBoundStore((s) => s.quotes[id] ?? null);
  const { busy, status, error } = useBoundStore((s) => s.activity[id] ?? IDLE);
  const modelIsOff = useBoundStore(({ settings, engines: { llm } }) =>
    Boolean(settings.engines.manage && llm && !llm.problem && (llm.state === 'stopped' || llm.state === 'starting')),
  );
  const setDraft = useBoundStore((s) => s.setDraft);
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

  const later = (delay: number, action: () => void) => {
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(action, delay);
  };
  const closeSoon = useCallback(() => later(CLOSE_DELAY, () => setCard((now) => (now?.pinned ? now : null))), []);
  const open = (message: ChatMessage, { start, end, word, element }: HoverTarget, pinned: boolean) => {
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
  };

  /** Without the spaces and commas that a quick selection catches at its ends. */
  const trimSelection = (found: TextSelection | null): TextSelection | null => {
    const text = messages.find((m) => m.id === found?.messageId)?.text.slice(found?.start, found?.end);
    if (!found || !text) return null;
    const before = text.length - text.replace(/^[\s、，,。．.;:；：]+/u, '').length;
    const after = text.length - text.replace(/[\s、，,;:；：]+$/u, '').length;
    return before + after < text.length ? { ...found, start: found.start + before, end: found.end - after } : null;
  };

  const quoteText = (messageId: string, text: string) => {
    setQuote(id, { messageId, text });
    setCard(null);
    setSelection(null);
    window.getSelection()?.removeAllRanges();
    input.current?.focus();
  };
  const selected = selection && messages.find((m) => m.id === selection.messageId);
  const send = () => void sendDraft(id, { lookUp: canLookUp && lookUp });

  return (
    <>
      <div
        className="conversation"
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
        {messages.map((message) => (
          <MessageBubble
            key={message.id}
            message={message}
            aids={aids}
            onHover={(m, target) => open(m, target, false)}
            onLeave={closeSoon}
            onPick={(m, target) => open(m, target, true)}
            onReply={(m) => quoteText(m.id, m.text)}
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

      <form
        className="composer"
        onSubmit={(e) => {
          e.preventDefault();
          send();
        }}
      >
        <ListeningStatus conversationId={id} name={name} />
        {quote && (
          <div className="composer__quote">
            <span>{quote.text}</span>
            <button type="button" aria-label="Remove the quote" onClick={() => setQuote(id, null)}>
              <X size={15} />
            </button>
          </div>
        )}
        <div className="composer__row">
          {canLookUp && (
            <button
              type="button"
              className="composer__button"
              aria-pressed={lookUp}
              title={lookUp ? 'Looks it up before answering, which takes longer' : 'Look it up on the internet first'}
              aria-label="Look it up on the internet first"
              onClick={() => setLookUp((v) => !v)}
            >
              <Globe size={18} />
            </button>
          )}
          <textarea
            ref={input}
            className="field"
            rows={1}
            value={draft}
            placeholder={`Write to ${name}`}
            aria-label={`Write to ${name}`}
            onChange={(e) => setDraft(id, e.target.value)}
            onKeyDown={(e) => {
              // Enter also confirms a Japanese conversion, which must not send.
              if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault();
                send();
              }
            }}
          />
          <VoiceButtons conversationId={id} name={name} />
          <button className="composer__button composer__button--send" disabled={busy || !draft.trim()} aria-label="Send">
            <SendHorizontal size={18} />
          </button>
        </div>
      </form>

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
