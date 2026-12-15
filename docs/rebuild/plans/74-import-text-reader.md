# Plan 74: import-from-text reader

Follow `AGENTS.md` at the project root. This plan adds **new files only**. It has no screen and changes no existing behaviour.

## Goal

Add a small, separate "reader" that turns pasted text written in the OS11 import format into a list of tasks, with warnings. Nothing uses it yet; plan 75 adds the window.

## The format (the rules)

One task or subtask per line.

| Rule | Written as | Result |
|---|---|---|
| Task | A line starting with `- `, `* `, `• `, `1. ` or `1) `. An empty box `[ ] ` after the bullet is allowed and dropped. | One task. The rest of the line is the title. |
| Subtask | A bullet line indented by 2 or more spaces (or a tab) under a task | A subtask of the task above it. One level only. |
| Note | Text between a pair of colons, as in `:ask about fees:`. The first colon starts a line or follows a space. The second colon ends the line or is followed by a space. | The text between becomes the task's note. |
| Priority | `!low` `!medium` `!high` `!critical` (any letter case) | Priority 1, 2, 3 or 4. |
| Tag | `#work`, `#deep-work`, `#q4_plan` (letters, digits, `-`, `_`) | A tag. A line may have many. |
| Due date | `@today`, `@tomorrow`, `@monday` ... `@sunday`, `@mon` ... `@sun`, or `@2026-12-20` | A due date. A weekday means the next such day after today, never today. |

A line that is not a bullet is **not** a task. It is shown with a warning and left out.

### Warnings (never guess)

A warning has a line number and a short message. The task is still returned, with the unclear piece left **in the title and not applied**, except where noted.

| Case | Message | What happens |
|---|---|---|
| Line is not a bullet | `Not a bullet, skipped` | No task. |
| `!urgent` (unknown priority) | `Priority "!urgent" not understood` | Not applied, stays in the title. |
| Two priorities on one line | `More than one priority` | Neither applied, both stay in the title. |
| `@tommorow`, `@friady`, `@2026-02-30` | `Date "@tommorow" not understood` | Not applied, stays in the title. |
| Two dates on one line | `More than one date` | Neither applied, both stay in the title. |
| Two note pairs on one line | `More than one note` | None applied, all stay in the title. |
| Bullet nested 2 levels or deeper | `Subtasks go one level deep` | Becomes a subtask of the top task. |
| Subtask line with no task above it | `Subtask has no task above it` | Treated as a task. |
| Nothing left of the title | `No title` | No task. |

## Files you may edit

New files only. Create exactly these three:

1. `src/shared/utils/import-text-reader.ts`
2. `src/shared/utils/import-text-reader.test.ts`
3. `src/shared/utils/import-text-rules.ts`

Do **not** edit `inline-task-parser.ts`, `date.ts`, `src/main/`, `src/worker/`, `src/renderer/` or any other file. The quick-add parser uses `@` for areas and `/` for projects; this reader is deliberately a different, separate thing and must not share code with it.

## Steps

### Step 1: the reader

Create `src/shared/utils/import-text-reader.ts` exporting:

```ts
export interface ImportTaskDraft {
  line: number;            // 1-based line in the pasted text
  title: string;
  note: string | null;
  priority: number;        // 0 none, 1 low, 2 medium, 3 high, 4 critical
  tagNames: string[];      // as written, without '#'
  dueDate: string | null;  // local YYYY-MM-DD
  subtasks: ImportTaskDraft[]; // only filled on top-level tasks; subtasks have []
}

export interface ImportWarning {
  line: number;
  message: string;
}

export interface ImportReadResult {
  tasks: ImportTaskDraft[];
  warnings: ImportWarning[];
}

export function readImportText(text: string, today: string): ImportReadResult;
```

Rules for the code:

- `today` is a local `YYYY-MM-DD` string passed in. Never call `new Date()` inside the reader, so tests are stable.
- Build every date with the helpers already in `src/shared/utils/date.ts` (`addDaysISO`, `isCalendarDate`). Never use `toISOString()`.
- Work out a weekday date from `today` by counting forward 1 to 7 days; the answer is never `today`.
- Treat `\r\n` and `\n` the same. Skip empty lines silently (no warning).
- Remove tokens (`!high`, `#work`, `@friday`, the note pair) from the title only when they were applied. Collapse leftover double spaces and trim.
- Tag names keep their written letter case. Do not remove duplicates differently from "same name, ignoring case, appears once".
- Import no packages other than what `date.ts` already uses.

### Step 2: the rules text

Create `src/shared/utils/import-text-rules.ts` exporting one string `IMPORT_TEXT_RULES` that explains the format above in plain words, for a person **and** for an AI to read. It must contain: the table of rules, one worked example with a task, a note, a priority, two tags, a date and two subtasks, and these two instructions: "Output only the list, no other text" and "Use only the priorities low, medium, high, critical".

Keep it under 60 lines. Plan 75 shows it in the window and copies it with one click.

### Step 3: the tests

Create `src/shared/utils/import-text-reader.test.ts`. Look at `schedulerMath.test.ts` for the test style and imports. Use `today = '2026-12-15'` (a Tuesday). Cover at least:

1. `- Buy milk` gives one task titled `Buy milk`.
2. `* a`, `• a`, `1. a`, `2) a` and `- [ ] a` each give a task titled `a`.
3. `- Call bank :ask about fees:` gives title `Call bank`, note `ask about fees`.
4. `- Meeting: prep slides` has **no** note and keeps its title as written.
5. `- Lunch at 10:30` has no note.
6. `- Send report !HIGH` gives priority 3.
7. `- x !urgent` gives priority 0, keeps `!urgent` in the title, one warning.
8. `- x !low !high` gives priority 0 and one warning.
9. `- x #work #deep-work` gives tags `work`, `deep-work`.
10. `- x @today` gives `2026-12-15`; `@tomorrow` gives `2026-12-16`.
11. `- x @friday` gives `2026-12-18`; `- x @tuesday` gives `2026-12-22` (never today).
12. `- x @2026-12-20` gives `2026-12-20`; `@2026-02-30` is a warning.
13. `- x @tommorow` is a warning and is not applied.
14. A task with two indented bullets gives one task with two subtasks.
15. A bullet indented 4 spaces under a subtask becomes a subtask of the top task, with one warning.
16. An indented bullet as the first line becomes a task, with one warning.
17. A line `hello` gives no task and one warning.
18. Windows line endings (`\r\n`) read the same as `\n`.
19. A full example line `- Send report !high #work @tomorrow :use the new template:` gives every field filled and the title `Send report`.

### Step 4: run the checks

```powershell
npm run test
```

```powershell
npm run build
```

```powershell
npm run lint
```

## Don't

- Do not guess a misspelt word, date or priority. Warn instead.
- Do not read or write the database, and do not call any IPC channel.
- Do not touch the existing importer (`src/main/services/import/`) or the quick-add parser.
- Do not add an icon, colour or any CSS. This plan has no screen.

## Done when

- The three new files exist and no other file changed (`git status --short` shows only those three, plus the plan file itself).
- `npm run test` passes and includes all 19 cases above.
- `npm run build` finishes with no new errors.
- `npm run lint` reports no new errors or warnings compared with before (report the numbers; fix none of the old ones).
