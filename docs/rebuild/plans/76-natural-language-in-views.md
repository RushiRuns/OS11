# Plan 76: natural language in the "New task" box inside the views

Follow `AGENTS.md` at the project root. This plan changes how the box behaves when Enter is pressed. It changes no look: no new CSS, no new picture.

## Goal

Today only the Ctrl+Space quick bar reads what you type. The "New task" box inside the views (My Day, Inbox, Planned, Anytime, Someday, areas, projects, tags, lists) saves the whole sentence as the title. After this plan, the box reads the same words the quick bar reads:

| You type | The task gets |
|---|---|
| `Call Sam tomorrow at 5pm` | title "Call Sam", due tomorrow, 17:00 |
| `Submit report next friday !high #work` | due that Friday, priority 3, tag `work` |
| `Water plants every monday` | repeats weekly on Monday |
| `Buy milk ~someday` | Someday |
| `Dentist 24 dec 10am @Health` | due 24 Dec 10:00, area Health |
| `Fix bug /OS11 tomorrow` | project OS11, due tomorrow |
| `Read book` | no change from today |

The words are read by the existing parser (`parseQuickAdd`, called through `IPC.NLP.PARSE`, exactly as `OmnibarView.tsx` does). Nothing in the parser changes.

## Rules

1. **Read when the task is saved**, not while typing. The box looks the same as now. (A live preview of what was understood can be a later plan.)
2. **If the parser fails or is not reachable, save the task exactly as today.** Typing must never lose a task.
3. **The title** is the parser's `cleanTitle`. If that comes back empty, the parser already falls back to the original text.
4. **Date.** If the user chose a date with the date button (the date is different from the view's default date), that choice wins and the typed date words are still removed from the title. Otherwise a typed date wins over the view's default date. If no date was typed, the view's default stays (Planned keeps its selected day).
5. **Time.** `due_time` and `all_day` are set only when the typed date is the one used.
6. **Priority, repeat.** Taken from the typed words when found; otherwise not sent.
7. **Bucket and date never coexist** (rule R2 in the parser). The final task has a bucket only if it has no date: a typed `~someday` or `~anytime` clears the date; otherwise, a typed or default date clears the view's default bucket. Example: typing `Call Sam tomorrow` in Anytime saves a task with tomorrow's date and no bucket. This is intended.
8. **Area and project.** `@Name` and `/Name` are matched to existing areas and projects, ignoring letter case, using the same rule as the quick bar's `placeFor` in `quickBar.ts`. A match replaces the view's default area/project. If a typed `@Name` or `/Name` matches nothing, put it back at the end of the title (so `@Nowhere` is not lost) and change nothing else.
9. **Tags.** `#name` matches an existing tag ignoring case, else creates one with `color: 'var(--tag-gray)'` (the quick bar does the same). All typed tags are added with `addTagToTask`. The view's own tag (`defaultTagId`) is still added.
10. **The colon.** The ":" key opens the notes field today. It must not do that inside a time such as `5:30pm`. A colon opens notes only when the character before it is **not** a digit. Everything else about the colon stays.
11. Quoted names (`@"Name with spaces"`) are **not** supported here. Say so in the report; it is a later plan if wanted.

## Files you may edit

New files (create them):

1. `src/renderer/features/tasks/creatorWords.ts`
2. `src/renderer/features/tasks/creatorWords.test.ts`

Existing file (small edits only):

3. `src/renderer/features/tasks/InlineTaskCreator.tsx`

Nothing else. Do **not** touch the parser, `src/main/`, `src/shared/`, the stores, `OmnibarView.tsx`, `quickBar.ts`, `QuickAddBar.tsx`, `FloatingQuickAddModal.tsx`, any CSS, or any existing test.

## Steps

### Step 1: `creatorWords.ts` (no React, so it can be tested)

```ts
import type { ParsedQuickAddResult } from '@shared/types/nlp.js';
import type { CreateTaskPayload } from '@shared/types/task.js';

/** Index of the ":" that opens the notes field, or -1. A colon after a digit is part of a time. */
export function findNotesColon(text: string): number;

export interface WordsContext {
  areas: { id: string; name: string }[];
  projects: { id: string; name: string; area_id: string | null }[];
  tags: { id: string; name: string }[];
  /** The date the view starts with (`defaultDueDate`), or null */
  defaultDate: string | null;
  /** The date now in the box (the picker's choice or the default) */
  chosenDate: string | null;
}

export interface WordsResult {
  payload: CreateTaskPayload;
  /** Typed tags: `id` is set for an existing tag, null for one to create */
  tags: { name: string; id: string | null }[];
}

/** `base` is what `buildCreatorPayload` returned. Applies rules 3 to 9. */
export function applyTypedWords(
  base: CreateTaskPayload,
  parsed: ParsedQuickAddResult,
  context: WordsContext
): WordsResult;
```

- `findNotesColon`: return the index of the first `:` whose previous character is missing or not `0-9`; else `-1`.
- `applyTypedWords`: implement rules 3 to 9 exactly. Do not mutate `base`. For rule 8, the area to use is `project.area_id ?? area.id`, and when a project matches, `list_id` is the project's id (as `buildCreatorPayload` does for `defaultProjectId`). When an area matches and no project does, set `area_id`, leave `project_id` as in `base`, and set `list_id` to `undefined`.

### Step 2: `creatorWords.test.ts`

Vitest, no React, no IPC. Build `ParsedQuickAddResult` objects by hand. Cases (one `it` each):

1. `findNotesColon('Call at 5:30pm')` is `-1`; `findNotesColon('Buy milk: 2L')` is `8`; `findNotesColon('a: b 5:30')` is `1`; `findNotesColon('')` is `-1`.
2. Plain title: the payload equals `base`, with `title` from `cleanTitle`.
3. Typed date, no picker choice, view default `null`: `due_date` is the typed date.
4. Typed date, view default `2026-12-20` (Planned), `chosenDate` equal to the default: the typed date wins.
5. Picker choice (`chosenDate` differs from `defaultDate`): `base.due_date` stays, `due_time`/`all_day` are not sent.
6. Typed time: `due_time` is set and `all_day` is `0`.
7. Priority 3 and a repeat rule are carried over; priority 0 is not sent.
8. Typed `~someday`: `bucket` is `'someday'`, `due_date` is `null`.
9. Typed date in a view whose `base.bucket` is `'anytime'`: `bucket` becomes `null`.
10. `@health` matching area "Health" (different case): `area_id` is set.
11. `/OS11` matching a project: `project_id`, `list_id` and `area_id` (the project's) are set.
12. `@Nowhere` matching nothing: the title ends with ` @Nowhere` and the area is unchanged.
13. Tags: one existing (`id` set, matched ignoring case) and one new (`id: null`).

### Step 3: `InlineTaskCreator.tsx`

1. Add imports: `ipc` from `'../../services/ipc.js'`, `IPC` from `'@shared/ipc-channels.js'`, `ParsedQuickAddResult` from `'@shared/types/nlp.js'`, `useAreaStore`, `useProjectStore` from the stores folder (the same files `OmnibarView` and the sidebar use), and `{ applyTypedWords, findNotesColon }` from `'./creatorWords.js'`.
2. In `commitTask`, after `buildCreatorPayload(...)` is built and before `createTask`, do:
   - `let payload = buildCreatorPayload(...)` (the existing call, kept as it is).
   - Try: `const parsed = await ipc.invoke<ParsedQuickAddResult>(IPC.NLP.PARSE, trimmedTitle)`. If it returns a value, build the `WordsContext` from `useAreaStore.getState().areasById`, `useProjectStore.getState().projectsById`, `useTagStore.getState().tagsById` (values as arrays), `defaultDate: defaultDueDate ?? null`, `chosenDate: dueDate`; then `const words = applyTypedWords(payload, parsed, context)`.
   - Catch anything (including a missing `ipc`): `words` stays `null` and the task is saved from `payload` unchanged (rule 2).
3. Pass `words?.payload ?? payload` to `createTask`.
4. After the task is created, and after the existing `defaultTagId` block, add the typed tags: for each `words.tags` item, use `id` if set, else `await useTagStore.getState().createTag({ name, color: 'var(--tag-gray)' })` and use its `id`; then `await useTagStore.getState().addTagToTask(created.id, tagId)`. Skip a tag equal to `defaultTagId`. A failure here is logged with `console.error` and does not stop the next tag.
5. Add the new values to the `useCallback` dependency list only if lint asks for them (use `.getState()`, so it should not).
6. In `handleTitleChange`, replace the `val.includes(':')` test with `const colon = findNotesColon(val); if (colon !== -1) { ... }`, and build `cleanTitle` by removing only the character at `colon` (`val.slice(0, colon) + val.slice(colon + 1)`). Leave the rest of that block as it is.
7. Change the comment `Handle title input changes with ":" NLP colon trigger` to `Handle title input changes with the ":" notes trigger`. This comment was misleading; change nothing else.

## Done when

- `git status --short` shows only the three files above (plus this plan), apart from the screenshot deletions that were already there.
- `npm run test` passes and includes the 13 new cases. No existing test is edited. If an existing test fails, stop and report it.
- `npm run build` finishes with no new errors.
- `npm run lint` reports no new errors or warnings compared with before (report the numbers; fix none of the old ones).
- Report these facts, from the code and tests only (never open the app): (a) the text of the 13 test names, (b) that `ipc.invoke` failing falls back to the old save, (c) that the quoted-name form is not supported, (d) what happens to a repeat typed with no date (it is sent as the quick bar sends it).

The owner tries it in the app after the review, by typing the sentences in the Goal table into a view's "New task" box.
