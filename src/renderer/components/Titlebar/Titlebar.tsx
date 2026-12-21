import React, { useState, useRef, useEffect } from 'react';
import { settingsServiceAdapter } from '../../services/settings-service-adapter.js';
import { useNotificationStore } from '../../stores/notificationStore.js';
import { ipc } from '../../services/ipc.js';
import { IPC } from '@shared/ipc-channels.js';
import { usePomodoroStore } from '../../stores/pomodoroStore.js';
import { useAppStore } from '../../stores/app-store.js';
import styles from './Titlebar.module.css';

/** Maximized, only this much at the top edge opens a hidden bar. */
const MAXIMIZED_TRIGGER = 4;
/** A pointer lower than the bar is back in the app. */
const BAR_HEIGHT = 28;
const PINNED_KEY = 'os11.titlebarPinned';

function readPinned(): boolean {
  try {
    return localStorage.getItem(PINNED_KEY) === 'true';
  } catch {
    return false;
  }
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
    const maximized = window.outerHeight >= window.screen.availHeight;
    if (!maximized || e.clientY <= MAXIMIZED_TRIGGER) {
      handleMouseEnter();
    }
  };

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
        }`}
        data-testid="titlebar-header"
        // A clicked button keeps no focus, so it cannot hold the bar open
        onMouseDown={(e) => e.preventDefault()}
      >
        <div className={styles.titlebarLeft}>
          <div className={styles.titlebarTitle}>
            <span>{title}</span>
          </div>
        </div>

        {/* Opens the quick bar, which searches and adds */}
        <button
          type="button"
          className={styles.searchBox}
          onClick={() => {
            ipc.invoke(IPC.APP.SHOW_OMNIBAR).catch(() => {});
          }}
        >
          <svg className={styles.searchIcon} viewBox="0 0 24 24" aria-hidden="true">
            <circle cx="11" cy="11" r="7" />
            <path d="m20 20-4-4" />
          </svg>
          <span>Search or add a task</span>
        </button>

        <div className={styles.titlebarActions}>
          {/* Running Pomodoro Live Timer */}
          {activeSession && (
            <button
              type="button"
              className={styles.pomodoroTimer}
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
            className={`${styles.bellButton} ${isNotificationOpen ? styles.bellButtonActive : ''}`}
            onClick={() => toggleNotificationOpen()}
            title="Notification Center"
            aria-label="Notification Center"
          >
            <svg className={styles.bellIcon} viewBox="0 0 24 24">
              <path d="M12 22c1.1 0 2-.9 2-2h-4c0 1.1.9 2 2 2zm6-6v-5c0-3.07-1.63-5.64-4.5-6.32V4c0-.83-.67-1.5-1.5-1.5s-1.5.67-1.5 1.5v.68C7.64 5.36 6 7.92 6 11v5l-2 2v1h16v-1l-2-2zm-2 1H8v-6c0-2.48 1.51-4.5 4-4.5s4 2.02 4 4.5v6z" />
            </svg>
            {unreadCount > 0 && <span className={styles.unreadBadge}>{unreadCount}</span>}
          </button>

          {/* Pin Button */}
          <button
            type="button"
            className={`${styles.pinButton} ${pinned ? styles.pinButtonActive : ''}`}
            onClick={handleTogglePin}
            title={pinned ? 'Unpin Titlebar (Enable Auto-Hide)' : 'Pin Titlebar (Keep Visible)'}
            aria-pressed={pinned}
            aria-label={pinned ? 'Unpin Titlebar (Enable Auto-Hide)' : 'Pin Titlebar (Keep Visible)'}
          >
            <svg className={styles.pinIcon} viewBox="0 0 24 24">
              <path d="M16 12V4h1V2H7v2h1v8l-2 2v2h5.2v6h1.6v-6H18v-2l-2-2z" />
            </svg>
          </button>

          {/* Windows / Linux Window Chrome Controls */}
          {!isMac && (
            <div className={styles.windowControls} aria-label="Window Controls">
              <button
                type="button"
                className={`${styles.controlButton} ${styles.minimizeButton}`}
                onClick={() => settingsServiceAdapter.minimize()}
                aria-label="Minimize"
                title="Minimize"
              />
              <button
                type="button"
                className={`${styles.controlButton} ${styles.maximizeButton}`}
                onClick={() => settingsServiceAdapter.maximize()}
                aria-label="Maximize"
                title="Maximize"
              />
              <button
                type="button"
                className={`${styles.controlButton} ${styles.closeButton}`}
                onClick={() => settingsServiceAdapter.close()}
                aria-label="Close"
                title="Close"
              />
            </div>
          )}
        </div>
      </header>
    </div>
  );
}

export default Titlebar;
