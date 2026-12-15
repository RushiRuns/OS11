# Plan 75: import-from-text window

Follow `AGENTS.md` at the project root. Plan 74 (the reader) must already be built. This plan adds a window and one row in Settings. It changes no existing behaviour.

## Goal

A window where the user pastes text, sees the tasks the reader found, chooses where they go, and imports them.

## How it looks and works

The window is built like the New area window (`CreateAreaModal`): the same `Dialog` with `bare`, and the same frame classes from `src/renderer/features/projects/CreateProjectModal.module.css` (`form`, `head`, `footer`, `hint`, `cancelBtn`, `submitBtn`). No new picture is needed because every part already exists in the app.

Top to bottom:

1. **Head.** Title "Import tasks from text" and the line "Write one task per line, starting with “- ”". A text button **How to write tasks** on the right of the head.
2. **Rules panel** (hidden at first). Shows `IMPORT_TEXT_RULES` in a monospace block, and a **Copy rules** button. After a click the button says "Copied" for two seconds. This is for the user to give to an AI.
3. **Paste box.** A text area, about 8 lines tall, with the placeholder "Paste your list here".
4. **Preview.** A scrolling list of what the reader found:
   - Each task is a row: a tick box (ticked by default), the title, and under it a small line with the note, priority, tags and date.
   - Subtasks sit under their task, indented, each with its own tick box. Unticking a task unticks its subtasks. A subtask can be unticked alone.
   - A tag that does not exist yet has the small label **New tag** next to it.
   - A line with a warning shows its message under the row in the warning colour, as `Line 4: Date "@tommorow" not understood`. The task is still shown and can still be imported; the unclear piece stays in its title.
   - Lines the reader skipped (not a bullet, no title) are listed at the bottom under "Skipped", with their message and no tick box.
5. **Footer.** On the left a count, "12 tasks selected". Then the destination menu, **Cancel**, and **Import 12 tasks**.

### The destination menu

A normal `<select>` styled like the Settings pages (`selectInput` from `SettingsView.module.css`). Choices, in order:

1. **Inbox** (the default)
2. A group "Areas": every area, in the order of `useAreaStore` `orderedAreaIds`
3. A group "Projects": every project whose `status` is `active`, in the order of `sort_order`

### What Import does

Done one task at a time, in the order pasted:

1. Find every distinct tag name used by the ticked tasks. A name that matches an existing tag, ignoring letter case, uses that tag. Any other name is created once with `useTagStore.createTag({ name })`. Nothing is created while the user is only previewing.
2. For each ticked top-level task, call `useTaskStore.getState().createTask(...)`, then add its tags with `useTagStore.getState().addTagToTask(taskId, tagId)`.
3. For each ticked subtask, call `createTask` with `parent_task_id` set to the new parent's id. If the parent was not ticked but the subtask was, the subtask is created as a normal task.
4. Close the window. The Settings page shows "Imported 12 tasks." in its normal done-message style.

If something fails part-way, the window stays open and shows an error under the preview: `Imported 5 of 12. Stopped at line 9: <message>`. The tasks already created are marked "Imported" and unticked, so pressing Import again does not create them twice.

**Where each task is filed** (these match how the app files a task typed into that place):

| Choice | Fields on every task and subtask |
|---|---|
| Inbox | `list_id: 'list_inbox'`, `project_id: null`, `area_id: null` |
| An area | `area_id: <area id>`, `project_id: null` |
| A project | `project_id: <project id>`, `list_id: <project id>`, `area_id: null` |

Other fields from the reader: `title`, `notes` (the note, or `null`), `priority`, `due_date` (or `null`). Each task gets `sort_order: Date.now() + position`, so the pasted order is kept and the new tasks come after the ones already there (the same idea `SubtaskLine.tsx` uses).

Good to know, and **not** a bug: the app's `createTask` already capitalises the first letter of a title, and a task that has a due date does not show in the Inbox view (it shows in Planned). Do not change either.

### Limits and states

| State | What shows |
|---|---|
| Nothing pasted | In the preview area: "Paste your list above. Each task starts with “- ”." Import is disabled. |
| Text but no task found | "No tasks found", then the skipped lines. Import is disabled. |
| More than 300 rows (tasks plus subtasks) | A warning "Too many tasks (max 300). Split your text." Import is disabled. |
| Nothing ticked | Import is disabled and reads "Import". |
| Saving | Import reads "Importing...", all buttons and the text area are disabled. |

Light and dark both use only tokens, so both work.

