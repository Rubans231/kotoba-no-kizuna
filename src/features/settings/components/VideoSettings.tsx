import { useBoundStore } from '../../../store/useBoundStore';
import { changeSettings } from '../../../lib/settings';
import { VIDEO_SECONDS } from '../../../lib/video';
import { Toggle } from './Toggle';

/** Settings > Models > Video: cutscenes of the featured characters, made in the background with ComfyUI. */
export function VideoOptions() {
  const video = useBoundStore((s) => s.settings.video);
  const set = (patch: Partial<typeof video>) => changeSettings({ video: { ...video, ...patch } });
  return (
    <section className="card">
      <h3>Video</h3>
      <p className="muted" style={{ marginBottom: 12 }}>
        Short cutscenes made from a character's splash art with a video model in ComfyUI. Each takes several minutes and holds the graphics card,
        so it is made one at a time while you are not chatting, and the language model is stopped meanwhile. You need a video workflow set up
        first: see docs/video.md. Watch one on the profile: pick "Cutscene (video)" for the hero.
      </p>
      <Toggle label="Make cutscenes in the background" hint="For this month's and next month's featured characters." checked={video.enabled} onChange={(enabled) => set({ enabled })} />
      <Toggle label="Make it fit a line she says" hint="The cutscene is made to the sound of her voice (lips and timing). Needs a workflow with a sound input: see docs/video.md." checked={video.voice} onChange={(voice) => set({ voice })} />
      <label className="setting">
        <span>Length</span>
        <select className="field" value={video.seconds} onChange={(e) => set({ seconds: Number(e.target.value) })}>
          {VIDEO_SECONDS.map((s) => <option key={s} value={s}>{s} seconds</option>)}
        </select>
      </label>
    </section>
  );
}
