import { useEffect } from 'react';
import { ArrowLeft, ArrowRight, Check, X } from 'lucide-react';
import { useBoundStore } from '../../store/useBoundStore';
import { TOUR } from '../../data/tour';
import { changeSettings } from '../../lib/settings';
import { useT } from '../../lib/i18n';
import { Modal } from '../shell/Modal';
import './tour.css';

/** Ends the tour: it is not offered again, but can be started from Settings or the palette. */
function close(): void {
  const store = useBoundStore.getState();
  store.setTourOpen(false);
  store.setTourStep(0);
  if (!store.settings.tourDone) changeSettings({ tourDone: true });
}

/** Offers the tour once, a moment after the setup, and shows it when asked for. */
export function Tour() {
  const t = useT();
  const open = useBoundStore((s) => s.tourOpen);
  const step = useBoundStore((s) => s.tourStep);
  const setStep = useBoundStore((s) => s.setTourStep);
  const setTab = useBoundStore((s) => s.setActiveTab);
  const setSection = useBoundStore((s) => s.setSettingsSection);
  const ready = useBoundStore((s) => s.settings.setupDone && !s.settings.tourDone);

  useEffect(() => {
    if (!ready) return;
    const timer = window.setTimeout(() => useBoundStore.getState().setTourOpen(true), 1200);
    return () => window.clearTimeout(timer);
  }, [ready]);

  if (!open) return null;
  const current = TOUR[Math.min(step, TOUR.length - 1)];
  const last = step >= TOUR.length - 1;
  const go = (to: number) => setStep(Math.max(0, Math.min(TOUR.length - 1, to)));
  const visit = () => {
    if (!current.tab) return;
    if (current.id === 'customize') setSection('Layout');
    if (current.id === 'language') setSection('Language');
    setTab(current.tab);
  };

  return (
    <Modal label={t('tour.label')} onClose={close} small>
      <div
        className="tour"
        onKeyDown={(e) => {
          if (e.key === 'ArrowRight' || e.key === 'Enter') {
            if (last) close();
            else go(step + 1);
          }
          if (e.key === 'ArrowLeft') go(step - 1);
        }}
      >
        <header className="tour__head">
          <small className="muted">{t('tour.step', { n: String(step + 1), total: String(TOUR.length) })}</small>
          <button className="btn btn--ghost btn--icon" aria-label={t('tour.skip')} title={t('tour.skip')} onClick={close}><X size={16} /></button>
        </header>
        <h3>{t(`tour.${current.id}.title`)}</h3>
        <p>{t(`tour.${current.id}.body`)}</p>
        {current.tab && <button className="btn btn--small" onClick={visit}>{t('tour.go')}</button>}
        <div className="tour__dots" aria-hidden>
          {TOUR.map((s, i) => <i key={s.id} className={i === step ? 'tour__dot tour__dot--on' : 'tour__dot'} />)}
        </div>
        <footer className="tour__foot">
          <button className="btn btn--ghost" disabled={step === 0} onClick={() => go(step - 1)}><ArrowLeft size={14} /> {t('tour.back')}</button>
          {last ? (
            <button className="btn btn--primary" onClick={close}><Check size={14} /> {t('tour.finish')}</button>
          ) : (
            <button className="btn btn--primary" onClick={() => go(step + 1)}>{t('tour.next')} <ArrowRight size={14} /></button>
          )}
        </footer>
      </div>
    </Modal>
  );
}