## Files you may edit

New files (create them):

1. `src/renderer/features/settings/importTextSave.ts`
2. `src/renderer/features/settings/importTextSave.test.ts`
3. `src/renderer/features/settings/ImportTextModal.tsx`
4. `src/renderer/features/settings/ImportTextModal.module.css`

Existing files (small edits only):

5. `src/renderer/features/settings/DataManagementSettings.tsx` (one new row, one state, one message, one `<ImportTextModal />`)
6. `src/renderer/styles/tokens.css` (one new line)

Nothing else. Do **not** touch `src/main/`, `src/worker/`, `src/shared/`, the stores, `ImportService`, the quick-add parser, or the existing Import rows on the Settings page.

## Steps

### Step 1: the window width token

In `tokens.css`, find the one line `  --area-window-width: 480px;` and add directly under it:

```css
  --import-window-width: 640px;
```

### Step 2: the saving code (`importTextSave.ts`)

It must work without React, so it can be tested. It takes everything it needs as arguments:

```ts
import type { ImportTaskDraft } from '@shared/utils/import-text-reader.js';
import type { CreateTaskPayload } from '@shared/types/task.js';

export type ImportDestination =
  | { kind: 'inbox' }
  | { kind: 'area'; id: string }
  | { kind: 'project'; id: string };

/** The filing fields from the table above. */
export function destinationFields(destination: ImportDestination): Pick<
  CreateTaskPayload,
  'list_id' | 'project_id' | 'area_id'
>;

export interface SaveDeps {
  createTask: (payload: CreateTaskPayload) => Promise<{ id: string }>;
  createTag: (name: string) => Promise<{ id: string }>;
  addTagToTask: (taskId: string, tagId: string) => Promise<void>;
  /** Existing tags, any letter case */
  existingTags: { id: string; name: string }[];
}

export interface SaveSelection {
  /** Line numbers (from the reader) of the tasks and subtasks the user left ticked */
  ticked: Set<number>;
  /** Line numbers already saved by an earlier try */
  alreadySaved: Set<number>;
}

export interface SaveResult {
  /** Line numbers saved during this call */
  saved: number[];
  /** Set when it stopped early */
  failure: { line: number; message: string } | null;
}

export async function saveImportDrafts(
  drafts: ImportTaskDraft[],
  destination: ImportDestination,
  selection: SaveSelection,
  deps: SaveDeps,
  now: number
): Promise<SaveResult>;
```

Behaviour:

