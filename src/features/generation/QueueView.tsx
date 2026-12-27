import { useCallback, useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { ArrowDown, ArrowUp, ChevronRight, LoaderCircle, Pause, Play } from 'lucide-react';
import { useBoundStore } from '../../store/useBoundStore';
import { artJobLabel, drawArtNext, queuedArt } from '../../lib/artQueue';
import { changeOrder, makeNext, pauseGeneration, queued, resetOrder, resumeGeneration } from '../../lib/generation/queue';
import type { QueuedGroup } from '../../lib/generation/queue';
import { drawCharacterFirst, studioWork } from '../../lib/studioQueue';
import './queue.css';

/** How many of a group are listed before "and … more". */
const LISTED = 30;

/** Drawn for a character the player looks after: lines of their own, each with its own order. */
interface Line {
  group: string;
  items: { key: string; label: string; making: boolean; first: () => void }[];
}

/** The characters' art and the Studio, as they stand. */
function characterLines(): Line[] {
  const { proceduralCharacters } = useBoundStore.getState();
  const studio = studioWork().map(({ persona, state }, i) => ({
    key: persona.characterId,
    label: `${persona.displayName}: ${state.stage === 'design' ? 'her design' : 'her expressions'}`,
    // It goes from image to image: the first is the one being drawn.
    making: i === 0,
    first: () => drawCharacterFirst(persona.characterId),
  }));
  const art = queuedArt().map((job) => ({ key: job.key, label: artJobLabel(job, proceduralCharacters), making: false, first: () => drawArtNext(job.key) }));
  return [
    { group: 'Studio', items: studio },
    { group: "Characters' art", items: art },
  ].filter((line) => line.items.length > 0);
}

/** What is to be made, kept up to date while it is looked at. */
function useQueue() {
  const generation = useBoundStore((s) => s.generation);
  const paused = useBoundStore((s) => s.settings.generationPaused);
  const order = useBoundStore((s) => s.settings.generationOrder);
  const artInFlight = useBoundStore((s) => s.artInFlight);
  const studioStates = useBoundStore((s) => s.studioStates);
  const [groups, setGroups] = useState<QueuedGroup[] | null>(null);
  const [lines, setLines] = useState<Line[]>([]);
  const [asked, setAsked] = useState(0);
  useEffect(() => {
    let current = true;
    setLines(characterLines());
    void queued().then((now) => current && setGroups(now));
    return () => {
      current = false;
    };
  }, [generation.running, generation.group, generation.current, generation.done, paused, order, artInFlight, studioStates, asked]);
  /** After something was moved. */
  const again = useCallback(() => setAsked((n) => n + 1), []);
  return { groups, lines, paused, changed: order.length > 0, again };
}

/**
 * Everything waiting to be generated, in the notification centre: each group
 * with what is in it, the one being made marked, and what failed with why.
 * Groups move up and down (the order is kept), and any item can go next.
 */
export function QueueView() {
  const { groups, lines, paused, changed, again } = useQueue();
  const [open, setOpen] = useState<string | null>(null);
  if (!groups) return <p className="ncentre__empty">Looking at what is left…</p>;
  if (groups.length + lines.length === 0) return <p className="ncentre__empty">Nothing is waiting to be made.</p>;

  const shown = groups.map((g) => g.group);
  const total = groups.reduce((n, g) => n + g.items.length, 0) + lines.reduce((n, l) => n + l.items.length, 0);
  const move = (group: string, to: -1 | 1) => {
    changeOrder(shown, group, to);
    again();
  };
  const toggle = (group: string) => setOpen(open === group ? null : group);

  return (
    <div className="queue">
      <div className="queue__bar">
        <span>{total} to make{paused ? ', paused' : ''}</span>
        {changed && (
          <button className="btn btn--small btn--ghost" onClick={() => { resetOrder(); again(); }}>
            Usual order
          </button>
        )}
        {groups.length > 0 && (
          <button className="btn btn--small" onClick={paused ? resumeGeneration : pauseGeneration}>
            {paused ? <Play size={13} /> : <Pause size={13} />} {paused ? 'Continue' : 'Pause'}
          </button>
        )}
      </div>
      {lines.map((line) => (
        <section key={line.group} className="queue__group">
          <GroupHead group={line.group} count={line.items.length} open={open === line.group} onToggle={() => toggle(line.group)} />
          {open === line.group && (
            <ul>
              {line.items.map((item, i) => (
                <li key={item.key} className="queue__item">
                  {item.making && <LoaderCircle size={13} className="spin" aria-label="Being made" />}
                  <span>{item.label}</span>
                  {i > 0 && (
                    <button className="btn btn--small btn--ghost" onClick={() => { item.first(); again(); }}>
                      Next
                    </button>
                  )}
                </li>
              ))}
            </ul>
          )}
        </section>
      ))}
      {groups.map(({ group, items }, i) => {
        const failures = items.filter((item) => typeof item.state === 'object').length;
        return (
          <section key={group} className="queue__group">
            <GroupHead group={group} count={items.length} failures={failures} making={items.some((item) => item.state === 'making')} open={open === group} onToggle={() => toggle(group)}>
              <button aria-label={`${group}: earlier`} title="Earlier" disabled={i === 0} onClick={() => move(group, -1)}>
                <ArrowUp size={15} />
              </button>
              <button aria-label={`${group}: later`} title="Later" disabled={i === groups.length - 1} onClick={() => move(group, 1)}>
                <ArrowDown size={15} />
              </button>
            </GroupHead>
            {open === group && (
              <ul>
                {items.slice(0, LISTED).map(({ key, label, state }) => {
                  const why = typeof state === 'object' ? state.failed : null;
                  return (
                    <li key={key} className="queue__item">
                      {state === 'making' && <LoaderCircle size={13} className="spin" aria-label="Being made" />}
                      <span>
                        {label}
                        {why !== null && <small title={why}>{why}</small>}
                      </span>
                      {state === 'next' && <em className="queue__next">Up next</em>}
                      {(state === 'waiting' || why !== null) && (
                        <button className="btn btn--small btn--ghost" onClick={() => { makeNext(key); again(); }}>
                          {why !== null ? 'Try again' : 'Next'}
                        </button>
                      )}
                    </li>
                  );
                })}
                {items.length > LISTED && <li className="queue__more">and {items.length - LISTED} more</li>}
              </ul>
            )}
          </section>
        );
      })}
      <p className="queue__hint">The arrows change what is made first, and are kept. “Next” puts one thing before everything, after what is being made now.</p>
    </div>
  );
}

function GroupHead({ group, count, failures = 0, making = false, open, onToggle, children }: { group: string; count: number; failures?: number; making?: boolean; open: boolean; onToggle: () => void; children?: ReactNode }) {
  return (
    <div className="queue__head">
      <button className="queue__name" aria-expanded={open} onClick={onToggle}>
        <ChevronRight size={15} className={`chevron ${open ? 'chevron--open' : ''}`} />
        <strong>{group}</strong>
        {making && <LoaderCircle size={13} className="spin" aria-label="Being made" />}
        <small>{count}{failures > 0 && <em> · {failures} failed</em>}</small>
      </button>
      {children}
    </div>
  );
}
