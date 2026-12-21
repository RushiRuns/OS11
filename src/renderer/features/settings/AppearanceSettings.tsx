import React, { useState, useEffect } from 'react';
import { invoke } from '../../services/ipc.js';
import { IPC } from '@shared/ipc-channels.js';
import {
  ACCENT_PRESETS,
  DEFAULT_ACCENT,
  isDefaultAccent,
  applyAccentColor,
  applyTheme,
  applyDensity,
  applyFontSize,
  applyFontFamily,
  DEFAULT_FONT,
  isDefaultFont,
  applySidebarGlass,
} from '../../utils/theme.js';
import { useAppStore } from '../../stores/app-store.js';
import { SettingSwitch } from './SettingSwitch.js';
import styles from './SettingsView.module.css';

const THEMES = [
  { id: 'light', label: 'Light', halves: ['light'] },
  { id: 'dark', label: 'Dark', halves: ['dark'] },
  { id: 'auto', label: 'Same as system', halves: ['light', 'dark'] },
] as const;

export function AppearanceSettings(): React.ReactElement {
  const [theme, setThemeState] = useState<'auto' | 'light' | 'dark' | 'system'>('auto');
  const [accentColor, setAccentColorState] = useState(DEFAULT_ACCENT);
  const [customHex, setCustomHex] = useState(DEFAULT_ACCENT);
  const [fontFamily, setFontFamilyState] = useState('Inter');
  const [fontSize, setFontSizeState] = useState('md');
  const [density, setDensityState] = useState<'compact' | 'comfortable' | 'spacious'>('comfortable');
  const [sidebarPosition, setSidebarPositionState] = useState<'left' | 'right' | 'hidden'>('left');
  const [taskCardStyle, setTaskCardStyleState] = useState<'default' | 'minimal' | 'detailed'>('default');

  const [sidebarGlass, setSidebarGlassState] = useState(true);
  const canUseGlass = useAppStore((state) => state.systemInfo?.glass === true);

  useEffect(() => {
    async function load() {
      try {
        const res = await invoke<Record<string, unknown>>(IPC.SETTINGS.GET_ALL);
        if (res) {
          if (res.theme) setThemeState(res.theme as 'auto');
          if (res.accent_color) {
            const stored = String(res.accent_color);
            const shown = isDefaultAccent(stored) ? DEFAULT_ACCENT : stored;
            setAccentColorState(shown);
            setCustomHex(shown);
          }
          if (res.font_family) {
            const stored = String(res.font_family);
            setFontFamilyState(isDefaultFont(stored) ? DEFAULT_FONT : stored);
          }
          if (res.font_size) setFontSizeState(String(res.font_size));
          if (res.density) setDensityState(res.density as 'comfortable');
          if (res.sidebar_position) setSidebarPositionState(res.sidebar_position as 'left');
          if (res.task_card_style) setTaskCardStyleState(res.task_card_style as 'default');
          setSidebarGlassState(res.sidebar_glass !== false);
        }
      } catch {
        // Defaults
      }
    }
    load();
  }, []);

  const handleThemeChange = async (nextTheme: 'auto' | 'light' | 'dark') => {
    setThemeState(nextTheme);
    applyTheme(nextTheme);
    await invoke(IPC.SETTINGS.SET, { key: 'theme', value: nextTheme });
  };

  const handleAccentChange = async (hex: string) => {
    setAccentColorState(hex);
    setCustomHex(hex);
    applyAccentColor(hex);
    await invoke(IPC.SETTINGS.SET, { key: 'accent_color', value: hex });
  };

  const handleDensityChange = async (nextDensity: 'compact' | 'comfortable' | 'spacious') => {
    setDensityState(nextDensity);
    applyDensity(nextDensity);
    await invoke(IPC.SETTINGS.SET, { key: 'density', value: nextDensity });
  };

  const handleFontSizeChange = async (size: string) => {
    setFontSizeState(size);
    applyFontSize(size);
    await invoke(IPC.SETTINGS.SET, { key: 'font_size', value: size });
  };

  const handleFontFamilyChange = async (family: string) => {
    setFontFamilyState(family);
    applyFontFamily(family);
    await invoke(IPC.SETTINGS.SET, { key: 'font_family', value: family });
  };

  const handleSidebarPositionChange = async (pos: 'left' | 'right' | 'hidden') => {
    setSidebarPositionState(pos);
    await invoke(IPC.SETTINGS.SET, { key: 'sidebar_position', value: pos });
  };

  const handleTaskCardStyleChange = async (style: 'default' | 'minimal' | 'detailed') => {
    setTaskCardStyleState(style);
    await invoke(IPC.SETTINGS.SET, { key: 'task_card_style', value: style });
  };

  const handleSidebarGlassToggle = async () => {
    const on = !sidebarGlass;
    setSidebarGlassState(on);
    applySidebarGlass(on);
    await invoke(IPC.SETTINGS.SET, { key: 'sidebar_glass', value: on });
  };

  const isOwnColour = !ACCENT_PRESETS.some((p) => p.hex.toLowerCase() === accentColor.toLowerCase());

  return (
    <div>
      <div className={styles.sectionHeader}>
        <h2 className={styles.sectionTitle}>Appearance</h2>
        <p className={styles.sectionDesc}>Theme, colour, type and spacing</p>
      </div>

      {/* Theme Mode */}
      <div className={styles.settingGroup}>
        <div className={styles.groupTitle}>Theme</div>
        <div className={styles.themeRow} role="group" aria-label="Theme">
          {THEMES.map((choice) => (
            <button
              key={choice.id}
              type="button"
              className={styles.themeChoice}
              aria-pressed={theme === choice.id || (choice.id === 'auto' && theme === 'system')}
              onClick={() => handleThemeChange(choice.id)}
            >
              {/* A small drawing of the app in that theme */}
              <span className={styles.themeMini} aria-hidden="true">
                {choice.halves.map((half) => (
                  <span key={half} className={half === 'light' ? styles.miniLight : styles.miniDark}>
                    <i />
                    <span>
                      <b />
                      <b />
                      <b />
                    </span>
                  </span>
                ))}
              </span>
              <span>{choice.label}</span>
            </button>
          ))}
        </div>
      </div>

      {/* Accent Color Palette */}
      <div className={styles.settingGroup}>
        <div className={styles.groupTitle}>Colour</div>
        <div className={styles.settingRow}>
          <div className={styles.settingInfo}>
            <div className={styles.settingLabel}>Accent</div>
            <div className={styles.settingDescription}>Buttons, selection and active marks</div>
          </div>

          <div className={styles.accentRow} role="group" aria-label="Accent colour">
            {ACCENT_PRESETS.map((preset) => (
              <button
                key={preset.name}
                type="button"
                className={styles.accentDot}
                style={{ backgroundColor: preset.hex }}
                aria-pressed={accentColor.toLowerCase() === preset.hex.toLowerCase()}
                aria-label={preset.name}
                title={preset.name}
                onClick={() => handleAccentChange(preset.hex)}
              />
            ))}

            <label
              className={styles.ownColour}
              data-chosen={isOwnColour || undefined}
              style={isOwnColour ? { backgroundColor: accentColor } : undefined}
              title="Your own colour"
            >
              <input
                type="color"
                value={customHex}
                aria-label="Your own colour"
                onChange={(e) => handleAccentChange(e.target.value)}
              />
              {!isOwnColour && (
                <svg width="10" height="10" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden="true">
                  <path d="M12 4v16M4 12h16" />
                </svg>
              )}
            </label>
          </div>
        </div>
      </div>

      {/* Typography & Density */}
      <div className={styles.settingGroup}>
        <div className={styles.groupTitle}>Text and spacing</div>

          <div className={styles.settingRow}>
          <div className={styles.settingInfo}>
            <div className={styles.settingLabel}>Font</div>
            <div className={styles.settingDescription}>30 fonts, all offline</div>
          </div>
          <select
            className={styles.selectInput}
            value={fontFamily}
            onChange={(e) => handleFontFamilyChange(e.target.value)}
          >
            <optgroup label="Recommended for Productivity">
              <option value="Inter">Inter</option>
              <option value="Manrope">Manrope (Clean & Modern)</option>
              <option value="Plus Jakarta Sans">Plus Jakarta Sans (Contemporary)</option>
            </optgroup>
            <optgroup label="All Sans-Serif Fonts">
              <option value="Archivo">Archivo</option>
              <option value="Barlow">Barlow</option>
              <option value="Bebas Neue">Bebas Neue (Display)</option>
              <option value="Cabin">Cabin</option>
              <option value="DM Sans">DM Sans</option>
              <option value="Exo 2">Exo 2</option>
              <option value="Figtree">Figtree</option>
              <option value="IBM Plex Sans">IBM Plex Sans</option>
              <option value="Josefin Sans">Josefin Sans</option>
              <option value="Karla">Karla</option>
              <option value="Lato">Lato</option>
              <option value="League Spartan">League Spartan</option>
              <option value="Lexend">Lexend (Readability)</option>
              <option value="Montserrat">Montserrat</option>
              <option value="Noto Sans">Noto Sans</option>
              <option value="Nunito Sans">Nunito Sans</option>
              <option value="Open Sans">Open Sans</option>
              <option value="Oswald">Oswald (Condensed)</option>
              <option value="Poppins">Poppins</option>
              <option value="Quicksand">Quicksand (Rounded)</option>
              <option value="Raleway">Raleway</option>
              <option value="Roboto">Roboto</option>
              <option value="Rubik">Rubik</option>
              <option value="Source Sans 3">Source Sans 3</option>
              <option value="Titillium Web">Titillium Web</option>
              <option value="Ubuntu">Ubuntu</option>
              <option value="Work Sans">Work Sans</option>
              <option value="JetBrains Mono">JetBrains Mono (Monospace)</option>
              <option value="system-ui, -apple-system, sans-serif">System UI</option>
            </optgroup>
          </select>
        </div>

        {/* Live Font Typography Preview */}
        <div
          className={styles.fontSample}
          style={{
            fontFamily: fontFamily.includes(',') || fontFamily.startsWith("'") || fontFamily.startsWith('"')
              ? fontFamily
              : `'${fontFamily}', sans-serif`,
          }}
        >
          The quick brown fox jumps over the lazy dog.
          <span>0123456789 · Aa Bb Cc Dd Ee</span>
        </div>

        <div className={styles.settingRow}>
          <div className={styles.settingInfo}>
            <div className={styles.settingLabel}>Text size</div>
          </div>
          <select
            className={styles.selectInput}
            value={fontSize}
            onChange={(e) => handleFontSizeChange(e.target.value)}
          >
            <option value="sm">Small (13px)</option>
            <option value="md">Default (14px)</option>
            <option value="lg">Large (16px)</option>
          </select>
        </div>

        <div className={styles.settingRow}>
          <div className={styles.settingInfo}>
            <div className={styles.settingLabel}>Task density</div>
            <div className={styles.settingDescription}>Row height in lists</div>
          </div>
          <select
            className={styles.selectInput}
            value={density}
            onChange={(e) => handleDensityChange(e.target.value as 'comfortable')}
          >
            <option value="compact">Compact</option>
            <option value="comfortable">Comfortable</option>
            <option value="spacious">Spacious</option>
          </select>
        </div>

        <div className={styles.settingRow}>
          <div className={styles.settingInfo}>
            <div className={styles.settingLabel}>Task style</div>
          </div>
          <select
            className={styles.selectInput}
            value={taskCardStyle}
            onChange={(e) => handleTaskCardStyleChange(e.target.value as 'default')}
          >
            <option value="default">Standard</option>
            <option value="minimal">Minimal</option>
            <option value="detailed">Detailed</option>
          </select>
        </div>

        <div className={styles.settingRow}>
          <div className={styles.settingInfo}>
            <div className={styles.settingLabel}>Sidebar position</div>
          </div>
          <select
            className={styles.selectInput}
            value={sidebarPosition}
            onChange={(e) => handleSidebarPositionChange(e.target.value as 'left')}
          >
            <option value="left">Left</option>
            <option value="right">Right</option>
            <option value="hidden">Hidden</option>
          </select>
        </div>

        <div className={styles.settingRow}>
          <div className={styles.settingInfo}>
            <div className={styles.settingLabel}>Glass sidebar</div>
            <div className={styles.settingDescription}>
              {canUseGlass
                ? 'Shows what is behind the window, blurred. Solid while another app is in front.'
                : 'Needs Windows 11'}
            </div>
          </div>
          <SettingSwitch
            label="Glass sidebar"
            checked={canUseGlass && sidebarGlass}
            disabled={!canUseGlass}
            onToggle={handleSidebarGlassToggle}
          />
        </div>
      </div>
    </div>
  );
}

export default AppearanceSettings;
