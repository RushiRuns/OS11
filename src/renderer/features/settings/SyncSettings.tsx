import React, { useCallback, useEffect, useRef, useState } from 'react';
import { IPC } from '@shared/ipc-channels.js';
import type { SyncPairingView, SyncUiState } from '@shared/types/index.js';
import { invoke, on } from '../../services/ipc.js';
import { SyncSettingsView } from './SyncSettingsView.js';

/** Settings > Sync: asks the main process, listens for changes, and hands everything to the view. */
export function SyncSettings(): React.ReactElement {
  const [state, setState] = useState<SyncUiState | null>(null);
  const [pairing, setPairing] = useState<SyncPairingView | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [confirmingUnpair, setConfirmingUnpair] = useState<string | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const lastCode = useRef<string>('');

  const fail = useCallback((err: unknown) => setLoadError(err instanceof Error ? err.message : String(err)), []);

  const refreshPairing = useCallback(async () => {
    try {
      const next = await invoke<SyncPairingView>(IPC.SYNC.GET_PAIRING_CODE);
      // Not a new picture for the same code: the page would flicker on every change of state.
      const key = next.ok ? `${next.expiresAt}:${next.address}` : next.reason;
      if (key !== lastCode.current) {
        lastCode.current = key;
        setPairing(next);
      }
    } catch (err) {
      fail(err);
    }
  }, [fail]);

  useEffect(() => {
    let alive = true;
    invoke<SyncUiState>(IPC.SYNC.GET_STATE)
      .then((s) => alive && setState(s))
      .catch((err) => alive && fail(err));
    const stop = on(IPC.SYNC.STATE_CHANGED, (_event, payload) => {
      if (alive) setState(payload as SyncUiState);
    });
    return () => {
      alive = false;
      stop();
    };
  }, [fail]);

  // A new code is asked for whenever sync is running and something changed (a phone paired: the code was used up).
  const running = state?.running ?? false;
  const peerCount = state?.peers.length ?? 0;
  const noNetwork = state?.noNetwork ?? false;
  useEffect(() => {
    if (running) void refreshPairing();
    else {
      lastCode.current = '';
      setPairing(null);
    }
  }, [running, peerCount, noNetwork, refreshPairing]);

  // The clock for the countdown and "last synced"; only while sync is on.
  const expiresAt = pairing?.ok ? pairing.expiresAt : null;
  useEffect(() => {
    if (!state?.enabled) return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [state?.enabled]);
  useEffect(() => {
    // When the code runs out, ask for the one that replaced it.
    if (expiresAt !== null && now > expiresAt) void refreshPairing();
  }, [now, expiresAt, refreshPairing]);

  const toggle = async () => {
    if (!state) return;
    try {
      setLoadError(null);
      setState(await invoke<SyncUiState>(IPC.SYNC.SET_ENABLED, !state.enabled));
    } catch (err) {
      fail(err);
    }
  };

  const newCode = async () => {
    try {
      const next = await invoke<SyncPairingView>(IPC.SYNC.NEW_PAIRING_CODE);
      lastCode.current = next.ok ? `${next.expiresAt}:${next.address}` : next.reason;
      setPairing(next);
    } catch (err) {
      fail(err);
    }
  };

  const unpair = async (deviceId: string) => {
    try {
      setConfirmingUnpair(null);
      setState(await invoke<SyncUiState>(IPC.SYNC.UNPAIR, deviceId));
    } catch (err) {
      fail(err);
    }
  };

  const applyAnyway = async (deviceId: string) => {
    try {
      setState(await invoke<SyncUiState>(IPC.SYNC.APPLY_ANYWAY, deviceId));
    } catch (err) {
      fail(err);
    }
  };

  return (
    <SyncSettingsView
      state={state}
      pairing={pairing}
      now={now}
      loadError={loadError}
      confirmingUnpair={confirmingUnpair}
      onToggle={toggle}
      onNewCode={newCode}
      onAskUnpair={setConfirmingUnpair}
      onUnpair={unpair}
      onApplyAnyway={applyAnyway}
    />
  );
}

export default SyncSettings;
