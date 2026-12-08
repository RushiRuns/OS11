import React, { useState } from 'react';
import { Dialog } from '../../components/primitives/Dialog/Dialog.js';
import { GeneralSettings } from './GeneralSettings.js';
import { AppearanceSettings } from './AppearanceSettings.js';
import { ModulesPage } from './ModulesPage.js';
import { KeyboardSettings } from './KeyboardSettings.js';
import { NotificationSettings } from './NotificationSettings.js';
import { PrivacySettings } from './PrivacySettings.js';
import { AdvancedSettings } from './AdvancedSettings.js';
import { DataManagementSettings } from './DataManagementSettings.js';
import { SyncSettings } from './SyncSettings.js';
import styles from './SettingsView.module.css';

type SettingsTab =
  | 'general'
  | 'appearance'
  | 'modules'
  | 'keyboard'
  | 'notifications'
  | 'privacy'
  | 'data'
  | 'sync'
  | 'advanced';

interface NavTabItem {
  id: SettingsTab;
  label: string;
  /** The lines of its icon, on a 24 by 24 grid */
  icon: string;
}

const TABS: NavTabItem[] = [
  {
    id: 'general',
    label: 'General',
    icon: 'M6 4v8M6 16v4M12 4v3M12 11v9M18 4v10M18 18v2M3.5 12h5M9.5 11h5M15.5 14h5',
  },
  {
    id: 'appearance',
    label: 'Appearance',
    icon: 'M12 3a9 9 0 1 0 0 18c1.5 0 2-1 1.5-2s0-2.5 1.5-2.5h2.5c2 0 3.5-1.2 3.5-4.5C21 7 17 3 12 3zM7.5 11h.01M10 7.5h.01M15 8h.01',
  },
  { id: 'modules', label: 'Modules', icon: 'M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z' },
  { id: 'keyboard', label: 'Keyboard', icon: 'M3 6h18v12H3zM7 10h.01M11 10h.01M15 10h.01M7 14h10' },
  {
    id: 'notifications',
    label: 'Notifications',
    icon: 'M6 9a6 6 0 0 1 12 0c0 6 2 7 2 7H4s2-1 2-7M10 20a2 2 0 0 0 4 0',
  },
  { id: 'privacy', label: 'Privacy & Lock', icon: 'M6 11h12v9H6zM9 11V8a3 3 0 0 1 6 0v3' },
  {
    id: 'data',
    label: 'Data & Backup',
    icon: 'M5 6c0-1.7 3.1-3 7-3s7 1.3 7 3-3.1 3-7 3-7-1.3-7-3zM5 6v12c0 1.7 3.1 3 7 3s7-1.3 7-3V6M5 12c0 1.7 3.1 3 7 3s7-1.3 7-3',
  },
  {
    id: 'sync',
    label: 'Sync',
    icon: 'M8 3h8a1 1 0 0 1 1 1v16a1 1 0 0 1-1 1H8a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1zM11 18h2',
  },
  {
    id: 'advanced',
    label: 'Advanced',
    icon: 'M14.5 6a4.5 4.5 0 0 0-5 6L3 18.5l2.5 2.5 6.5-6.5a4.5 4.5 0 0 0 6-5l-3 3-3.5-3.5z',
  },
];

export interface SettingsViewProps {
  onClose: () => void;
}

/** Settings: a window over whatever screen you were on. */
export function SettingsView({ onClose }: SettingsViewProps): React.ReactElement {
  const [activeTab, setActiveTab] = useState<SettingsTab>('appearance');

  const renderActiveContent = () => {
    switch (activeTab) {
      case 'general':
        return <GeneralSettings />;
      case 'appearance':
        return <AppearanceSettings />;
      case 'modules':
        return <ModulesPage />;
      case 'keyboard':
        return <KeyboardSettings />;
      case 'notifications':
        return <NotificationSettings />;
      case 'privacy':
        return <PrivacySettings />;
      case 'data':
        return <DataManagementSettings />;
      case 'sync':
        return <SyncSettings />;
      case 'advanced':
        return <AdvancedSettings />;
      default:
        return <AppearanceSettings />;
    }
  };

  return (
    <Dialog
      open
      bare
      title="Settings"
      className={styles.window}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <div className={styles.container}>
        <nav className={styles.navSidebar} aria-label="Settings Categories">
          <p className={styles.navHeader}>Settings</p>
          {TABS.map((t) => {
            const isActive = activeTab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                className={`${styles.navItem} ${isActive ? styles.navItemActive : ''}`}
                aria-current={isActive ? 'page' : undefined}
                onClick={() => setActiveTab(t.id)}
              >
                <svg
                  width="16"
                  height="16"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.6"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <path d={t.icon} />
                </svg>
                <span>{t.label}</span>
              </button>
            );
          })}
        </nav>

        {/* Keyed, so that each tab opens at its top */}
        <div key={activeTab} className={styles.contentArea}>
          {renderActiveContent()}
        </div>
      </div>
    </Dialog>
  );
}

export default SettingsView;
