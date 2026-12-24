import { useCallback, useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { Globe, MessageCircleQuestion, Paperclip, Quote as QuoteIcon, RotateCcw, SendHorizontal, X } from 'lucide-react';
import { useBoundStore } from '../../../store/useBoundStore';
import { IDLE } from '../../../store/slices/createChatSlice';
import type { ChatMessage } from '../../../core/types/chat';
import type { CompanionPersona } from '../../../core/types/companion';
import type { Subject } from '../../../core/types/subject';
import { reply, sendDraft } from '../../../lib/chat';
import type { PendingMedia } from '../../../lib/media';
import { MAX_ATTACHMENTS, prepareFile } from '../../../lib/media';
import { notify } from '../../../lib/notify';
import { useModalities } from '../../../lib/useModalities';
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
const NO_PENDING: PendingMedia[] = [];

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
  const pending = useBoundStore((s) => s.pending[id] ?? NO_PENDING);
  const setPending = useBoundStore((s) => s.setPending);
  const modalities = useModalities();
  const files = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);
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
  const canAttach = Boolean(persona);
  /** Why a kind of file can't go to this model, if it is known. */
  const refusal = (kind: string): string | null => {
    if (!modalities) return null;
    if ((kind === 'image' || kind === 'video') && !modalities.vision) return "This language model can't see pictures. Put its projector (an mmproj file) next to it: see Settings > Models.";
    if (kind === 'audio' && !modalities.audio) return "This language model can't hear sound files.";
    return null;
  };
  const attach = async (list: File[]) => {
    const room = MAX_ATTACHMENTS - (useBoundStore.getState().pending[id]?.length ?? 0);
    const added: PendingMedia[] = [];
    for (const file of list.slice(0, Math.max(0, room))) {
      try {
        const item = await prepareFile(file);
        const why = refusal(item.attachment.kind);
        if (why) throw new Error(why);
        added.push(item);
      } catch (err) {
        notify({ id: `attach:${file.name}`, kind: 'error', title: "Couldn't add it", text: err instanceof Error ? err.message : String(err) });
      }
    }
    if (list.length > room) notify({ id: 'attach:limit', kind: 'error', title: 'Too many', text: `At most ${MAX_ATTACHMENTS} things go with one message.` });
    if (added.length > 0) setPending(id, [...(useBoundStore.getState().pending[id] ?? []), ...added]);
  };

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
        className={`composer ${dragging ? 'composer--drop' : ''}`}
        onSubmit={(e) => {
          e.preventDefault();
          send();
        }}
        onDragOver={(e) => {
          if (!canAttach || !e.dataTransfer.types.includes('Files')) return;
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={(e) => e.currentTarget.contains(e.relatedTarget as Node | null) || setDragging(false)}
        onDrop={(e) => {
          setDragging(false);
          if (!canAttach || e.dataTransfer.files.length === 0) return;
          e.preventDefault();
          void attach([...e.dataTransfer.files]);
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
        {pending.length > 0 && (
          <ul className="composer__files" aria-label="Shared with this message">
            {pending.map((item) => (
              <li key={item.id} className="composer__file">
                {item.attachment.thumb ? <img src={item.attachment.thumb} alt="" /> : <Paperclip size={16} aria-hidden />}
                <span>{item.attachment.name}</span>
                <button type="button" aria-label={`Remove ${item.attachment.name}`} onClick={() => setPending(id, pending.filter((p) => p.id !== item.id))}>
                  <X size={13} />
                </button>
              </li>
            ))}
          </ul>
        )}
        <div className="composer__row">
          {canAttach && (
            <>
              <input
                ref={files}
                type="file"
                multiple
                hidden
                accept="image/*,audio/wav,audio/mpeg,video/*,text/*,.md,.json,.csv,.srt,.vtt,.log"
                onChange={(e) => {
                  void attach([...(e.target.files ?? [])]);
                  e.target.value = '';
                }}
              />
              <button
                type="button"
                className="composer__button"
                title={modalities && !modalities.vision ? "Share a file (this model can't see pictures: see Settings > Models)" : 'Share a picture, sound, video or text file'}
                aria-label="Share a file"
                onClick={() => files.current?.click()}
              >
                <Paperclip size={18} />
              </button>
            </>
          )}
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
            data-composer
            className="field"
            rows={1}
            value={draft}
            placeholder={`Write to ${name}`}
            aria-label={`Write to ${name}`}
            onChange={(e) => setDraft(id, e.target.value)}
            onPaste={(e) => {
              const pasted = [...e.clipboardData.files];
              if (!canAttach || pasted.length === 0) return;
              e.preventDefault();
              void attach(pasted);
            }}
            onKeyDown={(e) => {
              // Enter also confirms a Japanese conversion, which must not send.
              if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault();
                send();
              }
            }}
          />
          <VoiceButtons conversationId={id} name={name} />
          <button className="composer__button composer__button--send" disabled={busy || (!draft.trim() && pending.length === 0)} aria-label="Send">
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