- Walk `drafts` in order. For each top-level task: skip it if it is not ticked or is in `alreadySaved`, but still look at its subtasks (a ticked subtask of an unticked parent becomes a normal task; a subtask whose parent was `alreadySaved` needs that parent's id, so it is skipped too, unless the parent is not in `alreadySaved`).
- `sort_order` is `now + position`, where position counts every row created in this call, starting at 0.
- Create each missing tag once (compare names ignoring letter case), then reuse its id.
- On the first error, stop and return `failure` with the line and the error's message; everything saved before it is in `saved`.
- Never throw.

In the window, `deps` is built from the stores: `createTask` from `useTaskStore.getState().createTask`, `createTag` from `useTagStore.getState().createTag({ name })`, `addTagToTask` from `useTagStore.getState().addTagToTask`, and `existingTags` from `Object.values(useTagStore.getState().tagsById)`. Call `useTagStore.getState().loadTags()` when the window opens.

### Step 3: the tests (`importTextSave.test.ts`)

Use fake `deps` that record their calls. Cover at least:

1. `destinationFields` gives the three rows of the table.
2. Two tasks are created in order, with `sort_order` rising by one each.
3. A task with two subtasks creates the parent first, then the subtasks with `parent_task_id` set to the parent's new id.
4. An unticked task is not created; its ticked subtask is created as a normal task (no `parent_task_id`).
5. A tag that exists (different letter case) is reused and not created again.
6. A new tag used by two tasks is created once.
7. A task already in `alreadySaved` is not created again.
8. When `createTask` fails on the third task, the result has two saved lines and a `failure` with the third task's line and message; the fourth task was not tried.
9. Note, priority and due date reach the payload; a task without a note has `notes: null`.

### Step 4: the window (`ImportTextModal.tsx` and its CSS)

Props: `open: boolean`, `onOpenChange: (open: boolean) => void`, `onImported: (count: number) => void`.

Build it exactly as described in "How it looks and works". Rules:

- Use `Dialog` from `../../components/primitives/Dialog/Dialog.js` with `bare` and `className={styles.window}`, like `CreateAreaModal`.
- Use `Checkbox` from `../../components/Checkbox/Checkbox.js` for the tick boxes.
- Read the text with `readImportText(text, toISODate())`, inside `useMemo`. `toISODate` comes from `@shared/utils/date.js`.
- Show a date as text with `formatForDisplay(dueDate)` from the same file.
- Show a priority as its name (Low, Medium, High, Critical) with a small dot in `var(--priority-low)`, `var(--priority-medium)`, `var(--priority-high)` or `var(--priority-critical)`.
- Reset the text, ticks, destination, rules panel and error each time the window opens.
- `.window.window { max-width: var(--import-window-width); }` (the selector is written twice on purpose, as in `CreateAreaModal.module.css`).
- The task text and the rules block use `var(--text-primary)`; small lines use `var(--text-secondary)`; warnings use `var(--color-warning)`; errors use `var(--color-danger)`; the "New tag" label uses `var(--accent-muted)` as its background and `var(--accent)` as its text; borders use `var(--border-subtle)` or `var(--border-default)`; boxes use `var(--surface-dialog)` or `var(--surface-raised)`; spacing uses `var(--space-N)`; radii use `var(--radius-sm)` or `var(--radius-md)`; text sizes use `var(--text-sm)`, `var(--text-base)` or `var(--text-md)`.
- **Before you finish**, check every `var(--...)` you wrote against `tokens.css`. If one is missing, replace it with an existing one from the list above. Do not add tokens other than `--import-window-width`.
- No hex or `rgb()` values, no inline styles, no emoji as icons, no `!important`.
- For the rules block, use a monospace font. Use the existing `var(--font-mono)`.

### Step 5: the Settings row

In `DataManagementSettings.tsx`:

1. Import `ImportTextModal`.
2. Add `const [textImportOpen, setTextImportOpen] = useState(false);` and `const [textImportMessage, setTextImportMessage] = useState<string | null>(null);` next to the other import states.
3. In the section with `<div className={baseStyles.groupTitle}>Import</div>`, add this as the **first** row, directly under that title line:

```tsx
<div className={baseStyles.settingRow}>
  <div className={baseStyles.settingInfo}>
    <span className={baseStyles.settingLabel}>Import from text</span>
    <span className={baseStyles.settingDescription}>
      Paste a list of tasks, or one written by an AI
    </span>
  </div>
  <button type="button" className={baseStyles.rowButton} onClick={() => setTextImportOpen(true)}>
    Paste text
  </button>
</div>
{textImportMessage && <div className={baseStyles.doneMessage}>{textImportMessage}</div>}
<ImportTextModal
  open={textImportOpen}
  onOpenChange={setTextImportOpen}
  onImported={(count) => setTextImportMessage(`Imported ${count} ${count === 1 ? 'task' : 'tasks'}.`)}
/>
```

Change no other line of that file.

### Step 6: run the checks

```powershell
npm run test -- src/renderer/features/settings/importTextSave.test.ts
```

```powershell
npm run test -- src/shared/utils/import-text-reader.test.ts
```

```powershell
npm run build
```

```powershell
npm run lint
```

## Don't

- Do not open the app. The owner checks the window by hand after the review.
- Do not change the existing importer, its rows, or `ImportService`.
- Do not change how `createTask` or `createTag` work; only call them.
- Do not create tags or tasks while only previewing.
- Do not guess: a piece the reader did not understand stays as it is, with its warning.
- Do not add a new shared style for chips, rows or buttons; the CSS for this window stays in its own file.

## Done when

- The four new files exist, and only `DataManagementSettings.tsx` and `tokens.css` changed among existing files (`git status --short` shows exactly that, plus the plan files).
- `importTextSave.test.ts` passes with all nine cases, and the plan 74 tests still pass.
- `npm run build` finishes with no new errors.
- `npm run lint` shows no new errors or warnings (report the numbers; fix none of the old ones).
- Every `var(--name)` in the new CSS exists in `tokens.css`.
- The owner opens Settings, Data, and checks by hand, in light and dark:
  1. "Import from text" is the first row under Import, and the old rows below it are unchanged.
  2. Pasting the rules' own example shows 3 tasks, 2 subtasks, a New tag label on `#work` and `#q4` if they do not exist, and no warnings.
  3. A misspelt date shows a warning and the task can still be imported.
  4. Import to Inbox, an area and a project each put the tasks in the right place.
  5. Importing the same text twice after a failure does not duplicate tasks.
