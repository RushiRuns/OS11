import React from 'react';

/**
 * Stands in while the scheduler loads. It draws nothing: it must not use the panel's stylesheet,
 * which would then load at startup.
 */
export function SchedulerSkeleton(): React.ReactElement {
  return <div aria-label="Loading scheduler" />;
}

export default SchedulerSkeleton;
