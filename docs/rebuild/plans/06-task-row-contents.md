# Plan 06: what a task row shows

Follow `AGENTS.md` at the project root. This changes what the task row shows. It is the second of the task row plans.

## Goal

After a task's title, show a small icon for notes, a paperclip for files and a ring for subtasks. Stop showing the notes text and the tags on the row.

## Design

| Picture | What it shows |
|---|---|
| `docs/rebuild/designs/06-task-row-contents/icons-light.png` and `icons-dark.png` | The ring with "1/3", and the notes icon and paperclip, after a title |
| `docs/rebuild/designs/05-task-row-text/rows-light.png` and `rows-dark.png` | The same icons in a list. No row shows notes text or tags |

Match the **three icons**, their **order** (notes, paperclip, ring), their **size and grey**, the **space before each**, and the "1/3" beside the ring.

**Ignore everything else in the pictures.** The flags at the right, the position of the fold arrow and the buttons at the right belong to later plans. The app keeps its coloured left bar and the times on the second line.

## Files you may edit

1. `src/renderer/styles/tokens.css`
2. `src/renderer/features/tasks/card-glyphs.tsx`
3. `src/renderer/features/tasks/TaskCard.tsx`
4. `src/renderer/features/tasks/TaskCard.module.css`
5. `tests/unit/task-card-contents.test.tsx` (new)

Nothing else.

## Steps

In steps 4 to 6:

- **Replace** and **With**: the first block is code that is in the file now. Put the second block in its place.
- **Delete**: remove the block, and the one empty line after it.
- Change nothing between or around the blocks. If a block is not in the file exactly as written, stop and tell the owner.

### Step 1: take the "before" pictures

```powershell
npm run build
```

```powershell
node scripts/rebuild/shot-screens.cjs p06-before my-day project-list planned completed task-detail
```

Expected: nine lines starting `saved `, then `18 pictures in docs\rebuild\shots\screens\p06-before`.

The app's window and tray icon appear for a few minutes and close by themselves. Do not click them. If a line starts `FAILED`, run the command once more and report both results. If it is still running after eight minutes, stop and tell the owner.

### Step 2: add three tokens

In `src/renderer/styles/tokens.css`, find the one line that starts with:

```css
  --task-overdue-dot-gap: 5px;
```

Add these lines directly under it. Change no other line.

```css
  --task-glyph-gap: 9px;
  --task-ring-gap: 5px;
  --task-ring-height: 20px;
```

### Step 3: create the test

Create `tests/unit/task-card-contents.test.tsx` with exactly this content. It describes what the row must show. Do not change it later.

