import React, { lazy, Suspense } from 'react';
import { usePeek } from './peek.js';

const PeekCard = lazy(() => import('./PeekCard.js'));

/** The one place a task's peek card is drawn */
export function PeekHost(): React.ReactElement | null {
  const peek = usePeek((state) => state.peek);
  if (!peek) return null;
  return (
    <Suspense fallback={null}>
      <PeekCard peek={peek} />
    </Suspense>
  );
}
