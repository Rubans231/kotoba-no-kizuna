import { useState } from 'react';
import { BookOpen, Loader2, Play, Sparkles } from 'lucide-react';
import { useBoundStore } from '../../store/useBoundStore';
import { mediaSrc } from '../../lib/artUrl';
import { STORIES_GROUP, allStories, askForStory, openStory, storiesAsked, storyBlocker } from '../../lib/story/producer';
import { resumeGeneration } from '../../lib/generation/queue';
import { notify } from '../../lib/notify';
import type { Story } from '../../lib/story/story';
import './story.css';

/** How far along a story still being made is, 0..1. */
function made(story: Story): number {
  const lines = story.scenes.flatMap((s) => s.beats).filter((b) => b.kind === 'line');
  const steps = story.places.length + story.props.length + lines.length;
  const done = story.places.filter((p) => p.image !== undefined).length + story.props.filter((p) => p.image !== undefined).length + lines.filter((b) => b.kind === 'line' && b.audio).length;
  return steps ? done / steps : 0;
}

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
          return (
            <button key={story.id} className="stories__card" disabled={!ready} onClick={() => openStory(story)}>
              <div className="stories__cover" style={cover ? { backgroundImage: `url("${mediaSrc(cover) ?? ''}")` } : undefined}>
                {ready ? <Play size={30} /> : <span>{Math.round(made(story) * 100)}%</span>}
              </div>
              <div className="stories__text">
                <strong>{story.title}</strong>
                <small className="muted">{subjects.find((s) => s.id === story.subjectId)?.name ?? ''}</small>
                <small>{ready ? (story.seen ? 'Watched' : 'New') : 'Being made...'}</small>
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
}
