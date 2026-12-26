import { useMemo } from 'react';
import { MessageCircle, Play } from 'lucide-react';
import { useBoundStore } from '../../store/useBoundStore';
import { buddyLines, greetingFor, saidOf } from '../../data/buddyLines';
import { useCompanionArt } from '../../lib/useCompanionArt';
import { usePersona } from '../../lib/personaResolver';
import { countCards, useTodayCards } from '../../lib/useToday';
import { summarize } from '../../lib/study/stats';
import { INCOMPLETE_TAG, browse, startSession } from '../../lib/studyActions';
import { today } from '../../lib/today';
import { cardToRecall, greetingWithRecall } from '../../lib/homeLine';
import { subtreeIds } from '../../lib/study/decks';
import { useT } from '../../lib/i18n';
import { CharacterSprite } from '../chat/components/CharacterSprite';
import { SaidText } from '../shell/SaidText';
import { Heatmap } from './Heatmap';
import { DeckCards } from './DeckCards';
import '../../panels.css';
import './home.css';

/** Without any history, about what a review takes. */
const DEFAULT_SECONDS_PER_CARD = 8;
const PACE_SAMPLE = 200;

function StatCard({ label, value, unit, hint }: { label: string; value: string; unit?: string; hint: string }) {
  return (
    <div className="card stat-card" title={hint}>
      <span className="card-label">{label}</span>
      <span>
        <strong>{value}</strong> {unit}
      </span>
    </div>
  );
}

/** Which of the hardest cards is asked about: the same until the app is opened again. */
const LAUNCH = Math.random();

export function WelcomeWidget() {
  const t = useT();
  const cards = useBoundStore((s) => s.cards);
  const decks = useBoundStore((s) => s.decks);
  const reviews = useBoundStore((s) => s.reviews);
  const buddyId = useBoundStore((s) => s.companions[s.activeCompanionId ?? '']?.characterId ?? '');
  const setActiveTab = useBoundStore((s) => s.setActiveTab);
  const persona = usePersona(buddyId);
  const { sprite } = useCompanionArt(buddyId);
  const { all, byDeck } = useTodayCards();

  const day = today();
  const stats = useMemo(() => summarize(reviews.filter((r) => r.day === day)), [reviews, day]);
  const pace = useMemo(() => summarize(reviews.slice(-PACE_SAMPLE)).secondsPerCard || DEFAULT_SECONDS_PER_CARD, [reviews]);

  const subject = useBoundStore((s) => s.subjects.find((x) => x.id === s.activeSubjectId) ?? s.subjects[0]);
  // First what it is time for, then the rest.
  const due = countCards(byDeck[subject?.deckId ?? '']);
  const elsewhere = countCards(all) - due;
  const minutes = Math.max(1, Math.round((due * pace) / 60));
  // In the subject's language, with its reading and meaning; English for a subject that isn't a language.
  const language = subject?.language ?? '';
  const lines = buddyLines(buddyId, language);
  const free = due === 0 && stats.cards > 0;
  const studied = useMemo(() => {
    const inSubject = subtreeIds(decks, subject?.deckId ?? null);
    return cardToRecall(Object.values(cards).filter((c) => inSubject.has(c.deckId)), LAUNCH);
  }, [cards, decks, subject?.deckId]);
  const line = free
    ? lines.free
    : greetingWithRecall(greetingFor(lines, new Date().getHours()), studied, language, (word) => t('home.recall', { word }));

  return (
    <section className="card welcome">
      <div className="welcome__text">
        <SaidText said={saidOf(line)} language={language} className="welcome__line" />
        <p className="muted" style={{ marginBottom: 20 }}>
          {persona ? `— ${persona.displayName}` : ''}
        </p>
        <div className="row">
          {due > 0 ? (
            <>
              <button className="btn btn--primary btn--large" onClick={() => startSession({ kind: 'due', deckId: subject.deckId })}>
                <Play size={17} fill="currentColor" /> {subject.name}: {due} card{due === 1 ? '' : 's'}
              </button>
              <span className="muted">about {minutes} min</span>
            </>
          ) : (
            <>
              <button className="btn btn--primary btn--large" onClick={() => setActiveTab('chat')}>
                <MessageCircle size={17} /> Learn {subject?.name ?? 'something'} with {persona?.displayName ?? 'a companion'}
              </button>
              {elsewhere > 0 && (
                <button className="btn" onClick={() => startSession({ kind: 'due', deckId: null })}>
                  <Play size={14} fill="currentColor" /> {elsewhere} in other subjects
                </button>
              )}
            </>
          )}
        </div>
      </div>
      {buddyId && (
        <CharacterSprite
          characterId={buddyId}
          fallback={sprite}
          expression={free ? 'happy' : 'neutral'}
          speaking={false}
          justReplied={false}
          className="welcome__sprite"
          alt=""
        />
      )}
    </section>
  );
}

export function TodayWidget() {
  const reviews = useBoundStore((s) => s.reviews);
  const day = today();
  const stats = useMemo(() => summarize(reviews.filter((r) => r.day === day)), [reviews, day]);
  return (
    <div className="stat-cards">
      <StatCard label="Studied" value={String(stats.cards)} unit="cards" hint="Today" />
      <StatCard label="Time" value={stats.minutes.toFixed(1)} unit="min" hint="Today" />
      <StatCard label="Pace" value={stats.secondsPerCard.toFixed(1)} unit="s/card" hint="Today" />
      <StatCard
        label="Retention"
        value={stats.retention === null ? '–' : `${Math.round(stats.retention * 100)}%`}
        hint="How many of today's reviews you remembered. New and learning cards don't count."
      />
    </div>
  );
}

export function DecksWidget() {
  const { byDeck } = useTodayCards();
  return <DeckCards today={byDeck} />;
}

export function IncompleteWidget() {
  const incomplete = useBoundStore((s) => Object.values(s.cards).filter((card) => card.tags.includes(INCOMPLETE_TAG)).length);
  if (incomplete === 0) return <p className="muted widget__empty">Every card has a meaning.</p>;
  return (
    <div className="card row row--between">
      <span>
        {incomplete} card{incomplete === 1 ? ' has' : 's have'} no meaning yet.
      </span>
      <button className="btn" onClick={() => browse(`tag:${INCOMPLETE_TAG}`)}>
        Complete {incomplete === 1 ? 'it' : 'them'}
      </button>
    </div>
  );
}

/** Her picture, moving, and the way to the chat. */
export function CompanionWidget() {
  const buddyId = useBoundStore((s) => s.companions[s.activeCompanionId ?? '']?.characterId ?? '');
  const setActiveTab = useBoundStore((s) => s.setActiveTab);
  const persona = usePersona(buddyId);
  const { sprite } = useCompanionArt(buddyId);
  return (
    <section className="card companion-widget">
      {buddyId && <CharacterSprite characterId={buddyId} fallback={sprite} expression="happy" speaking={false} justReplied={false} className="companion-widget__sprite" alt={persona?.displayName ?? ''} />}
      <button className="btn btn--primary" onClick={() => setActiveTab('chat')}>
        <MessageCircle size={16} /> Talk to {persona?.displayName ?? 'your companion'}
      </button>
    </section>
  );
}

export { Heatmap as HeatmapWidget };
