import React, { useState, useEffect, useRef, useCallback } from 'react';
import { ipc } from '../../services/ipc.js';
import { IPC } from '@shared/ipc-channels.js';
import { usePomodoroStore } from '../../stores/pomodoroStore.js';
import { useModuleStore } from '../../stores/moduleStore.js';
import { TileWatermark } from '../sidebar/tile-icons.js';
import type { Area, List, Project, Tag, Task } from '@shared/types/index.js';
import type { ParsedQuickAddResult } from '@shared/types/nlp.js';
import type { SearchResult } from '@shared/types/search.js';
import {
  buildSections,
  placeFor,
  splitQuotedNames,
  type QuickBarData,
  type Row,
} from './quickBar.js';
import styles from './OmnibarView.module.css';

const PLACEHOLDER = 'Search, add a task or start a focus';

interface Stored {
  tasks: Task[];
  areas: Area[];
  projects: Project[];
  tags: Tag[];
  showDueToday?: boolean;
}

/** What the app made of the words typed. */
interface Read {
  text: string;
  parsed: ParsedQuickAddResult | null;
  found: SearchResult[];
}

const NOTHING_STORED: Stored = { tasks: [], areas: [], projects: [], tags: [] };
const NOTHING_READ: Read = { text: '', parsed: null, found: [] };

async function readWords(text: string): Promise<Read> {
  if (!text.trim()) return { ...NOTHING_READ, text };
  const quoted = splitQuotedNames(text);
  const [parsed, found] = await Promise.all([
    ipc.invoke<ParsedQuickAddResult>(IPC.NLP.PARSE, quoted.text).catch(() => null),
    ipc.invoke<SearchResult[]>(IPC.SEARCH.QUERY, text).catch(() => []),
  ]);
  return {
    text,
    parsed: parsed && {
      ...parsed,
      areaName: quoted.areaName ?? parsed.areaName,
      projectName: quoted.projectName ?? parsed.projectName,
    },
    found,
  };
}

/** Saves the typed task with its tags, then tells the main window. */
async function saveTask(parsed: ParsedQuickAddResult, data: QuickBarData): Promise<Task> {
  const { area_id, project_id, list_id } = placeFor(parsed, data);
  const task = await ipc.invoke<Task>(IPC.TASKS.CREATE, {
    title: parsed.cleanTitle,
    area_id,
    project_id,
    list_id,
    priority: parsed.priority,
    due_date: parsed.dueDate,
    due_time: parsed.dueTime,
    all_day: parsed.allDay ? 1 : 0,
    recurrence_rule: parsed.recurrenceRule,
    bucket: parsed.bucket ?? null,
  });
  for (const name of parsed.tagNames) {
    const tag =
      data.tags.find((t) => t.name.toLowerCase() === name.toLowerCase()) ??
      (await ipc.invoke<Tag>(IPC.TAGS.CREATE, { name, color: 'var(--tag-gray)' }));
    await ipc.invoke(IPC.TAGS.ADD_TO_TASK, { taskId: task.id, tagId: tag.id });
  }
  await ipc.invoke(IPC.APP.TASK_ADDED, task.id);
  return task;
}

const ICONS: Record<string, React.ReactElement> = {
  task: <circle cx="12" cy="12" r="9" />,
  done: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="m8 12 3 3 5-6" />
    </>
  ),
  focus: (
    <>
      <circle cx="12" cy="14" r="8" />
      <path d="M10 2h4M12 14l3-3" />
    </>
  ),
  create: <path d="M12 5v14M5 12h14" />,
};

function RowIcon({ icon }: { icon: string }): React.ReactElement {
  if (!ICONS[icon]) {
    const id = icon === 'project' ? 'project:' : icon;
    return <TileWatermark list={{ id } as List} className={styles.icon} />;
  }
  return (
    <svg
      className={styles.icon}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {ICONS[icon]}
    </svg>
  );
}

function Title({ title, match }: { title: string; match?: string }): React.ReactElement {
  const at = match ? title.toLowerCase().indexOf(match.toLowerCase()) : -1;
  if (!match || at < 0) return <span className={styles.title}>{title}</span>;
  return (
    <span className={styles.title}>
      {title.slice(0, at)}
      <strong>{title.slice(at, at + match.length)}</strong>
      {title.slice(at + match.length)}
    </span>
  );
}

function Detail({ row }: { row: Row }): React.ReactElement | null {
  if (!row.sub && !row.tags?.length && !row.after) return null;
  return (
    <span className={styles.sub}>
      {row.sub}
      {row.tags?.map((tag) => (
        <React.Fragment key={tag.name}>
          {' · '}
          <span className={styles.hash} style={tag.color ? { color: tag.color } : undefined}>
            #
          </span>
          {tag.name}
        </React.Fragment>
      ))}
      {row.after && ` · ${row.after}`}
    </span>
  );
}

