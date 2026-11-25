/**
 * Runs one function component without a DOM, so a test can read what it renders, click its handlers
 * and let time pass while it stays mounted. Use it by replacing React's hooks in the test file:
 *
 *   vi.mock('react', async (importOriginal) =>
 *     (await import('../helpers/hook-harness.js')).withHarnessHooks(await importOriginal()));
 *
 * Child components are not rendered: their elements stay in the tree with their props, which is what
 * the tests look at.
 */
import type { ReactElement, ReactNode } from 'react';

type Effect = () => void | (() => void);

interface Slot {
  value?: unknown;
  deps?: unknown[];
  cleanup?: void | (() => void);
}

interface Instance {
  slots: Slot[];
  cursor: number;
  effects: Array<{ slot: Slot; effect: Effect }>;
  dirty: boolean;
  busy: boolean;
  update: () => void;
}

let current: Instance | null = null;

function nextSlot(): { instance: Instance; slot: Slot; isNew: boolean } {
  if (!current) throw new Error('A hook ran outside mount()');
  const index = current.cursor++;
  const isNew = index >= current.slots.length;
  if (isNew) current.slots.push({});
  return { instance: current, slot: current.slots[index]!, isNew };
}

const changed = (before: unknown[] | undefined, after: unknown[] | undefined): boolean =>
  !before || !after || before.length !== after.length || after.some((d, i) => !Object.is(d, before[i]));

function useState<T>(initial: T | (() => T)): [T, (next: T | ((prev: T) => T)) => void] {
  const { instance, slot, isNew } = nextSlot();
  if (isNew) slot.value = typeof initial === 'function' ? (initial as () => T)() : initial;
  const set = (next: T | ((prev: T) => T)) => {
    const value = typeof next === 'function' ? (next as (prev: T) => T)(slot.value as T) : next;
    if (Object.is(value, slot.value)) return;
    slot.value = value;
    instance.dirty = true;
    instance.update();
  };
  return [slot.value as T, set];
}

function useMemo<T>(factory: () => T, deps?: unknown[]): T {
  const { slot, isNew } = nextSlot();
  if (isNew || changed(slot.deps, deps)) {
    slot.value = factory();
    slot.deps = deps;
  }
  return slot.value as T;
}

function useCallback<T>(callback: T, deps?: unknown[]): T {
  return useMemo(() => callback, deps);
}

function useRef<T>(initial: T): { current: T } {
  return useMemo(() => ({ current: initial }), []);
}

function useEffect(effect: Effect, deps?: unknown[]): void {
  const { instance, slot, isNew } = nextSlot();
  if (isNew || changed(slot.deps, deps)) {
    slot.deps = deps;
    instance.effects.push({ slot, effect });
  }
}

export function withHarnessHooks(actual: Record<string, unknown>): Record<string, unknown> {
  const hooks = { useState, useMemo, useCallback, useRef, useEffect, useLayoutEffect: useEffect };
  return { ...actual, ...hooks, default: { ...(actual.default as object), ...hooks } };
}

export function mount<P>(Component: (props: P) => ReactNode, props: P) {
  let tree: ReactNode = null;
  const instance: Instance = {
    slots: [],
    cursor: 0,
    effects: [],
    dirty: true,
    busy: false,
    update: () => {
      if (instance.busy) return;
      instance.busy = true;
      try {
        while (instance.dirty) {
          instance.dirty = false;
          instance.cursor = 0;
          current = instance;
          tree = Component(props);
          current = null;
          for (const { slot, effect } of instance.effects.splice(0)) {
            slot.cleanup?.();
            slot.cleanup = effect();
          }
        }
      } finally {
        current = null;
        instance.busy = false;
      }
    },
  };
  instance.update();

  return {
    get tree() {
      return tree;
    },
    unmount: () => instance.slots.forEach((slot) => slot.cleanup?.()),
  };
}

type AnyElement = ReactElement<Record<string, any>>;

const isElement = (node: unknown): node is AnyElement =>
  typeof node === 'object' && node !== null && 'props' in node && 'type' in node;

/** Every element in the tree (the node itself included) that matches. */
export function findAll(node: unknown, matches: (element: AnyElement) => boolean): AnyElement[] {
  if (Array.isArray(node)) return node.flatMap((child) => findAll(child, matches));
  if (!isElement(node)) return [];
  return [...(matches(node) ? [node] : []), ...findAll(node.props.children, matches)];
}

/** The text the elements under this node would show. */
export function textOf(node: unknown): string {
  if (typeof node === 'string' || typeof node === 'number') return String(node);
  if (Array.isArray(node)) return node.map(textOf).join('');
  return isElement(node) ? textOf(node.props.children) : '';
}
