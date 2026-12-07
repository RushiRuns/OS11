# Plan 30: the project table

Follow `AGENTS.md` at the project root.

## Goal

Make a project's Table view match the design:

- No box around the table, no lines between columns, taller rows, quiet column names.
- Values are plain words ("25 Dec", a flag and "Medium", "60 min", the section's name). Clicking one still edits it.
- The toolbar goes. The "Columns" button becomes an icon in the project header, and the task counts go under the project's name.
- The add row at the end of the table goes. The "New task" bar of the list view takes its place.

Sorting by a column, resizing a column, hiding columns, editing in a cell, ticking a task, opening a task and the right-click menu all stay.

## Design

Both in `docs/rebuild/designs/30-table/`.

| Picture | What it shows |
|---|---|
| `project-table-light.png` and `project-table-dark.png` | A project's Table view |

Match the **header**, the **column names**, the **rows** and the **"New task" bar**.

Where the app differs from the pictures, on purpose:

- An overdue date stays **red**.
- A cell with more tags than fit ends with "…".
- The pictures have other tasks and another day as today. Ignore that.

Not part of this plan: the other project views and the search box.

## Files you may edit

1. `src/renderer/features/projects/ProjectTableView.tsx`
2. `src/renderer/features/projects/ProjectTableView.module.css`
3. `src/renderer/features/projects/ProjectHeader.tsx`
4. `src/renderer/features/projects/ProjectHeader.module.css`
5. `src/renderer/features/projects/Projects.tsx`
6. `src/renderer/styles/tokens.css`
7. `tests/unit/table-look.test.ts` (new)

Nothing else.

## Steps

In steps 3 to 8, there are three kinds of change:

- **Replace** and **With**: the first block is code that is in the file now. Put the second block in its place. Keep the spaces at the start of each line exactly as shown, and change nothing between or around the blocks.
- **Delete**: remove the lines in the block, and nothing else.
- **Replace the whole file**: delete everything in the file and put in exactly the block shown. Add nothing and leave nothing out.

If a block is not in the file exactly as written, stop and tell the owner.

### Step 1: take the "before" pictures

```powershell
npm run build
```

```powershell
node scripts/rebuild/shot-screens.cjs p30-before project-table
```

Expected: the line `saved project-table`, then `2 pictures in docs\rebuild\shots\screens\p30-before`.

A see-through copy of the app runs for a few minutes and closes by itself. Only its tray icon shows. Do not click it. If a line starts `FAILED`, run the command once more and report both results. If it is still running after eight minutes, stop and tell the owner.

### Step 2: create the test

Create `tests/unit/table-look.test.ts` with exactly this content. It describes what the table must draw. Do not change it later.

```ts
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';

const read = (file: string): string =>
  readFileSync(path.resolve(process.cwd(), 'src/renderer/features/projects', file), 'utf8');

const tsx = read('ProjectTableView.tsx');
const css = read('ProjectTableView.module.css');
const header = read('ProjectHeader.tsx');

const rule = (selector: string): string => {
  const start = css.indexOf(`${selector} {`);
  return start === -1 ? '' : css.slice(start, css.indexOf('}', start));
};

describe('The project table', () => {
  it('is not boxed in', () => {
    expect(rule('.tableContainer')).not.toContain('border');
    expect(rule('.tableContainer')).not.toContain('box-shadow');
    expect(rule('.th')).not.toContain('border-right');
  });

  it('has the "New task" bar instead of a toolbar and an add row', () => {
    expect(tsx).toContain('<InlineTaskCreator defaultProjectId={project.id} />');
    expect(tsx).not.toMatch(/tableToolbar|addRow|⚙|＋/);
  });

  it('puts "Columns" and the counts in the project header', () => {
    expect(tsx).toContain('aria-label="Customize columns"');
    expect(tsx).toContain("getElementById('project-view-tools')");
    expect(header).toContain('id="project-view-tools"');
    expect(header).toContain('completed');
  });

  it('draws a round checkbox and a flag', () => {
    expect(tsx).toContain('shape="circle"');
    expect(tsx).toContain('<CardGlyph name="flag" />');
  });

  it('shows values as words until they are edited', () => {
    expect(tsx).toContain('formatDueLabel(');
    expect(rule('.fieldInput')).toContain('opacity: 0');
    expect(rule('.fieldInput:focus-visible')).toContain('opacity: 1');
  });
});
```

### Step 3: what the table shows

All of this step is in `src/renderer/features/projects/ProjectTableView.tsx`. Do the parts in order. Until the last part is done, the file will not type-check. That is expected.

#### 3a: what the table needs from elsewhere

Replace:

```tsx
import { EmptyState } from '../../components/EmptyState/EmptyState.js';
import styles from './ProjectTableView.module.css';
```

With:

```tsx
import { EmptyState } from '../../components/EmptyState/EmptyState.js';
import { InlineTaskCreator } from '../tasks/InlineTaskCreator.js';
import { CardGlyph } from '../tasks/card-glyphs.js';
import { formatDueLabel } from '../tasks/due-label.js';
import styles from './ProjectTableView.module.css';
```

#### 3b: column names, and dates written like the rest of the app

Replace:

```tsx
  { key: 'due_date', label: 'Due Date', defaultWidth: 145 },
  { key: 'priority', label: 'Priority', defaultWidth: 110 },
  { key: 'tags', label: 'Tags', defaultWidth: 150 },
  { key: 'estimated_minutes', label: 'Est. Time', defaultWidth: 90 },
  { key: 'section', label: 'Section', defaultWidth: 130 },
  { key: 'assignee', label: 'Assignee', defaultWidth: 110 },
];

function formatDueDate(dueDate?: string | null): string | null {
  if (!dueDate) return null;
  const parts = dueDate.split('T')[0].split('-');
  if (parts.length === 3) {
    const month = parseInt(parts[1], 10);
    const day = parseInt(parts[2], 10);
    const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    const monthName = months[month - 1] || parts[1];
    return `${monthName} ${day}`;
  }
  return dueDate;
}

function isDateOverdue(dueDate?: string | null, isCompleted?: number): boolean {
  if (!dueDate || isCompleted === 1) return false;
  const d = new Date(dueDate.split('T')[0] + 'T00:00:00');
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  return d.getTime() < today.getTime();
}
```

With:

```tsx
  { key: 'due_date', label: 'Due date', defaultWidth: 145 },
  { key: 'priority', label: 'Priority', defaultWidth: 110 },
  { key: 'tags', label: 'Tags', defaultWidth: 150 },
  { key: 'estimated_minutes', label: 'Est. time', defaultWidth: 90 },
  { key: 'section', label: 'Section', defaultWidth: 130 },
  { key: 'assignee', label: 'Assignee', defaultWidth: 110 },
];

const PRIORITY_NAMES: Record<number, string> = {
  1: 'Low',
  2: 'Medium',
  3: 'High',
  4: 'Critical',
};
```

#### 3c: no add row to create from

Delete:

```tsx
    createTask,
```

#### 3d: column widths (0 means "take the room that is left")

Replace:

```tsx
    status: 60,
    title: 230,
    due_date: 145,
    priority: 110,
    tags: 150,
    estimated_minutes: 90,
    section: 130,
    assignee: 110,
  });
```

With:

```tsx
    status: 34,
    title: 0,
    due_date: 132,
    priority: 104,
    tags: 128,
    estimated_minutes: 82,
    section: 108,
    assignee: 80,
  });
```

#### 3e: find the place in the header, and drop the add row's state

Replace:

```tsx
  // Quick add row state
  const [newRowTitle, setNewRowTitle] = useState('');
  const addRowInputRef = useRef<HTMLInputElement>(null);
  const pickerBtnRef = useRef<HTMLButtonElement>(null);
```

With:

```tsx
  const pickerBtnRef = useRef<HTMLButtonElement>(null);

  // "Columns" goes in the project header, which is on screen by the time this is
  const [toolSlot, setToolSlot] = useState<HTMLElement | null>(null);
  useEffect(() => {
    setToolSlot(document.getElementById('project-view-tools'));
  }, []);
```

#### 3f: resizing starts from the width on screen

Replace:

```tsx
    const startWidth = columnWidths[key];
```

With:

```tsx
    const startWidth = e.currentTarget.parentElement?.offsetWidth || columnWidths[key];
```

#### 3g: remove what the add row and the old toolbar used

Delete:

```tsx
  // Handle fast row creation
  const handleNewRowKeyDown = async (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      const title = newRowTitle.trim();
      if (!title) return;

      await createTask({
        title,
        project_id: project.id,
        list_id: 'smart_all',
        section_id: sections[0]?.id ?? null,
      });
      setNewRowTitle('');
    } else if (e.key === 'Escape') {
      setNewRowTitle('');
      (e.target as HTMLInputElement).blur();
    }
  };

  // Visible column count for colSpan
  const visibleColCount = useMemo(
    () => ALL_COLUMNS.filter((c) => visibleColumns[c.key]).length,
    [visibleColumns]
  );

  const completedCount = useMemo(
    () => tasks.filter((t) => t.is_completed === 1 && t.is_trashed === 0).length,
    [tasks]
  );

```

#### 3h: no toolbar. "New task" bar, and "Columns" in the header

Replace:

```tsx
      {/* Table Toolbar */}
      <div className={styles.tableToolbar}>
        <div className={styles.toolbarLeft}>
          <div className={styles.metricsBadge} aria-label="Task summary metrics">
            <span className={styles.metricsDot} />
            <span>
              {sortedTasks.length} {sortedTasks.length === 1 ? 'task' : 'tasks'}
            </span>
            <span>•</span>
            <span>{completedCount} completed</span>
          </div>
        </div>

        <div className={styles.toolbarActions}>
          <button
            ref={pickerBtnRef}
            type="button"
            className={styles.toolbarBtn}
            onClick={handleToggleColumnPicker}
            aria-label="Customize columns"
          >
            <span>⚙</span>
            <span>Columns ({visibleColCount})</span>
          </button>

          <button
            type="button"
            className={styles.toolbarBtn}
            onClick={() => addRowInputRef.current?.focus()}
            aria-label="Add new task row"
          >
            <span>＋</span>
            <span>Add Task</span>
          </button>
        </div>
      </div>
```

With:

```tsx
      <InlineTaskCreator defaultProjectId={project.id} />

      {/* "Columns", shown in the project header */}
      {toolSlot &&
        ReactDOM.createPortal(
          <button
            ref={pickerBtnRef}
            type="button"
            className={styles.columnsBtn}
            onClick={handleToggleColumnPicker}
            aria-label="Customize columns"
            title="Columns"
          >
            <svg
              width="19"
              height="19"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.7"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <rect x="3" y="4" width="18" height="16" rx="2" />
              <path d="M9 4v16M15 4v16" />
            </svg>
          </button>,
          toolSlot
        )}
```

#### 3i: column names without the word "Status", and a drawn sort arrow

Replace:

```tsx
                      <span>{col.label}</span>
                      {isSorted && (
                        <span className={styles.sortArrow}>
                          {sortOrder === 'asc' ? '▲' : '▼'}
                        </span>
                      )}
```

With:

```tsx
                      <span className={col.key === 'status' ? styles.hiddenLabel : undefined}>
                        {col.label}
                      </span>
                      {isSorted && (
                        <svg
                          className={styles.sortArrow}
                          width="11"
                          height="11"
                          viewBox="0 0 24 24"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="2.4"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          aria-hidden="true"
                        >
                          <polyline points={sortOrder === 'asc' ? '6 15 12 9 18 15' : '6 9 12 15 18 9'} />
                        </svg>
                      )}
```

#### 3j: let a column be as wide as the room that is left

Replace:

```tsx
                    style={{ width: columnWidths[col.key] }}
```

With:

```tsx
                    style={{ width: columnWidths[col.key] || undefined }}
```

#### 3k: work out the due date and section to show

Replace:

```tsx
              const overdue = isDateOverdue(task.due_date, task.is_completed);
```

With:

```tsx
              const due = formatDueLabel(task.due_date, task.due_time, task.all_day);
              const overdue = Boolean(due?.isOverdue) && !isCompleted;
              const sectionName = task.section_id ? sectionMap.get(task.section_id) : undefined;
```

#### 3l: a round checkbox

Replace:

```tsx
                    <td
                      className={styles.tdCenter}
                      onClick={(e) => e.stopPropagation()}
                    >
                      <div className={styles.checkboxWrap}>
                        <Checkbox
                          checked={isCompleted}
                          onChange={() => toggleComplete(task.id)}
                        />
                      </div>
                    </td>
```

With:

```tsx
                    <td
                      className={styles.tdCheck}
                      onClick={(e) => e.stopPropagation()}
                    >
                      <div className={styles.checkboxWrap}>
                        <Checkbox
                          checked={isCompleted}
                          onChange={() => toggleComplete(task.id)}
                          ariaLabel={`Mark "${task.title}" as ${isCompleted ? 'incomplete' : 'complete'}`}
                          shape="circle"
                          size={16}
                        />
                      </div>
                    </td>
```

#### 3m: the due date as words, with the date box behind it

Replace:

```tsx
                      <input
                        type="date"
                        className={`${styles.datePickerInput} ${
                          overdue ? styles.overdueChip : ''
                        }`}
                        value={task.due_date ?? ''}
                        onChange={(e) =>
                          updateTask({ id: task.id, due_date: e.target.value || null })
                        }
                        title={
                          overdue
                            ? `Overdue (${formatDueDate(task.due_date)})`
                            : formatDueDate(task.due_date) || 'Set due date'
                        }
                      />
```

With:

```tsx
                      <div className={styles.field}>
                        <input
                          type="date"
                          className={styles.fieldInput}
                          value={task.due_date ?? ''}
                          onChange={(e) =>
                            updateTask({ id: task.id, due_date: e.target.value || null })
                          }
                          onClick={(e) => e.currentTarget.showPicker?.()}
                          aria-label="Due date"
                          title={overdue ? 'Overdue' : 'Set due date'}
                        />
                        <span className={`${styles.fieldText} ${overdue ? styles.overdue : ''}`}>
                          {due ? due.label : <span className={styles.none}>—</span>}
                        </span>
                      </div>
```

#### 3n: priority as a flag and a word

Replace:

```tsx
                      <div
                        className={`${styles.priorityPill} ${
                          task.priority > 0 ? styles[`priorityPill${task.priority}`] : ''
                        }`}
                        title="Change priority"
                      >
                        {task.priority > 0 && <span className={styles.priorityDot} />}
                        <select
                          className={styles.prioritySelect}
                          value={task.priority}
                          onChange={(e) =>
                            updateTask({ id: task.id, priority: Number(e.target.value) })
                          }
                          aria-label="Task priority"
                        >
                          <option value="0">— None</option>
                          <option value="1">Low</option>
                          <option value="2">Med</option>
                          <option value="3">High</option>
                          <option value="4">Critical</option>
                        </select>
                      </div>
```

With:

```tsx
                      <div className={styles.field}>
                        <select
                          className={styles.fieldInput}
                          value={task.priority}
                          onChange={(e) =>
                            updateTask({ id: task.id, priority: Number(e.target.value) })
                          }
                          aria-label="Task priority"
                          title="Change priority"
                        >
                          <option value="0">None</option>
                          <option value="1">Low</option>
                          <option value="2">Medium</option>
                          <option value="3">High</option>
                          <option value="4">Critical</option>
                        </select>
                        <span className={styles.fieldText}>
                          {task.priority > 0 ? (
                            <span className={styles.priority}>
                              <span className={styles[`priorityFlag${task.priority}`]}>
                                <CardGlyph name="flag" />
                              </span>
                              {PRIORITY_NAMES[task.priority]}
                            </span>
                          ) : (
                            <span className={styles.none}>—</span>
                          )}
                        </span>
                      </div>
```

#### 3o: tags as a coloured # and the name

Replace:

```tsx
                            <span key={tg.id} className={styles.tagPill} title={tg.name}>
                              {tg.color && (
                                <span
                                  className={styles.tagDot}
                                  style={{ backgroundColor: tg.color }}
                                />
                              )}
                              #{tg.name}
                            </span>
                          ))
                        ) : (
                          <span className={styles.emptyPill}>—</span>
                        )}
```

With:

```tsx
                            <span key={tg.id} className={styles.tag} title={tg.name}>
                              {/* The colour is the tag's own, saved with it */}
                              <span className={styles.tagHash} style={{ color: tg.color ?? 'var(--tag-gray)' }}>
                                #
                              </span>
                              {tg.name}
                            </span>
                          ))
                        ) : (
                          <span className={styles.none}>—</span>
                        )}
```

#### 3p: the estimate with "min", with the number box behind it

Replace:

```tsx
                      <input
                        type="number"
                        min="0"
                        className={styles.numberInput}
                        defaultValue={task.estimated_minutes ?? ''}
                        placeholder="—"
                        title="Estimated minutes"
                        onBlur={(e) => {
                          const val = e.target.value ? Number(e.target.value) : null;
                          if (val !== task.estimated_minutes) {
                            updateTask({ id: task.id, estimated_minutes: val });
                          }
                        }}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
                        }}
                      />
```

With:

```tsx
                      <div className={styles.field}>
                        <input
                          type="number"
                          min="0"
                          className={styles.fieldInput}
                          defaultValue={task.estimated_minutes ?? ''}
                          title="Estimated minutes"
                          aria-label="Estimated minutes"
                          onBlur={(e) => {
                            const val = e.target.value ? Number(e.target.value) : null;
                            if (val !== task.estimated_minutes) {
                              updateTask({ id: task.id, estimated_minutes: val });
                            }
                          }}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
                          }}
                        />
                        <span className={styles.fieldText}>
                          {task.estimated_minutes ? (
                            `${task.estimated_minutes} min`
                          ) : (
                            <span className={styles.none}>—</span>
                          )}
                        </span>
                      </div>
```

#### 3q: the section as words, with the list behind it

Replace:

```tsx
                      <select
                        className={styles.sectionSelect}
                        value={task.section_id ?? ''}
                        onChange={(e) =>
                          updateTask({ id: task.id, section_id: e.target.value || null })
                        }
                        aria-label="Task section"
                      >
                        <option value="">(None)</option>
                        {sections.map((s) => (
                          <option key={s.id} value={s.id}>
                            {s.name}
                          </option>
                        ))}
                      </select>
```

With:

```tsx
                      <div className={styles.field}>
                        <select
                          className={styles.fieldInput}
                          value={task.section_id ?? ''}
                          onChange={(e) =>
                            updateTask({ id: task.id, section_id: e.target.value || null })
                          }
                          aria-label="Task section"
                        >
                          <option value="">None</option>
                          {sections.map((s) => (
                            <option key={s.id} value={s.id}>
                              {s.name}
                            </option>
                          ))}
                        </select>
                        <span className={styles.fieldText}>
                          {sectionName ?? <span className={styles.none}>—</span>}
                        </span>
                      </div>
```

#### 3r: the assignee without its own style

Replace:

```tsx
                      <span style={{ color: 'var(--text-tertiary)', fontSize: '11px' }}>
```

With:

```tsx
                      <span>
```

#### 3s: remove the add row, and say where "New task" is

Delete:

```tsx

            {/* Persistent Inline Add Row */}
            <tr className={styles.addRow}>
              <td className={styles.tdCenter}>
                <span className={styles.addIcon} aria-hidden="true">
                  ＋
                </span>
              </td>
              <td colSpan={Math.max(1, visibleColCount - 1)}>
                <input
                  ref={addRowInputRef}
                  type="text"
                  className={styles.addRowInput}
                  placeholder="＋ New task... (Press Enter to save)"
                  aria-label="Create new task in table"
                  value={newRowTitle}
                  onChange={(e) => setNewRowTitle(e.target.value)}
                  onKeyDown={handleNewRowKeyDown}
                />
              </td>
            </tr>
```

#### 3t: the words for an empty table

Replace:

```tsx
              description="Type a task name in the row above and press Enter to quickly add your first task."
```

With:

```tsx
              description="Use New task below to add the first one."
```

### Step 4: the project header

All of this step is in `src/renderer/features/projects/ProjectHeader.tsx`.

#### 4a: the counts under the name in the table view

Replace:

```tsx
          {project.description && <p className={styles.description}>{project.description}</p>}
```

With:

```tsx
          {currentView === 'table' ? (
            <p className={styles.description}>
              {tasks.length} {tasks.length === 1 ? 'task' : 'tasks'} ·{' '}
              {tasks.filter((task) => task.is_completed === 1).length} completed
            </p>
          ) : (
            project.description && <p className={styles.description}>{project.description}</p>
          )}
```

#### 4b: the place itself, after the view button

Replace:

```tsx
            onUpdateViews={onUpdateViews}
          />

          <button
            ref={menuTriggerRef}
```

With:

```tsx
            onUpdateViews={onUpdateViews}
          />

          {currentView === 'table' && <span id="project-view-tools" className={styles.viewToolSlot} />}

          <button
            ref={menuTriggerRef}
```

### Step 5: the header's style

All of this step is in `src/renderer/features/projects/ProjectHeader.module.css`.

Replace:

```css
/* In the narrowest windows the open search field gives way, so the dots stay beside it */
```

With:

```css
/* Where a view puts a button of its own */
.viewToolSlot {
  display: contents;
}

/* In the narrowest windows the open search field gives way, so the dots stay beside it */
```

### Step 6: the table's styles

**Replace the whole file** `src/renderer/features/projects/ProjectTableView.module.css` with:

```css
.tableContainer {
  flex: 1;
  min-height: 0;
  margin-top: var(--space-3);
  display: flex;
  flex-direction: column;
}

.scrollWrap {
  flex: 1;
  min-height: 0;
  overflow: auto;
}

.table {
  width: 100%;
  min-width: var(--table-min-width);
  border-collapse: separate; /* So the line under the names stays when rows scroll */
  border-spacing: 0;
  table-layout: fixed;
  font-size: var(--text-base);
  text-align: left;
}

/* Column names */
.th {
  box-sizing: border-box;
  position: sticky;
  top: 0;
  z-index: 5;
  padding: 0 var(--space-2);
  border-bottom: 1px solid var(--border-default);
  background-color: var(--surface-base);
  font-size: var(--text-sm);
  font-weight: var(--weight-medium);
  color: var(--text-tertiary);
  white-space: nowrap;
  user-select: none;
}

.th:first-child {
  padding-left: 0;
}

.thContent {
  display: flex;
  align-items: center;
  gap: var(--space-1);
  height: var(--space-8);
  overflow: hidden;
  cursor: pointer;
}

.thContent:hover {
  color: var(--text-primary);
}

.hiddenLabel {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip-path: inset(50%);
}

.sortArrow {
  flex-shrink: 0;
}

.resizer {
  position: absolute;
  top: 0;
  right: 0;
  bottom: 0;
  z-index: 6;
  width: var(--space-1);
  cursor: col-resize;
  user-select: none;
}

.resizer:hover,
.resizerActive {
  background-color: var(--accent);
}

/* Rows and cells */
.tr {
  cursor: pointer;
  transition: background-color var(--transition-fast);
}

.tr:hover {
  background-color: var(--surface-hover);
}

.tr.trSelected {
  background-color: var(--surface-selected);
}

.td,
.tdCheck {
  box-sizing: border-box;
  height: var(--space-10);
  padding: 0 var(--space-2);
  border-bottom: 1px solid var(--border-subtle);
  color: var(--text-primary);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  vertical-align: middle;
}

.tdCheck {
  padding-left: 0;
}

.trCompleted .td {
  color: var(--text-tertiary);
}

.checkboxWrap {
  display: flex;
  align-items: center;
}

/* The name, editable where it stands */
.inlineInput {
  box-sizing: border-box;
  width: calc(100% + 2 * var(--space-1));
  margin: 0 calc(-1 * var(--space-1));
  padding: var(--space-0-5) var(--space-1);
  background: transparent;
  border: 1px solid transparent;
  border-radius: var(--radius-sm);
  font-family: inherit;
  font-size: var(--text-base);
  color: var(--text-primary);
  text-overflow: ellipsis;
  outline: none;
}

.inlineInput:focus {
  background-color: var(--surface-base);
  border-color: var(--accent);
}

.titleCompleted {
  color: var(--text-tertiary);
  text-decoration: line-through;
}

/* A value shown as words. Its box lies on top, unseen until the keyboard or a click needs it */
.field {
  position: relative;
  display: flex;
  align-items: center;
  height: var(--space-7);
}

.fieldInput {
  box-sizing: border-box;
  position: absolute;
  inset: 0;
  width: 100%;
  padding: 0 var(--space-0-5);
  background-color: var(--surface-base);
  border: 1px solid var(--accent);
  border-radius: var(--radius-sm);
  font-family: inherit;
  font-size: var(--text-base);
  color: var(--text-primary);
  cursor: pointer;
  outline: none;
  opacity: 0;
}

.fieldInput:focus-visible {
  opacity: 1;
}

.fieldInput:focus-visible + .fieldText {
  visibility: hidden;
}

.fieldText {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  font-variant-numeric: tabular-nums;
}

.none {
  color: var(--text-tertiary);
}

.overdue {
  color: var(--card-overdue);
  font-weight: var(--weight-medium);
}

.priority {
  display: inline-flex;
  align-items: center;
  gap: var(--space-1);
}

.priorityFlag1,
.priorityFlag2,
.priorityFlag3,
.priorityFlag4 {
  display: inline-flex;
}

.priorityFlag1 {
  color: var(--priority-low);
}

.priorityFlag2 {
  color: var(--priority-medium);
}

.priorityFlag3 {
  color: var(--priority-high);
}

.priorityFlag4 {
  color: var(--priority-critical);
}

.tagsWrap {
  overflow: hidden;
  text-overflow: ellipsis;
}

.tag {
  margin-right: var(--space-2);
}

.tagHash {
  margin-right: var(--space-px);
  font-weight: var(--weight-semibold);
}

/* "Columns" in the project header, and its list */
.columnsBtn {
  display: inline-flex;
  flex-shrink: 0;
  align-items: center;
  justify-content: center;
  width: var(--view-tool-width);
  height: var(--view-tool-height);
  padding: 0;
  background: transparent;
  border: none;
  border-radius: var(--view-tool-radius);
  color: var(--text-secondary);
  cursor: pointer;
  transition: background-color var(--transition-fast), color var(--transition-fast);
}

.columnsBtn:hover {
  background-color: var(--surface-hover);
  color: var(--text-primary);
}

.columnPickerPopover {
  position: fixed;
  z-index: 1000;
  display: flex;
  flex-direction: column;
  gap: var(--space-0-5);
  min-width: 170px;
  padding: var(--space-1);
  background-color: var(--surface-overlay);
  border: 1px solid var(--border-default);
  border-radius: var(--radius-md);
  box-shadow: var(--shadow-lg);
  animation: fadeIn 100ms var(--ease-out);
}

@keyframes fadeIn {
  from {
    opacity: 0;
    transform: scale(0.96);
  }
  to {
    opacity: 1;
    transform: scale(1);
  }
}

.columnPickerItem {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  padding: var(--space-1) var(--space-2);
  border-radius: var(--radius-sm);
  font-size: var(--text-base);
  color: var(--text-primary);
  cursor: pointer;
  user-select: none;
}

.columnPickerItem:hover {
  background-color: var(--surface-hover);
}

.columnPickerItem input {
  accent-color: var(--accent);
}

.emptyStateContainer {
  display: flex;
  align-items: center;
  justify-content: center;
  padding: var(--space-8) var(--space-4);
}
```

### Step 7: room for the "New task" bar

All of this step is in `src/renderer/features/projects/Projects.tsx`.

Replace:

```tsx
            className={`${styles.viewWrapper} ${currentView === 'list' ? styles.viewWrapperAboveBar : ''}`}
```

With:

```tsx
            className={`${styles.viewWrapper} ${
              currentView === 'list' || currentView === 'table' ? styles.viewWrapperAboveBar : ''
            }`}
```

### Step 8: one new size

All of this step is in `src/renderer/styles/tokens.css`.

Replace:

```css
  --calendar-outside-height: 164px; /* What is above and below a project's month */
```

With:

```css
  --calendar-outside-height: 164px; /* What is above and below a project's month */
  --table-min-width: 860px; /* A project's table scrolls sideways below this */
```

### Step 9: take the "after" pictures

```powershell
npm run build
```

```powershell
node scripts/rebuild/shot-screens.cjs p30-after project-table
```

Expected: the same lines as step 1, ending `2 pictures in docs\rebuild\shots\screens\p30-after`.

## Common mistakes to avoid

- Keeping the old toolbar or the add row "just in case".
- Passing the "Columns" button's place to the table as a prop. The crossfade between views makes that fail: the button disappears. Use the code in step 3 as written.
- Changing the sorting, column hiding or right-click menu code.
- Changing an old test, or changing the new test to fit the code.
- Running `npm run dev` to look at the result. It opens the owner's real tasks. Use only the screenshot script.

## Done when

| Check | Expected |
|---|---|
| `git status --short -uall -- src tests` | Exactly seven lines: six files marked `M` and the new test marked `??` |
| `git diff --numstat -- src tests` | `5  0` ProjectHeader.module.css, `10  1` ProjectHeader.tsx, `163  350` ProjectTableView.module.css, `162  191` ProjectTableView.tsx, `3  1` Projects.tsx, `1  0` tokens.css. Other numbers mean a step was not copied exactly |
| `npm run build` | Finishes without errors |
| `npm test -- --exclude ".claude/**" --exclude "**/node_modules/**"` | All pass: 224 files and 1849 tests. One speed check in `matchTaskSearch.test.ts` sometimes fails on a busy computer. If any test fails, run the command a second time and report the failing test's name and both results. Do not change a test |
| `npm run lint` | The command **ends with an error, and that is expected**: 9 errors and 59 warnings existed before this plan. The numbers must not be higher. Fix none of them |
| The line of that test run that starts `[Bundle Size Test] Initial CSS bundle size` | Copy it into the report |
| Compare `project-table-light.png` in `p30-after` with `p30-before` and the design picture | No box and no toolbar; under the name "11 tasks · 2 completed"; in the header a search, a table icon, a columns icon and three dots; column names "Title", "Due date", "Priority", "Tags", "Est. time", "Section", "Assignee" and none over the checkboxes; round checkboxes; finished names struck through; dates like "9 Dec", flags with a word, "—" where there is nothing; no add row; the "New task" bar with "C" along the bottom |
| Open `project-table-dark.png` in `p30-after` | The same on dark grey; the lines, flags, dashes and checkboxes can be seen |
