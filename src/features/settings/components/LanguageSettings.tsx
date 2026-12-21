import { useBoundStore } from '../../../store/useBoundStore';
import { changeSettings } from '../../../lib/settings';
import { LANGUAGES, languageOf } from '../../../lib/i18n/languages';
import { useT } from '../../../lib/i18n';

/** Settings > Language: what the interface is in, and what the model writes to the player in. */
export function LanguageSettings() {
  const t = useT();
  const { ui, model } = useBoundStore((s) => s.settings.language);
  const set = (patch: Partial<{ ui: string; model: string }>) => changeSettings({ language: { ui, model, ...patch } });
  return (
    <section className="card">
      <h3>{t('settings.language')}</h3>
      <label className="setting">
        <span>{t('language.interface')}</span>
        <select className="field" value={ui} onChange={(e) => set({ ui: e.target.value })}>
          {LANGUAGES.map((l) => (
            <option key={l.code} value={l.code}>
              {l.name}{l.ui ? '' : ` (${t('language.partial')})`}
            </option>
          ))}
        </select>
      </label>
      <p className="muted">{t('language.interface.hint')}</p>
      <label className="setting">
        <span>{t('language.model')}</span>
        <select className="field" value={model} onChange={(e) => set({ model: e.target.value })}>
          {LANGUAGES.map((l) => (
            <option key={l.code} value={l.code}>{l.name}</option>
          ))}
        </select>
      </label>
      <p className="muted">{t('language.model.hint')}</p>
      {!languageOf(model).chatSafe && <p className="muted">{t('language.model.chat')}</p>}
    </section>
  );
}
