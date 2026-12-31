import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { IPC } from '@shared/ipc-channels.js';
import { invoke, on } from '../../services/ipc.js';
import { playPomodoroSound } from '../../utils/audio.js';
import type { AlertAction, AlertsState } from '../../../shared/types/OutsideAlert.js';
import type { PomodoroSound } from '../../../shared/types/index.js';
import { SingleCard } from './SingleCard.js';
import { PileCard } from './PileCard.js';
import styles from './AlertsView.module.css';

const TONES: PomodoroSound[] = ['chime', 'bell', 'calm', 'digital', 'none'];
/** How long a card takes to leave: --alert-out in tokens.css, and LEAVE_MS in alert-window.ts */
const LEAVE_MS = 160;

/** The window of the card OS11 shows over other windows. */
export function AlertsView() {
  const [state, setState] = useState<AlertsState | null>(null);
  // The card is drawn from the main process saying it is on the screen, until it has left
  const [entered, setEntered] = useState(false);
  const [gone, setGone] = useState(true);
  const card = useRef<HTMLDivElement>(null);
  const rung = useRef(0);
  const last = useRef<AlertsState | null>(null);

  useEffect(() => {
    const offState = on(IPC.ALERTS.STATE, (_event, next) => setState(next as AlertsState | null));
    invoke<AlertsState | null>(IPC.ALERTS.GET_STATE)
      .then((first) => setState((now) => now ?? first))
      .catch(() => {});
    return () => {
      offState?.();
    };
  }, []);

  // One tone each time something new is shown ("default" is what the setting holds until you pick one)
  useEffect(() => {
    if (!state || state.ring <= rung.current) return;
    rung.current = state.ring;
    const tone = TONES.find((t) => t === state.sound) ?? 'chime';
    playPomodoroSound(tone);
  }, [state]);

  // A card that is taken away stays drawn while it fades out
  if (state) last.current = state;
  useEffect(() => {
    if (state) {
      setGone(false);
      return;
    }
    const timer = setTimeout(() => {
      last.current = null;
      setEntered(false);
      setGone(true);
    }, LEAVE_MS);
    return () => clearTimeout(timer);
  }, [state]);

  const shown = state ?? (gone ? null : last.current);
  const leaving = state === null && shown !== null;
  const single = shown?.alerts.length === 1;

  // Tell the main process how big the card is, so that it can fit the window to it and show it
  useLayoutEffect(() => {
    const box = card.current;
    if (!state || !box) return;
    const report = () => {
      invoke(IPC.ALERTS.LAYOUT, { width: box.offsetWidth, height: box.offsetHeight }).then(
        () => setEntered(true),
        () => {}
      );
    };
    report();
    // The list of several grows and shrinks with its rows; the font may arrive after the first drawing
    void document.fonts?.ready.then(report);
  }, [state]);

  // The main process counts the card's time on the screen, and holds it while the pointer is on the card
  const point = useCallback((over: boolean) => {
    invoke(IPC.ALERTS.POINT, over).catch(() => {});
  }, []);

  const act = useCallback((action: AlertAction) => {
    invoke(IPC.ALERTS.ACT, action).catch((err) => console.error('[OS11 Alerts]', err));
  }, []);

  if (!shown || shown.alerts.length === 0) return null;

  return (
    <div className={styles.window}>
      <div
        ref={card}
        className={`${styles.card} ${entered && !leaving ? styles.in : ''} ${leaving ? styles.leaving : ''}`}
        role="alertdialog"
        aria-label="OS11 alerts"
        onMouseEnter={() => point(true)}
        onMouseLeave={() => point(false)}
      >
        {single ? (
          <SingleCard key={shown.alerts[0].id} alert={shown.alerts[0]} act={act} />
        ) : (
          <PileCard alerts={shown.alerts} act={act} />
        )}
      </div>
    </div>
  );
}

export default AlertsView;
