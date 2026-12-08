import React from 'react';
import type { SyncPairingView, SyncUiState } from '@shared/types/index.js';
import { Button } from '../../components/Button/Button.js';
import { SettingSwitch } from './SettingSwitch.js';
import styles from './SettingsView.module.css';
import syncStyles from './SyncSettings.module.css';
import { describeDiscovery, describeLastSync, describeSwitch, formatCountdown, qrDisplaySize } from './syncFormat.js';

export interface SyncSettingsViewProps {
  /** Null until the first answer from the main process. */
  state: SyncUiState | null;
  pairing: SyncPairingView | null;
  /** Now, in ms: the page passes it so the countdown and "last synced" move. */
  now: number;
  /** Why the page could not even ask. */
  loadError: string | null;
  /** The phone whose "Unpair" was clicked and is waiting for a second click. */
  confirmingUnpair: string | null;
  onToggle: () => void;
  onNewCode: () => void;
  onAskUnpair: (deviceId: string | null) => void;
  onUnpair: (deviceId: string) => void;
  onApplyAnyway: (deviceId: string) => void;
}

/** Settings > Sync, as a picture of its inputs: no data fetching in here, so every state can be shown and tested. */
export function SyncSettingsView(props: SyncSettingsViewProps): React.ReactElement {
  const { state, pairing, now, loadError, confirmingUnpair } = props;

  return (
    <div>
      <div className={styles.sectionHeader}>
        <h2 className={styles.sectionTitle}>Sync</h2>
        <p className={styles.sectionDesc}>Your Android phone, over your home Wi-Fi</p>
      </div>

      <p className={syncStyles.about}>
        Keeps your tasks the same on this computer and in the OS11 app on your Android phone. It happens over your home Wi-Fi: nothing goes
        through the internet or any cloud.
      </p>

      {loadError && <div className={syncStyles.notice}>Sync could not be reached: {loadError}</div>}
      {!state && !loadError && <div className={syncStyles.hint}>Loading…</div>}

      {state && (
        <>
          <div className={styles.settingGroup}>
            <div className={styles.groupTitle}>Sync</div>
            <div className={styles.settingRow}>
              <div className={styles.settingInfo}>
                <div className={styles.settingLabel}>Sync with your phone</div>
                <div className={styles.settingDescription}>{describeSwitch(state)}</div>
              </div>
              <SettingSwitch label="Sync with your phone" checked={state.enabled} disabled={state.busy} onToggle={props.onToggle} />
            </div>
            {state.error && (
              <div className={syncStyles.notice} role="alert">
                Sync could not start: {state.error}
              </div>
            )}
            {state.certificateReplacedBecause && (
              <div className={syncStyles.notice}>
                This computer made a new security certificate ({state.certificateReplacedBecause}). Phones paired before must be paired again.
              </div>
            )}
          </div>

          {state.running && (
            <div className={styles.settingGroup}>
              <div className={styles.groupTitle}>Pair a phone</div>
              {state.noNetwork || !pairing || !pairing.ok ? (
                <div className={styles.settingRow}>
                  <div className={styles.settingInfo}>
                    <div className={styles.settingLabel}>No code to show</div>
                    <div className={styles.settingDescription}>
                      {state.noNetwork || (pairing && !pairing.ok && pairing.reason === 'no_network')
                        ? 'This computer is not connected to a network. Connect to your Wi-Fi and the code will appear here.'
                        : 'Getting the code…'}
                    </div>
                  </div>
                </div>
              ) : (
                <div className={`${styles.settingRow} ${syncStyles.pairRow}`}>
                  <img
                    className={syncStyles.qr}
                    alt="QR code for pairing your phone"
                    width={qrDisplaySize(pairing.svg)}
                    height={qrDisplaySize(pairing.svg)}
                    src={`data:image/svg+xml;utf8,${encodeURIComponent(pairing.svg)}`}
                  />
                  <div className={syncStyles.steps}>
                    <ol>
                      <li>Make sure your phone is on the same Wi-Fi as this computer.</li>
                      <li>On your phone, open OS11, go to Settings, and find Sync.</li>
                      <li>Scan this code.</li>
                    </ol>
                    <div className={syncStyles.hint}>
                      The code works once. It stops working {formatCountdown(pairing.expiresAt, now) === 'expired' ? 'now' : `in ${formatCountdown(pairing.expiresAt, now)}`}.
                    </div>
                    <div>
                      <Button variant="ghost" size="sm" onClick={props.onNewCode}>
                        New code
                      </Button>
                    </div>
                    <div className={syncStyles.hint}>
                      The phone connects to {pairing.address}.
                      {state.fingerprintShort && ` Security check: this computer’s certificate starts with ${state.fingerprintShort}.`}
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}

          {state.enabled && (
            <div className={styles.settingGroup}>
              <div className={styles.groupTitle}>Paired phones</div>
              {state.peers.length === 0 ? (
                <div className={styles.settingRow}>
                  <div className={styles.settingInfo}>
                    <div className={styles.settingDescription}>No phone is paired yet.</div>
                  </div>
                </div>
              ) : (
                state.peers.map((peer) => (
                  <div key={peer.id} className={styles.settingRow}>
                    <div className={styles.settingInfo}>
                      <div className={styles.settingLabel}>
                        {peer.name}
                        <span className={peer.connected ? syncStyles.dotOn : syncStyles.dotOff} aria-hidden="true" />
                        <span className={syncStyles.connection}>{peer.connected ? 'Connected now' : 'Not connected'}</span>
                      </div>
                      <div className={styles.settingDescription}>Last synced: {describeLastSync(peer.lastSyncedAt, now)}</div>
                      {peer.clockWarning && (
                        <div className={syncStyles.warning} role="alert">
                          {peer.clockWarning}
                        </div>
                      )}
                      {peer.applyingAnyway && <div className={syncStyles.hint}>Accepting this phone’s changes until it disconnects.</div>}
                    </div>
                    <div className={syncStyles.actions}>
                      {peer.clockWarning && !peer.applyingAnyway && (
                        <Button variant="ghost" size="sm" onClick={() => props.onApplyAnyway(peer.id)}>
                          Apply anyway
                        </Button>
                      )}
                      {confirmingUnpair === peer.id ? (
                        <>
                          <Button variant="danger" size="sm" onClick={() => props.onUnpair(peer.id)}>
                            Unpair
                          </Button>
                          <Button variant="ghost" size="sm" onClick={() => props.onAskUnpair(null)}>
                            Keep
                          </Button>
                        </>
                      ) : (
                        <Button variant="ghost" size="sm" onClick={() => props.onAskUnpair(peer.id)}>
                          Unpair…
                        </Button>
                      )}
                    </div>
                  </div>
                ))
              )}
              {confirmingUnpair && <div className={syncStyles.hint}>An unpaired phone has to scan a new code before it can sync again. Nothing is deleted on either side.</div>}
            </div>
          )}

          {state.running && (
            <div className={styles.settingGroup}>
              <div className={styles.groupTitle}>Details</div>
              <div className={styles.settingRow}>
                <div className={styles.settingInfo}>
                  <div className={styles.settingLabel}>Finding this computer</div>
                  <div className={styles.settingDescription}>{describeDiscovery(state.discovery)}</div>
                </div>
              </div>
              {state.waitingChanges > 0 && (
                <div className={styles.settingRow}>
                  <div className={styles.settingInfo}>
                    <div className={styles.settingLabel}>
                      {state.waitingChanges} {state.waitingChanges === 1 ? 'change is' : 'changes are'} waiting
                    </div>
                    <div className={styles.settingDescription}>
                      They refer to something from your phone that has not arrived yet, and are applied when it does. After 14 days they are dropped.
                    </div>
                  </div>
                </div>
              )}
              {state.rejectedChanges > 0 && (
                <div className={styles.settingRow}>
                  <div className={styles.settingInfo}>
                    <div className={styles.settingLabel}>
                      {state.rejectedChanges} {state.rejectedChanges === 1 ? 'change' : 'changes'} could not be applied
                    </div>
                    <div className={styles.settingDescription}>
                      Your phone sent {state.rejectedChanges === 1 ? 'something' : 'things'} this computer could not accept. Everything else was applied.
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}
        </>
      )}
    </div>
  );
}

export default SyncSettingsView;
