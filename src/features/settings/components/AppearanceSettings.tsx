import { useBoundStore } from '../../../store/useBoundStore';
import { changeUi } from '../../../lib/uiSettings';
import { DEFAULT_UI } from '../../../core/types/ui';
import type { CharacterMotion, Rounding } from '../../../core/types/ui';
import type { Effects3d } from '../../../lib/scene3d/quality';
import { THEMES, themeById } from '../../../lib/theme';
import { Toggle } from './Toggle';

const HEX = /^#[0-9a-fA-F]{6}$/;

export function AppearanceSettings() {
  const ui = useBoundStore((s) => s.settings.ui);
  const shown = themeById(ui.theme).vars;
  const fallbackAccent = shown['--accent'] ?? '#34afc1';
  const fallbackBackground = shown['--bg'] ?? '#24263a';

  return (
    <>
      <section className="card">
        <h3>Theme</h3>
        <div className="theme-grid" role="radiogroup" aria-label="Theme">
          {THEMES.map((theme) => (
            <button
              key={theme.id}
              role="radio"
              aria-checked={ui.theme === theme.id}
              className="theme-swatch"
              style={{ background: theme.vars['--bg'] ?? '#24263a', color: theme.vars['--text'] ?? '#ececf1', borderColor: theme.vars['--border'] ?? '#45454d' }}
              onClick={() => changeUi({ theme: theme.id })}
            >
              <i style={{ background: theme.vars['--accent'] ?? '#34afc1' }} />
              {theme.label}
            </button>
          ))}
        </div>

        <label className="setting">
          <span>
            Accent colour
            <small>Buttons, links and highlights. Follows the theme until you pick one.</small>
          </span>
          <span className="row">
            <input type="color" value={HEX.test(ui.accent) ? ui.accent : fallbackAccent} onChange={(e) => changeUi({ accent: e.target.value })} aria-label="Accent colour" />
            <button className="btn btn--small" disabled={!ui.accent} onClick={() => changeUi({ accent: '' })}>
              Theme's own
            </button>
          </span>
        </label>
        <label className="setting">
          <span>
            Background colour
            <small>Behind the panels.</small>
          </span>
          <span className="row">
            <input type="color" value={HEX.test(ui.background) ? ui.background : fallbackBackground} onChange={(e) => changeUi({ background: e.target.value })} aria-label="Background colour" />
            <button className="btn btn--small" disabled={!ui.background} onClick={() => changeUi({ background: '' })}>
              Theme's own
            </button>
          </span>
        </label>
      </section>

      <section className="card">
        <h3>Size and shape</h3>
        <label className="setting">
          <span>
            Size of everything
            <small>{Math.round(ui.scale * 100)}%</small>
          </span>
          <input type="range" min={0.8} max={1.4} step={0.05} value={ui.scale} aria-label="Size of everything" onChange={(e) => changeUi({ scale: Number(e.target.value) })} />
        </label>
        <label className="setting">
          <span>Corners</span>
          <select className="field" value={ui.rounding} onChange={(e) => changeUi({ rounding: e.target.value as Rounding })}>
            <option value="sharp">Sharp</option>
            <option value="normal">Rounded</option>
            <option value="round">Very round</option>
          </select>
        </label>
      </section>

      <section className="card">
        <h3>Motion</h3>
        <label className="setting">
          <span>
            Character motion
            <small>How much companions move: a pose for each mood, a bob while they talk, a glance now and then.</small>
          </span>
          <select className="field" value={ui.characterMotion} onChange={(e) => changeUi({ characterMotion: e.target.value as CharacterMotion })}>
            <option value="full">Full</option>
            <option value="subtle">Subtle</option>
            <option value="off">Still (faces and lips only)</option>
          </select>
        </label>
        <label className="setting">
          <span>
            Lip-sync delay
            <small>{ui.lipSyncDelayMs} ms. If the lips move before the voice, raise it; if after, lower it.</small>
          </span>
          <input type="range" min={0} max={300} step={10} value={ui.lipSyncDelayMs} aria-label="Lip-sync delay" onChange={(e) => changeUi({ lipSyncDelayMs: Number(e.target.value) })} />
        </label>
        <Toggle label="Reduce motion" hint="Turns off every animation in the app, characters' too." checked={ui.reduceMotion} onChange={(reduceMotion) => changeUi({ reduceMotion })} />
        <Toggle label="Summon sounds" hint="Sound effects while a summon plays." checked={ui.summonSound} onChange={(summonSound) => changeUi({ summonSound })} />
        <label className="setting">
          <span>
            Background progress cards
            <small>The floating cards that show what is being drawn or made. Small: a ring in the corner, a click shows the card.</small>
          </span>
          <select className="field" value={ui.floatingCards} onChange={(e) => changeUi({ floatingCards: e.target.value as 'shown' | 'minimized' | 'hidden' })}>
            <option value="shown">Shown</option>
            <option value="minimized">Small</option>
            <option value="hidden">Hidden</option>
          </select>
        </label>
        <label className="setting">
          <span>
            Summon effects
            <small>3D scenes for the summons and farewells. Low is lighter on the graphics card, for slower machines or while a model is busy on it. Off uses the flat 2D ones.</small>
          </span>
          <select className="field" value={ui.effects3d} onChange={(e) => changeUi({ effects3d: e.target.value as Effects3d })}>
            <option value="auto">Auto</option>
            <option value="high">High</option>
            <option value="low">Low</option>
            <option value="off">Off (2D)</option>
          </select>
        </label>
      </section>

      <section className="card">
        <button
          className="btn"
          onClick={() => changeUi({ theme: DEFAULT_UI.theme, accent: '', background: '', scale: 1, rounding: 'normal', reduceMotion: false, characterMotion: 'full', lipSyncDelayMs: 80, summonSound: true, effects3d: 'auto' })}
        >
          Restore the default look
        </button>
      </section>
    </>
  );
}
