import React, { useState, useEffect } from 'react';
import { invoke } from '../../services/ipc.js';
import { IPC } from '@shared/ipc-channels.js';
import { playPomodoroSound } from '../../utils/audio.js';
import { ProjectMenuIcon } from '../projects/ProjectMenuIcons.js';
import { SettingSwitch } from './SettingSwitch.js';
import styles from './SettingsView.module.css';

export function NotificationSettings(): React.ReactElement {
  const [quietHoursEnabled, setQuietHoursEnabled] = useState(false);
  const [quietHoursStart, setQuietHoursStart] = useState('22:00');
  const [quietHoursEnd, setQuietHoursEnd] = useState('08:00');
  const [notificationSound, setNotificationSound] = useState('chime');
  const [remindersEnabled, setRemindersEnabled] = useState(true);
  const [briefingEnabled, setBriefingEnabled] = useState(true);
  const [pomodoroAlerts, setPomodoroAlerts] = useState(true);

  useEffect(() => {
    async function load() {
      try {
        const res = await invoke<Record<string, unknown>>(IPC.SETTINGS.GET_ALL);
        if (res) {
          if (typeof res.quiet_hours_enabled === 'boolean') setQuietHoursEnabled(res.quiet_hours_enabled);
          if (typeof res.quiet_hours_start === 'string') setQuietHoursStart(res.quiet_hours_start);
          if (typeof res.quiet_hours_end === 'string') setQuietHoursEnd(res.quiet_hours_end);
          if (typeof res.notification_sound === 'string') setNotificationSound(res.notification_sound);
          if (typeof res.alerts_reminders === 'boolean') setRemindersEnabled(res.alerts_reminders);
          if (typeof res.alerts_pomodoro === 'boolean') setPomodoroAlerts(res.alerts_pomodoro);
        }
      } catch {
        // Defaults
      }
    }
    load();
  }, []);

  const handleQuietToggle = async () => {
    const next = !quietHoursEnabled;
    setQuietHoursEnabled(next);
    await invoke(IPC.SETTINGS.SET, { key: 'quiet_hours_enabled', value: next });
  };

  const saveAlerts = async (key: 'alerts_reminders' | 'alerts_pomodoro', next: boolean) => {
    (key === 'alerts_reminders' ? setRemindersEnabled : setPomodoroAlerts)(next);
    await invoke(IPC.SETTINGS.SET, { key, value: next });
  };

  const handleSoundChange = async (val: string) => {
    setNotificationSound(val);
    await invoke(IPC.SETTINGS.SET, { key: 'notification_sound', value: val });
  };

  const handleTestSound = () => {
    playPomodoroSound(notificationSound as 'chime');
  };

  return (
    <div>
      <div className={styles.sectionHeader}>
        <h2 className={styles.sectionTitle}>Notifications</h2>
        <p className={styles.sectionDesc}>Quiet hours, alerts and sound</p>
      </div>

      {/* Quiet Hours */}
      <div className={styles.settingGroup}>
        <div className={styles.groupTitle}>Quiet hours</div>

        <div className={styles.settingRow}>
          <div className={styles.settingInfo}>
            <div className={styles.settingLabel}>Scheduled quiet hours</div>
            <div className={styles.settingDescription}>Mutes everything that is not critical while you sleep or focus</div>
          </div>
          <SettingSwitch label="Scheduled quiet hours" checked={quietHoursEnabled} onToggle={handleQuietToggle} />
        </div>

        {quietHoursEnabled && (
          <div className={styles.settingRow}>
            <div className={styles.settingInfo}>
              <div className={styles.settingLabel}>Hours</div>
              <div className={styles.settingDescription}>When quiet hours begin and end</div>
            </div>
            <div className={styles.settingControls}>
              <input
                type="time"
                className={styles.selectInput}
                value={quietHoursStart}
                onChange={async (e) => {
                  setQuietHoursStart(e.target.value);
                  await invoke(IPC.SETTINGS.SET, { key: 'quiet_hours_start', value: e.target.value });
                }}
              />
              <span className={styles.settingValue}>to</span>
              <input
                type="time"
                className={styles.selectInput}
                value={quietHoursEnd}
                onChange={async (e) => {
                  setQuietHoursEnd(e.target.value);
                  await invoke(IPC.SETTINGS.SET, { key: 'quiet_hours_end', value: e.target.value });
                }}
              />
            </div>
          </div>
        )}
      </div>

      {/* Category Toggles */}
      <div className={styles.settingGroup}>
        <div className={styles.groupTitle}>Alerts</div>

        <div className={styles.settingRow}>
          <div className={styles.settingInfo}>
            <div className={styles.settingLabel}>Reminders and due dates</div>
            <div className={styles.settingDescription}>When something is due</div>
          </div>
          <SettingSwitch
            label="Reminders and due dates"
            checked={remindersEnabled}
            onToggle={() => saveAlerts('alerts_reminders', !remindersEnabled)}
            onWord="On"
            offWord="Off"
          />
        </div>

        <div className={styles.settingRow}>
          <div className={styles.settingInfo}>
            <div className={styles.settingLabel}>Morning briefing</div>
            <div className={styles.settingDescription}>A summary of today when your day starts</div>
          </div>
          <SettingSwitch
            label="Morning briefing"
            checked={briefingEnabled}
            onToggle={() => setBriefingEnabled(!briefingEnabled)}
            onWord="On"
            offWord="Off"
          />
        </div>

        <div className={styles.settingRow}>
          <div className={styles.settingInfo}>
            <div className={styles.settingLabel}>Pomodoro alerts</div>
            <div className={styles.settingDescription}>When an interval or break ends</div>
          </div>
          <SettingSwitch
            label="Pomodoro alerts"
            checked={pomodoroAlerts}
            onToggle={() => saveAlerts('alerts_pomodoro', !pomodoroAlerts)}
            onWord="On"
            offWord="Off"
          />
        </div>
      </div>

      {/* Audio Sound */}
      <div className={styles.settingGroup}>
        <div className={styles.groupTitle}>Sound</div>

        <div className={styles.settingRow}>
          <div className={styles.settingInfo}>
            <div className={styles.settingLabel}>Alert tone</div>
            <div className={styles.settingDescription}>Plays when a reminder fires</div>
          </div>

          <div className={styles.settingControls}>
            <select
              className={styles.selectInput}
              value={notificationSound}
              onChange={(e) => handleSoundChange(e.target.value)}
            >
              <option value="chime">Calm chime</option>
              <option value="bell">Tibetan bell</option>
              <option value="calm">Gentle harmonic</option>
              <option value="digital">Digital pulse</option>
              <option value="none">No sound</option>
            </select>

            <button type="button" className={styles.rowButton} onClick={handleTestSound}>
              <ProjectMenuIcon name="play" />
              Test
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

export default NotificationSettings;
