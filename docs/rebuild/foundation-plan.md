# Foundation plan (Claude's work)

Written 27 November 2026. The shared pieces every screen needs. Claude builds these before Antigravity restyles whole screens. Nothing here has been built.

Rules for every step: look only, no new behaviour; light and dark; build, tests and screenshots pass; the owner reviews before it's committed.

## Where the app stands

| Area | Today | Design |
|---|---|---|
| Colours | `styles/tokens.css`. Dark values appear twice (system setting and `data-theme`) | Wrriter colours, in the canvas file `project/os11-theme.css` |
| Accent | The saved `accent_color` setting (default `#1B88FF`) overrides the tokens at start-up (`utils/theme.ts`). Confirmed in the running app | `#2F96E0` light, `#5BB8F2` dark |
| Font | **Inter is not used on a new install.** The `font_family` setting starts as `system` (migration `0001`), which `utils/theme.ts` turns into a font that doesn't exist, so a fallback shows. Confirmed in the running app. "Reset all settings" uses `Inter` instead. Inter is packaged in two weights only (400, 700) | Inter, with weights from 400 to 700 |
| Sidebar | `Sidebar.tsx`, 1705 lines | Sidebar H: brick tiles, square progress, coloured `#` tags |
| Task row | `TaskCard.tsx`, 970 lines | Two lines, round checkbox, priority flag at the right |

## Steps, in order

| # | Step | Main files | Done when |
|---|---|---|---|
| F1 | Screenshot tool for whole screens, filled with sample tasks in a throwaway data folder | `scripts/rebuild/` | Before pictures exist for every screen in light and dark |
| F2 | Colour tokens | `styles/tokens.css`, `utils/theme.ts` | Token values match the design; a chosen custom accent still works |
| F3 | Inter | `styles/fonts.css`, `assets/fonts/`, `utils/theme.ts` | A new install shows Inter, offline, and a font the user picked still applies |
| F4 | Square progress mark as one shared component | `components/` | Used nowhere yet; has a test |
| F5 | Shared pieces: dialog, menu, toast, empty state | `components/` | Each matches its board |
| F6 | Task row | `features/tasks/TaskCard.*` | Matches the "Task row guide" board; drag, subtasks, selection and keys still work |
| F7 | Sidebar | `features/sidebar/` | Matches sidebar H; drag and drop, right-click menus, resize and collapse still work |
| F8 | Export the designs for each screen into `docs/rebuild/designs/` | `docs/` | Each later plan has its pictures |

F4 and the empty state are small enough to give to Antigravity if the test plan goes well.

## Watch for

- Tests that read `tokens.css` directly: `scrollbar-sleek`, `text-input-focus-outline`, `timeBlock-restyle`.
- `npm test` also picks up copies of the tests in `.claude/worktrees/`. Always pass `--exclude ".claude/**" --exclude "**/node_modules/**"`.
- Baseline on 27 November 2026: 187 test files and 1639 tests pass (one unnamed test failed once in seven runs); lint has 10 errors and 59 warnings.
- `scripts/capture-view-screenshots.cjs` opens the app with real data. Don't use it.
- `npm run dev` and `npm run preview` use the same data folder as the installed app (read from the configuration, not run).
- The app ignores the first request to quit, so `app.close()` in a script waits for ever. End it as `scripts/rebuild/shot-empty.cjs` does.
- Tokens change many screens at once. Compare all screenshots after F2 and F3.

## Questions for the owner

| Question | Needed before | Recommendation |
|---|---|---|
| Should the default accent become the design's blue, including on your installed app if you never changed it? | F2 | Yes |
| Should the stored value `system` show Inter, including on your installed app? | F3 | Yes |
| Inter needs more weights. May Claude download the Inter font file from its official release? | F3 | Yes |
| Sidebar H has no design for switched-off modules (a missing tile). Reflow the remaining tiles? | F7 | Yes |
