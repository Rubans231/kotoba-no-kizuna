import { useEffect, useRef, useState } from 'react';
import { useBoundStore } from '../../../store/useBoundStore';

const LEVEL_COLOR: Record<string, string> = {
  info: '#8ab4f8',
  success: '#6fcf97',
  error: 'var(--danger)',
};

function relativeTime(iso: string): string {
  const seconds = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 1000));
  if (seconds < 60) return `${seconds}s ago`;
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  return `${hours}h ago`;
}

/** `narrow` is for the sidebar when it only shows icons. */
export function ActivityLogToggle({ narrow = false }: { narrow?: boolean }) {
  const [open, setOpen] = useState(false);
  const logs = useBoundStore((s) => s.logs);
  const clearLogs = useBoundStore((s) => s.clearLogs);
  const activeLoraTraining = useBoundStore((s) => s.activeLoraTraining);
  const loraTrainingStatus = useBoundStore((s) => s.loraTrainingStatus);
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (open) scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight });
  }, [open, logs.length]);

  return (
    <div style={{ position: 'relative' }}>
      <button
        onClick={() => setOpen((v) => !v)}
        style={{
          padding: '4px 10px',
          borderRadius: 6,
          border: '1px solid var(--border)',
          background: activeLoraTraining ? '#1a2a3a' : 'transparent',
          color: '#8ab4f8',
          fontSize: 12,
          cursor: 'pointer',
        }}
      >
        {open && !narrow ? 'Hide log' : 'Log'}
        {narrow ? activeLoraTraining && ' ●' : loraTrainingStatus ? ` · ${loraTrainingStatus}` : activeLoraTraining && !open && ' ●'}
      </button>

      {open && (
        <div
          style={{
            position: 'absolute',
            bottom: '120%',
            left: 0,
            width: 420,
            height: 320,
            background: 'var(--surface-sunken)',
            border: '1px solid var(--border)',
            borderRadius: 8,
            zIndex: 50,
            display: 'flex',
            flexDirection: 'column',
            boxShadow: '0 8px 24px rgba(0,0,0,0.4)',
            whiteSpace: 'normal',
          }}
        >
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              padding: '8px 12px',
              borderBottom: '1px solid var(--border)',
              fontSize: 12,
              color: 'var(--muted)',
            }}
          >
            <span>Activity</span>
            <button
              onClick={clearLogs}
              style={{ background: 'none', border: 'none', color: 'var(--muted)', cursor: 'pointer', fontSize: 12 }}
            >
              Clear
            </button>
          </div>
          <div ref={scrollRef} style={{ overflowY: 'auto', padding: '8px 12px', flex: 1 }}>
            {logs.length === 0 ? (
              <div style={{ color: 'var(--muted)', fontSize: 12, fontStyle: 'italic' }}>Nothing yet.</div>
            ) : (
              logs.map((entry) => (
                <div
                  key={entry.id}
                  style={{
                    display: 'flex',
                    gap: 8,
                    fontSize: 12,
                    padding: '3px 0',
                    color: LEVEL_COLOR[entry.level] ?? '#ccc',
                  }}
                >
                  <span style={{ color: 'var(--muted)', flexShrink: 0, minWidth: 44 }}>{relativeTime(entry.timestamp)}</span>
                  <span>{entry.message}</span>
                </div>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
}
