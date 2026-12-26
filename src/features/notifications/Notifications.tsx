import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { CSSProperties, PointerEvent } from 'react';
import { CircleCheck, Gift, MessageCircle, Sparkles, TriangleAlert, X } from 'lucide-react';
import { useBoundStore } from '../../store/useBoundStore';
import type { Notification } from '../../store/slices/createNotificationSlice';
import { changeUi } from '../../lib/uiSettings';
import { clampStack, stackOrder } from '../../lib/notificationStack';
import type { Pos } from '../../lib/notificationStack';
import { useWork } from '../generation/useWork';
import '../../panels.css';
import './notifications.css';

const ICONS = { reward: Gift, done: CircleCheck, message: MessageCircle, error: TriangleAlert, work: Sparkles };
const SHOWN_MS = 6_000;
/** Longer if there is something to decide or to read. */
const SHOWN_LONG_MS = 12_000;
/** How far the pointer moves before a press is a drag and not a click. */
const DRAG_PX = 4;
/** How many show behind the top one while they are stacked. */
const BEHIND = 3;
/** The top card's size before it is measured (notifications.css). */
const CARD = { width: 340, height: 60 };
/** Room under the top card for the ones peeking out behind it and the count. */
const PEEK = 40;

function Toast({ notification, depth, held, open, more, onDismiss }: { notification: Notification; depth: number; held: boolean; open: boolean; more: number; onDismiss: (id: string) => void }) {
  const { id, kind, title, text, action, progress, lasting } = notification;
  const Icon = ICONS[kind];

  useEffect(() => {
    // Work going on stays in sight until it's done; and nothing goes while the player looks at them.
    if (held || lasting || progress !== undefined) return;
    const timer = window.setTimeout(() => onDismiss(id), action || kind === 'error' ? SHOWN_LONG_MS : SHOWN_MS);
    return () => window.clearTimeout(timer);
  }, [held, notification, id, kind, action, onDismiss, progress, lasting]);

  const behind = !open && depth > 0;
  if (!open && depth > BEHIND) return null;
  const percent = progress === undefined ? 0 : Math.round(Math.min(1, Math.max(0, progress)) * 100);
  return (
    <div
      className={`toast toast--${kind} ${behind ? 'toast--behind' : ''}`}
      data-id={id}
      style={{ '--depth': depth } as CSSProperties}
      aria-hidden={behind || undefined}
    >
      <Icon size={18} aria-hidden />
      <div className="toast__text">
        <strong>{title}</strong>
        {text && <p title={text}>{text}</p>}
        {progress !== undefined && (
          <span className="toast__bar">
            <i className="toast__progress" role="progressbar" aria-label={title} aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent}>
              <b style={{ width: `${percent}%` }} />
            </i>
            <small>{percent}%</small>
          </span>
        )}
      </div>
      {action && (
        <button
          className="btn btn--small btn--primary"
          tabIndex={behind ? -1 : undefined}
          onClick={() => {
            if (!action.keep) onDismiss(id);
            action.run();
          }}
        >
          {action.label}
        </button>
      )}
      <button className="toast__close" aria-label="Dismiss" tabIndex={behind ? -1 : undefined} onClick={() => onDismiss(id)}>
        <X size={15} />
      </button>
      {!open && depth === 0 && more > 0 && <span className="toast__more">+{more}</span>}
    </div>
  );
}

/** The window's size, kept up to date. */
function useViewport() {
  const [view, setView] = useState({ width: window.innerWidth, height: window.innerHeight });
  useEffect(() => {
    const follow = () => setView({ width: window.innerWidth, height: window.innerHeight });
    window.addEventListener('resize', follow);
    return () => window.removeEventListener('resize', follow);
  }, []);
  return view;
}

/**
 * Every notification, as one stack of cards: what just happened (notify())
 * and the work going on in the background (useWork). The newest, or the one
 * clicked, on top, the others peeking out behind. Pointing at the stack
 * spreads them out; dragging moves it, and it stays where it is left, inside
 * the window (double-click puts it back top right).
 */