```tsx
import { describe, it, expect, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { TaskCard } from '../../src/renderer/features/tasks/TaskCard.js';
import { SubtaskRing } from '../../src/renderer/features/tasks/card-glyphs.js';
import type { Task } from '../../src/shared/types/task.js';

vi.mock('../../src/renderer/stores/tagStore.js', () => ({
  useTagStore: (selector: (state: unknown) => unknown) =>
    selector({
      getTagsForTask: () => [{ id: 'tag-1', name: 'errands', color: 'green' }],
      loadTagsForTask: () => {},
    }),
}));

vi.mock('../../src/renderer/stores/attachmentStore.js', () => ({
  useAttachmentStore: (selector: (state: unknown) => unknown) =>
    selector({ countsByTaskId: { 'with-files': 2 } }),
}));

const task = (fields: Partial<Task>): Task =>
  ({
    id: 'plain',
    title: 'Buy groceries',
    notes: null,
    is_completed: 0,
    is_starred: 0,
    priority: 0,
    due_date: null,
    due_time: null,
    all_day: 1,
    list_id: 'default',
    parent_task_id: null,
    sort_order: 100,
    is_trashed: 0,
    ...fields,
  }) as Task;

const render = (fields: Partial<Task>, subtasks?: { completed: number; total: number }): string =>
  renderToStaticMarkup(
    <TaskCard task={task(fields)} hasSubtasks={Boolean(subtasks)} subtaskCount={subtasks} />
  );

describe('What a task row shows', () => {
  it('shows an icon for notes, with the notes as its tooltip, and not the text', () => {
    const html = render({ notes: '<p>Oat milk</p>' });

    expect(html).toContain('aria-label="Has notes"');
    expect(html).toContain('title="Oat milk"');
    expect(html).not.toContain('>Oat milk<');
  });

  it('shows no notes icon when the notes are empty', () => {
    expect(render({ notes: '<p></p>' })).not.toContain('Has notes');
  });

  it('shows no tags', () => {
    expect(render({})).not.toContain('errands');
  });

  it('shows a paperclip when the task has files', () => {
    expect(render({ id: 'with-files' })).toContain('aria-label="2 attachments"');
    expect(render({})).not.toContain('attachment');
  });

  it('shows one ring button with the count when the task has subtasks', () => {
    const html = render({}, { completed: 1, total: 3 });

    expect(html.match(/aria-label="1 of 3 subtasks completed"/g)).toHaveLength(1);
    expect(html).toMatch(/<button type="button"[^>]*aria-expanded="true"/);
    expect(html).toContain('>1/3<');
  });

  it('shows no ring without subtasks', () => {
    expect(render({})).not.toContain('subtasks completed');
  });

  it('puts notes, paperclip and ring in that order, before the second line', () => {
    const html = render(
      { id: 'with-files', notes: 'Oat milk', due_date: '2026-01-05' },
      { completed: 1, total: 3 }
    );
    const places = ['Has notes', '2 attachments', '1 of 3 subtasks', 'Due: '].map((text) =>
      html.indexOf(text)
    );

    expect(places.every((place) => place > -1)).toBe(true);
    expect(places).toEqual([...places].sort((a, b) => a - b));
  });
});

describe('SubtaskRing', () => {
  const ring = (completed: number, total: number): string =>
    renderToStaticMarkup(<SubtaskRing completed={completed} total={total} />);

  it('fills the share of the circle that is done', () => {
    expect(ring(1, 3)).toContain('stroke-dasharray="10.47 31.42"');
    expect(ring(3, 3)).toContain('stroke-dasharray="31.42 31.42"');
  });

  it.each([
    [0, 3],
    [0, 0],
  ])('draws only the faint circle for %s of %s', (completed, total) => {
    const html = ring(completed, total);

    expect(html.match(/<circle/g)).toHaveLength(1);
    expect(html).toContain('stroke-opacity="0.3"');
  });
});
```

### Step 4: the icons

All of this step is in `src/renderer/features/tasks/card-glyphs.tsx`.

#### 4a: a new paperclip, and a notes icon

Replace:

```tsx
  clip: () => (
    <svg
      width="11"
      height="11"
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M13.2 7.2l-5.8 5.8a3.8 3.8 0 0 1-5.4-5.4l6.1-6.1a2.5 2.5 0 0 1 3.5 3.5l-6 6a1.2 1.2 0 0 1-1.7-1.7l5.4-5.4" />
    </svg>
  ),
```

With:

```tsx
  clip: () => (
    <svg
      width="13"
      height="13"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="m21.4 11.6-9.2 9.2a5.5 5.5 0 0 1-7.8-7.8l9.2-9.2a3.7 3.7 0 0 1 5.2 5.2l-9.2 9.2a1.8 1.8 0 0 1-2.6-2.6l8.5-8.5" />
    </svg>
  ),
  notes: () => (
    <svg
      width="13"
      height="13"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      aria-hidden="true"
    >
      <path d="M4 6h16M4 12h16M4 18h10" />
    </svg>
  ),
```

#### 4b: the ring

Add this at the end of the file, after one empty line:

