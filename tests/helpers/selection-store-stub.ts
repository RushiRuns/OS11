/**
 * The real selection store, readable without React, for tests that run a component in the hook harness:
 *
 *   vi.mock('../../src/renderer/stores/selectionStore.js', async (importOriginal) =>
 *     (await import('../helpers/selection-store-stub.js')).withPlainSelectionStore(await importOriginal()));
 */
import type * as SelectionStore from '../../src/renderer/stores/selectionStore.js';

export function withPlainSelectionStore(actual: unknown): Record<string, unknown> {
  const real = actual as typeof SelectionStore;
  const useSelectionStore = Object.assign(
    <T>(select: (state: ReturnType<typeof real.useSelectionStore.getState>) => T): T =>
      select(real.useSelectionStore.getState()),
    real.useSelectionStore
  );
  return { ...real, useSelectionStore };
}
