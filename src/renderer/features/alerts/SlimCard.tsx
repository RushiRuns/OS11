import React, { useLayoutEffect, useRef, useState } from 'react';
import type { AlertAction, OutsideAlert, SnoozePreset } from '../../../shared/types/OutsideAlert.js';
import { AlertIcon, KIND_MARK, Tag } from './AlertIcons.js';
import { DONE_TEXT, KIND_WORD, isTickable } from './alertText.js';
import styles from './AlertsView.module.css';

const CHOICES: Array<[SnoozePreset, string]> = [
  ['15m', '15 min'],
  ['1h', '1 hour'],
  ['tomorrow', 'Tomorrow'],
];

/** The card for one alert: a single line, with the rest opening under it when pointed at. */
export function SlimCard({ alert, open, act }: { alert: OutsideAlert; open: boolean; act: (a: AlertAction) => void }) {
  const { id } = alert;
  const titleRef = useRef<HTMLButtonElement>(null);
  const [cut, setCut] = useState(false);
  const tickable = isTickable(alert);
  const mark = KIND_MARK[alert.kind];

  useLayoutEffect(() => {
    const title = titleRef.current;
    if (title) setCut(title.scrollWidth > title.clientWidth);
  }, [alert.title, alert.done]);

  if (alert.done) {
    return (
      <div className={styles.doneRow}>
        <span>{DONE_TEXT[alert.done]}</span>
        <button type="button" className={styles.link} onClick={() => act({ type: 'undo', id })}>
          Undo
        </button>
      </div>
    );
  }

  const about = [
    alert.kind === 'repeat' ? alert.repeats : undefined,
    alert.kind === 'followup' ? (alert.waitingOn ? `Waiting for ${alert.waitingOn}` : 'Waiting for a reply') : alert.place,
    alert.note,
  ].filter(Boolean);
  const tags = alert.tags ?? [];
  const hasDetail = cut || about.length > 0 || tags.length > 0;

  return (
    <>
      <div className={styles.row}>
        {tickable ? (
          <button
            type="button"
            className={styles.tick}
            aria-label="Complete"
            title="Complete"
            onClick={() => act({ type: 'complete', id })}
          >
            <AlertIcon name="tick" />
          </button>
        ) : (
          <AlertIcon name="timer" className={styles.timer} />
        )}
        <button ref={titleRef} type="button" className={styles.title} title={alert.title} onClick={() => act({ type: 'open', id })}>
          {alert.title}
        </button>
        <span className={styles.time} title={KIND_WORD[alert.kind]}>
          {mark && <AlertIcon name={mark} className={styles.mark} />}
          {alert.time}
        </span>
        {tickable && (
          <button
            type="button"
            className={styles.icon}
            aria-label="Snooze for 15 minutes"
            title="Snooze for 15 minutes"
            onClick={() => act({ type: 'snooze', id, preset: '15m' })}
          >
            <AlertIcon name="snooze" />
          </button>
        )}
        <button type="button" className={styles.close} aria-label="Close" onClick={() => act({ type: 'close', id })}>
          <AlertIcon name="close" />
        </button>
      </div>

      <div className={styles.more} data-open={open}>
        <div>
          <div className={styles.inner}>
            {hasDetail && (
              <div className={styles.detail}>
                {cut && <div className={styles.fullTitle}>{alert.title}</div>}
                {about.join(' · ')}
                {tags.map((tag, i) => (
                  <React.Fragment key={tag.name}>
                    {(i > 0 || about.length > 0) && ' · '}
                    <Tag tag={tag} />
                  </React.Fragment>
                ))}
              </div>
            )}
            <div className={styles.choices}>
              {tickable ? (
                CHOICES.map(([preset, label]) => (
                  <button key={preset} type="button" className={styles.button} onClick={() => act({ type: 'snooze', id, preset })}>
                    {label}
                  </button>
                ))
              ) : (
                <>
                  {alert.canStart && (
                    <button type="button" className={styles.button} onClick={() => act({ type: 'start', id })}>
                      {alert.kind === 'break' ? 'Start focus' : 'Start break'}
                    </button>
                  )}
                  <button type="button" className={styles.button} onClick={() => act({ type: 'open', id })}>
                    Open
                  </button>
                </>
              )}
            </div>
          </div>
        </div>
      </div>
    </>
  );
}