```tsx
export interface SubtaskRingProps {
  completed: number;
  total: number;
}

const RING_LENGTH = 2 * Math.PI * 5;

export function SubtaskRing({ completed, total }: SubtaskRingProps): React.ReactElement {
  const filled = total > 0 ? (Math.min(completed, total) / total) * RING_LENGTH : 0;

  return (
    <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true">
      <circle
        cx="7"
        cy="7"
        r="5"
        fill="none"
        stroke="currentColor"
        strokeOpacity="0.3"
        strokeWidth="2"
      />
      {filled > 0 && (
        <circle
          cx="7"
          cy="7"
          r="5"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeDasharray={`${filled.toFixed(2)} ${RING_LENGTH.toFixed(2)}`}
          transform="rotate(-90 7 7)"
        />
      )}
    </svg>
  );
}
```

### Step 5: the row

All of this step is in `src/renderer/features/tasks/TaskCard.tsx`.

#### 5a: the import

Replace:

```tsx
import { CardGlyph } from './card-glyphs.js';
```

With:

```tsx
import { CardGlyph, SubtaskRing } from './card-glyphs.js';
```

#### 5b: no tags on the second line

Replace:

```tsx
    // 5. Tags (first 2, then +N)
    if (taskTags.length > 0) {
      const visibleTags = taskTags.slice(0, 2);
      const remainingCount = taskTags.length - 2;

      segments.push(
        <span key="tags" className={styles.tagsGroup}>
          {visibleTags.map(tag => (
            <span
              key={tag.id}
              className={styles.inlineTagPill}
              role="button"
              tabIndex={0}
              onPointerDown={e => e.stopPropagation()}
              onClick={e => {
                e.stopPropagation();
                useAppStore.getState().setActiveListId(`tag:${tag.id}`);
              }}
              onKeyDown={e => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  e.stopPropagation();
                  useAppStore.getState().setActiveListId(`tag:${tag.id}`);
                }
              }}
              title={`Tag: #${tag.name}`}
            >
              #{tag.name}
            </span>
          ))}
          {remainingCount > 0 && (
            <span
              className={styles.inlineTagMore}
              title={taskTags.slice(2).map(t => `#${t.name}`).join(', ')}
            >
              +{remainingCount}
            </span>
          )}
        </span>
      );
    }

    // 6. Glyphs Group: Goal, Repeat, Clip
```

With:

```tsx
    // 5. Glyphs Group: Goal, Repeat
```

#### 5c: no paperclip on the second line

Delete:

```tsx
    if (attachmentCount > 0) {
      trailingGlyphs.push(
        <span
          key="clip-glyph"
          className={styles.metaGlyph}
          title={`${attachmentCount} attachment${attachmentCount === 1 ? '' : 's'}`}
          aria-label={`${attachmentCount} attachment${attachmentCount === 1 ? '' : 's'}`}
        >
          <CardGlyph name="clip" />
        </span>
      );
    }
```

#### 5d: what the second line depends on

Replace:

```tsx
    smartBadges,
    taskTags,
    linkedKeyResult,
    linkedObjective,
    attachmentCount,
  ]);
```

With:

```tsx
    smartBadges,
    linkedKeyResult,
    linkedObjective,
  ]);
```

#### 5e: the notes as plain text

Replace:

```tsx
  return (
    <div
      ref={setCombinedRef}
```

With:

```tsx
  const cleanNotes = stripHtmlNotes(task.notes);

  return (
    <div
      ref={setCombinedRef}
```

#### 5f: the three icons after the title, instead of the notes text

Replace:

```tsx
            </span>
          )}
        </div>

        {/* Row 2: Notes (if present) - clean snippet */}
        {(() => {
          const cleanNotes = stripHtmlNotes(task.notes);
          if (!cleanNotes) return null;
          return (
            <div className={styles.notesRow} title={cleanNotes}>
              <span className={styles.notesText}>{cleanNotes}</span>
            </div>
          );
        })()}