export function Notifications() {
  const notifications = useBoundStore((s) => s.notifications);
  const dismissNotification = useBoundStore((s) => s.dismissNotification);
  const saved = useBoundStore((s) => s.settings.ui.toastPos);
  const work = useWork();
  const view = useViewport();
  const [hovered, setHovered] = useState(false);
  const [front, setFront] = useState<string | null>(null);
  // Work cards the player dismissed: away until that work is over.
  const [hidden, setHidden] = useState<string[]>([]);
  const [moving, setMoving] = useState<Pos | null>(null);
  const latest = useRef<Pos | null>(null);
  latest.current = moving;
  const press = useRef<{ x: number; y: number; dx: number; dy: number; dragging: boolean; id: string | null } | null>(null);
  const box = useRef<HTMLDivElement>(null);

  const workIds = work.map((n) => n.id).join('\n');
  useEffect(() => {
    const now = workIds.split('\n');
    setHidden((h) => (h.every((id) => now.includes(id)) ? h : h.filter((id) => now.includes(id))));
  }, [workIds]);

  const ordered = stackOrder(
    notifications,
    work.filter((n) => !hidden.includes(n.id)),
    front,
  );
  const [size, setSize] = useState(CARD);
  const place = moving ?? saved;
  const pos = place && clampStack(place, size, view);
  // Not spread out while it moves.
  const spread = hovered && !moving;
  const open = spread || ordered.length === 1;
  // Measured once it is drawn, and drawn again if it doesn't fit where it is. Not while the
  // pointer spreads it out: the stack would move away under it.
  const first = ordered[0];
  useLayoutEffect(() => {
    const top = box.current?.firstElementChild as HTMLElement | null | undefined;
    if (!top || spread) return;
    const now = { width: box.current!.offsetWidth, height: top.offsetHeight + PEEK };
    setSize((was) => (was.width === now.width && was.height === now.height ? was : now));
  }, [spread, open, first, view.width, view.height]);

  // The same function from one render to the next: the cards' timers don't start over.
  const workRef = useRef(work);
  workRef.current = work;
  const dismiss = useCallback(
    (id: string) => {
      if (workRef.current.some((n) => n.id === id)) setHidden((h) => [...h, id]);
      else dismissNotification(id);
    },
    [dismissNotification],
  );
  const drop = (keep: boolean) => {
    const p = press.current;
    press.current = null;
    if (!p) return;
    if (p.dragging) {
      document.documentElement.classList.remove('dragging-card');
      if (keep && latest.current) changeUi({ toastPos: latest.current });
      setMoving(null);
    } else if (keep && p.id) setFront(p.id);
  };
  const handle = {
    onPointerDown: (e: PointerEvent<HTMLDivElement>) => {
      // The buttons keep their clicks: a press on one never moves the stack.
      if (e.button !== 0 || (e.target as HTMLElement).closest('button')) return;
      const rect = e.currentTarget.getBoundingClientRect();
      const card = (e.target as HTMLElement).closest<HTMLElement>('.toast');
      press.current = { x: e.clientX, y: e.clientY, dx: e.clientX - rect.left, dy: e.clientY - rect.top, dragging: false, id: card?.dataset.id ?? null };
      e.currentTarget.setPointerCapture(e.pointerId);
    },
    onPointerMove: (e: PointerEvent<HTMLDivElement>) => {
      const p = press.current;
      if (!p) return;
      if (!p.dragging && Math.hypot(e.clientX - p.x, e.clientY - p.y) < DRAG_PX) return;
      if (!p.dragging) {
        p.dragging = true;
        // No text selection underneath while the stack moves.
        document.documentElement.classList.add('dragging-card');
      }
      setMoving(clampStack({ x: e.clientX - p.dx, y: e.clientY - p.dy }, size, view));
    },
    onPointerUp: () => drop(true),
    onPointerCancel: () => drop(false),
    // Released outside the window, or the capture taken away: it stops following the pointer.
    onLostPointerCapture: () => drop(true),
    onDoubleClick: (e: React.MouseEvent) => !(e.target as HTMLElement).closest('button') && changeUi({ toastPos: null }),
  };

  if (ordered.length === 0) return null;
  return (
    <div
      ref={box}
      className={`toasts ${open ? 'toasts--open' : ''} ${moving ? 'toasts--moving' : ''}`}
      style={{ ...(pos && { left: pos.x, top: pos.y, right: 'auto' }), '--top': `${pos?.y ?? 16}px` } as CSSProperties}
      role="status"
      aria-live="polite"
      title="Point to see them all; click one to bring it on top; drag to move (double-click puts it back)"
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      onFocus={() => setHovered(true)}
      onBlur={(e) => !e.currentTarget.contains(e.relatedTarget as Node) && setHovered(false)}
      {...handle}
    >
      {ordered.map((n, depth) => (
        <Toast key={n.id} notification={n} depth={depth} held={hovered} open={open} more={ordered.length - 1} onDismiss={dismiss} />
      ))}
    </div>
  );
}
