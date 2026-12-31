import React from 'react';
import type { AlertAction, OutsideAlert, SnoozePreset } from '../../../shared/types/OutsideAlert.js';
import { AlertIcon, KIND_MARK, Tag } from './AlertIcons.js';
import { CardTop } from './CardTop.js';
import { DONE_TEXT, KIND_WORD, isTickable } from './alertText.js';
import styles from './AlertsView.module.css';

const CHOICES: Array<[SnoozePreset, string]> = [
  ['15m', '15 min'],
  ['1h', '1 hour'],
  ['tomorrow', 'Tomorrow'],
];

/** The card for one alert. All of it shows from the start: nothing opens when you point at it. */
export function SingleCard({ alert, act }: { alert: OutsideAlert; act: (a: AlertAction) => void }) {
  const { id, done } = alert;
  const tickable = isTickable(alert);
  const ticked = done === 'completed';
  const mark = KIND_MARK[alert.kind];
  const about = [
    alert.time,
    alert.kind === 'repeat' ? alert.repeats : undefined,
    alert.kind === 'followup' ? (alert.waitingOn ? `Waiting for ${alert.waitingOn}` : 'Waiting for a reply') : alert.place,
    alert.note,
  ].filter(Boolean);
  const choice = `${styles.button} ${styles.fill}`;

  return (
    <>
      <CardTop label={KIND_WORD[alert.kind]} onClose={() => act({ type: 'close', id })} />

      <div className={styles.body}>
        {tickable ? (
          <button
            type="button"
            className={styles.tick}
            aria-label={ticked ? 'Undo' : 'Complete'}
            aria-pressed={ticked}
            title={ticked ? 'Undo' : 'Complete'}
            onClick={() => act({ type: ticked ? 'undo' : 'complete', id })}
          >
            <AlertIcon name="tick" />
          </button>
        ) : (
          <AlertIcon name="timer" className={styles.timer} />
        )}
        <button type="button" className={styles.words} onClick={() => act({ type: 'open', id })}>
          <span className={styles.name} title={alert.title}>
            {alert.title}
          </span>
          <span className={styles.detail}>
            {mark && <AlertIcon name={mark} className={styles.mark} />}
            <span>
              {about.join(' · ')}
              {(alert.tags ?? []).map((tag) => (
                <React.Fragment key={tag.name}>
                  {' · '}
                  <Tag tag={tag} />
                </React.Fragment>
              ))}
            </span>
          </span>
        </button>
      </div>

      {/* The same height whatever it holds, so that a choice does not change the size of the card */}
      <div className={styles.foot}>
        {done ? (
          <>
            <span className={styles.detail}>{DONE_TEXT[done]}</span>
            <button type="button" className={styles.link} onClick={() => act({ type: 'undo', id })}>
              Undo
            </button>
          </>
        ) : tickable ? (
          <>
            <span className={styles.detail}>Snooze</span>
            {CHOICES.map(([preset, label]) => (
              <button key={preset} type="button" className={choice} onClick={() => act({ type: 'snooze', id, preset })}>
                {label}
              </button>
            ))}
          </>
        ) : (
          <>
            {alert.canStart && (
              <button type="button" className={choice} onClick={() => act({ type: 'start', id })}>
                {alert.kind === 'break' ? 'Start focus' : 'Start break'}
              </button>
            )}
            <button type="button" className={choice} onClick={() => act({ type: 'open', id })}>
              Open
            </button>
          </>
        )}
      </div>
    </>
  );
}
