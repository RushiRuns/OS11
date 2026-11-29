# Rules for Antigravity

You are changing the look of OS11, a desktop task app (Electron, React, TypeScript, CSS Modules).
You work from one written plan at a time, in `docs/rebuild/plans/`. Follow these rules on every task.

## Before you start

1. Read the whole plan before changing anything.
2. Run `git branch --show-current`. It must print `ui/rebuild`. If it prints anything else, stop and tell the owner. Do not create, switch or delete branches.
3. Run `git status --short`. If any file under `src/`, `tests/` or `scripts/` is already listed, stop and tell the owner.

## While you work

4. Edit only the files listed under "Files you may edit" in the plan. If you think another file needs a change, stop and ask.
5. Do the steps in order. Do not skip, merge or add steps.
6. If the code does not match what the plan says, stop and ask. Do not guess.
7. Make no change the plan does not ask for: no refactoring, renaming, reformatting, new comments or "improvements".
8. Do not install, remove or update packages. Do not edit `package.json` or `package-lock.json`.
9. Never touch `src/main/`, `src/worker/`, `src/shared/`, the database, migrations or sync unless the plan lists the exact file.
10. Colours, sizes, spacing and radii come from tokens in `src/renderer/styles/tokens.css` (`var(--name)`). No hex or `rgb()` values in component CSS. Every `var(--name)` you write must exist in `tokens.css`.
11. No `!important`, no inline styles, no emoji as icons, no gradients or glows.
12. Do not edit or delete a test to make it pass. Some checks already report errors or warnings: report the numbers and fix none of them.
13. Dates are local `YYYY-MM-DD` strings. Never build one with `toISOString()`.

## Safety

14. Never open the app on the owner's real tasks. Do **not** run `npm run dev`, `npm run preview`, `electron`, the installed OS11 or `scripts/capture-view-screenshots.cjs`: each one opens their real data. The only way you may see the app is the screenshot script named in the plan.
15. Do not commit, push, merge, reset, restore, check out, stash or delete files. If you made a mistake in a file the plan lets you edit, fix it by editing. The owner commits after the review.

## Design pictures

16. Pictures in `docs/rebuild/designs/` show the goal. They contain made-up data and parts that belong to later plans. Change only what the plan names.
17. Never copy HTML or CSS from a mockup into the app.

## When you finish

Reply with exactly these headings:

- **Files changed**: the output of `git status --short`.
- **Checks**: every check from "Done when", in the plan's order, reported as described below.
- **Not done**: any step or check you could not complete, and why. Write "Nothing" only if that is true.

How to report each check:

- A command: write the command exactly as you ran it, then paste what the terminal printed, unchanged, in a code block. If it printed more than 15 lines, paste the last 15. If it printed nothing, write `(no output)` and the exit code.
- Pasted output is a copy. Do not retype, shorten, tidy or summarise it, and do not put your own words inside the code block.
- A picture comparison: name each file you opened and say what you saw in it. If you did not open it, say so.
- After the code block you may add one line saying whether it matches the plan. Mention no tool, file, number, time or result that is not in the pasted output or in a picture you opened.

Never say a check passed unless you ran it and saw it pass.
