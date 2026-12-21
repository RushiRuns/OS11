import React, { useState, useRef, useEffect } from 'react';
import { settingsServiceAdapter } from '../../services/settings-service-adapter.js';
import { useNotificationStore } from '../../stores/notificationStore.js';
import { usePomodoroStore } from '../../stores/pomodoroStore.js';
import { useAppStore } from '../../stores/app-store.js';
import styles from './Titlebar.module.css';

/** Maximized, only this much at the top edge opens a hidden bar. */
const MAXIMIZED_TRIGGER = 4;
/** A pointer lower than the bar is back in the app. */
const BAR_HEIGHT = 34;
const PINNED_KEY = 'os11.titlebarPinned';

function readPinned(): boolean {
  try {
    return localStorage.getItem(PINNED_KEY) === 'true';
  } catch {
    return false;
  }
}

/** A window snapped to half the screen is as tall as a maximized one, so the width counts too. */
function isMaximized(): boolean {
  return window.outerWidth >= window.screen.availWidth && window.outerHeight >= window.screen.availHeight;
}

interface TitlebarProps {
  title?: string;
  autoHide?: boolean;
  graceDelayMs?: number;
}

export function Titlebar({
  title = 'OS11',
  autoHide = true,
  graceDelayMs = 250,
}: TitlebarProps): React.ReactElement {
  const [pinned, setPinned] = useState(readPinned);
  const [isHovered, setIsHovered] = useState(false);
  const [isFocused, setIsFocused] = useState(false);
  const [maximized, setMaximized] = useState(isMaximized);
  const hideTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const unreadCount = useNotificationStore((state) => state.unreadCount);
  const isNotificationOpen = useNotificationStore((state) => state.isOpen);
  const toggleNotificationOpen = useNotificationStore((state) => state.toggleOpen);

  const isMac =
    typeof navigator !== 'undefined' &&
    (navigator.userAgent.includes('Mac') || navigator.platform?.includes('Mac'));

  const activeSession = usePomodoroStore((state) => state.activeSession);
  const remainingSeconds = activeSession
    ? Math.max(0, activeSession.durationSeconds - activeSession.elapsedSeconds)
    : 0;
  const minutes = Math.floor(remainingSeconds / 60);
  const seconds = remainingSeconds % 60;
  const timeFormatted = `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
  const ariaMinutes = Math.floor(remainingSeconds / 60);
  const ariaLabel = React.useMemo(() => {
    return `${activeSession?.isPaused ? 'Pomodoro paused' : 'Pomodoro running'}, ${ariaMinutes} minute${ariaMinutes === 1 ? '' : 's'} left`;
  }, [ariaMinutes, activeSession?.isPaused]);

  const clearHideTimer = () => {
    if (hideTimerRef.current !== null) {
      clearTimeout(hideTimerRef.current);
      hideTimerRef.current = null;
    }
  };

  const handleMouseEnter = () => {
    clearHideTimer();
    setIsHovered(true);
  };

  // Windows keeps the top few pixels of a window that is not maximized for resizing it, and the
  // page hears nothing there. So the strip is taller than it feels, and narrowed when maximized.
  const handleTriggerMove = (e: React.MouseEvent) => {
    if (!isMaximized() || e.clientY <= MAXIMIZED_TRIGGER) {
      handleMouseEnter();
    }
  };

  // Which way the middle window button's arrows point
  useEffect(() => {
    const update = () => setMaximized(isMaximized());
    window.addEventListener('resize', update);
    return () => window.removeEventListener('resize', update);
  }, []);

  // The bar closes when the pointer is seen back in the app, not when it "leaves" the bar: the
  // empty part of the bar drags the window, and the page hears nothing from the pointer there.
  useEffect(() => {
    if (!isHovered) return undefined;
    const close = () => {
      clearHideTimer();
      setIsHovered(false);
    };
    const handleMove = (e: MouseEvent) => {
      if (e.clientY <= BAR_HEIGHT) {
        clearHideTimer();
      } else if (hideTimerRef.current === null) {
        hideTimerRef.current = setTimeout(close, graceDelayMs);
      }
    };
    window.addEventListener('mousemove', handleMove);
    window.addEventListener('blur', close);
    return () => {
      window.removeEventListener('mousemove', handleMove);
      window.removeEventListener('blur', close);
      clearHideTimer();
    };
  }, [isHovered, graceDelayMs]);

  const handleFocus = () => {
    clearHideTimer();
    setIsFocused(true);
  };

  const handleBlur = (e: React.FocusEvent<HTMLElement>) => {
    // Keep visible if focus moved between buttons inside titlebar
    if (e.currentTarget.contains(e.relatedTarget as Node)) {
      return;
    }
    setIsFocused(false);
  };

  const handleTogglePin = () => {
    const nextPinned = !pinned;
    setPinned(nextPinned);
    try {
      localStorage.setItem(PINNED_KEY, String(nextPinned));
    } catch {
      // Not remembered for next time
    }
  };

  // A pinned bar takes its own room: the app moves down (tokens.css, --titlebar-space)
  useEffect(() => {
    document.documentElement.toggleAttribute('data-titlebar-pinned', pinned || !autoHide);
  }, [pinned, autoHide]);

  const isVisible = !autoHide || pinned || isHovered || isFocused || isNotificationOpen;

  return (
    <div
      className={styles.titlebarWrapper}
      onFocus={handleFocus}
      onBlur={handleBlur}
      data-testid="titlebar-wrapper"
    >
      {/* Invisible top edge hit trigger strip */}
      <div
        className={styles.topHitTrigger}
        aria-hidden="true"
        data-testid="top-hit-trigger"
        onMouseMove={handleTriggerMove}
      />

      <header
        className={`${styles.titlebar} ${isMac ? styles.macTitlebar : ''} ${
          isVisible ? styles.visible : styles.hidden
        } ${autoHide && !pinned ? styles.floating : ''}`}
        data-testid="titlebar-header"
        // A clicked button keeps no focus, so it cannot hold the bar open
        onMouseDown={(e) => e.preventDefault()}
      >
        <div className={styles.titlebarLeft}>
          <div className={styles.titlebarTitle}>
            <span>{title}</span>
          </div>
        </div>

        <div className={styles.titlebarActions}>
          {/* Running Pomodoro Live Timer */}
          {activeSession && (
            <button
              type="button"
              className={styles.action}
              onClick={() => useAppStore.getState().setActiveListId('view_pomodoro')}
              aria-label={ariaLabel}
              title={ariaLabel}
            >
              <span
                className={`${styles.pomodoroDot} ${
                  activeSession.isPaused ? styles.pomodoroDotPaused : ''
                }`}
                aria-hidden="true"
              />
              <span>{timeFormatted}</span>
            </button>
          )}

          {/* In-App Notification Center Bell */}
          <button
            type="button"
            className={`${styles.action} ${isNotificationOpen ? styles.actionActive : ''}`}
            onClick={() => toggleNotificationOpen()}
            title="Notification Center"
            aria-label="Notification Center"
          >
            <svg className={styles.actionIcon} viewBox="0 0 24 24" aria-hidden="true">
              <path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9" />
              <path d="M10.3 21a1.94 1.94 0 0 0 3.4 0" />
            </svg>
            {unreadCount > 0 && <span className={styles.unreadCount}>{unreadCount}</span>}
          </button>

          {/* Pin Button */}
          <button
            type="button"
            className={`${styles.action} ${pinned ? styles.actionActive : ''}`}
            onClick={handleTogglePin}
            title={pinned ? 'Unpin Titlebar (Enable Auto-Hide)' : 'Pin Titlebar (Keep Visible)'}
            aria-pressed={pinned}
            aria-label={pinned ? 'Unpin Titlebar (Enable Auto-Hide)' : 'Pin Titlebar (Keep Visible)'}
          >
            <svg className={`${styles.actionIcon} ${styles.pinIcon}`} viewBox="0 0 24 24" aria-hidden="true">
              <path d="M12 17v5" />
              <path d="M9 10.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24V16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-.76a2 2 0 0 0-1.11-1.79l-1.78-.9A2 2 0 0 1 15 10.76V7a1 1 0 0 1 1-1 2 2 0 0 0 0-4H8a2 2 0 0 0 0 4 1 1 0 0 1 1 1z" />
            </svg>
          </button>

          {/* Windows / Linux Window Chrome Controls */}
          {!isMac && (
            <div className={styles.windowControls} aria-label="Window Controls">
              <button
                type="button"
                className={styles.controlButton}
                onClick={() => settingsServiceAdapter.minimize()}
                aria-label="Minimize"
                title="Minimize"
              >
                <svg className={styles.controlIcon} viewBox="0 0 24 24" aria-hidden="true">
                  <path d="M5.5 12h13" />
                </svg>
              </button>
              <button
                type="button"
                className={styles.controlButton}
                onClick={() => settingsServiceAdapter.maximize()}
                aria-label={maximized ? 'Restore' : 'Maximize'}
                title={maximized ? 'Restore' : 'Maximize'}
              >
                <svg className={styles.controlIcon} viewBox="0 0 24 24" aria-hidden="true">
                  <path
                    d={
                      maximized
                        ? 'M19 10h-5V5M14 10l5.5-5.5M5 14h5v5M10 14l-5.5 5.5'
                        : 'M14.5 4.5h5v5M19.5 4.5 14 10M9.5 19.5h-5v-5M4.5 19.5 10 14'
                    }
                  />
                </svg>
              </button>
              <button
                type="button"
                className={`${styles.controlButton} ${styles.closeButton}`}
                onClick={() => settingsServiceAdapter.close()}
                aria-label="Close"
                title="Close"
              >
                <svg className={styles.controlIcon} viewBox="0 0 24 24" aria-hidden="true">
                  <path d="m6.5 6.5 11 11M17.5 6.5l-11 11" />
                </svg>
              </button>
            </div>
          )}
        </div>
      </header>
    </div>
  );
}

export default Titlebar;
