import React from 'react';
import styles from './SettingsView.module.css';

export interface SettingSwitchProps {
  /** Read out in place of the words below, which the switch hides */
  label: string;
  checked: boolean;
  onToggle: () => void;
  disabled?: boolean;
  onWord?: string;
  offWord?: string;
}

/** An on/off setting. */
export function SettingSwitch({
  label,
  checked,
  onToggle,
  disabled,
  onWord = 'Enabled',
  offWord = 'Disabled',
}: SettingSwitchProps): React.ReactElement {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      className={styles.switch}
      disabled={disabled}
      onClick={onToggle}
    >
      {checked ? onWord : offWord}
    </button>
  );
}

export default SettingSwitch;
