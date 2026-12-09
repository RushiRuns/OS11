import React, { useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { capitalizeFirstLetter } from '@shared/utils/index.js';
import { useProjectStore } from '../../stores/projectStore.js';
import { useAreaStore } from '../../stores/areaStore.js';
import { useListStore } from '../../stores/listStore.js';
import { formatDueLabel } from './due-label.js';
import { CardGlyph } from './card-glyphs.js';
import { leavePeek, stayOnPeek, type Peek } from './peek.js';
import styles from './PeekCard.module.css';

/** The card shows this many subtasks and files, then how many more there are */
const MOST_SUBTASKS = 8;
const MOST_FILES = 4;
const EDGE = 8;

export default function PeekCard({ peek }: { peek: Peek }): React.ReactElement {
  const { task, notes, subtasks, files, anchor } = peek;
  const cardRef = useRef<HTMLDivElement>(null);
  const [place, setPlace] = useState<{ top: number; left: number } | null>(null);

  const project = useProjectStore((s) => (task.project_id ? s.projectsById[task.project_id] : undefined));
  const area = useAreaStore((s) => (task.area_id ? s.areasById[task.area_id] : undefined));
  const list = useListStore((s) => (task.list_id ? s.listsById[task.list_id] : undefined));
  const due = formatDueLabel(task.due_date, task.due_time, task.all_day, new Date(), true);
  const where = [project?.name ?? area?.name ?? list?.name, due?.label].filter(Boolean).join(' · ');
  const done = subtasks.filter((t) => t.is_completed === 1).length;

  // Under the row, or over it where the window ends
  useLayoutEffect(() => {
    const card = cardRef.current;
    if (!card) return;
    const below = anchor.bottom - 2;
    const fits = below + card.offsetHeight <= window.innerHeight - EDGE;
    setPlace({
      top: fits ? below : Math.max(EDGE, anchor.top - card.offsetHeight + 2),
      left: Math.max(EDGE, Math.min(anchor.left + 16, window.innerWidth - card.offsetWidth - EDGE)),
    });
  }, [anchor]);

  return createPortal(
    <div
      ref={cardRef}
      className={styles.card}
      style={place ?? { top: 0, left: 0, visibility: 'hidden' }}
      role="tooltip"
      aria-label={`Peek at ${task.title}`}
      data-peek-card
      onPointerEnter={stayOnPeek}
      onPointerLeave={leavePeek}
    >
      <div className={styles.title}>{capitalizeFirstLetter(task.title)}</div>
      {where && <div className={styles.where}>{where}</div>}
      {notes && <p className={styles.notes}>{notes}</p>}
      {subtasks.length > 0 && (
        <>
          <div className={styles.heading}>
            Subtasks · {done} of {subtasks.length}
          </div>
          <ul className={styles.subtasks}>
            {subtasks.slice(0, MOST_SUBTASKS).map((sub) => (
              <li key={sub.id} className={sub.is_completed === 1 ? styles.done : undefined}>
                <span className={styles.circle} aria-hidden="true" />
                <span className={styles.subtitle}>{capitalizeFirstLetter(sub.title)}</span>
              </li>
            ))}
          </ul>
          {subtasks.length > MOST_SUBTASKS && (
            <div className={styles.more}>{subtasks.length - MOST_SUBTASKS} more</div>
          )}
        </>
      )}
      {files.length > 0 && (
        <>
          <div className={styles.heading}>Files</div>
          <ul className={styles.files}>
            {files.slice(0, MOST_FILES).map((name, index) => (
              <li key={`${name}-${index}`}>
                <CardGlyph name="clip" />
                <span className={styles.fileName}>{name}</span>
              </li>
            ))}
          </ul>
          {files.length > MOST_FILES && <div className={styles.more}>{files.length - MOST_FILES} more</div>}
        </>
      )}
      <div className={styles.keys}>
        <kbd>Space</kbd> open · <kbd>Esc</kbd> close
      </div>
    </div>,
    document.body
  );
}
