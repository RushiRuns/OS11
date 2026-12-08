import React, { useId } from 'react';
import styles from './PomodoroView.module.css';

const BODY =
  'M93 36C152 36 185 68 185 114C185 166 148 197 93 197C38 197 1 166 1 114C1 68 34 36 93 36Z';
const STEM = 'M85 40C83 22 86 10 96 1L110 7C101 13 98 24 101 40Z';
const LEAVES =
  'M42 53C50 38 63 31 75 31C83 31 89 34 93 39C97 34 103 31 111 31C123 31 136 38 144 54C134 47 124 45 115 46C106 47 99 52 93 59C87 52 80 47 71 46C62 45 52 47 42 53Z';

const CENTRE_X = 93;
const CENTRE_Y = 117;
const REACH = 200;

/** The part of the pie that is filled, clockwise from 12 o'clock. */
function wedge(share: number): string {
  const angle = share * 2 * Math.PI;
  const x = CENTRE_X + REACH * Math.sin(angle);
  const y = CENTRE_Y - REACH * Math.cos(angle);
  const longWay = share > 0.5 ? 1 : 0;
  return `M${CENTRE_X} ${CENTRE_Y}L${CENTRE_X} ${CENTRE_Y - REACH}A${REACH} ${REACH} 0 ${longWay} 1 ${x} ${y}Z`;
}

export interface TomatoProps {
  /** How much is filled, from 0 to 1. */
  share: number;
  /** An interval that has not begun: grey all over. */
  faded?: boolean;
  className?: string;
}

export function Tomato({ share, faded = false, className }: TomatoProps): React.ReactElement {
  const clipId = `tomato${useId().replace(/:/g, '')}`;

  return (
    <svg
      className={`${styles.tomato} ${faded ? styles.tomatoFaded : ''} ${className ?? ''}`}
      viewBox="-4 -4 194 208"
      aria-hidden="true"
    >
      <clipPath id={clipId}>
        <path d={BODY} />
      </clipPath>
      <path d={BODY} className={styles.tomatoBody} />
      {share >= 1 && <path d={BODY} className={styles.tomatoFill} />}
      {share > 0 && share < 1 && (
        <path d={wedge(share)} clipPath={`url(#${clipId})`} className={styles.tomatoFill} />
      )}
      <path d={STEM} className={styles.tomatoCrown} />
      <path d={LEAVES} className={styles.tomatoCrown} />
    </svg>
  );
}

export default Tomato;
