import React, { useState, useEffect } from 'react';
import { Button } from '../../components/Button/Button.js';
import { invoke } from '../../services/ipc.js';
import { IPC } from '@shared/ipc-channels.js';
import { ProjectMenuIcon } from '../projects/ProjectMenuIcons.js';
import { SettingSwitch } from './SettingSwitch.js';
import styles from './SettingsView.module.css';

export function PrivacySettings(): React.ReactElement {
  const [appLockEnabled, setAppLockEnabled] = useState(false);
  const [stealthMode, setStealthMode] = useState(false);
  const [isPinModalOpen, setIsPinModalOpen] = useState(false);
  const [pinInput, setPinInput] = useState('');
  const [pinConfirm, setPinConfirm] = useState('');
  const [pinError, setPinError] = useState('');
  const [trashDeletedMessage, setTrashDeletedMessage] = useState('');
  const [isResetConfirmOpen, setIsResetConfirmOpen] = useState(false);

  useEffect(() => {
    async function load() {
      try {
        const status = await invoke<{ isEnabled: boolean; isLocked: boolean }>(IPC.SECURITY.GET_STATUS);
        if (status) {
          setAppLockEnabled(status.isEnabled);
        }
        const res = await invoke<Record<string, unknown>>(IPC.SETTINGS.GET_ALL);
        if (res && typeof res.stealth_mode === 'boolean') {
          setStealthMode(res.stealth_mode);
        }
      } catch {
        // Defaults
      }
    }
    load();
  }, []);

  const handleToggleLock = async () => {
    if (!appLockEnabled) {
      // Opening modal to configure new PIN
      setPinInput('');
      setPinConfirm('');
      setPinError('');
      setIsPinModalOpen(true);
    } else {
      // Prompt or disable
      try {
        await invoke(IPC.SECURITY.SET_ENABLED, { enabled: false });
        setAppLockEnabled(false);
      } catch (err: unknown) {
        alert(err instanceof Error ? err.message : String(err));
      }
    }
  };

  const handleSavePin = async () => {
    if (pinInput.length < 4) {
      setPinError('PIN must be at least 4 digits');
      return;
    }
    if (pinInput !== pinConfirm) {
      setPinError('PIN entries do not match');
      return;
    }

    try {
      await invoke(IPC.SECURITY.SET_PIN, { pin: pinInput });
      setAppLockEnabled(true);
      setIsPinModalOpen(false);
      setPinInput('');
      setPinConfirm('');
      setPinError('');
    } catch (err: unknown) {
      setPinError(err instanceof Error ? err.message : 'Failed to save PIN');
    }
  };

  const handleLockNow = async () => {
    try {
      await invoke(IPC.SECURITY.LOCK);
      window.location.reload();
    } catch {
      // Ignore
    }
  };

  const handleStealthToggle = async () => {
    const next = !stealthMode;
    setStealthMode(next);
    await invoke(IPC.SETTINGS.SET, { key: 'stealth_mode', value: next });
  };

  const handleEmptyTrash = async () => {
    if (!window.confirm('Are you sure you want to permanently delete all items in Trash? This cannot be undone.')) {
      return;
    }
    try {
      const count = await invoke<number>(IPC.SETTINGS.EMPTY_TRASH);
      setTrashDeletedMessage(`Emptied trash (${count ?? 0} items permanently deleted).`);
      setTimeout(() => setTrashDeletedMessage(''), 4000);
    } catch {
      setTrashDeletedMessage('Failed to empty trash.');
    }
  };

  const handleFactoryReset = async () => {
    try {
      await invoke(IPC.SETTINGS.RESET);
      setIsResetConfirmOpen(false);
      window.location.reload();
    } catch {
      // Ignore
    }
  };

  return (
    <div>
      <div className={styles.sectionHeader}>
        <h2 className={styles.sectionTitle}>Privacy &amp; Lock</h2>
        <p className={styles.sectionDesc}>App lock, screen privacy and your data</p>
      </div>

      {/* App Lock */}
      <div className={styles.settingGroup}>
        <div className={styles.groupTitle}>App lock</div>

        <div className={styles.settingRow}>
          <div className={styles.settingInfo}>
            <div className={styles.settingLabel}>Passcode protection</div>
            <div className={styles.settingDescription}>
              Locks OS11 behind a PIN kept in the Windows keychain
            </div>
          </div>
          <div className={styles.settingControls}>
            {appLockEnabled && (
              <button type="button" className={styles.linkButton} onClick={handleLockNow}>
                Lock now
              </button>
            )}
            <button type="button" className={styles.rowButton} onClick={handleToggleLock}>
              {appLockEnabled ? 'Turn off' : 'Set up PIN'}
            </button>
          </div>
        </div>

        {isPinModalOpen && (
          <div className={styles.inlinePanel}>
            <div className={styles.inlinePanelTitle}>Set a new PIN</div>
            <input
              type="password"
              maxLength={6}
              placeholder="4-6 digit PIN"
              className={`${styles.textInput} ${styles.pinInput}`}
              value={pinInput}
              onChange={(e) => setPinInput(e.target.value.replace(/\D/g, ''))}
            />
            <input
              type="password"
              maxLength={6}
              placeholder="Confirm PIN"
              className={`${styles.textInput} ${styles.pinInput}`}
              value={pinConfirm}
              onChange={(e) => setPinConfirm(e.target.value.replace(/\D/g, ''))}
            />
            <Button variant="primary" size="sm" onClick={handleSavePin}>
              Save PIN
            </Button>
            <Button variant="ghost" size="sm" onClick={() => setIsPinModalOpen(false)}>
              Cancel
            </Button>

            {pinError && <div className={styles.errorMessage}>{pinError}</div>}
          </div>
        )}
      </div>

      {/* Stealth Mode */}
      <div className={styles.settingGroup}>
        <div className={styles.groupTitle}>Screen</div>

        <div className={styles.settingRow}>
          <div className={styles.settingInfo}>
            <div className={styles.settingLabel}>Stealth mode</div>
            <div className={styles.settingDescription}>
              Blurs task titles when the window is not in front
            </div>
          </div>
          <SettingSwitch label="Stealth mode" checked={stealthMode} onToggle={handleStealthToggle} onWord="Active" offWord="Off" />
        </div>
      </div>

      {/* Data Management */}
      <div className={styles.settingGroup}>
        <div className={styles.groupTitle}>Your data</div>

        <div className={styles.settingRow}>
          <div className={styles.settingInfo}>
            <div className={styles.settingLabel}>Empty trash</div>
            <div className={styles.settingDescription}>
              Permanently deletes every task in the trash
            </div>
          </div>
          <button type="button" className={styles.rowButton} onClick={handleEmptyTrash}>
            <ProjectMenuIcon name="trash" />
            Empty trash
          </button>
        </div>

        {trashDeletedMessage && <div className={styles.doneMessage}>{trashDeletedMessage}</div>}

        <div className={styles.settingRow}>
          <div className={styles.settingInfo}>
            <div className={styles.settingLabel}>Reset preferences</div>
            <div className={styles.settingDescription}>
              Settings, themes and modules go back to their defaults
            </div>
          </div>
          <button type="button" className={styles.dangerButton} onClick={() => setIsResetConfirmOpen(true)}>
            Reset all settings
          </button>
        </div>

        {isResetConfirmOpen && (
          <div className={styles.inlinePanel}>
            <span className={styles.inlinePanelTitle}>
              Are you sure? This will revert all appearance, shortcut, and module settings.
            </span>
            <Button variant="danger" size="sm" onClick={handleFactoryReset}>
              Confirm reset
            </Button>
            <Button variant="ghost" size="sm" onClick={() => setIsResetConfirmOpen(false)}>
              Cancel
            </Button>
          </div>
        )}
      </div>
    </div>
  );
}

export default PrivacySettings;
