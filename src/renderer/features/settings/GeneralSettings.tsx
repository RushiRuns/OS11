import React, { useState, useEffect } from 'react';
import { invoke } from '../../services/ipc.js';
import { IPC } from '@shared/ipc-channels.js';
import { useUserLists } from '../../stores/listStore.js';
import { useTaskStore } from '../../stores/taskStore.js';
import { ProjectMenuIcon } from '../projects/ProjectMenuIcons.js';
import { SettingSwitch } from './SettingSwitch.js';
import styles from './SettingsView.module.css';

export function GeneralSettings(): React.ReactElement {
  const [launchAtLogin, setLaunchAtLogin] = useState(true);
  const [dayStartsAt, setDayStartsAt] = useState('08:00');
  const [defaultListId, setDefaultListId] = useState('smart_my_day');
  const [autoArchiveDays, setAutoArchiveDays] = useState(0);
  const [weeklyReviewEnabled, setWeeklyReviewEnabled] = useState(true);
  const [weeklyReviewTime, setWeeklyReviewTime] = useState('17:00');
  const [monthlyReviewEnabled, setMonthlyReviewEnabled] = useState(true);
  const [showAllTasks, setShowAllTasks] = useState(false);
  const [showCompleted, setShowCompleted] = useState(false);
  const [showAdvanced, setShowAdvanced] = useState(false);
  const userLists = useUserLists();
  const showDueToday = useTaskStore((state) => state.showDueTodayInMyDay);

  useEffect(() => {
    async function load() {
      try {
        const res = await invoke<Record<string, unknown>>(IPC.SETTINGS.GET_ALL);
        if (res) {
          if (typeof res.launch_at_login === 'boolean') setLaunchAtLogin(res.launch_at_login);
          if (typeof res.day_starts_at === 'string') setDayStartsAt(res.day_starts_at);
          if (typeof res.default_list_id === 'string') setDefaultListId(res.default_list_id);
          if (typeof res.auto_archive_days === 'number') setAutoArchiveDays(res.auto_archive_days);
          if (typeof res.weekly_review_enabled === 'boolean') setWeeklyReviewEnabled(res.weekly_review_enabled);
          if (typeof res.weekly_review_time === 'string') setWeeklyReviewTime(res.weekly_review_time);
          if (typeof res.monthly_review_enabled === 'boolean') setMonthlyReviewEnabled(res.monthly_review_enabled);
          if (typeof res.sidebar_show_all_tasks === 'boolean') setShowAllTasks(res.sidebar_show_all_tasks);
          if (typeof res.sidebar_show_completed === 'boolean') setShowCompleted(res.sidebar_show_completed);
        }
      } catch {
        // Defaults
      }
    }
    load();
  }, []);

  const handleLaunchAtLoginToggle = async () => {
    const next = !launchAtLogin;
    setLaunchAtLogin(next);
    await invoke(IPC.SETTINGS.SET, { key: 'launch_at_login', value: next });
  };

  const handleDayStartsAtChange = async (val: string) => {
    setDayStartsAt(val);
    await invoke(IPC.SETTINGS.SET, { key: 'day_starts_at', value: val });
  };

  const handleShowDueTodayToggle = async () => {
    const next = !showDueToday;
    useTaskStore.setState({ showDueTodayInMyDay: next });
    await invoke(IPC.SETTINGS.SET, { key: 'my_day_show_due_today', value: next });
  };

  const handleDefaultListChange = async (val: string) => {
    setDefaultListId(val);
    await invoke(IPC.SETTINGS.SET, { key: 'default_list_id', value: val });
  };

  const handleAutoArchiveChange = async (val: number) => {
    setAutoArchiveDays(val);
    await invoke(IPC.SETTINGS.SET, { key: 'auto_archive_days', value: val });
  };

  const handleWeeklyReviewToggle = async () => {
    const next = !weeklyReviewEnabled;
    setWeeklyReviewEnabled(next);
    await invoke(IPC.SETTINGS.SET, { key: 'weekly_review_enabled', value: next });
  };

  const handleWeeklyReviewTimeChange = async (val: string) => {
    setWeeklyReviewTime(val);
    await invoke(IPC.SETTINGS.SET, { key: 'weekly_review_time', value: val });
  };

  const handleMonthlyReviewToggle = async () => {
    const next = !monthlyReviewEnabled;
    setMonthlyReviewEnabled(next);
    await invoke(IPC.SETTINGS.SET, { key: 'monthly_review_enabled', value: next });
  };

  const handleShowAllTasksToggle = async () => {
    const next = !showAllTasks;
    setShowAllTasks(next);
    await invoke(IPC.SETTINGS.SET, { key: 'sidebar_show_all_tasks', value: next });
    window.dispatchEvent(new CustomEvent('os11:settings-changed', { detail: { key: 'sidebar_show_all_tasks', value: next } }));
  };

  const handleShowCompletedToggle = async () => {
    const next = !showCompleted;
    setShowCompleted(next);
    await invoke(IPC.SETTINGS.SET, { key: 'sidebar_show_completed', value: next });
    window.dispatchEvent(new CustomEvent('os11:settings-changed', { detail: { key: 'sidebar_show_completed', value: next } }));
  };

  const handleTriggerWeeklyReview = () => {
    window.dispatchEvent(new CustomEvent('os11:start-weekly-review'));
  };

  const handleTriggerMonthlyReview = () => {
    window.dispatchEvent(new CustomEvent('os11:start-monthly-review'));
  };

  const handleReplayOnboarding = () => {
    window.dispatchEvent(new CustomEvent('os11:replay-onboarding'));
  };

  return (
    <div>
      <div className={styles.sectionHeader}>
        <h2 className={styles.sectionTitle}>General</h2>
        <p className={styles.sectionDesc}>Startup, your day and review reminders</p>
      </div>

      <div className={styles.settingGroup}>
        <div className={styles.groupTitle}>Your day</div>

        <div className={styles.settingRow}>
          <div className={styles.settingInfo}>
            <div className={styles.settingLabel}>Open OS11 when you sign in</div>
            <div className={styles.settingDescription}>Starts quietly in the background</div>
          </div>
          <SettingSwitch label="Open OS11 when you sign in" checked={launchAtLogin} onToggle={handleLaunchAtLoginToggle} />
        </div>

        <div className={styles.settingRow}>
          <div className={styles.settingInfo}>
            <div className={styles.settingLabel}>Day starts at</div>
            <div className={styles.settingDescription}>My Day resets and the morning summary arrives</div>
          </div>
          <select
            className={styles.selectInput}
            value={dayStartsAt}
            onChange={(e) => handleDayStartsAtChange(e.target.value)}
          >
            <option value="05:00">5:00 AM</option>
            <option value="06:00">6:00 AM</option>
            <option value="07:00">7:00 AM</option>
            <option value="08:00">8:00 AM</option>
            <option value="09:00">9:00 AM</option>
            <option value="10:00">10:00 AM</option>
          </select>
        </div>

        <div className={styles.settingRow}>
          <div className={styles.settingInfo}>
            <div className={styles.settingLabel}>Show tasks due today in My Day</div>
            <div className={styles.settingDescription}>They appear without you adding them</div>
          </div>
          <SettingSwitch label="Show tasks due today in My Day" checked={showDueToday} onToggle={handleShowDueTodayToggle} />
        </div>

        <div className={styles.settingRow}>
          <div className={styles.settingInfo}>
            <div className={styles.settingLabel}>Quick add saves to</div>
            <div className={styles.settingDescription}>For tasks added without a list</div>
          </div>
          <select
            className={styles.selectInput}
            value={defaultListId}
            onChange={(e) => handleDefaultListChange(e.target.value)}
          >
            <option value="smart_my_day">My Day</option>
            <option value="smart_all">All Tasks</option>
            {userLists.map((l) => (
              <option key={l.id} value={l.id}>
                {l.icon ? `${l.icon} ${l.name}` : l.name}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Sidebar Smart Lists */}
      <div className={styles.settingGroup}>
        <div className={styles.groupTitle}>Sidebar</div>

        <div className={styles.settingRow}>
          <div className={styles.settingInfo}>
            <div className={styles.settingLabel}>All Tasks</div>
          </div>
          <SettingSwitch label="Show All Tasks" checked={showAllTasks} onToggle={handleShowAllTasksToggle} onWord="Shown" offWord="Hidden" />
        </div>

        <div className={styles.settingRow}>
          <div className={styles.settingInfo}>
            <div className={styles.settingLabel}>Completed</div>
          </div>
          <SettingSwitch label="Show Completed" checked={showCompleted} onToggle={handleShowCompletedToggle} onWord="Shown" offWord="Hidden" />
        </div>
      </div>

      {/* Recurring Review System */}
      <div className={styles.settingGroup}>
        <div className={styles.groupTitle}>Reviews</div>

        <div className={styles.settingRow}>
          <div className={styles.settingInfo}>
            <div className={styles.settingLabel}>Weekly review</div>
            <div className={styles.settingDescription}>
              Fridays: look back, clear stale tasks, set priorities
            </div>
          </div>
          <div className={styles.settingControls}>
            <button type="button" className={styles.linkButton} onClick={handleTriggerWeeklyReview}>
              Review now
            </button>
            <SettingSwitch label="Weekly review" checked={weeklyReviewEnabled} onToggle={handleWeeklyReviewToggle} />
          </div>
        </div>

        {weeklyReviewEnabled && (
          <div className={styles.settingRow}>
            <div className={styles.settingInfo}>
              <div className={styles.settingLabel}>Friday review time</div>
              <div className={styles.settingDescription}>When the review opens</div>
            </div>
            <select
              className={styles.selectInput}
              value={weeklyReviewTime}
              onChange={(e) => handleWeeklyReviewTimeChange(e.target.value)}
            >
              <option value="15:00">3:00 PM</option>
              <option value="16:00">4:00 PM</option>
              <option value="17:00">5:00 PM</option>
              <option value="18:00">6:00 PM</option>
              <option value="19:00">7:00 PM</option>
            </select>
          </div>
        )}

        <div className={styles.settingRow}>
          <div className={styles.settingInfo}>
            <div className={styles.settingLabel}>Monthly review</div>
            <div className={styles.settingDescription}>
              On the 1st: goals, finished projects, streaks
            </div>
          </div>
          <div className={styles.settingControls}>
            <button type="button" className={styles.linkButton} onClick={handleTriggerMonthlyReview}>
              Review now
            </button>
            <SettingSwitch label="Monthly review" checked={monthlyReviewEnabled} onToggle={handleMonthlyReviewToggle} />
          </div>
        </div>
      </div>

      {/* Onboarding & Guide */}
      <div className={styles.settingGroup}>
        <div className={styles.groupTitle}>More</div>

        <div className={styles.settingRow}>
          <div className={styles.settingInfo}>
            <div className={styles.settingLabel}>Setup guide</div>
            <div className={styles.settingDescription}>
              Run the first-time walkthrough again
            </div>
          </div>
          <button type="button" className={styles.linkButton} onClick={handleReplayOnboarding}>
            Replay
          </button>
        </div>
      </div>

      <div>
        <button
          type="button"
          className={styles.disclosure}
          aria-expanded={showAdvanced}
          onClick={() => setShowAdvanced(!showAdvanced)}
        >
          <ProjectMenuIcon name="chevron" />
          Advanced options
        </button>

        {showAdvanced && (
          <div className={styles.settingGroup}>
            <div className={styles.groupTitle}>Advanced</div>

            <div className={styles.settingRow}>
              <div className={styles.settingInfo}>
                <div className={styles.settingLabel}>Auto-archive completed tasks</div>
                <div className={styles.settingDescription}>Move them to the archive after a while</div>
              </div>
              <select
                className={styles.selectInput}
                value={autoArchiveDays}
                onChange={(e) => handleAutoArchiveChange(Number(e.target.value))}
              >
                <option value={0}>Never</option>
                <option value={7}>After 7 days</option>
                <option value={14}>After 14 days</option>
                <option value={30}>After 30 days</option>
              </select>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

export default GeneralSettings;
