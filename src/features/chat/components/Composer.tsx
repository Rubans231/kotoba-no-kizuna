import { useRef, useState } from 'react';
import type { RefObject } from 'react';
import { Globe, Paperclip, SendHorizontal, X } from 'lucide-react';
import { useBoundStore } from '../../../store/useBoundStore';
import { IDLE } from '../../../store/slices/createChatSlice';
import { interruptNote, sendDraft } from '../../../lib/chat';
import type { PendingMedia } from '../../../lib/media';
import { MAX_ATTACHMENTS, prepareFile } from '../../../lib/media';
import { notify } from '../../../lib/notify';
import { useModalities } from '../../../lib/useModalities';
import { ListeningStatus, VoiceButtons } from './VoiceInput';

const NO_PENDING: PendingMedia[] = [];

interface ComposerProps {
  id: string;
  name: string;
  /** Files can be shared with a companion, not with the headmaster. */
  canAttach: boolean;
  canLookUp: boolean;
  lookUp: boolean;
  onLookUpChange: (lookUp: boolean) => void;
  /** The text box, so that the conversation can put the cursor in it. */
  input: RefObject<HTMLTextAreaElement | null>;
}

/**
 * The box to write a message, with its quote, files and buttons.
 *
 * Its own component so that typing re-renders only this: the draft changes
 * on every key, and the messages above don't depend on it.
 */
export function Composer({ id, name, canAttach, canLookUp, lookUp, onLookUpChange, input }: ComposerProps) {
  const draft = useBoundStore((s) => s.drafts[id] ?? '');
  const quote = useBoundStore((s) => s.quotes[id] ?? null);
  const pending = useBoundStore((s) => s.pending[id] ?? NO_PENDING);
  const busy = useBoundStore((s) => (s.activity[id] ?? IDLE).busy);
  const setDraft = useBoundStore((s) => s.setDraft);
  const setQuote = useBoundStore((s) => s.setQuote);
  const setPending = useBoundStore((s) => s.setPending);
  const modalities = useModalities();
  const files = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);

  const send = () => void sendDraft(id, { lookUp: canLookUp && lookUp });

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
            onClick={() => onLookUpChange(!lookUp)}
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
          onChange={(e) => {
            setDraft(id, e.target.value);
            // Typing cuts in: if she is going on by herself, she stops and listens.
            if (e.target.value.trim()) interruptNote(id);
          }}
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
  );
}
