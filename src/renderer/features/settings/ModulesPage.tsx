import React, { useState } from 'react';
import { useModuleStore, type ProfilePreset } from '../../stores/moduleStore.js';
import { invoke } from '../../services/ipc.js';
import { IPC } from '@shared/ipc-channels.js';
import { DisableModuleImpactDialog } from './DisableModuleImpactDialog.js';
import { SettingSwitch } from './SettingSwitch.js';
import styles from './SettingsView.module.css';

interface ModuleDef {
  id: string;
  name: string;
  desc: string;
  /** The lines of its icon, on a 24 by 24 grid */
  icon: string;
  phase2?: boolean;
}

const MODULES: ModuleDef[] = [
  { id: 'my_day', name: 'My Day', desc: 'A daily focus list that rolls over at midnight', icon: 'M12 8a4 4 0 1 0 0 8 4 4 0 1 0 0-8zM12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M6.3 17.7l-1.4 1.4M19.1 4.9l-1.4 1.4' },
  { id: 'anytime', name: 'Anytime', desc: 'Undated tasks you can work on whenever you like', icon: 'M12 2 2 7l10 5 10-5zM2 17l10 5 10-5M2 12l10 5 10-5' },
  { id: 'someday', name: 'Someday / Maybe', desc: 'Parked ideas, future projects and scheduled reviews', icon: 'M3 3h18v5H3zM4 8v11a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8M10 12h4' },
  { id: 'waiting_for', name: 'Waiting For', desc: 'Tasks waiting on someone else, or blocked', icon: 'M5 22h14M5 2h14M17 22v-4.2a2 2 0 0 0-.6-1.4L12 12l-4.4 4.4a2 2 0 0 0-.6 1.4V22M7 2v4.2a2 2 0 0 0 .6 1.4L12 12l4.4-4.4a2 2 0 0 0 .6-1.4V2' },
  { id: 'project_management', name: 'Projects', desc: 'Sections, milestones and task dependencies', icon: 'M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z' },
  { id: 'pomodoro', name: 'Pomodoro', desc: 'Timed focus sessions, mini window and sound alerts', icon: 'M12 6a8 8 0 1 0 0 16 8 8 0 1 0 0-16zM12 14v-4M9 2h6' },
  { id: 'agenda', name: 'Agenda', desc: 'Day and week schedule with external calendars', icon: 'M3 4h18v18H3zM16 2v4M8 2v4M3 10h18' },
  { id: 'goals_habits', name: 'Goals & habits', desc: 'Milestones, outcomes, habits and streaks', icon: 'M12 3a9 9 0 1 0 0 18 9 9 0 1 0 0-18zM12 7a5 5 0 1 0 0 10 5 5 0 1 0 0-10zM12 11a1 1 0 1 0 0 2 1 1 0 1 0 0-2z' },
  { id: 'dashboard', name: 'Dashboard', desc: 'Your numbers, on-time rate and PDF or CSV export', icon: 'M4 20V10M10 20V4M16 20v-7M22 20H2' },
  { id: 'file_attachments', name: 'File attachments', desc: 'Pick, drag, paste or link files, with an image viewer', icon: 'm21 11-8.5 8.5a5 5 0 0 1-7-7L14 4a3.3 3.3 0 0 1 4.7 4.7L10.2 17a1.7 1.7 0 0 1-2.4-2.4L15 7.5' },
  { id: 'nlp_parsing', name: 'Natural language', desc: 'Reads dates, priorities, lists and tags as you type', icon: 'M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8zM19 16v5M16.5 18.5h5' },
  { id: 'sound_effects', name: 'Sound effects', desc: 'Soft sounds for completing, adding and timers', icon: 'M11 5 6 9H3v6h3l5 4zM15.5 8.5a5 5 0 0 1 0 7M18.5 6a9 9 0 0 1 0 12' },
  { id: 'calendar_integration', name: 'Calendar integration', desc: 'Google, Apple and Outlook calendars', icon: 'M12 3a9 9 0 1 0 0 18 9 9 0 1 0 0-18zM3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18' },
  { id: 'habit_tracker', name: 'Habit heatmap', desc: 'A 52-week grid of how consistent you were', icon: 'M12 22a7 7 0 0 0 7-7c0-4-3-6-4-10-3 2-4 5-3 8-2-1-3-3-3-4-2 2-4 4-4 6a7 7 0 0 0 7 7z' },
  { id: 'vim_keybindings', name: 'Vim keys', desc: 'j and k to move, x to complete, / to search', icon: 'M2 6h20v12H2zM6 10h.01M10 10h.01M14 10h.01M18 10h.01M7 14h10' },
  // Phase 2 Modules
  { id: 'collaboration', name: 'Real-time collaboration', desc: 'Shared project lists with live updates', icon: 'M9 4.5a3.5 3.5 0 1 0 0 7 3.5 3.5 0 1 0 0-7zM2.5 20a6.5 6.5 0 0 1 13 0M16 5a3.5 3.5 0 0 1 0 6.5M18 14.5a6.5 6.5 0 0 1 3.5 5.5', phase2: true },
  { id: 'companion_sync', name: 'Mobile companion sync', desc: 'Encrypted pairing with phone apps', icon: 'M6 2h12v20H6zM11 18h2', phase2: true },
];

