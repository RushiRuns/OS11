import React, { useState, useEffect } from 'react';
import { invoke } from '../../services/ipc.js';
import { IPC } from '@shared/ipc-channels.js';
import type { SystemInfo } from '@shared/types/index.js';
import styles from './SettingsView.module.css';

export function AdvancedSettings(): React.ReactElement {
  const [sysInfo, setSysInfo] = useState<SystemInfo | null>(null);
  const [memoryMessage, setMemoryMessage] = useState('');

  useEffect(() => {
    async function load() {
      try {
        const info = await invoke<SystemInfo>(IPC.SYSTEM.GET_INFO);
        if (info) setSysInfo(info);
      } catch {
        // Defaults
      }
    }
    load();
  }, []);

  const handleTrimMemory = async () => {
    try {
      await invoke(IPC.APP.TRIM_MEMORY);
      setMemoryMessage('Memory trimmed successfully.');
      setTimeout(() => setMemoryMessage(''), 3000);
    } catch {
      setMemoryMessage('Memory trim not available.');
    }
  };

  return (
    <div>
      <div className={styles.sectionHeader}>
        <h2 className={styles.sectionTitle}>Advanced</h2>
        <p className={styles.sectionDesc}>Versions, memory and developer tools</p>
      </div>

      <div className={styles.settingGroup}>
        <div className={styles.groupTitle}>This app</div>

        <div className={styles.settingRow}>
          <div className={styles.settingInfo}>
            <div className={styles.settingLabel}>OS11 version</div>
            <div className={styles.settingDescription}>Desktop release build</div>
          </div>
          <span className={styles.settingValue}>
            {sysInfo?.version ?? '0.1.0'}
          </span>
        </div>

        <div className={styles.settingRow}>
          <div className={styles.settingInfo}>
            <div className={styles.settingLabel}>Electron</div>
            <div className={styles.settingDescription}>Chromium {sysInfo?.chrome ?? '132'} · Node.js {sysInfo?.node ?? '20'}</div>
          </div>
          <span className={styles.settingValue}>
            {sysInfo?.electron ?? '34.3.0'}
          </span>
        </div>

        <div className={styles.settingRow}>
          <div className={styles.settingInfo}>
            <div className={styles.settingLabel}>Database</div>
            <div className={styles.settingDescription}>SQLite 3 on this computer, WAL mode</div>
          </div>
          <span className={styles.doneMessage}>
            Optimal
          </span>
        </div>
      </div>

      <div className={styles.settingGroup}>
        <div className={styles.groupTitle}>Memory</div>

        <div className={styles.settingRow}>
          <div className={styles.settingInfo}>
            <div className={styles.settingLabel}>Trim memory</div>
            <div className={styles.settingDescription}>
              Releases cached memory
            </div>
          </div>
          <button type="button" className={styles.rowButton} onClick={handleTrimMemory}>
            Trim now
          </button>
        </div>

        {memoryMessage && <div className={styles.doneMessage}>{memoryMessage}</div>}
      </div>

      <div className={styles.settingGroup}>
        <div className={styles.groupTitle}>Developer</div>

        <div className={styles.settingRow}>
          <div className={styles.settingInfo}>
            <div className={styles.settingLabel}>Developer tools</div>
            <div className={styles.settingDescription}>
              F12 or Ctrl + Shift + I
            </div>
          </div>
          <button
            type="button"
            className={styles.rowButton}
            onClick={async () => {
              try {
                await invoke(IPC.APP.TOGGLE_DEV_TOOLS);
              } catch {
                // ignore
              }
            }}
          >
            Open or close
          </button>
        </div>
      </div>
    </div>
  );
}

export default AdvancedSettings;
