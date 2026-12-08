import React, { useState, useEffect, useCallback } from 'react';
import { useModuleStore } from '../../stores/moduleStore.js';
import {
  useShortcutStore,
  DEFAULT_SHORTCUTS,
  type ShortcutConflict,
} from '../../stores/shortcutStore.js';
import { SettingSwitch } from './SettingSwitch.js';
import styles from './SettingsView.module.css';

export function KeyboardSettings(): React.ReactElement {
  const isVimEnabled = useModuleStore((state) => state.isEnabled('vim_keybindings'));
  const toggleModule = useModuleStore((state) => state.toggleModule);

  const {
    shortcuts,
    recordingActionId,
    loadShortcuts,
    updateShortcut,
    resetShortcut,
    resetAllToDefault,
    isCustomized,
    findConflict,
    startRecording,
    stopRecording,
  } = useShortcutStore();

  const [filterText, setFilterText] = useState('');
  const [recordedKeys, setRecordedKeys] = useState<string[]>([]);
  const [conflict, setConflict] = useState<ShortcutConflict | null>(null);

  useEffect(() => {
    loadShortcuts();
  }, [loadShortcuts]);

  // Handle key recording when an action is being recorded
  const handleRecordKeyDown = useCallback(
    async (e: KeyboardEvent) => {
      if (!recordingActionId) return;

      e.preventDefault();
      e.stopPropagation();

      // Escape cancels recording
      if (e.key === 'Escape') {
        stopRecording();
        setRecordedKeys([]);
        setConflict(null);
        return;
      }

      // Modifier key alone: show current modifier state
      const isModifierOnly =
        e.key === 'Control' ||
        e.key === 'Shift' ||
        e.key === 'Alt' ||
        e.key === 'Meta';

      const currentMods: string[] = [];
      if (e.ctrlKey) currentMods.push('Ctrl');
      if (e.altKey) currentMods.push('Alt');
      if (e.shiftKey) currentMods.push('Shift');
      if (e.metaKey) currentMods.push('Meta');

      if (isModifierOnly) {
        setRecordedKeys(currentMods);
        return;
      }

      // Primary key pressed
      let primaryKey = e.key;
      if (primaryKey === ' ') primaryKey = 'Space';
      else if (primaryKey.length === 1) primaryKey = primaryKey.toUpperCase();
      else primaryKey = primaryKey.charAt(0).toUpperCase() + primaryKey.slice(1);

      const fullCombo = [...currentMods, primaryKey];
      setRecordedKeys(fullCombo);

      // Conflict detection
      const foundConflict = findConflict(recordingActionId, fullCombo);
      if (foundConflict) {
        setConflict(foundConflict);
        // Disallow saving until the user picks a non-conflicting key
        return;
      }

      // No conflict: save and finish recording
      setConflict(null);
      await updateShortcut(recordingActionId, fullCombo);
      setRecordedKeys([]);
    },
    [recordingActionId, findConflict, updateShortcut, stopRecording]
  );

  useEffect(() => {
    if (recordingActionId) {
      window.addEventListener('keydown', handleRecordKeyDown, true);
      return () => {
        window.removeEventListener('keydown', handleRecordKeyDown, true);
      };
    }
  }, [recordingActionId, handleRecordKeyDown]);

  const handleStartRecording = (actionId: string) => {
    setRecordedKeys([]);
    setConflict(null);
    startRecording(actionId);
  };

  const handleCancelRecording = () => {
    setRecordedKeys([]);
    setConflict(null);
    stopRecording();
  };

  const filtered = DEFAULT_SHORTCUTS.filter(
    (s) =>
      s.label.toLowerCase().includes(filterText.toLowerCase()) ||
      s.category.toLowerCase().includes(filterText.toLowerCase())
  );

  // Grouped by category, in the order each one first appears
  const categories = [...new Set(filtered.map((s) => s.category))];

  return (
    <div>
      <div className={styles.sectionHeader}>
        <h2 className={styles.sectionTitle}>Keyboard</h2>
        <p className={styles.sectionDesc}>Shortcuts and Vim keys</p>
      </div>

      <div className={styles.settingGroup}>
        <div className={styles.groupTitle}>Vim keys</div>

        <div className={styles.settingRow}>
          <div className={styles.settingInfo}>
            <div className={styles.settingLabel}>Vim navigation</div>
            <div className={styles.settingDescription}>
              j and k to move, x to complete, / to search, Esc to leave a field
            </div>
          </div>

          <SettingSwitch
            label="Vim navigation"
            checked={isVimEnabled}
            onToggle={() => toggleModule('vim_keybindings', !isVimEnabled)}
          />
        </div>
      </div>

      <div className={styles.settingGroup}>
        <div className={styles.keyTools}>
          <div className={styles.groupTitle}>Shortcuts</div>
          <input
            type="search"
            placeholder="Search shortcuts"
            aria-label="Search shortcuts"
            className={`${styles.textInput} ${styles.keySearch}`}
            value={filterText}
            onChange={(e) => setFilterText(e.target.value)}
          />
          <button
            type="button"
            className={styles.rowButton}
            onClick={() => resetAllToDefault()}
            title="Reset all customized shortcuts back to original defaults"
          >
            Reset all
          </button>
        </div>

        {categories.map((category) => (
          <div key={category}>
            <h3 className={styles.keyCategory}>{category}</h3>
            {filtered
              .filter((s) => s.category === category)
              .map((s) => {
                const isRecording = recordingActionId === s.id;
                const currentKeys = shortcuts[s.id] || s.defaultKeys;
                const customized = isCustomized(s.id);

                return (
                  <div key={s.id} className={styles.keyRow}>
                    <div className={styles.keyName}>
                      <span>{s.label}</span>
                      {customized && <span className={styles.badgeCustom}>Custom</span>}
                      {isRecording && conflict && (
                        <div className={styles.errorMessage}>
                          Already used by &ldquo;{conflict.label}&rdquo;. Choose another key.
                        </div>
                      )}
                    </div>

                    {isRecording ? (
                      <div className={styles.keyActions}>
                        <span className={styles.recordingPill}>
                          {recordedKeys.length > 0
                            ? recordedKeys.join(' + ')
                            : 'Press keys (Esc to cancel)'}
                        </span>
                        <button type="button" className={styles.linkButton} onClick={handleCancelRecording}>
                          Cancel
                        </button>
                      </div>
                    ) : (
                      <div className={styles.keyActions}>
                        {customized && (
                          <button
                            type="button"
                            className={styles.linkButton}
                            onClick={() => resetShortcut(s.id)}
                            title="Reset this shortcut to default"
                          >
                            Reset
                          </button>
                        )}
                        <button
                          type="button"
                          className={`${styles.linkButton} ${styles.keyEdit}`}
                          onClick={() => handleStartRecording(s.id)}
                          aria-label={`Edit ${s.label}`}
                        >
                          Edit
                        </button>
                        <span
                          className={styles.keyCaps}
                          onClick={() => handleStartRecording(s.id)}
                          title="Click to customize shortcut"
                        >
                          {currentKeys.map((k, index) => (
                            <kbd key={index}>{k}</kbd>
                          ))}
                        </span>
                      </div>
                    )}
                  </div>
                );
              })}
          </div>
        ))}

        {filtered.length === 0 && (
          <div className={styles.keyEmpty}>No shortcuts match your search.</div>
        )}
      </div>
    </div>
  );
}

export default KeyboardSettings;
