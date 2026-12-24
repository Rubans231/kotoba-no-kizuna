import { useMemo, useState } from 'react';
import { useBoundStore } from '../../store/useBoundStore';
import { addDays, dayToDate } from '../../lib/study/day';
import { childrenOf, subtreeIds } from '../../lib/study/decks';
import { deckProgress, forecast, summarize } from '../../lib/study/stats';
import { openDeck } from '../../lib/studyActions';
import { today as studyToday } from '../../lib/today';
import type { Deck } from '../../core/types/study';
import { DeckSelect } from '../shell/DeckSelect';
import { Heatmap } from '../home/Heatmap';
import { BarChart } from './BarChart';
import { HowYouLearn } from './HowYouLearn';
import { ProgressBar } from './ProgressBar';
import '../../panels.css';
import './stats.css';

const PERIODS = [
  { label: '7 days', days: 7 },
  { label: '30 days', days: 30 },
  { label: '90 days', days: 90 },
];

const shortDate = (day: string) => dayToDate(day).toLocaleDateString('en', { day: 'numeric', month: 'short' });

export function StatsPage() {
  const decks = useBoundStore((s) => s.decks);
  const cards = useBoundStore((s) => s.cards);
  const reviews = useBoundStore((s) => s.reviews);
  const { dayStartHour, study } = useBoundStore((s) => s.settings);
  const focusToday = useBoundStore((s) => s.pomodoroToday);
  const [deckId, setDeckId] = useState('');
  const [days, setDays] = useState(30);
  const today = studyToday();

  const scope = useMemo(() => {
    const ids = subtreeIds(decks, deckId || null);
    // Without a deck, reviews of deleted decks count too.
    const inScope = deckId ? (id: string) => ids.has(id) : () => true;
    return { cards: Object.values(cards).filter((c) => ids.has(c.deckId)), reviews: reviews.filter((r) => inScope(r.deckId)) };
  }, [decks, cards, reviews, deckId]);

  const period = useMemo(() => {
    const from = addDays(today, 1 - days);
    const inPeriod = scope.reviews.filter((r) => r.day >= from);
    const perDay = new Map<string, number>();
    for (const r of inPeriod) perDay.set(r.day, (perDay.get(r.day) ?? 0) + r.durationMs / 60_000);
    const bars = Array.from({ length: days }, (_, i) => {
      const day = addDays(from, i);
      const minutes = perDay.get(day) ?? 0;
      return { label: shortDate(day), value: minutes, text: `${shortDate(day)}: ${minutes.toFixed(1)} min` };
    });
    return { summary: summarize(inPeriod), bars, daysStudied: perDay.size };
  }, [scope, days, today]);

  const upcoming = forecast(scope.cards, today, 30, dayStartHour);
  const upcomingTotal = upcoming.reduce((sum, d) => sum + d.count, 0);
  const { summary } = period;
  const goal = Math.round(study.desiredRetention * 100);

  const deckRow = (deck: Deck, depth: number): React.ReactNode => {
    const ids = subtreeIds(decks, deck.id);
    const progress = deckProgress(Object.values(cards).filter((c) => ids.has(c.deckId)));
    return (
      <div key={deck.id}>
        <button className="deck-stat" style={{ paddingLeft: depth * 20 }} onClick={() => openDeck(deck.id)}>
          <span className="deck-stat__name">{deck.name}</span>
          <span className="deck-stat__bar">
            <ProgressBar progress={progress} />
          </span>
          <span className="muted">
            {progress.learned} / {progress.total}
          </span>
        </button>
        {childrenOf(decks, deck.id).map((child) => deckRow(child, depth + 1))}
      </div>
    );
  };

  return (
    <div className="panel">
      <h2>Statistics</h2>
      <div className="row" style={{ margin: '12px 0 16px' }}>
        <span className="segmented">
          {PERIODS.map((p) => (
            <button key={p.days} aria-pressed={days === p.days} onClick={() => setDays(p.days)}>
              {p.label}
            </button>
          ))}
        </span>
        <span style={{ width: 260 }}>
          <DeckSelect value={deckId} onChange={setDeckId} none="All decks" />
        </span>
      </div>

      <div className="stat-cards">
        <div className="card stat-card">
          <span className="card-label">Studied</span>
          <span>
            <strong>{summary.cards}</strong> cards
          </span>
        </div>
        <div className="card stat-card">
          <span className="card-label">Time</span>
          <span>
            <strong>{Math.round(summary.minutes)}</strong> min
          </span>
        </div>
        <div className="card stat-card">
          <span className="card-label">Days</span>
          <span>
            <strong>{period.daysStudied}</strong> of {days}
          </span>
        </div>
        <div className="card stat-card">
          <span className="card-label">Retention</span>
          <span>
            <strong>{summary.retention === null ? '–' : `${Math.round(summary.retention * 100)}%`}</strong> goal {goal}%
          </span>
        </div>
      </div>

      <section className="card">
        <h3>How well you know the cards</h3>
        <ProgressBar progress={deckProgress(scope.cards)} legend />
        <p className="muted" style={{ marginTop: 8 }}>
          Known well: you'll likely still know it after three weeks.
        </p>
      </section>

      <section className="card">
        <h3>Minutes studied</h3>
        <BarChart
          bars={period.bars}
          labelEvery={days === 7 ? 1 : days === 30 ? 5 : 15}
          color="var(--accent)"
          summary={`${Math.round(summary.minutes)} minutes in ${days} days. ${focusToday} focus block${focusToday === 1 ? '' : 's'} finished today.`}
        />
      </section>

      <section className="card">
        <h3>Reviews coming up</h3>
        <BarChart
          bars={upcoming.map(({ day, count }, i) => ({
            label: i === 0 ? 'Today' : shortDate(day),
            value: count,
            text: `${i === 0 ? 'Today' : shortDate(day)}: ${count} card${count === 1 ? '' : 's'}`,
          }))}
          labelEvery={5}
          color="var(--chart-mature)"
          summary={`${upcomingTotal} reviews in the next 30 days, without new cards.`}
        />
      </section>

      <section className="card">
        <h3>Decks</h3>
        {childrenOf(decks, null).map((deck) => deckRow(deck, 0))}
      </section>

      <HowYouLearn />

      <Heatmap />
    </div>
  );
}