const PRESETS: { id: ProfilePreset; name: string; desc: string }[] = [
  { id: 'minimalist', name: 'Minimalist', desc: 'Only My Day' },
  { id: 'gtd', name: 'GTD', desc: 'Anytime, Someday, Waiting For, Projects, Agenda, Goals' },
  { id: 'focus', name: 'Focus', desc: 'Pomodoro, Agenda and My Day' },
  { id: 'custom', name: 'Custom', desc: 'Choose each one yourself' },
];

function ModuleRow({ module, children }: { module: ModuleDef; children: React.ReactNode }): React.ReactElement {
  return (
    <div className={styles.moduleRow}>
      <svg
        width="17"
        height="17"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.7"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <path d={module.icon} />
      </svg>
      <div className={styles.settingInfo}>
        <div className={styles.settingLabel}>{module.name}</div>
        <div className={styles.settingDescription}>{module.desc}</div>
      </div>
      {children}
    </div>
  );
}

export function ModulesPage(): React.ReactElement {
  const { isEnabled, toggleModule, activePreset, applyPreset } = useModuleStore();
  const [impactDialog, setImpactDialog] = useState<{
    moduleName: string;
    taskCount: number;
    projectCount: number;
  } | null>(null);

  const handlePresetSelect = async (preset: ProfilePreset) => {
    await applyPreset(preset);
  };

  const handleToggle = async (id: string, current: boolean) => {
    // If turning off a GTD module, check if there are tasks/projects affected
    if (current && (id === 'anytime' || id === 'someday' || id === 'waiting_for')) {
      try {
        const impact = await invoke<{ taskCount: number; projectCount: number }>(
          IPC.MODULES.GET_DISABLE_IMPACT,
          id
        );
        if (impact && (impact.taskCount > 0 || impact.projectCount > 0)) {
          setImpactDialog({
            moduleName: id,
            taskCount: impact.taskCount,
            projectCount: impact.projectCount,
          });
          return;
        }
      } catch {
        // Fallback to normal toggle
      }
    }
    await toggleModule(id, !current);
  };

  const confirmDisable = async () => {
    if (impactDialog) {
      await toggleModule(impactDialog.moduleName, false);
      setImpactDialog(null);
    }
  };

  return (
    <div>
      {impactDialog && (
        <DisableModuleImpactDialog
          moduleName={impactDialog.moduleName}
          taskCount={impactDialog.taskCount}
          projectCount={impactDialog.projectCount}
          onConfirm={confirmDisable}
          onCancel={() => setImpactDialog(null)}
        />
      )}
      <div className={styles.sectionHeader}>
        <h2 className={styles.sectionTitle}>Modules</h2>
        <p className={styles.sectionDesc}>Show only what you use. Anything switched off disappears from the app</p>
      </div>

      {/* Profile Presets */}
      <div className={styles.settingGroup}>
        <div className={styles.groupTitle}>Start from a preset</div>

        <div className={styles.presetGrid}>
          {PRESETS.map((preset) => (
            <button
              key={preset.id}
              type="button"
              className={styles.presetCard}
              aria-pressed={activePreset === preset.id}
              onClick={() => handlePresetSelect(preset.id)}
            >
              <span className={styles.presetTitle}>{preset.name}</span>
              <span className={styles.presetDesc}>{preset.desc}</span>
            </button>
          ))}
        </div>
      </div>

      {/* Module Toggles */}
      <div className={styles.settingGroup}>
        <div className={styles.groupTitle}>Modules</div>

        {MODULES.filter((m) => !m.phase2).map((m) => {
          const enabled = isEnabled(m.id);
          return (
            <ModuleRow key={m.id} module={m}>
              <SettingSwitch
                label={m.name}
                checked={enabled}
                onToggle={() => handleToggle(m.id, enabled)}
                onWord="Active"
              />
            </ModuleRow>
          );
        })}
      </div>

      {/* Phase 2 Modules */}
      <div className={styles.settingGroup}>
        <div className={styles.groupTitle}>Coming later</div>

        {MODULES.filter((m) => m.phase2).map((m) => (
          <ModuleRow key={m.id} module={m}>
            <span className={styles.settingValue}>Phase 2</span>
          </ModuleRow>
        ))}
      </div>
    </div>
  );
}

export default ModulesPage;
