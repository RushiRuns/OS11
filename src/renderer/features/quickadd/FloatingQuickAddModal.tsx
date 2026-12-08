import React, { useState, useEffect, useRef, useCallback } from 'react';
import { format } from 'date-fns';
import { playTaskCreateSound } from '../../utils/sound-effects.js';
import { ipc } from '../../services/ipc.js';
import { IPC } from '@shared/ipc-channels.js';
import { addDaysISO, toISODateOnly } from '@shared/utils/date.js';
import type { Tag, Task } from '@shared/types/index.js';
import { dayLabel } from '../omnibar/quickBar.js';
import styles from './FloatingQuickAddModal.module.css';

interface CreatedSessionItem {
  id: string;
  title: string;
}

type MenuName = 'date' | 'tags' | 'priority';

const PRIORITIES = [
  { value: 1, name: 'Low', className: styles.low },
  { value: 2, name: 'Medium', className: styles.medium },
  { value: 3, name: 'High', className: styles.high },
  { value: 4, name: 'Critical', className: styles.critical },
  { value: 0, name: 'None', className: '' },
];

/** The app's "Next week" is seven days from today. */
const DAYS = [
  { name: 'Today', after: 0 },
  { name: 'Tomorrow', after: 1 },
  { name: 'Next week', after: 7 },
];

function shortDay(date: string): string {
  const [year, month, day] = date.split('-').map(Number);
  return format(new Date(year, month - 1, day), 'EEE d');
}

function Icon({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <svg
      className={`${styles.icon} ${className ?? ''}`}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {children}
    </svg>
  );
}

const CALENDAR = (
  <>
    <rect x="3" y="4" width="18" height="18" rx="2" />
    <path d="M16 2v4M8 2v4M3 10h18" />
  </>
);
const TAG = (
  <>
    <path d="M12.6 2.6A2 2 0 0 0 11.2 2H4a2 2 0 0 0-2 2v7.2a2 2 0 0 0 .6 1.4l8.7 8.7a2.4 2.4 0 0 0 3.4 0l6.6-6.6a2.4 2.4 0 0 0 0-3.4z" />
    <path d="M7.5 7.5h.01" />
  </>
);
const STAR = (
  <polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2" />
);
const FLAG = <path d="M4 15s1-1 4-1 5 2 8 2 4-1 4-1V3s-1 1-4 1-5-2-8-2-4 1-4 1zM4 22v-7" />;
const CHECK = <path d="m5 12 5 5 9-11" />;

/** A small menu under one of the buttons. The arrow keys move inside it. */
function Menu({ title, children }: { title: string; children: React.ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const menu = ref.current;
    const chosen = menu?.querySelector<HTMLElement>('[aria-checked="true"]');
    (chosen ?? menu?.querySelector<HTMLElement>('button'))?.focus();
  }, []);

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    const items = [...(ref.current?.querySelectorAll<HTMLElement>('button') ?? [])];
    const at = items.indexOf(document.activeElement as HTMLElement);
    if (at < 0) return;
    e.preventDefault();
    const step = e.key === 'ArrowDown' ? 1 : -1;
    items[(at + step + items.length) % items.length]?.focus();
  };

  return (
    <div ref={ref} className={styles.menu} role="menu" aria-label={title} onKeyDown={handleKeyDown}>
      <div className={styles.menuTitle}>{title}</div>
      {children}
    </div>
  );
}

