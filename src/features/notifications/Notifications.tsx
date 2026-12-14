import { useEffect, useState } from 'react';
import { CircleCheck, Gift, MessageCircle, TriangleAlert, X } from 'lucide-react';
import { useBoundStore } from '../../store/useBoundStore';
import type { Notification } from '../../store/slices/createNotificationSlice';
import '../../panels.css';
import './notifications.css';

const ICONS = { reward: Gift, done: CircleCheck, message: MessageCircle, error: TriangleAlert };
const SHOWN_MS = 6_000;
/** Longer if there is something to decide or to read. */
const SHOWN_LONG_MS = 12_000;

function Toast({ notification }: { notification: Notification }) {
  const dismiss = useBoundStore((s) => s.dismissNotification);
  const [held, setHeld] = useState(false);
  const { id, kind, title, text, action } = notification;
  const Icon = ICONS[kind];

  useEffect(() => {
    if (held) return;
    const timer = window.setTimeout(() => dismiss(id), action || kind === 'error' ? SHOWN_LONG_MS : SHOWN_MS);
    return () => window.clearTimeout(timer);
  }, [held, notification, id, kind, action, dismiss]);

  return (
    <div
      className={`toast toast--${kind}`}
      onMouseEnter={() => setHeld(true)}
      onMouseLeave={() => setHeld(false)}
      onFocus={() => setHeld(true)}
      onBlur={() => setHeld(false)}
    >
      <Icon size={18} aria-hidden />
      <div className="toast__text">
        <strong>{title}</strong>
        {text && <p>{text}</p>}
      </div>
      {action && (
        <button
          className="btn btn--small btn--primary"
          onClick={() => {
            dismiss(id);
            action.run();
          }}
        >
          {action.label}
        </button>
      )}
      <button className="toast__close" aria-label="Dismiss" onClick={() => dismiss(id)}>
        <X size={15} />
      </button>
    </div>
  );
}

/** What just happened elsewhere, in the corner, for some seconds. */
export function Notifications() {
  const notifications = useBoundStore((s) => s.notifications);
  return (
    <div className="toasts" role="status" aria-live="polite">
      {notifications.map((n) => (
        <Toast key={n.id} notification={n} />
      ))}
    </div>
  );
}
