import type { DeckProgress } from '../../lib/study/stats';

const PARTS = [
  { key: 'mature', label: 'Known well', color: 'var(--chart-mature)' },
  { key: 'young', label: 'Getting there', color: 'var(--chart-young)' },
  { key: 'learning', label: 'Learning', color: 'var(--chart-learning)' },
  { key: 'fresh', label: 'Not seen', color: 'var(--surface-2)' },
] as const;

/** How well the cards of a deck are known, as one bar. */
export function ProgressBar({ progress, legend = false }: { progress: DeckProgress; legend?: boolean }) {
  const parts = PARTS.filter(({ key }) => progress[key] > 0);
  return (
    <>
      <div className="stack-bar" role="img" aria-label={parts.map(({ key, label }) => `${label}: ${progress[key]}`).join(', ')}>
        {parts.map(({ key, label, color }) => (
          <span key={key} title={`${label}: ${progress[key]}`} style={{ flexGrow: progress[key], background: color }} />
        ))}
      </div>
      {legend && (
        <div className="row muted" style={{ gap: 16, marginTop: 8 }}>
          {PARTS.map(({ key, label, color }) => (
            <span key={key} className="row" style={{ gap: 6 }}>
              <i className="legend-key" style={{ background: color }} />
              {label} <span style={{ color: 'var(--text)' }}>{progress[key]}</span>
            </span>
          ))}
        </div>
      )}
    </>
  );
}
