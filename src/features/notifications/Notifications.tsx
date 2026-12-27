import { useCallback, useEffect, useRef, useState } from 'react';
import type { CSSProperties, PointerEvent as ReactPointerEvent, RefObject } from 'react';
import { ArrowLeft, Bell, CircleCheck, Gift, ListOrdered, MessageCircle, Sparkles, TriangleAlert, X } from 'lucide-react';
import { useBoundStore } from '../../store/useBoundStore';
import type { KeptNotification, Notification } from '../../store/slices/createNotificationSlice';
import { changeUi } from '../../lib/uiSettings';
import { anchorTo, clampStack, defaultBellPos } from '../../lib/notificationStack';
import type { Anchor, Pos } from '../../lib/notificationStack';
import { bannerMs, bannersOf, isOngoing, relativeTime, swipeDismisses, swipeStarts, unreadCount, workProgress } from '../../lib/notificationCentre';
import { useWork } from '../generation/useWork';
import { QueueView } from '../generation/QueueView';
import '../../panels.css';
import './notifications.css';

const ICONS = { reward: Gift, done: CircleCheck, message: MessageCircle, error: TriangleAlert, work: Sparkles };
/** How far the pointer moves before a press on the bell is a drag and not a click. */
const DRAG_PX = 4;
const BELL = { width: 44, height: 44 };
/** How long a banner takes to slide into the bell, and a swiped card to fly off (notifications.css). */
const OUT_MS = 220;

/** A notification as shown: `at` only for those kept in the centre (work going on has none). */
type Shown = Notification & { at?: number };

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

/** Settings > Appearance, or the system's "reduce motion". */
function useReducedMotion(): boolean {
  const setting = useBoundStore((s) => s.settings.ui.reduceMotion);
  const [system, setSystem] = useState(() => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false);
  useEffect(() => {
    const query = window.matchMedia?.('(prefers-reduced-motion: reduce)');
    if (!query) return;
    const follow = () => setSystem(query.matches);
    query.addEventListener('change', follow);
    return () => query.removeEventListener('change', follow);
  }, []);
  return setting || system;
}

/** Its icon, title, text, how far it is, when it came, its button and its ✕. */
function Body({ n, now, onAction, onDismiss, tabbable = true }: { n: Shown; now?: number; onAction: () => void; onDismiss: () => void; tabbable?: boolean }) {
  const Icon = ICONS[n.kind];
  const percent = n.progress === undefined ? 0 : Math.round(Math.min(1, Math.max(0, n.progress)) * 100);
  const tab = tabbable ? undefined : -1;
  return (
    <>
      <Icon className="notice__icon" size={18} aria-hidden />
      <div className="notice__text">
        <span className="notice__head">
          <strong>{n.title}</strong>
          {now !== undefined && n.at !== undefined && <time dateTime={new Date(n.at).toISOString()}>{relativeTime(n.at, now)}</time>}
        </span>
        {n.text && <p title={n.text}>{n.text}</p>}
        {n.progress !== undefined && (
          <span className="notice__bar">
            <i className="notice__progress" role="progressbar" aria-label={n.title} aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent}>
              <b style={{ width: `${percent}%` }} />
            </i>
            <small>{percent}%</small>
          </span>
        )}
      </div>
      {n.action && (
        <button className="btn btn--small btn--primary notice__action" tabIndex={tab} onClick={onAction}>
          {n.action.label}
        </button>
      )}
      <button className="notice__close" aria-label={`Dismiss: ${n.title}`} tabIndex={tab} onClick={onDismiss}>
        <X size={15} />
      </button>
    </>
  );
}

