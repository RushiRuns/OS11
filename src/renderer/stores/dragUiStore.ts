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
}

let landingCounter = 0;
let popTimer: ReturnType<typeof setTimeout> | null = null;

export const useDragUiStore = create<DragUiState>((set, get) => {
  const armExpiry = (): void => {
    if (popTimer) clearTimeout(popTimer);
    const token = get().popToken;
    popTimer = setTimeout(() => get().clearPop(token), POP_WAIT_MS);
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

    end: () =>
      set({
        kind: 'none',
        zone: 'none',
        keyboard: false,
        grab: null,
        overId: null,
        overGroupKey: null,
        overRefused: false,
      }),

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
