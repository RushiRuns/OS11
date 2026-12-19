import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { IPC } from '@shared/ipc-channels.js';
import { invoke, on } from '../../services/ipc.js';
import { playPomodoroSound } from '../../utils/audio.js';
import type { AlertAction, AlertsState } from '../../../shared/types/OutsideAlert.js';
import type { PomodoroSound } from '../../../shared/types/index.js';
import { SlimCard } from './SlimCard.js';
import { PileCard } from './PileCard.js';
import styles from './AlertsView.module.css';

const TONES: PomodoroSound[] = ['chime', 'bell', 'calm', 'digital', 'none'];

/** The window of the card OS11 shows over other windows. */
export function AlertsView() {
  const [state, setState] = useState<AlertsState | null>(null);
  const [pointed, setPointed] = useState(false);
  const card = useRef<HTMLDivElement>(null);
  const rung = useRef(0);

  useEffect(() => {
    const offState = on(IPC.ALERTS.STATE, (_event, next) => setState(next as AlertsState | null));
    const offOver = on(IPC.ALERTS.OVER, (_event, over) => setPointed(Boolean(over)));
    invoke<AlertsState | null>(IPC.ALERTS.GET_STATE)
      .then((first) => setState((now) => now ?? first))
      .catch(() => {});
    return () => {
      offState?.();
      offOver?.();
    };
  }, []);

  // One tone each time something new is shown ("default" is what the setting holds until you pick one)
  useEffect(() => {
    if (!state || state.ring <= rung.current) return;
    rung.current = state.ring;
    const tone = TONES.find((t) => t === state.sound) ?? 'chime';
    playPomodoroSound(tone);
  }, [state]);

  const slim = state?.alerts.length === 1;

  // Tell the main process how big the card is, so that it can fit the window to it and show it
  useLayoutEffect(() => {
    const box = card.current;
    if (!state || !box) return;
    const report = () => {
      const more = box.querySelector<HTMLElement>(`.${styles.more}`);
      const inner = box.querySelector<HTMLElement>(`.${styles.inner}`);
      const now = box.offsetHeight;
      // The closed part has no height yet: take it from what is inside it
      const rest = now - (more?.offsetHeight ?? 0);
      const height = inner ? rest + inner.offsetHeight : now;
      invoke(IPC.ALERTS.LAYOUT, { width: box.offsetWidth, height, rest: inner ? rest : now }).catch(() => {});
    };
    report();
    // The list of several grows and shrinks with its rows; the font may arrive after the first drawing
    void document.fonts?.ready.then(report);
  }, [state]);

  const act = useCallback((action: AlertAction) => {
    invoke(IPC.ALERTS.ACT, action).catch((err) => console.error('[OS11 Alerts]', err));
  }, []);

  if (!state || state.alerts.length === 0) return null;

  return (
    <div className={styles.window}>
      <div
        ref={card}
        className={`${styles.card} ${slim ? styles.slim : styles.pile}`}
        role="alertdialog"
        aria-label="OS11 alerts"
      >
        {slim ? (
          <SlimCard key={state.alerts[0].id} alert={state.alerts[0]} open={pointed} act={act} />
        ) : (
          <PileCard alerts={state.alerts} act={act} />
        )}
      </div>
    </div>
  );
}

export default AlertsView;