/** A banner: there for a while (not while pointed at), then it slides into the bell. */
function Banner({ n, held, reduced, onEnd, onDismiss, onAction, onOpen }: { n: KeptNotification; held: boolean; reduced: boolean; onEnd: (id: string) => void; onDismiss: (id: string) => void; onAction: (n: Shown) => void; onOpen: () => void }) {
  const [leaving, setLeaving] = useState(false);
  // What is left of its time, kept while it is pointed at.
  const left = useRef(bannerMs(n));
  useEffect(() => {
    if (held || leaving) return;
    const start = Date.now();
    const timer = window.setTimeout(() => setLeaving(true), left.current);
    return () => {
      window.clearTimeout(timer);
      left.current = Math.max(1_000, left.current - (Date.now() - start));
    };
  }, [held, leaving]);
  useEffect(() => {
    if (!leaving) return;
    const timer = window.setTimeout(() => onEnd(n.id), reduced ? 0 : OUT_MS);
    return () => window.clearTimeout(timer);
  }, [leaving, reduced, onEnd, n.id]);
  return (
    <div
      className={`notice notice--${n.kind} banner ${leaving ? 'banner--leaving' : ''}`}
      data-id={n.id}
      title="Click to open the notifications"
      onClick={(e) => !(e.target as HTMLElement).closest('button') && onOpen()}
    >
      <Body n={n} onAction={() => onAction(n)} onDismiss={() => onDismiss(n.id)} />
    </div>
  );
}

/** A notification in the centre: its ✕, or swiped sideways off the list. */
function Item({ n, now, fresh, reduced, onDismiss, onAction }: { n: Shown; now: number; fresh: boolean; reduced: boolean; onDismiss: (id: string) => void; onAction: (n: Shown) => void }) {
  const [dx, setDx] = useState(0);
  const [swiping, setSwiping] = useState(false);
  const [gone, setGone] = useState(false);
  const press = useRef<{ x: number; y: number; swiping: boolean } | null>(null);
  const row = useRef<HTMLLIElement>(null);
  const width = () => row.current?.offsetWidth ?? 340;

  const flyOff = (direction: number) => {
    setGone(true);
    setDx(direction * width() * 1.2);
    window.setTimeout(() => onDismiss(n.id), reduced ? 0 : OUT_MS);
  };
  const release = (dismiss: boolean) => {
    const p = press.current;
    press.current = null;
    if (!p?.swiping) return;
    setSwiping(false);
    if (dismiss && swipeDismisses(dx, width())) flyOff(Math.sign(dx));
    else setDx(0);
  };
  const handle = {
    onPointerDown: (e: ReactPointerEvent<HTMLLIElement>) => {
      if (e.button !== 0 || gone || (e.target as HTMLElement).closest('button')) return;
      press.current = { x: e.clientX, y: e.clientY, swiping: false };
    },
    onPointerMove: (e: ReactPointerEvent<HTMLLIElement>) => {
      const p = press.current;
      if (!p) return;
      const moved = e.clientX - p.x;
      if (!p.swiping) {
        if (!swipeStarts(moved, e.clientY - p.y)) return;
        p.swiping = true;
        setSwiping(true);
        e.currentTarget.setPointerCapture(e.pointerId);
      }
      setDx(moved);
    },
    onPointerUp: () => release(true),
    onPointerCancel: () => release(false),
    onLostPointerCapture: () => release(true),
  };
  const share = Math.min(1, Math.abs(dx) / width());
  return (
    <li
      ref={row}
      className={`notice notice--${n.kind} nitem ${fresh ? 'nitem--fresh' : ''} ${swiping ? 'nitem--swiping' : ''}`}
      data-id={n.id}
      style={{ transform: dx ? `translateX(${dx}px)` : undefined, opacity: dx ? 1 - share * 0.8 : undefined }}
      {...handle}
    >
      <Body n={n} now={now} onAction={() => onAction(n)} onDismiss={() => flyOff(1)} />
    </li>
  );
}

