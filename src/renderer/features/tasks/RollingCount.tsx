import React, { useState } from 'react';
import styles from './RollingCount.module.css';

/** A number that rolls up into place when it grows. Give it a key per list, so that switching lists does not roll it. */
export function RollingCount({ value }: { value: number }): React.ReactElement {
  const [shown, setShown] = useState({ value, rose: false });
  if (shown.value !== value) setShown({ value, rose: value > shown.value });

  return (
    <span key={shown.value} className={shown.rose ? styles.rise : undefined}>
      {shown.value}
    </span>
  );
}
