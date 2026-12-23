import { useMemo } from 'react';
import { create } from 'zustand';
import type { Task } from '@shared/types/task.js';
import {
  shouldShrink,
  type DragGrab,
  type DragKind,
  type DragRect,
  type DragZone,
} from '../features/tasks/dragRules.js';

/** What the card does after the pointer lets go */
export type LandingMode =
  /** Slides into the sidebar row it was dropped on, and fades */
  | 'slide'
  /** Fades where it is (Esc, a drop on nothing, a row that refuses) */
  | 'fade'
  /** Waits on the row while a question is open */
  | 'wait'
  /** Grows back to a card and fades (the question was cancelled) */
  | 'back';

export interface DragLandingInput {
  mode: LandingMode;
  task: Task;
  subtaskCount?: { completed: number; total: number };
  /** The card's own box, as it would be unshrunk */
  rect: DragRect;
  /** The transform the card had at the moment the pointer let go ("none" when it was whole) */
  startTransform: string;
  /** True when the card was the small box */
  shrunk: boolean;
  /** Where the card was held, so that it can grow back around the same point */
  grab: DragGrab | null;
  /** The drop id of the row it lands on */
  targetId: string | null;
}

export interface DragLandingState extends DragLandingInput {
  id: number;
}

/** Whether the number on a row waits for the box to land, or the box has landed */
export type PopPhase = 'waiting' | 'landed';

const POP_WAIT_MS = 2500;

/** How a carried task's subtasks are folded away while it is carried */
export type FoldPhase =
  /** The rows are still in the list, marked folded: they shrink to nothing and are not drop targets */
  | 'shrinking'
  /** The rows have left the list, so every drop target is measured again */
  | 'removed'
  /** The rows are back, still folded for one frame, and open on the next */
  | 'opening';

export interface FoldState {
  /** The task that is carried */
  parentId: string;
  /** The rows below it that were in the list at the grab, in list order */
  ids: string[];
  phase: FoldPhase;
  token: number;
}

/** A little longer than the fold animation (--motion-slow, 280 ms) */
const FOLD_SHRINK_MS = 300;
/** A fold that nobody released (a drag that ended in a way no list heard of) lets go by itself */
const FOLD_SAFETY_MS = 10000;

export interface DragUiState {
  kind: DragKind;
  zone: DragZone;
  keyboard: boolean;
  grab: DragGrab | null;
  /** The drop under the pointer, as dnd-kit names it */
  overId: string | null;
  /** For a view whose drops belong to groups: the key of the group under the pointer */
  overGroupKey: string | null;
  /** True when the row under the pointer does not take the task */
  overRefused: boolean;
  landing: DragLandingState | null;
  /** The subtasks of the carried task, folded away; it outlives `end()` until a list releases it */
  fold: FoldState | null;
  popId: string | null;
  popPhase: PopPhase | null;
  popToken: number;

  begin: (input: { kind: DragKind; keyboard: boolean; grab: DragGrab | null }) => void;
  setZone: (zone: DragZone) => void;
  /** Where the card was held, known once dnd-kit has measured the row that was picked up */
  setGrab: (grab: DragGrab | null) => void;
  setOver: (overId: string | null, groupKey: string | null, refused: boolean) => void;
  /** Ends the drag. A landing and a number pop that are still playing carry on. */
  end: () => void;
  beginLanding: (input: DragLandingInput) => void;
  setLandingMode: (mode: LandingMode) => void;
  finishLanding: (id: number) => void;
  /** The task is on its row with no box to wait for (a drop with the keyboard) */
  landNow: (targetId: string) => void;
  clearPop: (token: number) => void;
  /** Folds the rows below the carried task away. A list that has no rows to fold does not call it. */
  beginFold: (parentId: string, ids: string[]) => void;
  /** Brings the rows back: under the task's new place after a drop, or where they were after Esc */
  releaseFold: () => void;
}

let landingCounter = 0;
let foldCounter = 0;
let popTimer: ReturnType<typeof setTimeout> | null = null;
let foldTimer: ReturnType<typeof setTimeout> | null = null;

/** Runs after the browser has drawn a frame; where there are no frames (tests) after a short wait */
function afterNextFrame(run: () => void): void {
  let done = false;
  const once = (): void => {
    if (done) return;
    done = true;
    run();
  };
  if (typeof requestAnimationFrame === 'function') {
    requestAnimationFrame(() => requestAnimationFrame(once));
  }
  setTimeout(once, 120);
}