```

With:

```tsx
            </span>
          )}

          {!isEditing && cleanNotes && (
            <span className={styles.titleGlyph} role="img" title={cleanNotes} aria-label="Has notes">
              <CardGlyph name="notes" />
            </span>
          )}

          {!isEditing && attachmentCount > 0 && (
            <span
              className={styles.titleGlyph}
              role="img"
              title={`${attachmentCount} attachment${attachmentCount === 1 ? '' : 's'}`}
              aria-label={`${attachmentCount} attachment${attachmentCount === 1 ? '' : 's'}`}
            >
              <CardGlyph name="clip" />
            </span>
          )}

          {!isEditing && hasSubtasks && subtaskCount && subtaskCount.total > 0 && (
            <button
              type="button"
              className={styles.subtaskRing}
              title={`${subtaskCount.completed} of ${subtaskCount.total} subtasks completed`}
              aria-label={`${subtaskCount.completed} of ${subtaskCount.total} subtasks completed`}
              aria-expanded={isExpanded}
              onPointerDown={e => e.stopPropagation()}
              onKeyDown={e => e.stopPropagation()}
              onClick={e => {
                e.stopPropagation();
                onToggleExpand?.(task.id);
              }}
            >
              <SubtaskRing completed={subtaskCount.completed} total={subtaskCount.total} />
              <span>
                {subtaskCount.completed}/{subtaskCount.total}
              </span>
            </button>
          )}
        </div>
```

#### 5g: no subtask count at the right

Delete:

```tsx
        {hasSubtasks && subtaskCount && subtaskCount.total > 0 && (
          <div
            className={`${styles.subtaskCountBadge} ${
              !isExpanded ? styles.subtaskCountCollapsed : ''
            }`}
            title={`${subtaskCount.completed} of ${subtaskCount.total} subtasks completed`}
            onClick={e => {
              e.stopPropagation();
              onToggleExpand?.(task.id);
            }}
          >
            <CardGlyph name="subtasks" className={styles.subtaskCountIcon} />
            <span>
              {subtaskCount.completed}/{subtaskCount.total}
            </span>
          </div>
        )}
```

### Step 6: the styles

All of this step is in `src/renderer/features/tasks/TaskCard.module.css`.

#### 6a: the notes text styles are no longer used

Delete:

```css
.notesRow {
  display: flex;
  align-items: flex-start;
  min-width: 0;
  margin-top: 2px;
  margin-bottom: 2px;
}

.notesText {
  color: var(--text-secondary);
  font-size: 12px;
  line-height: 16px;
  display: -webkit-box;
  -webkit-line-clamp: 4;
  -webkit-box-orient: vertical;
  overflow: hidden;
  text-overflow: ellipsis;
  max-width: 100%;
  white-space: pre-wrap;
  word-break: break-word;
}
```

#### 6b: nor are the tag styles

Delete:

```css
.tagsGroup {
  display: inline-flex;
  align-items: center;
  gap: 4px;
}

.inlineTagPill {
  color: var(--text-tertiary);
  font-size: var(--text-sm);
  cursor: pointer;
  line-height: 16px;
  transition: color var(--transition-fast);
}

.inlineTagPill:hover {
  color: var(--text-primary);
  text-decoration: underline;
}

.inlineTagMore {
  color: var(--text-tertiary);
  font-size: var(--text-sm);
  cursor: default;
  line-height: 16px;
}
```

#### 6c: the icons and the ring, instead of the old subtask count

Replace:

```css
.subtaskCountBadge {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  font-size: 12px;
  color: var(--text-tertiary);
  cursor: pointer;
  padding: 2px 6px;
  border-radius: var(--radius-xs);
  transition:
    opacity var(--transition-fast),
    color var(--transition-fast),
    background-color var(--transition-fast);
  opacity: 0;
  pointer-events: none;
  user-select: none;
}

.subtaskCountBadge:hover {
  color: var(--text-primary);
  background: var(--surface-hover);
}

