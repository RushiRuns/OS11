import React from 'react';
import type { AlertAction, OutsideAlert } from '../../../shared/types/OutsideAlert.js';
import { AlertIcon, KIND_MARK, Tag } from './AlertIcons.js';
import { DONE_TEXT, heading, isTickable, isTimer, openWord, rowDetail } from './alertText.js';
import styles from './AlertsView.module.css';

/** The card for several alerts at once. */
export function PileCard({ alerts, act }: { alerts: OutsideAlert[]; act: (a: AlertAction) => void }) {
  const mixed = new Set(alerts.map((a) => a.kind)).size > 1;
  const tasks = alerts.filter(isTickable);
  const allSnoozed = tasks.length > 0 && tasks.every((a) => a.done === 'snoozed_1h');
  const startable = alerts.find((a) => a.canStart);

  return (
    <>
      <div className={styles.top}>
        <img src="./icon.png" alt="" />
        OS11
        <button type="button" className={styles.close} aria-label="Close" onClick={() => act({ type: 'close_all' })}>
          <AlertIcon name="close" />
        </button>
      </div>
      <h4 className={styles.heading}>{heading(alerts)}</h4>

      <ul className={styles.list}>
        {alerts.map((alert) => {
          const mark = mixed ? KIND_MARK[alert.kind] : undefined;
          const name = !mixed && alert.kind === 'focus' && alert.taskName ? alert.taskName : alert.title;
          const ticked = alert.done === 'completed';
          const snoozed = alert.done && alert.done !== 'completed' ? DONE_TEXT[alert.done] : null;
          const tags = !mixed && alert.kind === 'reminder' ? (alert.tags ?? []) : [];
          return (
            <li key={alert.id} className={styles.item} data-done={ticked ? 'completed' : snoozed ? 'snoozed' : undefined}>
              {isTimer(alert.kind) || !alert.taskId ? (
                <AlertIcon name="timer" className={styles.timer} />
              ) : (
                <button
                  type="button"
                  className={styles.tick}
                  aria-label={ticked ? 'Undo' : 'Complete'}
                  aria-pressed={ticked}
                  title={ticked ? 'Undo' : 'Complete'}
                  onClick={() => act({ type: ticked ? 'undo' : 'complete', id: alert.id })}
                >
                  <AlertIcon name="tick" />
                </button>
              )}
              <button type="button" className={styles.words} onClick={() => act({ type: 'open', id: alert.id })}>
                <span className={styles.name} title={name}>
                  {name}
                </span>
                <span className={styles.detail}>
                  {mark && <AlertIcon name={mark} className={styles.mark} />}
                  <span>
                    {snoozed ?? rowDetail(alert, mixed).join(' · ')}
                    {!snoozed &&
                      tags.map((tag) => (
                        <React.Fragment key={tag.name}>
                          {' · '}
                          <Tag tag={tag} />
                        </React.Fragment>
                      ))}
                  </span>
                </span>
              </button>
            </li>
          );
        })}
      </ul>

      <div className={styles.foot}>
        {allSnoozed ? (
          <>
            <span className={styles.detail}>{DONE_TEXT.snoozed_1h}</span>
            <button type="button" className={styles.link} onClick={() => act({ type: 'undo_all' })}>
              Undo
            </button>
          </>
        ) : (
          <>
            {tasks.length > 0 && (
              <button type="button" className={styles.button} onClick={() => act({ type: 'snooze_all' })}>
                Snooze all 1 hour
              </button>
            )}
            {startable && (
              <button type="button" className={styles.button} onClick={() => act({ type: 'start', id: startable.id })}>
                {startable.kind === 'break' ? 'Start focus' : 'Start break'}
              </button>
            )}
            <button type="button" className={styles.link} onClick={() => act({ type: 'open_all' })}>
              {openWord(alerts)}
            </button>
          </>
        )}
      </div>
    </>
  );
}