export const useDragUiStore = create<DragUiState>((set, get) => {
  const armExpiry = (): void => {
    if (popTimer) clearTimeout(popTimer);
    const token = get().popToken;
    popTimer = setTimeout(() => get().clearPop(token), POP_WAIT_MS);
  };

  const armFoldTimer = (ms: number, run: () => void): void => {
    if (foldTimer) clearTimeout(foldTimer);
    foldTimer = setTimeout(run, ms);
  };

  return {
    kind: 'none',
    zone: 'none',
    keyboard: false,
    grab: null,
    overId: null,
    overGroupKey: null,
    overRefused: false,
    landing: null,
    fold: null,
    popId: null,
    popPhase: null,
    popToken: 0,

    begin: ({ kind, keyboard, grab }) =>
      set({
        kind,
        keyboard,
        grab,
        zone: 'main',
        overId: null,
        overGroupKey: null,
        overRefused: false,
      }),

    setZone: (zone) => {
      if (get().zone !== zone) set({ zone });
    },

    setGrab: (grab) => set({ grab }),

    setOver: (overId, overGroupKey, overRefused) => {
      const state = get();
      if (
        state.overId === overId &&
        state.overGroupKey === overGroupKey &&
        state.overRefused === overRefused
      ) {
        return;
      }
      set({ overId, overGroupKey, overRefused });
    },

    end: () => {
      set({
        kind: 'none',
        zone: 'none',
        keyboard: false,
        grab: null,
        overId: null,
        overGroupKey: null,
        overRefused: false,
      });
      // The lists release the fold themselves once the drop is saved; this only catches a drag that
      // ended where no list was listening
      if (get().fold) armFoldTimer(FOLD_SAFETY_MS, () => get().releaseFold());
    },

    beginLanding: (input) => {
      landingCounter += 1;
      const arms = input.mode === 'slide' || input.mode === 'wait';
      set((state) => ({
        landing: { ...input, id: landingCounter },
        popId: arms ? input.targetId : null,
        popPhase: arms && input.targetId ? 'waiting' : null,
        popToken: arms ? state.popToken + 1 : state.popToken,
      }));
      if (arms) armExpiry();
    },

    setLandingMode: (mode) => {
      const landing = get().landing;
      if (!landing) return;
      const arms = mode === 'slide' || mode === 'wait';
      set((state) => ({
        landing: { ...landing, mode, shrunk: mode === 'back' ? false : landing.shrunk },
        popId: arms ? landing.targetId : null,
        popPhase: arms && landing.targetId ? 'waiting' : null,
        popToken: arms ? state.popToken + 1 : state.popToken,
      }));
      if (arms) armExpiry();
    },

    finishLanding: (id) => {
      const landing = get().landing;
      if (!landing || landing.id !== id) return;
      if (landing.mode === 'slide' && landing.targetId) {
        set((state) => ({
          landing: null,
          popId: landing.targetId,
          popPhase: 'landed',
          popToken: state.popToken + 1,
        }));
        armExpiry();
        return;
      }
      // A box that only fades (Esc, a refused row, a keyboard drop) has no pop of its own to clear
      set({ landing: null });
    },

    landNow: (targetId) => {
      set((state) => ({ popId: targetId, popPhase: 'landed', popToken: state.popToken + 1 }));
      armExpiry();
    },

    clearPop: (token) => {
      if (get().popToken !== token) return;
      set({ popId: null, popPhase: null });
    },

    beginFold: (parentId, ids) => {
      if (ids.length === 0) return;
      foldCounter += 1;
      const token = foldCounter;
      set({ fold: { parentId, ids, phase: 'shrinking', token } });
      armFoldTimer(FOLD_SHRINK_MS, () => {
        const fold = get().fold;
        if (fold && fold.token === token && fold.phase === 'shrinking') {
          set({ fold: { ...fold, phase: 'removed' } });
        }
      });
    },

    releaseFold: () => {
      const fold = get().fold;
      if (!fold || fold.phase === 'opening') return;
      if (foldTimer) clearTimeout(foldTimer);
      foldTimer = null;
      set({ fold: { ...fold, phase: 'opening' } });
      afterNextFrame(() => {
        const now = get().fold;
        if (now && now.token === fold.token) set({ fold: null });
      });
    },
  };
});

/** True while the row with this drop id is the one the card is over, and it takes the task */
export function useDropLit(droppableId: string | undefined): boolean {
  return useDragUiStore(
    (state) =>
      Boolean(droppableId) &&
      state.zone === 'sidebar' &&
      state.overId === droppableId &&
      !state.overRefused
  );
}

/** True while the card should be the small box */
export function useCardShrunk(): boolean {
  return useDragUiStore((state) =>
    shouldShrink({
      zone: state.zone,
      keyboard: state.keyboard,
      overId: state.overId,
      refused: state.overRefused,
    })
  );
}

/** Where the number of the row with this drop id is in its pop, or null when it has none */
export function usePopPhase(droppableId: string | undefined): PopPhase | null {
  return useDragUiStore((state) =>
    droppableId && state.popId === droppableId ? state.popPhase : null
  );
}

/**
 * The part of the window the pointer is over, for a view that dims and clears its own areas. A time
 * block drag has no dark layer, so it has no areas either.
 */
export function useAreaZone(): DragZone {
  return useDragUiStore((state) => (state.kind === 'block' ? 'none' : state.zone));
}

/** The rows that are folded right now, and the rows that are out of the list altogether */
export function useFoldedIds(): { folded: ReadonlySet<string>; removed: ReadonlySet<string> } {
  const fold = useDragUiStore((state) => state.fold);
  return useMemo(() => {
    if (!fold) return { folded: EMPTY_IDS, removed: EMPTY_IDS };
    const ids = new Set(fold.ids);
    return fold.phase === 'removed' ? { folded: EMPTY_IDS, removed: ids } : { folded: ids, removed: EMPTY_IDS };
  }, [fold]);
}

const EMPTY_IDS: ReadonlySet<string> = new Set<string>();