.subtaskCountIcon {
  display: inline-flex;
  align-items: center;
}

.subtaskCountCollapsed {
  opacity: 1;
  pointer-events: auto;
}

.taskCard:hover .subtaskCountBadge,
.taskCard:focus-within .subtaskCountBadge {
  opacity: 1;
  pointer-events: auto;
}
```

With:

```css
.titleGlyph {
  display: inline-flex;
  flex: none;
  margin-left: var(--task-glyph-gap);
  color: var(--text-tertiary);
}

.subtaskRing {
  display: inline-flex;
  flex: none;
  align-items: center;
  gap: var(--task-ring-gap);
  height: var(--task-ring-height);
  margin-left: var(--task-glyph-gap);
  padding: 0;
  background: transparent;
  border: none;
  border-radius: var(--radius-xs);
  color: var(--text-tertiary);
  font-family: inherit;
  font-size: var(--text-sm);
  font-variant-numeric: tabular-nums;
  cursor: pointer;
  transition: color var(--transition-fast);
}

.subtaskRing:hover {
  color: var(--text-primary);
}
```

#### 6d: a completed task dims the notes icon

Replace:

```css
.taskCard[data-completed='true'] .notesRow,
```

With:

```css
.taskCard[data-completed='true'] .titleGlyph,
```

#### 6e: reduced motion

Replace:

```css
  .subtaskChevronBtn,
  .subtaskCountBadge {
```

With:

```css
  .subtaskChevronBtn,
  .subtaskRing {
```

### Step 7: take the "after" pictures

```powershell
npm run build
```

```powershell
node scripts/rebuild/shot-screens.cjs p06-after my-day project-list planned completed task-detail
```

Expected: the same lines as step 1, ending `18 pictures in docs\rebuild\shots\screens\p06-after`.

## Common mistakes to avoid

- Removing `stripHtmlNotes`, `taskTags`, `loadTagsForTask` or the `TagPicker`. They are still used.
- Changing the drag preview (`TaskRowDragOverlay.tsx`), the list's height estimate (`TaskList.tsx`) or the `subtasks` icon.
- Adding flags or moving the fold arrow. A later plan does that.
- Making the notes icon or the paperclip clickable.
- Editing an existing test, or changing the new one to fit the code.
- Running `npm run dev` to look at the result. It opens the owner's real tasks. Use only the screenshot script.

## Done when

| Check | Expected |
|---|---|
| `git status --short -uall -- src tests` | Exactly five lines: four files marked `M` and the new test marked `??` |
| `git diff --numstat -- src` | `57  5` card-glyphs.tsx, `22  79` TaskCard.module.css, `42  88` TaskCard.tsx, `3  0` tokens.css. Other numbers mean a step was not copied exactly |
| `git grep -n -e notesRow -e notesText -e tagsGroup -e inlineTag -e subtaskCount[BIC] -- src/renderer/features/tasks/TaskCard.tsx src/renderer/features/tasks/TaskCard.module.css` | Prints nothing |
| `npm run build` | Finishes without errors |
| `npm test -- --exclude ".claude/**" --exclude "**/node_modules/**"` | All pass: 193 files and 1701 tests. If any test fails, run the command a second time and report the failing test's name and both results. Do not change a test |
| `npm run lint` | The command **ends with an error, and that is expected**: 10 errors and 59 warnings existed before this plan. The numbers must not be higher. Fix none of them |
| Compare `my-day-light.png` in `p06-after` with `p06-before` | No notes text or tags remain. "Review the sidebar design" has a notes icon and a ring with "1/3" after its title. Rows are shorter where notes or tags were |
| Compare `project-list-light.png`, `planned-light.png` and `completed-light.png` | The same changes, with the second line still showing date, project and status |
| Open `my-day-dark.png`, `task-detail-dark.png` and `my-day-scheduler-light.png` in `p06-after` | The icons are visible, sit level with the titles and overlap nothing. The details panel still shows notes and tags |