export function FloatingQuickAddModal(): React.ReactElement {
  const [title, setTitle] = useState('');
  const [notes, setNotes] = useState('');
  const [priority, setPriority] = useState<number>(0);
  const [isStarred, setIsStarred] = useState(false);
  const [dueDate, setDueDate] = useState<string | null>(null);
  const [selectedTagNames, setSelectedTagNames] = useState<string[]>([]);
  const [isContinue, setIsContinue] = useState(false);
  const [sessionTasks, setSessionTasks] = useState<CreatedSessionItem[]>([]);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [tags, setTags] = useState<Tag[]>([]);
  const [menu, setMenu] = useState<MenuName | null>(null);
  const [isPicking, setIsPicking] = useState(false);

  const titleInputRef = useRef<HTMLInputElement>(null);

  // The window is only hidden between uses, so read the tags again each time it comes back
  const reload = useCallback(() => {
    ipc
      .invoke<Tag[]>(IPC.TAGS.GET_ALL)
      .then((all) => setTags(all))
      .catch((err) => console.error('[QuickAddModal] Could not read the tags:', err));
  }, []);

  useEffect(() => {
    reload();
    titleInputRef.current?.focus();
    window.addEventListener('focus', reload);
    return () => window.removeEventListener('focus', reload);
  }, [reload]);

  const clearForm = () => {
    setTitle('');
    setNotes('');
    setPriority(0);
    setIsStarred(false);
    setDueDate(null);
    setSelectedTagNames([]);
    setMenu(null);
  };

  const handleClose = () => {
    setMenu(null);
    ipc.invoke(IPC.APP.CLOSE).catch(() => {});
  };

  // Esc closes a menu first, then the window. Ctrl+Shift+C keeps the window open for another.
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        if (menu) {
          setMenu(null);
          titleInputRef.current?.focus();
        } else {
          handleClose();
        }
      } else if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === 'c') {
        e.preventDefault();
        setIsContinue((prev) => !prev);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [menu]);

  const toggleMenu = (name: MenuName) => {
    setIsPicking(false);
    setMenu((prev) => (prev === name ? null : name));
  };

  const closeMenu = () => {
    setMenu(null);
    titleInputRef.current?.focus();
  };

  const chooseDate = (date: string | null) => {
    setDueDate(date);
    closeMenu();
  };

  const handleSubmit = async (e?: React.FormEvent) => {
    e?.preventDefault();
    const trimmedTitle = title.trim();
    if (!trimmedTitle || isSubmitting) return;

    setIsSubmitting(true);
    try {
      const created = await ipc.invoke<Task>(IPC.TASKS.CREATE, {
        title: trimmedTitle,
        notes: notes.trim() || null,
        list_id: 'list_inbox',
        priority,
        is_starred: isStarred ? 1 : 0,
        due_date: dueDate,
      });

      for (const tagName of selectedTagNames) {
        const tag = tags.find((t) => t.name === tagName);
        if (tag) {
          await ipc.invoke(IPC.TAGS.ADD_TO_TASK, { taskId: created.id, tagId: tag.id });
        }
      }

      // So the main window shows it at once
      await ipc.invoke(IPC.APP.TASK_ADDED, created.id);
      playTaskCreateSound();
      clearForm();

      if (isContinue) {
        setSessionTasks((prev) => [...prev, { id: created.id, title: trimmedTitle }]);
        setTimeout(() => {
          titleInputRef.current?.focus();
        }, 50);
      } else {
        setSessionTasks([]);
        handleClose();
      }
    } catch (err) {
      console.error('[QuickAddModal] Failed to create task:', err);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleTitleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSubmit();
    }
  };

  const chosenPriority = PRIORITIES.find((p) => p.value === priority && p.value > 0);
  const today = toISODateOnly();
  const tagColor = (name: string) => tags.find((t) => t.name === name)?.color ?? undefined;

  return (
    <div
      className={styles.container}
      onMouseDown={(e) => {
        if (!(e.target as HTMLElement).closest(`.${styles.anchor}`)) setMenu(null);
      }}
    >
      <div className={styles.modalLayout}>
        <form className={styles.modalCard} onSubmit={handleSubmit}>
          <div className={styles.body}>
            <div className={styles.circle} aria-hidden="true" />
            <div className={styles.fields}>
              <input
                ref={titleInputRef}
                type="text"
                className={styles.titleInput}
                placeholder="New task"
                aria-label="Task title"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                onKeyDown={handleTitleKeyDown}
                autoFocus
              />
              <textarea
                className={styles.notesInput}
                placeholder="Notes"
                aria-label="Notes"
                rows={1}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
                    e.preventDefault();
                    handleSubmit();
                  }
                }}
              />

              <div className={styles.metaRow}>
                <div className={styles.anchor}>
                  <button
                    type="button"
                    className={`${styles.metaBtn} ${dueDate ? styles.metaBtnSet : ''}`}
                    onClick={() => toggleMenu('date')}
                    aria-label={dueDate ? `Due date: ${dayLabel(dueDate, today)}` : 'Due date'}
                    aria-haspopup="menu"
                    aria-expanded={menu === 'date'}
                  >
                    <Icon>{CALENDAR}</Icon>
                    {dueDate && dayLabel(dueDate, today)}
                  </button>
                  {menu === 'date' && (
                    <Menu title="Due date">
                      {DAYS.map((choice) => {
                        const date = addDaysISO(today, choice.after);
                        return (
                          <button
                            key={choice.name}
                            type="button"
                            role="menuitemradio"
                            aria-checked={dueDate === date}
                            className={styles.menuItem}
                            onClick={() => chooseDate(dueDate === date ? null : date)}
                          >
                            <Icon className={styles.tick}>{CHECK}</Icon>
                            <span className={styles.menuName}>{choice.name}</span>
                            <span className={styles.menuHint}>{shortDay(date)}</span>
                          </button>
                        );
                      })}
                      {isPicking ? (
                        <input
                          type="date"
                          className={styles.dateInput}
                          aria-label="Date"
                          defaultValue={dueDate ?? today}
                          autoFocus
                          onChange={(e) => setDueDate(e.target.value || null)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault();
                              chooseDate(e.currentTarget.value || null);
                            }
                          }}
                        />
                      ) : (
                        <button
                          type="button"
                          role="menuitem"
                          className={styles.menuItem}
                          onClick={() => setIsPicking(true)}
                        >
                          <Icon>{CALENDAR}</Icon>
                          <span className={styles.menuName}>Pick a date</span>
                        </button>
                      )}
                    </Menu>
                  )}
                </div>

                <div className={styles.anchor}>
                  <button
                    type="button"
                    className={`${styles.metaBtn} ${selectedTagNames.length ? styles.metaBtnSet : ''}`}
                    onClick={() => toggleMenu('tags')}
                    aria-label={
                      selectedTagNames.length ? `Tags: ${selectedTagNames.join(', ')}` : 'Tags'
                    }
                    aria-haspopup="menu"
                    aria-expanded={menu === 'tags'}
                  >
                    <Icon>{TAG}</Icon>
                    {selectedTagNames.length > 0 && (
                      <span>
                        <span
                          className={styles.hash}
                          style={{ color: tagColor(selectedTagNames[0]) }}
                        >
                          #
                        </span>
                        {selectedTagNames[0]}
                        {selectedTagNames.length > 1 && ` +${selectedTagNames.length - 1}`}
                      </span>
                    )}
                  </button>
                  {menu === 'tags' && (
                    <Menu title="Tags">
                      {tags.length === 0 && <div className={styles.menuTitle}>No tags yet</div>}
                      {tags.map((tag) => {
                        const isSelected = selectedTagNames.includes(tag.name);
                        return (
                          <button
                            key={tag.id}
                            type="button"
                            role="menuitemcheckbox"
                            aria-checked={isSelected}
                            className={styles.menuItem}
                            onClick={() =>
                              setSelectedTagNames((prev) =>
                                isSelected
                                  ? prev.filter((n) => n !== tag.name)
                                  : [...prev, tag.name]
                              )
                            }
                          >
                            <span className={styles.box} aria-hidden="true">
                              {isSelected && <Icon>{CHECK}</Icon>}
                            </span>
                            <span className={styles.menuName}>
                              <span className={styles.hash} style={{ color: tag.color ?? undefined }}>
                                #
                              </span>
                              {tag.name}
                            </span>
                          </button>
                        );
                      })}
                    </Menu>
                  )}
                </div>

                <button
                  type="button"
                  className={`${styles.metaBtn} ${isStarred ? styles.starred : ''}`}
                  onClick={() => setIsStarred((prev) => !prev)}
                  aria-label="Important"
                  aria-pressed={isStarred}
                >
                  <Icon>{STAR}</Icon>
                </button>

                <div className={styles.anchor}>
                  <button
                    type="button"
                    className={`${styles.metaBtn} ${chosenPriority ? styles.metaBtnSet : ''}`}
                    onClick={() => toggleMenu('priority')}
                    aria-label={chosenPriority ? `Priority: ${chosenPriority.name}` : 'Priority'}
                    aria-haspopup="menu"
                    aria-expanded={menu === 'priority'}
                  >
                    <Icon className={chosenPriority?.className}>{FLAG}</Icon>
                    {chosenPriority?.name}
                  </button>
                  {menu === 'priority' && (
                    <Menu title="Priority">
                      {PRIORITIES.map((choice) => (
                        <button
                          key={choice.value}
                          type="button"
                          role="menuitemradio"
                          aria-checked={priority === choice.value}
                          className={styles.menuItem}
                          onClick={() => {
                            setPriority(choice.value);
                            closeMenu();
                          }}
                        >
                          <Icon className={styles.tick}>{CHECK}</Icon>
                          <span className={styles.menuName}>{choice.name}</span>
                          <Icon className={choice.className}>{FLAG}</Icon>
                        </button>
                      ))}
                    </Menu>
                  )}
                </div>
              </div>
            </div>
          </div>

          <div className={styles.footerBar}>
            <button
              type="button"
              role="switch"
              aria-checked={isContinue}
              className={styles.keepOpen}
              onClick={() => setIsContinue((prev) => !prev)}
              title="Ctrl+Shift+C"
            >
              <span className={styles.switch} aria-hidden="true" />
              Keep open for another
            </button>

            <div className={styles.actionsGroup}>
              <button type="button" className={styles.cancelBtn} onClick={handleClose}>
                Cancel
              </button>
              <button
                type="submit"
                className={styles.saveBtn}
                disabled={!title.trim() || isSubmitting}
              >
                {isSubmitting ? 'Saving...' : 'Save'}
              </button>
            </div>
          </div>
        </form>

        {isContinue && sessionTasks.length > 0 && (
          <div className={styles.sessionDrawer}>
            <div className={styles.sessionHeader}>Added this session · {sessionTasks.length}</div>
            {sessionTasks.map((t) => (
              <div key={t.id} className={styles.sessionItem}>
                <Icon className={styles.done}>{CHECK}</Icon>
                <span className={styles.sessionTitle}>{t.title}</span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

export default FloatingQuickAddModal;