export function OmnibarView(): React.ReactElement {
  const [input, setInput] = useState('');
  const [read, setRead] = useState<Read>(NOTHING_READ);
  const [stored, setStored] = useState<Stored>(NOTHING_STORED);
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [submitting, setSubmitting] = useState(false);

  const focusMinutes = usePomodoroStore((s) => s.settings.workMinutes);
  const modules = useModuleStore((s) => s.modulesByName);
  const data: QuickBarData = {
    ...stored,
    focusMinutes,
    isEnabled: (name) => modules[name] ?? false,
  };

  const inputRef = useRef<HTMLInputElement>(null);
  const frameRef = useRef<HTMLDivElement>(null);
  const lastReportedHeightRef = useRef(0);
  const pending = useRef<Promise<Read>>(Promise.resolve(NOTHING_READ));

  const sections = buildSections(input, data, read.parsed, read.found);
  const rows = sections.flatMap((section) => section.rows);
  const selected = Math.min(selectedIndex, Math.max(rows.length - 1, 0));
  const verb =
    rows[selected]?.action.kind === 'list'
      ? 'open list'
      : rows[selected]?.key.startsWith('focus-')
        ? 'start'
        : 'choose';

  // Tasks and lists may have changed since the bar was last open
  const reload = useCallback(() => {
    inputRef.current?.focus();
    void useModuleStore.getState().loadModules();
    void usePomodoroStore.getState().loadSettings();
    Promise.all([
      ipc.invoke<Task[]>(IPC.TASKS.GET_ALL),
      ipc.invoke<Area[]>(IPC.AREAS.GET_ALL),
      ipc.invoke<Project[]>(IPC.PROJECTS.GET_ALL),
      ipc.invoke<Tag[]>(IPC.TAGS.GET_ALL),
      ipc.invoke<Record<string, unknown>>(IPC.SETTINGS.GET_ALL).catch(() => null),
    ])
      .then(([tasks, areas, projects, tags, settings]) =>
        setStored({
          showDueToday: settings?.my_day_show_due_today === true,
          tasks,
          areas,
          projects: projects.filter((p) => p.status !== 'archived'),
          tags,
        })
      )
      .catch((err) => console.error('[Omnibar] Could not read the tasks:', err));
  }, []);

  useEffect(() => {
    reload();
    window.addEventListener('focus', reload);
    return () => window.removeEventListener('focus', reload);
  }, [reload]);

  // Ensure transparent background at DOM root level for transparent Electron window
  useEffect(() => {
    if (typeof document === 'undefined') return;
    const htmlEl = document.documentElement;
    const bodyEl = document.body;
    const rootEl = document.getElementById('root');

    const origHtmlBg = htmlEl.style.background;
    const origBodyBg = bodyEl.style.background;
    const origRootBg = rootEl?.style.background;

    htmlEl.style.setProperty('background', 'transparent', 'important');
    htmlEl.style.overflow = 'hidden';
    bodyEl.style.setProperty('background', 'transparent', 'important');
    bodyEl.style.overflow = 'hidden';
    if (rootEl) {
      rootEl.style.setProperty('background', 'transparent', 'important');
      rootEl.style.overflow = 'hidden';
    }

    return () => {
      htmlEl.style.background = origHtmlBg;
      htmlEl.style.overflow = '';
      bodyEl.style.background = origBodyBg;
      bodyEl.style.overflow = '';
      if (rootEl && origRootBg !== undefined) {
        rootEl.style.background = origRootBg;
        rootEl.style.overflow = '';
      }
    };
  }, []);

  // Dynamically resize window to match the card and its clear edge
  useEffect(() => {
    const el = frameRef.current;
    if (!el) return;

    const updateHeight = () => {
      const rect = el.getBoundingClientRect();
      const newHeight = Math.ceil(rect.height);
      const newWidth = Math.ceil(rect.width) || 660;
      if (newHeight > 0 && Math.abs(newHeight - lastReportedHeightRef.current) > 1) {
        lastReportedHeightRef.current = newHeight;
        ipc.invoke(IPC.APP.RESIZE_OMNIBAR, { width: newWidth, height: newHeight }).catch(() => {});
      }
    };

    updateHeight();

    if (typeof ResizeObserver !== 'undefined') {
      const observer = new ResizeObserver(() => {
        updateHeight();
      });
      observer.observe(el);
      return () => observer.disconnect();
    }
  }, []);

  // The field is switched off while sending: give it the cursor back for the next time
  useEffect(() => {
    if (!submitting) inputRef.current?.focus();
  }, [submitting]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        ipc.invoke(IPC.APP.HIDE_OMNIBAR).catch(() => {});
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const text = e.target.value;
    setInput(text);
    setSelectedIndex(0);
    if (!text.trim()) setRead(NOTHING_READ);
    pending.current = readWords(text);
    pending.current.then((result) => {
      if (inputRef.current?.value === result.text) setRead(result);
    });
  };

  const choose = async (index: number) => {
    if (submitting) return;

    try {
      setSubmitting(true);
      // Enter can come before the last words have been read
      const latest = read.text === input ? read : await pending.current;
      const list = buildSections(input, data, latest.parsed, latest.found).flatMap((s) => s.rows);
      const action = list[Math.min(index, list.length - 1)]?.action;
      if (!action) return;

      if (action.kind === 'create') {
        await saveTask(latest.parsed!, data);
      } else if (action.kind === 'focus') {
        const task = action.createFirst ? await saveTask(latest.parsed!, data) : null;
        // The main window runs the timer
        await ipc.invoke(IPC.POMODORO.ACTION, {
          action: 'start',
          minutes: action.minutes,
          taskId: task?.id ?? action.taskId,
          taskTitle: task?.title ?? action.taskTitle,
        });
      } else {
        await ipc.invoke(IPC.APP.SHOW_IN_MAIN, {
          listId: action.listId,
          taskId: action.kind === 'task' ? action.taskId : undefined,
        });
      }

      setInput('');
      setRead(NOTHING_READ);
      setSelectedIndex(0);
      await ipc.invoke(IPC.APP.HIDE_OMNIBAR);
    } catch (err) {
      console.error('[Omnibar] Action failed:', err);
    } finally {
      setSubmitting(false);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      if (rows.length === 0) return;
      const step = e.key === 'ArrowDown' ? 1 : -1;
      setSelectedIndex((selected + step + rows.length) % rows.length);
    } else if (e.key === 'Enter') {
      e.preventDefault();
      void choose(selected);
    }
  };

  let index = -1;

  return (
    <div
      ref={frameRef}
      className={styles.omnibarOverlay}
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          ipc.invoke(IPC.APP.HIDE_OMNIBAR).catch(() => {});
        }
      }}
    >
      <div className={styles.omnibarCard} onClick={(e) => e.stopPropagation()}>
        <div className={styles.inputRow}>
          <svg
            className={styles.searchIcon}
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.7"
            strokeLinecap="round"
            aria-hidden="true"
          >
            <circle cx="11" cy="11" r="7" />
            <path d="m21 21-4.3-4.3" />
          </svg>

          <input
            ref={inputRef}
            type="text"
            role="combobox"
            aria-label={PLACEHOLDER}
            aria-expanded={rows.length > 0}
            aria-controls="quickbar-rows"
            aria-activedescendant={rows.length > 0 ? `quickbar-row-${selected}` : undefined}
            className={styles.omnibarInput}
            placeholder={PLACEHOLDER}
            value={input}
            onChange={handleInputChange}
            onKeyDown={handleKeyDown}
            disabled={submitting}
            autoFocus
          />

          <button
            type="button"
            className={styles.keyCap}
            onClick={() => ipc.invoke(IPC.APP.HIDE_OMNIBAR).catch(() => {})}
          >
            Esc
          </button>
        </div>

        <div id="quickbar-rows" role="listbox" aria-label="Results" className={styles.results}>
          {sections.map((section) => (
            <div key={section.title} role="group" aria-label={section.title}>
              <div className={styles.heading}>{section.title}</div>
              {section.rows.map((row) => {
                const at = ++index;
                return (
                  <div
                    key={row.key}
                    id={`quickbar-row-${at}`}
                    role="option"
                    aria-selected={at === selected}
                    className={styles.row}
                    onMouseMove={() => setSelectedIndex(at)}
                    onClick={() => void choose(at)}
                  >
                    <RowIcon icon={row.icon} />
                    <span className={styles.words}>
                      <Title title={row.title} match={row.match} />
                      <Detail row={row} />
                    </span>
                    {row.meta && <span className={styles.meta}>{row.meta}</span>}
                    {at === selected && row.action.kind === 'create' && row.sub && (
                      <kbd className={styles.keyCap}>Enter</kbd>
                    )}
                  </div>
                );
              })}
            </div>
          ))}
        </div>

        <div className={styles.footer}>
          <span>
            <kbd className={styles.keyCap}>↑↓</kbd> move
          </span>
          <span>
            <kbd className={styles.keyCap}>Enter</kbd> {verb}
          </span>
        </div>
      </div>
    </div>
  );
}

export default OmnibarView;
