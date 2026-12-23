import { useEffect, useRef } from 'react';
import { useDndContext, useDndMonitor } from '@dnd-kit/core';
import { getSidebarEdge } from '../../features/lists/scheduler/schedulerCollision.js';
import { dragZoneAt } from '../../features/tasks/dragRules.js';
import { useAppStore } from '../../stores/app-store.js';
import { useDragUiStore } from '../../stores/dragUiStore.js';

/**
 * Tells the drag store where the card is held, and whether the pointer is over the main view or the
 * sidebar, which moves the dark layer between them. It sits inside the drag context because only
 * there are the rectangles of the sidebar rows known, and it uses the same sidebar edge as the
 * collision rule that picks the row, so the layer and the row under the pointer cannot disagree. A
 * drag with the keyboard has no pointer and stays on the main view.
 */
export function DragZoneWatcher(): null {
  const context = useDndContext();
  const latest = useRef(context);
  latest.current = context;
  const stop = useRef<(() => void) | null>(null);

  useDndMonitor({
    onDragStart(event) {
      stop.current?.();
      const origin = event.activatorEvent as Partial<PointerEvent>;
      if (typeof origin.clientX !== 'number' || typeof origin.clientY !== 'number') return;

      // dnd-kit has not measured the row yet when the drag starts, so the row is measured here:
      // where the card is held decides where the small box forms and where the card grows back
      const row = latest.current.draggableNodes.get(event.active.id)?.node.current;
      const box = row?.getBoundingClientRect();
      useDragUiStore
        .getState()
        .setGrab(box ? { x: origin.clientX - box.left, y: origin.clientY - box.top } : null);

      const follow = (x: number): void => {
        const drag = useDragUiStore.getState();
        if (drag.kind === 'none') return;
        const { droppableContainers, droppableRects } = latest.current;
        drag.setZone(
          dragZoneAt({
            x,
            edge: getSidebarEdge(droppableContainers.getEnabled(), droppableRects),
            sidebarVisible: useAppStore.getState().isSidebarVisible,
            kind: drag.kind,
            keyboard: drag.keyboard,
          })
        );
      };
      const onMove = (move: PointerEvent): void => follow(move.clientX);
      window.addEventListener('pointermove', onMove, true);
      stop.current = () => {
        window.removeEventListener('pointermove', onMove, true);
        stop.current = null;
      };
      follow(origin.clientX);
    },
    onDragEnd() {
      stop.current?.();
    },
    onDragCancel() {
      stop.current?.();
    },
  });

  useEffect(() => () => stop.current?.(), []);
  return null;
}