/** The notification centre: the work going on on top, then the rest, newest first; or the queue of what is to be made. */
function Centre({ anchor, ongoing, rest, fresh, reduced, onClose, onDismiss, onAction, onClear, bell }: {
  anchor: Anchor;
  ongoing: Shown[];
  rest: KeptNotification[];
  fresh: Set<string>;
  reduced: boolean;
  onClose: () => void;
  onDismiss: (id: string) => void;
  onAction: (n: Shown) => void;
  onClear: () => void;
  bell: RefObject<HTMLButtonElement | null>;
}) {
  const panel = useRef<HTMLDivElement>(null);
  const [now, setNow] = useState(Date.now);
  const [queue, setQueue] = useState(false);
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 30_000);
    return () => window.clearInterval(timer);
  }, []);
  useEffect(() => {
    panel.current?.focus();
    // Escape, or a press anywhere else but the bell (it toggles it itself), closes it.
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.stopPropagation();
      onClose();
      bell.current?.focus();
    };
    const onPress = (e: PointerEvent) => {
      const target = e.target as Node;
      if (!panel.current?.contains(target) && !bell.current?.contains(target)) onClose();
    };
    window.addEventListener('keydown', onKey, true);
    document.addEventListener('pointerdown', onPress, true);
    return () => {
      window.removeEventListener('keydown', onKey, true);
      document.removeEventListener('pointerdown', onPress, true);
    };
  }, [onClose, bell]);

  const item = (n: Shown) => <Item key={n.id} n={n} now={now} fresh={fresh.has(n.id)} reduced={reduced} onDismiss={onDismiss} onAction={onAction} />;
  return (
    <div
      ref={panel}
      id="notification-centre"
      className={`ncentre ${anchor.below ? 'ncentre--below' : 'ncentre--above'} ${anchor.alignRight ? 'ncentre--right' : 'ncentre--left'}`}
      role="dialog"
      aria-label={queue ? 'To be made' : 'Notifications'}
      tabIndex={-1}
      style={{ ...anchor.style, maxWidth: anchor.maxWidth, maxHeight: anchor.maxHeight }}
    >
      <header className="ncentre__head">
        {queue && (
          <button className="notice__close" aria-label="Back to the notifications" onClick={() => setQueue(false)}>
            <ArrowLeft size={16} />
          </button>
        )}
        <h2>{queue ? 'To be made' : 'Notifications'}</h2>
        {!queue && (
          <>
            <button className="btn btn--small btn--ghost" title="Everything waiting to be generated, and what goes first" onClick={() => setQueue(true)}>
              <ListOrdered size={14} /> Queue
            </button>
            <button className="btn btn--small btn--ghost" disabled={rest.length === 0} onClick={onClear}>
              Clear all
            </button>
          </>
        )}
        <button className="notice__close" aria-label="Close the notifications" onClick={onClose}>
          <X size={16} />
        </button>
      </header>
      {queue ? (
        <div className="ncentre__list">
          <QueueView />
        </div>
      ) : (
        <>
          <div className="ncentre__list">
            {ongoing.length === 0 && rest.length === 0 && <p className="ncentre__empty">No notifications</p>}
            {ongoing.length > 0 && (
              <section aria-label="Going on">
                <h3>Going on</h3>
                <ul>{ongoing.map(item)}</ul>
              </section>
            )}
            {rest.length > 0 && (
              <section aria-label="Recent">
                {ongoing.length > 0 && <h3>Recent</h3>}
                <ul>{rest.map(item)}</ul>
              </section>
            )}
          </div>
          {(ongoing.length > 0 || rest.length > 0) && <p className="ncentre__hint">Swipe one sideways to dismiss it.</p>}
        </>
      )}
    </div>
  );
}

/** The bell's ring while work goes on: how far, or a dot when nothing says. */
function Ring({ progress }: { progress: number | null }) {
  if (progress === null) return <span className="bell__dot" aria-hidden />;
  const r = 20;
  const length = 2 * Math.PI * r;
  return (
    <svg className="bell__ring" viewBox="0 0 44 44" aria-hidden>
      <circle cx="22" cy="22" r={r} />
      <circle cx="22" cy="22" r={r} className="bell__ring-done" strokeDasharray={length} strokeDashoffset={length * (1 - progress)} />
    </svg>
  );
}

