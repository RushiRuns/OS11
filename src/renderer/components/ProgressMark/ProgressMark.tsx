import React, { useId } from 'react';
import styles from './ProgressMark.module.css';

export interface ProgressMarkProps {
  progress: number;
  className?: string;
}

export function ProgressMark({ progress, className }: ProgressMarkProps): React.ReactElement {
  const clipId = useId();

  let normalizedProgress = Number.isNaN(progress) ? 0 : progress;
  if (normalizedProgress < 0) {
    normalizedProgress = 0;
  } else if (normalizedProgress > 100) {
    normalizedProgress = 100;
  }

  let points = '';
  if (normalizedProgress > 0) {
    const share = normalizedProgress / 100;
    const fillAngle = share * 360;

    const cornerPoints: Array<{ angle: number; point: string }> = [
      { angle: 45, point: '15.00,1.00' },
      { angle: 135, point: '15.00,13.00' },
      { angle: 225, point: '3.00,13.00' },
      { angle: 315, point: '3.00,1.00' },
    ];

    const radians = share * 2 * Math.PI;
    const dx = Math.sin(radians);
    const dy = -Math.cos(radians);
    const reach = 6 / Math.max(Math.abs(dx), Math.abs(dy));
    const endX = 9 + reach * dx;
    const endY = 7 + reach * dy;

    const ptList = ['9.00,7.00', '9.00,1.00'];

    for (const corner of cornerPoints) {
      if (corner.angle < fillAngle) {
        ptList.push(corner.point);
      }
    }

    ptList.push(`${endX.toFixed(2)},${endY.toFixed(2)}`);
    points = ptList.join(' ');
  }

  const classes = className ? `${styles.mark} ${className}` : styles.mark;

  return (
    <svg className={classes} viewBox="0 0 18 14" aria-hidden="true">
      {normalizedProgress > 0 && (
        <>
          <clipPath id={clipId}>
            <rect x="3" y="1" width="12" height="12" rx="1.5" />
          </clipPath>
          <polygon points={points} fill="currentColor" clipPath={`url(#${clipId})`} />
        </>
      )}
      <rect
        x="3"
        y="1"
        width="12"
        height="12"
        rx="1.5"
        fill="none"
        stroke="currentColor"
        strokeOpacity="0.6"
        strokeWidth="1.2"
      />
    </svg>
  );
}

export default ProgressMark;
