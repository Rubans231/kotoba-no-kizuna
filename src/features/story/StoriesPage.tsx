import { useState } from 'react';
import { BookOpen, Loader2, Play, Sparkles } from 'lucide-react';
import { useBoundStore } from '../../store/useBoundStore';
import { mediaSrc } from '../../lib/artUrl';
import { STORIES_GROUP, allStories, askForStory, openStory, retryStories, storiesAsked, storyBlocker, storyHold } from '../../lib/story/producer';
import { resumeGeneration } from '../../lib/generation/queue';
import { notify } from '../../lib/notify';
import { madeShare } from '../../lib/story/story';
import './story.css';


/**
 * Stories your companions act out about what you study, made in the
 * background while you use the app. Watch one, answer its questions, keep
 * what it taught as cards.
 */
export function StoriesPage() {
  useBoundStore((s) => s.generatedAssets);
  const subjects = useBoundStore((s) => s.subjects);
  const generation = useBoundStore((s) => s.generation);
  const paused = useBoundStore((s) => s.settings.generationPaused);
  const [blocked, setBlocked] = useState<ReturnType<typeof storyBlocker>>(null);
  const [waiting, setWaiting] = useState(storiesAsked() > 0);
  const writingNow = generation.running && generation.group === STORIES_GROUP;

  const makeOne = () => {
    const blocker = storyBlocker();
    setBlocked(blocker);
    if (blocker) {
      notify({ kind: 'error', title: "Can't write a story yet", text: blocker.reason, ...(blocker.fix && { action: blocker.fix }) });
      return;
    }
    askForStory();
    setWaiting(true);
    notify({ kind: 'done', title: 'Writing a story', text: paused ? 'Background generation is paused: resume it to start.' : 'It goes next, then it is painted and voiced. You can keep using the app.' });
  };
  // What the player sees while they wait: what the queue is on.
  const status = !waiting && !writingNow
    ? null
    : paused
      ? 'Background generation is paused.'
      : writingNow
        ? `${generation.current || 'Writing'}...`
        : generation.running
          ? `Next in line, after: ${generation.current || generation.group}`
          : 'Starting...';
  /** What is happening to a story being made, from the queue. */
  const progressOf = (title: string) => {
    if (paused) return 'Paused: background generation is paused.';
    if (generation.running && generation.current.includes(`"${title}"`)) return `${generation.current.replace(`"${title}": `, '')}...`;
    if (generation.running) return 'Waiting its turn...';
    return 'Waiting to go on...';
  };
  const list = allStories()
    .filter((s) => s.kind === 'story')
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  return (
    <div className="panel stories">
      <h2>
        <BookOpen size={20} style={{ verticalAlign: -3 }} /> Stories
      </h2>
      <p className="muted">
        Your companions act out stories about what you're learning: written, painted and voiced in the background while you use the app. Answer their questions as you watch, and keep what you learned as cards.
      </p>
      <div className="row" style={{ marginBottom: 16, gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
        <button className="btn" onClick={makeOne}>
          <Sparkles size={14} /> Make the next one now
        </button>
        {status && (
          <span className="stories__status" role="status">
            <Loader2 size={14} className="stories__spin" /> {status}
            {paused && (
              <button className="btn btn--small" onClick={resumeGeneration} style={{ marginLeft: 8 }}>
                Resume
              </button>
            )}
          </span>
        )}
      </div>
      {blocked && (
        <p className="error-text">
          {blocked.reason}{' '}
          {blocked.fix && (
            <button className="btn btn--small" onClick={blocked.fix.run}>
              {blocked.fix.label}
            </button>
          )}
        </p>
      )}
      {list.some((s) => s.status !== 'ready') && !writingNow && !paused && (
        <p className="muted" style={{ marginTop: 0 }}>
          A story stuck?{' '}
          <button className="btn btn--small" onClick={() => { retryStories(); notify({ kind: 'done', title: 'Going on with the stories', text: 'What stopped them is tried again now.' }); }}>
            Try again
          </button>
        </p>
      )}
      {list.length === 0 && <p className="muted">None yet. The first is written as soon as the language model is free; it needs a subject and a companion with a picture.</p>}
      <div className="stories__list">
        {(waiting || writingNow) && storiesAsked() > 0 && (
          <div className="stories__card stories__card--pending" aria-label="A story being written">
            <div className="stories__cover">
              <Loader2 size={28} className="stories__spin" />
            </div>
            <div className="stories__text">
              <strong>A new story</strong>
              <small className="muted">{writingNow ? generation.current : 'Waiting its turn'}</small>
            </div>
          </div>
        )}
        {list.map((story) => {
          const cover = story.places.find((p) => p.image)?.image;
          const ready = story.status === 'ready';
          const hold = ready ? null : storyHold(story);
          return (
            <button key={story.id} className="stories__card" disabled={!ready} onClick={() => openStory(story)}>
              <div className="stories__cover" style={cover ? { backgroundImage: `url("${mediaSrc(cover) ?? ''}")` } : undefined}>
                {ready ? <Play size={30} /> : <span>{Math.round(madeShare(story) * 100)}%</span>}
              </div>
              <div className="stories__text">
                <strong>{story.title}</strong>
                <small className="muted">{subjects.find((s) => s.id === story.subjectId)?.name ?? ''}</small>
                <small className={hold ? 'stories__hold' : undefined} title={hold ?? undefined}>
                  {ready ? (story.seen ? 'Watched' : 'New') : (hold ?? progressOf(story.title))}
                </small>
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
}