/**
 * The notifications, as on a phone. Each new one (notify()) shows as a banner
 * beside the bell for a few seconds, then slides into the bell, which counts
 * the unread ones. The bell opens the notification centre: the work going on
 * (useWork, and what has a progress) on top, then the rest, newest first,
 * each there until it is dismissed. The bell can be dragged anywhere; it
 * stays there (settings.ui.toastPos), inside the window.
 */
export function Notifications() {
  const notifications = useBoundStore((s) => s.notifications);
  const dismissNotification = useBoundStore((s) => s.dismissNotification);
  const addNotification = useBoundStore((s) => s.addNotification);
  const endBanner = useBoundStore((s) => s.endBanner);
  const markRead = useBoundStore((s) => s.markNotificationsRead);
  const clearNotifications = useBoundStore((s) => s.clearNotifications);
  const saved = useBoundStore((s) => s.settings.ui.toastPos);
  const work = useWork();
  const view = useViewport();
  const reduced = useReducedMotion();
  const [open, setOpen] = useState(false);
  const [held, setHeld] = useState(false);
  // Unread when the centre was opened: marked as new in it.
  const [fresh, setFresh] = useState<Set<string>>(new Set());
  // Work cards the player dismissed: away until that work is over.
  const [hidden, setHidden] = useState<string[]>([]);
  const [moving, setMoving] = useState<Pos | null>(null);
  const latest = useRef<Pos | null>(null);
  latest.current = moving;
  const press = useRef<{ x: number; y: number; dx: number; dy: number; dragging: boolean } | null>(null);
  const dragged = useRef(false);
  const bell = useRef<HTMLButtonElement>(null);

  const workRef = useRef(work);
  workRef.current = work;
  const workIds = work.map((n) => n.id).join('\n');
  useEffect(() => {
    const now = workIds.split('\n');
    setHidden((h) => (h.every((id) => now.includes(id)) ? h : h.filter((id) => now.includes(id))));
  }, [workIds]);

  // What stopped the work (background generation's error, with its Repair button) is news:
  // a banner, then in the centre until it is dismissed or the work goes on again.
  const alerts = useRef<string[]>([]);
  const alertIds = work.filter((n) => n.kind !== 'work').map((n) => n.id).join('\n');
  useEffect(() => {
    const now = alertIds ? alertIds.split('\n') : [];
    for (const id of alerts.current) if (!now.includes(id)) dismissNotification(id);
    for (const n of workRef.current) if (n.kind !== 'work' && !alerts.current.includes(n.id)) addNotification(n);
    alerts.current = now;
  }, [alertIds, addNotification, dismissNotification]);

  // Open, everything in it is read, what comes while it is open too.
  useEffect(() => {
    if (open) markRead();
  }, [open, notifications, markRead]);

  const ongoingWork = work.filter((n) => n.kind === 'work' && !hidden.includes(n.id));
  const ongoing: Shown[] = [...ongoingWork, ...notifications.filter(isOngoing).reverse()];
  const rest = notifications.filter((n) => !isOngoing(n)).reverse();
  const unread = unreadCount(notifications);
  const progress = workProgress([...work, ...notifications]);
  const banners = open ? [] : bannersOf(notifications);
  // Nothing in the centre: no bell over the page either (it comes with the first notification).
  const empty = ongoing.length === 0 && rest.length === 0 && progress === undefined;

  const place = clampStack(moving ?? saved ?? defaultBellPos(BELL, view), BELL, view);
  const anchor = anchorTo({ ...place, ...BELL }, view);

  const dismiss = useCallback(
    (id: string) => {
      if (workRef.current.some((n) => n.id === id && n.kind === 'work')) setHidden((h) => [...h, id]);
      else dismissNotification(id);
    },
    [dismissNotification],
  );
  const close = useCallback(() => setOpen(false), []);
  const toggle = () => {
    if (!open) setFresh(new Set(notifications.filter((n) => !n.read).map((n) => n.id)));
    setOpen(!open);
  };
  const act = (n: Shown) => {
    if (!n.action) return;
    if (!n.action.keep) {
      dismiss(n.id);
      // It goes somewhere: the centre is out of the way.
      setOpen(false);
    }
    n.action.run();
  };

  const drop = (keep: boolean) => {
    const p = press.current;
    press.current = null;
    if (!p?.dragging) return;
    document.documentElement.classList.remove('dragging-card');
    if (keep && latest.current) changeUi({ toastPos: latest.current });
    setMoving(null);
  };
  const handle = {
    onPointerDown: (e: ReactPointerEvent<HTMLButtonElement>) => {
      dragged.current = false;
      if (e.button !== 0) return;
      const rect = e.currentTarget.getBoundingClientRect();
      press.current = { x: e.clientX, y: e.clientY, dx: e.clientX - rect.left, dy: e.clientY - rect.top, dragging: false };
      e.currentTarget.setPointerCapture(e.pointerId);
    },
    onPointerMove: (e: ReactPointerEvent<HTMLButtonElement>) => {
      const p = press.current;
      if (!p) return;
      if (!p.dragging && Math.hypot(e.clientX - p.x, e.clientY - p.y) < DRAG_PX) return;
      if (!p.dragging) {
        p.dragging = true;
        // A drag is not a click: the click that ends it doesn't open the centre.
        dragged.current = true;
        document.documentElement.classList.add('dragging-card');
      }
      setMoving(clampStack({ x: e.clientX - p.dx, y: e.clientY - p.dy }, BELL, view));
    },
    onPointerUp: () => drop(true),
    onPointerCancel: () => drop(false),
    // Released outside the window, or the capture taken away: it stops following the pointer.
    onLostPointerCapture: () => drop(true),
  };

  const origin = `${anchor.alignRight ? 'right' : 'left'} ${anchor.below ? 'top' : 'bottom'}`;
  const bannerProps = { held, reduced, onEnd: endBanner, onDismiss: dismiss, onAction: act, onOpen: toggle };
  const label = `Notifications${unread ? `, ${unread} unread` : ''}${progress !== undefined ? ', work going on' : ''}`;
  return (
    <>
      {(!empty || open) && (
        <button
          ref={bell}
          className={`bell ${moving ? 'bell--moving' : ''} ${unread || progress !== undefined || open ? '' : 'bell--quiet'}`}
          style={{ left: place.x, top: place.y }}
          aria-label={label}
          aria-haspopup="dialog"
          aria-expanded={open}
          aria-controls={open ? 'notification-centre' : undefined}
          title={`${label}. Drag to move it`}
          onClick={() => {
            if (dragged.current) dragged.current = false;
            else toggle();
          }}
          {...handle}
        >
          {progress !== undefined && <Ring progress={progress} />}
          <Bell size={20} aria-hidden />
          {unread > 0 && <span className="bell__badge" key={unread}>{unread > 99 ? '99+' : unread}</span>}
        </button>
      )}
      <div
        className={`banners ${anchor.below ? 'banners--below' : 'banners--above'}`}
        style={{ ...anchor.style, maxWidth: anchor.maxWidth, maxHeight: anchor.maxHeight, '--origin': origin } as CSSProperties}
        onMouseEnter={() => setHeld(true)}
        onMouseLeave={() => setHeld(false)}
        onFocus={() => setHeld(true)}
        onBlur={(e) => !e.currentTarget.contains(e.relatedTarget as Node) && setHeld(false)}
      >
        <div role="alert" aria-live="assertive" className="banners__group">
          {banners.filter((n) => n.kind === 'error').map((n) => <Banner key={`${n.id}:${n.at}`} n={n} {...bannerProps} />)}
        </div>
        <div role="status" aria-live="polite" className="banners__group">
          {banners.filter((n) => n.kind !== 'error').map((n) => <Banner key={`${n.id}:${n.at}`} n={n} {...bannerProps} />)}
        </div>
      </div>
      {open && (
        <Centre anchor={anchor} ongoing={ongoing} rest={rest} fresh={fresh} reduced={reduced} bell={bell} onClose={close} onDismiss={dismiss} onAction={act} onClear={clearNotifications} />
      )}
    </>
  );
}
