import React, { useLayoutEffect, useRef } from 'react';
import { TaskRowDragOverlay } from '../../features/tasks/TaskRowDragOverlay.js';
import {
  prefersReducedMotion,
  readCssNumber,
  readCssText,
  type DragRect,
} from '../../features/tasks/dragRules.js';
import { useDragUiStore, type DragLandingState } from '../../stores/dragUiStore.js';
import styles from './DragLanding.module.css';

/** How far the card has to move to reach the middle of the row it lands on */
export function slideOffset(card: DragRect, row: DragRect): { x: number; y: number } {
  return {
    x: row.left + row.width / 2 - (card.left + card.width / 2),
    y: row.top + row.height / 2 - (card.top + card.height / 2),
  };
}

function findRow(targetId: string | null): HTMLElement | null {
  if (!targetId) return null;
  return document.querySelector<HTMLElement>(`[data-drop-id="${targetId.replace(/"/g, '\\"')}"]`);
}

/**
 * Plays what the card does once the pointer has let go. dnd-kit removes its own card at that
 * moment, so this keeps a copy of it, outside the drag layer, until it has slid into the row, grown
 * back or faded, and then tells the store, which lets the number on the row pop.
 */
export function DragLanding(): React.ReactElement | null {
  const landing = useDragUiStore((state) => state.landing);
  const boxRef = useRef<HTMLDivElement>(null);
  const id = landing?.id;
  const mode = landing?.mode;

  useLayoutEffect(() => {
    const box = boxRef.current;
    const current = useDragUiStore.getState().landing;
    if (!box || !current || current.id !== id) return;

    // Where the card was, which changes with every drop
    box.style.left = `${current.rect.left}px`;
    box.style.top = `${current.rect.top}px`;
    box.style.width = `${current.rect.width}px`;
    box.style.height = `${current.rect.height}px`;

    const finish = (): void => useDragUiStore.getState().finishLanding(current.id);
    const animation = playLanding(box, current);
    if (!animation) {
      if (current.mode !== 'wait') finish();
      return;
    }
    if (current.mode === 'wait') return () => animation.cancel();

    let cancelled = false;
    void animation.finished.then(
      () => {
        if (!cancelled) finish();
      },
      () => undefined
    );
    return () => {
      cancelled = true;
      animation.cancel();
    };
  }, [id, mode]);

  if (!landing) return null;
  return (
    <div ref={boxRef} className={styles.landing} aria-hidden="true">
      <TaskRowDragOverlay
        task={landing.task}
        subtaskCount={landing.subtaskCount}
        shrunk={landing.shrunk}
        landing
      />
    </div>
  );
}

function playLanding(box: HTMLElement, landing: DragLandingState): Animation | null {
  if (typeof box.animate !== 'function') return null;
  const start = landing.startTransform && landing.startTransform !== 'none' ? landing.startTransform : 'none';
  const easing = readCssText(box, '--ease-out', 'ease-out');
  const reduced = prefersReducedMotion();
  const fadeMs = reduced ? 0 : readCssNumber(box, '--motion-drag-fade', 250);
  const dropMs = reduced ? 0 : readCssNumber(box, '--motion-drag-drop', 280);
  const growMs = reduced ? 0 : readCssNumber(box, '--motion-drag-shrink', 400);

  switch (landing.mode) {
    case 'wait':
      // Held where it is while a question is open
      return box.animate([{ transform: start }, { transform: start }], {
        duration: 1,
        fill: 'forwards',
      });
    case 'fade':
      return box.animate([{ opacity: 1, transform: start }, { opacity: 0, transform: start }], {
        duration: fadeMs,
        easing,
        fill: 'forwards',
      });
    case 'back':
      return box.animate([{ opacity: 1, transform: start }, { opacity: 0, transform: 'none' }], {
        duration: growMs,
        easing,
        fill: 'forwards',
      });
    case 'slide': {
      const row = findRow(landing.targetId);
      if (!row) {
        return box.animate([{ opacity: 1, transform: start }, { opacity: 0, transform: start }], {
          duration: fadeMs,
          easing,
          fill: 'forwards',
        });
      }
      const rowBox = row.getBoundingClientRect();
      // The card as it looks now, so that the slide starts from where the box is
      box.style.transform = start === 'none' ? '' : start;
      const now = box.getBoundingClientRect();
      box.style.transform = '';
      const offset = slideOffset(
        { left: now.left, top: now.top, width: now.width, height: now.height },
        { left: rowBox.left, top: rowBox.top, width: rowBox.width, height: rowBox.height }
      );
      const end = `translate(${offset.x}px, ${offset.y}px) ${start === 'none' ? '' : start}`.trim();
      return box.animate(
        [
          { opacity: 1, transform: start },
          { opacity: 0, transform: end },
        ],
        { duration: dropMs, easing, fill: 'forwards' }
      );
    }
  }
}

/** The card as it is the moment the pointer lets go of it, or null when it is not on screen */
export interface CapturedCard {
  rect: DragRect;
  startTransform: string;
  shrunk: boolean;
}

/**
 * Reads the floating card from the page. Its box is the one the drag layer's holder has (the card
 * itself may be shrunk by then), and the transform it has now carries the shrink.
 */
export function captureDragCard(): CapturedCard | null {
  if (typeof document === 'undefined') return null;
  const card = document.querySelector<HTMLElement>('[data-drag-card="live"]');
  const holder = card?.parentElement;
  if (!card || !holder) return null;
  const box = holder.getBoundingClientRect();
  return {
    rect: { left: box.left, top: box.top, width: card.offsetWidth, height: card.offsetHeight },
    startTransform: getComputedStyle(card).transform,
    shrunk: card.dataset.shrunk === 'true',
  };
}
