import { useEffect, useRef, useState } from 'react';
import type { PointerEvent } from 'react';
import { CircleCheck, Gift, MessageCircle, TriangleAlert, X } from 'lucide-react';
import { useBoundStore } from '../../store/useBoundStore';
import type { Notification } from '../../store/slices/createNotificationSlice';
import { changeUi } from '../../lib/uiSettings';
import '../../panels.css';
import './notifications.css';

const ICONS = { reward: Gift, done: CircleCheck, message: MessageCircle, error: TriangleAlert };
const SHOWN_MS = 6_000;
/** Longer if there is something to decide or to read. */
const SHOWN_LONG_MS = 12_000;
/** How far the pointer moves before a press is a drag and not a click. */
const DRAG_PX = 4;
/** How many show behind the top one while they are stacked. */
const BEHIND = 3;

function Toast({ notification, depth, held, open, more }: { notification: Notification; depth: number; held: boolean; open: boolean; more: number }) {
  const dismiss = useBoundStore((s) => s.dismissNotification);
  const { id, kind, title, text, action, progress } = notification;
  const Icon = ICONS[kind];

  useEffect(() => {
    // Work going on stays in sight until it's done; and nothing goes while the player looks at them.
    if (held || progress !== undefined) return;
    const timer = window.setTimeout(() => dismiss(id), action || kind === 'error' ? SHOWN_LONG_MS : SHOWN_MS);
    return () => window.clearTimeout(timer);
  }, [held, notification, id, kind, action, dismiss, progress]);

  const behind = !open && depth > 0;
  if (!open && depth > BEHIND) return null;
  return (
    <div
      className={`toast toast--${kind} ${behind ? 'toast--behind' : ''}`}
      data-id={id}
      style={{ '--depth': depth } as React.CSSProperties}
      aria-hidden={behind || undefined}
    >
      <Icon size={18} aria-hidden />
      <div className="toast__text">
        <strong>{title}</strong>
        {text && <p>{text}</p>}
        {progress !== undefined && (
          <i className="toast__progress" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(progress * 100)}>
            <b style={{ width: `${Math.round(progress * 100)}%` }} />
          </i>
        )}
      </div>
      {action && (
        <button
          className="btn btn--small btn--primary"
          tabIndex={behind ? -1 : undefined}
          onClick={() => {
            dismiss(id);
            action.run();
          }}
        >
          {action.label}
        </button>
      )}
      <button className="toast__close" aria-label="Dismiss" tabIndex={behind ? -1 : undefined} onClick={() => dismiss(id)}>
        <X size={15} />
      </button>
      {!open && depth === 0 && more > 0 && <span className="toast__more">+{more}</span>}
    </div>
  );
}

/**
 * What just happened elsewhere, as a stack of cards in a corner: the newest
 * (or the one clicked) on top, the others peeking out behind. Pointing at the
 * stack spreads them out; clicking one puts it on top; dragging moves the
 * stack, which stays where it is left (double-click puts it back).
 */
export function Notifications() {
  const notifications = useBoundStore((s) => s.notifications);
  const saved = useBoundStore((s) => s.settings.ui.toastPos);
  const [open, setOpen] = useState(false);
  const [front, setFront] = useState<string | null>(null);
  const [moving, setMoving] = useState<{ x: number; y: number } | null>(null);
  const press = useRef<{ x: number; y: number; dx: number; dy: number; dragging: boolean; id: string | null } | null>(null);
  const box = useRef<HTMLDivElement>(null);

  // On top: the one clicked, else the newest.
  const ordered = [...notifications].reverse();
  const picked = ordered.findIndex((n) => n.id === front);
  if (picked > 0) ordered.unshift(...ordered.splice(picked, 1));
  const pos = moving ?? saved;

  const clamp = (x: number, y: number) => {
    const rect = box.current?.getBoundingClientRect();
    const width = rect?.width ?? 340;
    return { x: Math.min(Math.max(0, x), window.innerWidth - width), y: Math.min(Math.max(0, y), window.innerHeight - 60) };
  };
  const handle = {
    onPointerDown: (e: PointerEvent<HTMLDivElement>) => {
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
      setMoving(clamp(e.clientX - p.dx, e.clientY - p.dy));
    },
    onPointerUp: () => {
      const p = press.current;
      press.current = null;
      if (!p) return;
      if (p.dragging) {
        document.documentElement.classList.remove('dragging-card');
        if (moving) changeUi({ toastPos: moving });
        setMoving(null);
      } else if (p.id) setFront(p.id);
    },
    onPointerCancel: () => {
      press.current = null;
      document.documentElement.classList.remove('dragging-card');
      setMoving(null);
    },
    onDoubleClick: (e: React.MouseEvent) => !(e.target as HTMLElement).closest('button') && changeUi({ toastPos: null }),
  };

  if (notifications.length === 0) return null;
  return (
    <div
      ref={box}
      className={`toasts ${open || notifications.length === 1 ? 'toasts--open' : ''} ${moving ? 'toasts--moving' : ''}`}
      style={pos ? { left: pos.x, top: pos.y, right: 'auto' } : undefined}
      role="status"
      aria-live="polite"
      title="Point to see them all; click one to bring it on top; drag to move (double-click puts it back)"
      onMouseEnter={() => setOpen(true)}
      onMouseLeave={() => setOpen(false)}
      onFocus={() => setOpen(true)}
      onBlur={(e) => !e.currentTarget.contains(e.relatedTarget as Node) && setOpen(false)}
      {...handle}
    >
      {ordered.map((n, depth) => (
        <Toast key={n.id} notification={n} depth={depth} held={open} open={open || notifications.length === 1} more={notifications.length - 1} />
      ))}
    </div>
  );
}
