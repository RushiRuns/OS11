import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ESTIMATE_PRESETS, formatEstimate, parseEstimate } from '@shared/utils/estimate.js';
import styles from './EstimatePopover.module.css';

interface EstimatePopoverProps {
  /** The task's estimate now, in minutes */
  value: number | null | undefined;
  /** Where the pop-up opens: the corner of what was clicked */
  position: { x: number; y: number };
  /** Called with the minutes, or null to take the estimate away */
  onSelect: (minutes: number | null) => void;
  onClose: () => void;
}

const WIDTH = 262;
const HEIGHT = 168;

/** A pop-up with the usual estimates to pick, and a box where any time can be typed: "45", "1h 30m", "1.5h". */
export function EstimatePopover({ value, position, onSelect, onClose }: EstimatePopoverProps): React.ReactElement | null {
  const [text, setText] = useState(value ? formatEstimate(value) : '');
  const [unreadable, setUnreadable] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    inputRef.current?.focus();
    inputRef.current?.select();
  }, []);

  // Escape closes it, and is not also taken by the list behind
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !e.defaultPrevented) {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const pick = (minutes: number | null) => {
    onSelect(minutes);
    onClose();
  };

  const submit = () => {
    if (!text.trim()) {
      pick(null);
      return;
    }
    const minutes = parseEstimate(text);
    if (minutes === null) {
      setUnreadable(true);
      return;
    }
    pick(minutes);
  };

  const top = Math.max(8, Math.min(position.y, window.innerHeight - HEIGHT - 8));
  const left = Math.max(8, Math.min(position.x, window.innerWidth - WIDTH - 8));

  const popover = (
    <div className={styles.backdrop} onClick={onClose} onContextMenu={(e) => e.preventDefault()}>
      <div
        className={styles.card}
        style={{ top, left }}
        role="dialog"
        aria-label="Estimate"
        // Keeps the list's own keys (arrows, Enter, Space) away while this is open
        data-state="open"
        onClick={(e) => e.stopPropagation()}
        onPointerDown={(e) => e.stopPropagation()}
      >
        <div className={styles.inputRow}>
          <input
            ref={inputRef}
            type="text"
            className={styles.input}
            placeholder="Type a time, like 1h 30m"
            aria-label="Type an estimate"
            aria-invalid={unreadable}
            value={text}
            onChange={(e) => {
              setText(e.target.value);
              setUnreadable(false);
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                submit();
              }
            }}
          />
        </div>
        {unreadable && <div className={styles.error}>Try “45”, “1h” or “1h 30m”</div>}
        <div className={styles.presets} role="group" aria-label="Usual estimates">
          {ESTIMATE_PRESETS.map((minutes) => (
            <button
              key={minutes}
              type="button"
              className={`${styles.preset} ${value === minutes ? styles.presetOn : ''}`}
              aria-pressed={value === minutes}
              onClick={() => pick(minutes)}
            >
              {formatEstimate(minutes)}
            </button>
          ))}
        </div>
        <button type="button" className={styles.clear} disabled={!value} onClick={() => pick(null)}>
          No estimate
        </button>
      </div>
    </div>
  );

  if (typeof document === 'undefined') return null;
  return createPortal(popover, document.getElementById('radix-portal') || document.body);
}

export default EstimatePopover;
