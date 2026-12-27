import { useCallback, useEffect, useId, useRef, useState } from 'react';
import type { MouseEvent } from 'react';
import { MessageCircleQuestion } from 'lucide-react';
import { useBoundStore } from '../../store/useBoundStore';
import { hashText } from '../../lib/world/random';
import { Floating } from '../chat/components/Floating';
import { MessageText } from '../chat/components/MessageText';
import type { HoverTarget } from '../chat/components/MessageText';
import { PassageCard } from '../chat/components/PassageCard';
import type { Passage } from '../chat/components/PassageCard';
import { readSelection } from '../chat/selection';
import { useReadingAids } from '../chat/useReadingAids';
import '../chat/components/chat.css';
import './words.css';

const OPEN_DELAY = 180;
const CLOSE_DELAY = 250;

interface Open {
  passage: Passage;
  anchor: DOMRect;
  /** Clicked, or selected: it stays until something else is. */
  pinned: boolean;
  explainNow: boolean;
}

interface LearnTextProps {
  text: string;
  /** The language being learned; without one it is just the text. */
  language: string | undefined;
  /** Told while something is being looked at, so that what plays can wait. */
  onLook?: (looking: boolean) => void;
}

/**
 * Something said in the language being learned, with the tools of the chat:
 * its words apart and coloured by kind, furigana, what a word means when it is
 * pointed at or clicked, an explanation of anything selected, and a card of
 * it. They are switched on and off with the chat's own (useReadingAids).
 */
export function LearnText({ text, language, onLook }: LearnTextProps) {
  const subject = useBoundStore((s) => {
    const active = s.subjects.find((x) => x.id === s.activeSubjectId);
    return active?.language === language ? active : s.subjects.find((x) => x.language === language);
  });
  const annotations = useBoundStore((s) => s.annotations);
  const aids = useReadingAids(language ? { language } : undefined);
  const [open, setOpen] = useState<Open | null>(null);
  const [selection, setSelection] = useState<{ start: number; end: number; rect: DOMRect } | null>(null);
  const timer = useRef<number | undefined>(undefined);
  const here = useId();
  // What was explained is found again wherever the same line is shown.
  const message = { id: `said:${hashText(text)}`, text };

  const close = useCallback(() => {
    window.clearTimeout(timer.current);
    setOpen(null);
    setSelection(null);
  }, []);
  useEffect(() => close, [text, close]);

  const looking = open !== null || selection !== null;
  const look = useRef(onLook);
  look.current = onLook;
  useEffect(() => {
    look.current?.(looking);
    return () => look.current?.(false);
  }, [looking]);
  useEffect(() => {
    if (!looking) return;
    const onPress = (event: PointerEvent) => {
      if (!(event.target as Element).closest?.('.passage-card, .selection-menu')) close();
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      // Only this: not the story or the dialog it is in.
      event.stopPropagation();
      close();
    };
    document.addEventListener('pointerdown', onPress, true);
    window.addEventListener('keydown', onKey, true);
    return () => {
      document.removeEventListener('pointerdown', onPress, true);
      window.removeEventListener('keydown', onKey, true);
    };
  }, [looking, close]);

  if (!language) return <>{text}</>;

  const later = (delay: number, action: () => void) => {
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(action, delay);
  };
  const show = ({ start, end, word, element }: HoverTarget, pinned: boolean) => {
    const anchor = element.getBoundingClientRect();
    setOpen((now) => (now?.pinned && !pinned ? now : { passage: { start, end, word }, anchor, pinned, explainNow: false }));
  };
  const closeSoon = () => later(CLOSE_DELAY, () => setOpen((now) => (now?.pinned ? now : null)));
  /** A word clicked, or text selected, isn't a click on what it is in (a story goes on at one). */
  const mine = (event: MouseEvent) => {
    if ((event.target as Element).closest('.word, .explained') || window.getSelection()?.isCollapsed === false) event.stopPropagation();
  };
  return (
    <span
      className="learn-text"
      lang={language}
      data-message={here}
      onClick={mine}
      onMouseUp={() =>
        // After the browser has updated the selection.
        window.setTimeout(() => {
          const found = readSelection();
          setSelection(found?.messageId === here ? { start: found.start, end: found.end, rect: found.rect } : null);
        })
      }
    >
      <MessageText
        text={text}
        aids={aids}
        annotations={annotations.filter((a) => a.messageId === message.id)}
        onHover={(target) => later(OPEN_DELAY, () => show(target, false))}
        onLeave={closeSoon}
        onPick={(target) => {
          window.clearTimeout(timer.current);
          show(target, true);
        }}
      />
      {open && (
        <Floating anchor={open.anchor} className="passage-card passage-card--over" label="Meaning" onMouseEnter={() => window.clearTimeout(timer.current)} onMouseLeave={closeSoon}>
          <div onClick={(e) => e.stopPropagation()}>
            <PassageCard key={`${open.passage.start}:${open.passage.end}`} message={message} passage={open.passage} subject={subject} persona={null} explainNow={open.explainNow} />
          </div>
        </Floating>
      )}
      {selection && !open && (
        <Floating anchor={selection.rect} className="selection-menu selection-menu--over" label="Selected text">
          <button
            onClick={(e) => {
              e.stopPropagation();
              setOpen({ passage: { start: selection.start, end: selection.end, word: null }, anchor: selection.rect, pinned: true, explainNow: true });
              setSelection(null);
              window.getSelection()?.removeAllRanges();
            }}
          >
            <MessageCircleQuestion size={15} /> Explain
          </button>
        </Floating>
      )}
    </span>
  );
}
