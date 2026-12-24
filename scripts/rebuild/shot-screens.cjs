// Screenshots the app's screens, filled with made-up data, in light and dark.
// Uses a throwaway data folder, so your own tasks are never opened.
//
//   npm run build
//   node scripts/rebuild/shot-screens.cjs before
//   node scripts/rebuild/shot-screens.cjs after
//   node scripts/rebuild/shot-screens.cjs after project settings   (only names containing these words)
//
// Pictures go to docs/rebuild/shots/screens/<stage>/. They show today's date, so take "before" and
// "after" on the same day. The run takes a few minutes. Its windows are kept see-through (quiet.cjs), so
// you can go on using the computer.
const fs = require('fs');
const path = require('path');
const { root, start, stop, mainWindow, call, PROFILE_BUTTON } = require('./app.cjs');
const { seed, day } = require('./sample-data.cjs');

const [stage, ...only] = process.argv.slice(2);
if (!stage || !/^[a-z0-9-]+$/.test(stage)) {
  console.error('Usage: node scripts/rebuild/shot-screens.cjs <stage> [word ...]');
  process.exit(1);
}
const out = path.join(root, 'docs/rebuild/shots/screens', stage);
const SIZE = { width: 1340, height: 910 };
const THEMES = ['light', 'dark'];

const saved = [];
const failed = [];
const wanted = (name) => only.length === 0 || only.some((word) => name.includes(word));
const exactly = (text) => new RegExp(`^${text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`);

async function run() {
  fs.mkdirSync(out, { recursive: true });
  const { app, data } = await start();
  try {
    let win = await mainWindow(app);
    // The app then shows its screens without fading them in, so none is caught half-drawn.
    await win.emulateMedia({ reducedMotion: 'reduce' });
    const today = new Date();
    // The app's pages see 10:30 today, so that clock times do not differ between two runs.
    await win.clock.setFixedTime(
      new Date(today.getFullYear(), today.getMonth(), today.getDate(), 10, 30)
    );
    // The weekly and monthly reviews would otherwise open by themselves on some days.
    await call(win, 'settings:set', { key: 'weekly_review_enabled', value: false });
    await call(win, 'settings:set', { key: 'monthly_review_enabled', value: false });

    const sidebar = () => win.locator('aside[aria-label="Application Sidebar"]');
    const main = () => win.locator('main').first();
    const see = (text) => main().getByText(text).first().waitFor();
    const row = (title) => main().locator('[role="row"]').filter({ hasText: title }).first();

    /** Starts a screen afresh, with the app loading in the given theme. */
    async function reload(theme = 'light') {
      await call(win, 'settings:set', { key: 'theme', value: theme });
      await win.reload();
      await win.setViewportSize(SIZE);
      await win.locator(PROFILE_BUTTON).waitFor({ state: 'attached' });
      await win.waitForTimeout(700);
    }

    async function open(name) {
      // A list's name, then its count, then a project's progress.
      const label = new RegExp(
        `${exactly(name).source.slice(0, -1)}(, \\d+ items)?(, \\d+ percent done)?$`
      );
      await sidebar().getByRole('button', { name: label }).first().click();
    }

    async function area(name) {
      await sidebar().getByTitle(`Open ${name} Overview`).click();
    }

    async function menu(label) {
      await win.locator(PROFILE_BUTTON).click();
      await win.getByRole('menuitem', { name: label, exact: true }).click();
    }

    async function settings(tab, heading) {
      await menu('Settings');
      await win
        .locator('nav[aria-label="Settings Categories"]')
        .getByRole('button', { name: new RegExp(`${tab}$`) })
        .click();
      await win.getByRole('dialog').getByRole('heading', { name: heading, exact: true }).waitFor();
    }

    async function project(name, view) {
      await open(name);
      const switcher = win.getByRole('button', { name: /^View switcher: currently/ });
      await switcher.waitFor();
      for (let i = 0; i < 6; i++) {
        const label = await switcher.getAttribute('aria-label');
        if (label.endsWith(view)) return;
        await switcher.click();
        await win.waitForTimeout(400);
      }
      throw new Error(`The ${view} view did not open.`);
    }

    async function picture(page, name, themes = THEMES) {
      for (const theme of themes) {
        // Saved, so that the system colour setting inside the app matches. The page is then marked
        // the way utils/theme.ts marks it, without waiting for the app's own message to arrive.
        await call(win, 'settings:set', { key: 'theme', value: theme });
        await page.evaluate((dark) => {
          if (dark) document.documentElement.setAttribute('data-theme', 'dark');
          else document.documentElement.removeAttribute('data-theme');
        }, theme === 'dark');
        await page.waitForTimeout(600);
        // Clicking can leave a part that has no scroll bar nudged sideways, which shifts the whole picture.
        await page.evaluate(() => {
          for (const el of document.querySelectorAll('*')) {
            if (el.scrollLeft !== 0 && getComputedStyle(el).overflowX === 'hidden') el.scrollLeft = 0;
          }
        });
        const file = path.join(out, `${name}-${theme}.png`);
        await page.screenshot({
          path: file,
          animations: 'disabled',
          caret: 'hide',
          // The small windows have see-through corners.
          omitBackground: page !== win,
          timeout: 15000,
        });
        saved.push(file);
      }
    }

    /**
     * Reloads, opens one screen, and takes its two pictures. A failure is noted and the run goes on.
     * `perTheme` opens the screen once for each theme, for a screen that reads the theme only as it opens.
     * `hover` is where the pointer rests: by default in a corner, so that no hover style is left behind.
     */
    async function screen(
      name,
      go,
      { fresh = true, perTheme = false, hover = { x: SIZE.width - 2, y: SIZE.height - 2 } } = {}
    ) {
      if (!wanted(name)) return;
      for (const theme of THEMES) {
        fs.rmSync(path.join(out, `${name}-${theme}.png`), { force: true });
      }
      try {
        for (const themes of perTheme ? THEMES.map((theme) => [theme]) : [THEMES]) {
          if (fresh) await reload(themes[0]);
          await go();
          await win.mouse.move(hover.x, hover.y);
          await win.waitForTimeout(600);
          await picture(win, name, themes);
        }
        console.log(`saved ${name}`);
      } catch (error) {
        failed.push(`${name}: ${error.message.split('\n')[0]}`);
        console.error(`FAILED ${name}: ${error.message.split('\n')[0]}`);
      }
    }

    async function details(title) {
      await row(title).hover();
      await row(title).getByRole('button', { name: 'Open task details' }).click();
      await win.locator('[aria-label="Task Detail Panel"]').first().waitFor();
    }

    /** My Day, once its tasks are on the screen. */
    async function myDay() {
      await open('My Day');
      await see('Buy groceries');
    }

    async function palette() {
      await myDay();
      await win.keyboard.press('Control+k');
      await win.locator('[aria-label="Command Palette"]').waitFor();
    }

    // 1. First launch.
    await win.setViewportSize(SIZE);
    const wizard = () => win.getByRole('dialog', { name: 'Welcome to OS11' });
    const steps = [
      'Choose your workflow style',
      'Your Local Identity',
      'Interactive Quick-Add',
      'Here’s your keyboard',
    ];
    await reload();
    for (const [index, title] of steps.entries()) {
      await screen(
        `onboarding-${index + 1}`,
        async () => {
          await wizard().getByRole('heading').filter({ hasText: /\w/ }).first().waitFor();
        },
        { fresh: false }
      );
      if (index < steps.length - 1) {
        await wizard().getByRole('button', { name: /Continue/ }).click();
        await win.waitForTimeout(700);
      }
    }
    await call(win, 'settings:set', { key: 'onboarding_completed', value: true });

    // 2. Screens with nothing in them.
    await screen('empty-my-day', async () => open('My Day'));
    await screen('empty-inbox', async () => open('Inbox'));
    await screen('empty-important', async () => open('Important'));
    await screen('empty-planned', async () => open('Planned'));
    await screen('empty-goals', async () => {
      await menu('Goals');
      await see('No goals yet');
    });

    const sample = await seed(win, today);

    // 3. Task lists.
    for (const [name, list, task] of [
      ['inbox', 'Inbox', 'Call the dentist'],
      ['my-day', 'My Day', 'Review the sidebar design'],
      ['important', 'Important', 'Review the sidebar design'],
      ['planned', 'Planned', 'Draw the empty states'],
      ['anytime', 'Anytime', 'Replace the desk lamp'],
      ['someday', 'Someday', 'Learn to bake sourdough'],
      ['waiting-for', 'Waiting For', 'Contract signature'],
      ['all-tasks', 'All Tasks', 'Call the dentist'],
      ['tag', '#work', 'Review the sidebar design'],
    ]) {
      await screen(name, async () => {
        await open(list);
        await see(task);
      });
    }
    await screen('someday-projects', async () => {
      await open('Someday');
      await main().getByRole('tab', { name: 'Projects' }).click();
    });
    await screen('tag-options', async () => {
      await open('#work');
      await main().getByRole('button', { name: 'Tag options' }).click();
      await win.getByRole('menuitem', { name: 'Edit tag' }).waitFor();
    });
    await screen('tag-completed', async () => {
      await open('#work');
      await main().getByRole('tab', { name: /^Completed/ }).click();
    });
    // Planned with its calendar open. The choice is remembered, so it is closed again afterwards.
    await screen('planned-calendar', async () => {
      await open('Planned');
      const button = main().getByRole('button', { name: 'Calendar', exact: true });
      if ((await button.getAttribute('aria-pressed')) !== 'true') await button.click();
    });
    await win.evaluate(() => localStorage.removeItem('os11:view-group-visible'));
    // Anytime grouped by area, with its "Group by" menu open
    await screen('anytime-grouped', async () => {
      await open('Anytime');
      const options = main().getByRole('button', { name: 'List options' });
      await options.click();
      await win.getByRole('menuitem', { name: 'Area' }).click();
      await options.click();
    });
    // A Waiting For row's menu, and its edit box
    for (const [name, item] of [
      ['waiting-for-menu', null],
      ['waiting-for-edit', 'Edit follow-up...'],
    ]) {
      await screen(name, async () => {
        await open('Waiting For');
        const first = main().locator('[data-waiting-row]').first();
        await first.hover();
        await first.getByRole('button', { name: 'More actions' }).click();
        if (item) await win.getByRole('menuitem', { name: item }).click();
      });
    }
    // Finished tasks sit in a closed "Completed (n)" section.
    await screen('completed', async () => {
      await open('Completed');
      await main().getByText(/^Completed \(\d+\)$/).click();
      await see('Choose the app icon');
    });
    await screen('area-personal', async () => {
      await area('Personal');
      await see('OS11');
    });
    await screen('area-work', async () => {
      await area('Work');
      await see('Privacy review');
    });

    // 4. The five project views.
    for (const view of ['List', 'Board', 'Timeline', 'Calendar', 'Table']) {
      await screen(`project-${view.toLowerCase()}`, async () => {
        await project('OS11', view);
        // Due today, so every view shows it once the project has loaded. The table keeps it in a box.
        if (view === 'Table') {
          await main().locator('input[value="Review the sidebar design"]').waitFor();
        } else {
          await see('Review the sidebar design');
        }
      });
    }

    // 5. Panels, menus and dialogs.
    await screen('task-detail', async () => {
      await myDay();
      await details('Review the sidebar design');
    });
    await screen('task-detail-reminder', async () => {
      await myDay();
      await details('Send the monthly invoice');
      await win.getByRole('button', { name: 'Add reminder' }).click();
      await win.getByRole('button', { name: /^Reminder date/ }).waitFor();
    });
    await screen('task-detail-property', async () => {
      await myDay();
      await details('Send the monthly invoice');
      await win.getByRole('button', { name: 'Add property' }).click();
      await win.getByRole('menu').first().waitFor();
    });
    await screen('task-detail-waiting', async () => {
      await open('Waiting For');
      await main().locator('[data-waiting-row]').filter({ hasText: 'Contract signature' }).click();
      await win.locator('[aria-label="Task Detail Panel"]').first().waitFor();
    });
    await screen('my-day-suggestions', async () => {
      await myDay();
      await win.getByRole('button', { name: 'Toggle suggestions' }).click();
      await win.getByText('Replace the desk lamp').waitFor();
    });
    await screen('my-day-scheduler', async () => {
      await myDay();
      await win.getByRole('button', { name: 'Toggle scheduler panel' }).click();
      await win.locator('[aria-label="Time blocking scheduler"]').waitFor();
    });
    await screen('my-day-to-place', async () => {
      await myDay();
      await win.getByRole('button', { name: 'Toggle scheduler panel' }).click();
      await win.getByRole('button', { name: /^To place/ }).click();
    });
    await screen('task-menu', async () => {
      await myDay();
      await row('Buy groceries').click({ button: 'right' });
      await win.getByRole('menu').first().waitFor();
    });
    await screen('task-menu-date', async () => {
      await myDay();
      await row('Buy groceries').click({ button: 'right' });
      await win.getByRole('menu').first().getByRole('button', { name: 'Choose a date' }).click();
      await win.getByRole('dialog', { name: 'Choose date' }).waitFor();
    });
    // Selected, picked and dragged rows.
    async function pick(...titles) {
      for (const title of titles) {
        await row(title).click({ modifiers: ['Control'] });
      }
      await win.getByRole('toolbar', { name: 'Bulk actions toolbar' }).waitFor();
    }
    // My Day grouped by the time of day
    await win.evaluate(() => localStorage.setItem('os11:view-group-by', JSON.stringify({ smart_my_day: 'time' })));
    await screen('row-state-time', async () => {
      await myDay();
    });
    await win.evaluate(() => localStorage.removeItem('os11:view-group-by'));
    // The question after finishing a task that has open subtasks
    await screen('row-state-finish', async () => {
      await myDay();
      await row('Review the sidebar design').getByRole('checkbox', { name: /as complete/ }).click();
      await win.getByRole('button', { name: 'Complete all' }).waitFor();
    });
    if (wanted('row-state-finish')) await win.keyboard.press('Control+z');
    // Editing a title: a typed date, and the subtask line that Tab opens
    const editTitle = async (title) => {
      await myDay();
      await row(title).getByText(title, { exact: true }).dblclick();
      return main().getByRole('textbox', { name: `Edit title for ${title}` });
    };
    await screen('row-state-edit-date', async () => {
      const box = await editTitle('Buy groceries');
      await box.press('End');
      await box.pressSequentially(' tmrw 3pm');
    });
    await screen('row-state-edit-subtask', async () => {
      const box = await editTitle('Review the sidebar design');
      await box.press('Tab');
      await main().getByRole('textbox', { name: 'Add a subtask' }).waitFor();
    });
    // Holding Space on a row: the peek card
    await screen('row-state-peek', async () => {
      await myDay();
      await row('Review the sidebar design').click({ position: { x: 200, y: 12 } });
      await win.keyboard.down(' ');
      await win.locator('[data-peek-card]').waitFor();
      await win.keyboard.up(' ');
    });
    const picked = ['Morning walk', 'Buy groceries'];
    await screen('row-state-selected', async () => {
      await myDay();
      await row('Buy groceries').click();
      await row('Morning walk').focus();
      await win.keyboard.press('Shift+Tab');
      await win.keyboard.press('Tab');
    });
    // The pointer stays on the flag, so that the picture shows its note
    const onFlag = { x: 0, y: 0 };
    await screen(
      'row-state-flag',
      async () => {
        await myDay();
        await row('Morning walk').hover();
        await win.waitForTimeout(300);
        const box = await row('Morning walk').getByRole('button', { name: 'Priority: none' }).boundingBox();
        onFlag.x = box.x + box.width / 2;
        onFlag.y = box.y + box.height / 2;
      },
      { hover: onFlag }
    );
    await screen('row-state-picked', async () => {
      await myDay();
      await pick(...picked);
    });
    for (const [name, button] of [
      ['row-state-priority', 'Set priority for all'],
      ['row-state-move', 'Move all to list'],
    ]) {
      await screen(name, async () => {
        await myDay();
        await pick(...picked);
        await win.getByTitle(button).click();
      });
    }
    // The pointer stays down, 60px below the row it picked up, while the pictures are taken.
    if (wanted('row-state-drag')) {
      await reload();
      await myDay();
      const box = await row('Morning walk').boundingBox();
      const from = { x: box.x + 200, y: box.y + box.height / 2 };
      await win.mouse.move(from.x, from.y);
      await win.mouse.down();
      await win.mouse.move(from.x + 40, from.y + 60, { steps: 8 });
      await screen('row-state-drag', async () => {}, {
        fresh: false,
        hover: { x: from.x + 40, y: from.y + 60 },
      });
      await win.keyboard.press('Escape');
      await win.mouse.up();
    }
    await screen('project-menu', async () => {
      await sidebar().getByRole('button', { name: /^OS11/ }).first().click({ button: 'right' });
      await win.getByText(/^Edit project$/i).waitFor();
    });
    await screen('project-actions', async () => {
      await project('OS11', 'List');
      await win.getByRole('button', { name: 'Project actions' }).click();
      await win.getByText('Template', { exact: true }).waitFor();
    });
    await screen('project-group-by', async () => {
      await project('OS11', 'List');
      await win.getByRole('button', { name: 'Project actions' }).click();
      await win.getByRole('menuitem', { name: 'Group by' }).click();
      await win.getByRole('menu', { name: 'Group by' }).waitFor();
    });
    await screen('project-milestones', async () => {
      await project('OS11', 'List');
      await win.getByRole('list', { name: 'Milestones' }).getByRole('button').first().click();
      await win.getByText('Project Milestones').waitFor();
    });
    await screen('project-views', async () => {
      await project('OS11', 'List');
      await win.getByRole('button', { name: /^View switcher: currently/ }).click({ button: 'right' });
      await win.getByRole('menu', { name: 'Manage project views' }).waitFor();
    });
    await screen('profile-menu', async () => {
      await myDay();
      await win.locator(PROFILE_BUTTON).click();
      await win.getByRole('menuitem', { name: 'Settings' }).waitFor();
    });
    await screen('search', async () => {
      await open('Inbox');
      await see('Call the dentist');
      await win.getByRole('button', { name: 'Search Inbox' }).click();
      await win.getByRole('searchbox', { name: 'Search Inbox' }).fill('the');
    });
    await screen('command-palette', palette);
    await screen('command-palette-results', async () => {
      await palette();
      const box = win.locator('[aria-label="Command Palette"] input');
      await box.fill('design');
      await win
        .locator('[aria-label="Command Palette"]')
        .getByText('Review the sidebar design')
        .waitFor();
    });
    // The title bar stays hidden until the pointer reaches the top edge.
    await screen('title-bar', myDay, { hover: { x: SIZE.width / 2, y: 2 } });
    await screen('notifications', async () => {
      await myDay();
      await win.locator('[aria-label="Notification Center"]').first().dispatchEvent('click');
      await win.getByRole('dialog', { name: 'Notifications' }).waitFor();
    });
    const collapse = async () => {
      await win.getByRole('button', { name: 'Collapse sidebar' }).click();
      await win.getByRole('button', { name: 'Expand sidebar' }).waitFor();
    };
    // Screens with differently built tops, to see that none runs under the button that brings it back.
    for (const [name, go] of [
      ['sidebar-collapsed', myDay],
      [
        'sidebar-collapsed-project',
        async () => {
          await project('OS11', 'Board');
          await see('Review the sidebar design');
        },
      ],
      [
        'sidebar-collapsed-planned',
        async () => {
          await open('Planned');
          await see('Draw the empty states');
        },
      ],
      [
        'sidebar-collapsed-area',
        async () => {
          await area('Personal');
          await see('OS11');
        },
      ],
      [
        'sidebar-collapsed-goals',
        async () => {
          await menu('Goals');
          await see('Ship a calmer OS11');
        },
      ],
    ]) {
      await screen(name, async () => {
        await go();
        await collapse();
      });
    }
    await screen(
      'sidebar-collapsed-hover',
      async () => {
        await myDay();
        await collapse();
      },
      { hover: { x: 24, y: 30 } }
    );
    // The sidebar as its board shows it (without All Tasks and Completed), and at its narrowest.
    if (wanted('sidebar-lists-default')) {
      const optional = ['sidebar_show_all_tasks', 'sidebar_show_completed'];
      for (const key of optional) await call(win, 'settings:set', { key, value: false });
      await screen('sidebar-lists-default', myDay);
      for (const key of optional) await call(win, 'settings:set', { key, value: true });
    }
    // One area closed, with the pointer on another's name.
    const onArea = { x: 0, y: 0 };
    await screen(
      'sidebar-area-closed',
      async () => {
        await myDay();
        const header = (name) => sidebar().getByRole('button', { name: new RegExp(`^Area ${name},`) });
        await header('Work').dispatchEvent('click');
        const box = await header('Personal').boundingBox();
        Object.assign(onArea, { x: box.x + box.width / 2, y: box.y + box.height / 2 });
      },
      { hover: onArea }
    );
    // The app remembers closed areas; the screens after this one need them open.
    await win.evaluate(() => localStorage.removeItem('os11:sidebar_expanded_areas'));
    // The keyboard on a project row, to see that nothing cuts off its focus ring.
    await screen('sidebar-focus', async () => {
      await myDay();
      await sidebar().locator('button[title="City planner"]').focus();
      await win.keyboard.press('Shift+Tab');
      await win.keyboard.press('Tab');
    });
    await screen('sidebar-focus-tag', async () => {
      await myDay();
      await sidebar().locator('button[title="#health"]').focus();
      await win.keyboard.press('Shift+Tab');
      await win.keyboard.press('Tab');
    });
    await screen('sidebar-narrow', async () => {
      await myDay();
      const grip = await win.getByTitle('Drag to resize sidebar').boundingBox();
      await win.mouse.move(grip.x + grip.width / 2, grip.y + 300);
      await win.mouse.down();
      await win.mouse.move(180, grip.y + 300, { steps: 5 });
      await win.mouse.up();
    });
    await screen('new-project', async () => {
      await myDay();
      await sidebar()
        .getByRole('button', { name: 'New project in Personal' })
        .dispatchEvent('click');
      await win.getByRole('dialog').first().waitFor();
    });
    const newProject = async () => {
      await myDay();
      await sidebar()
        .getByRole('button', { name: 'New project in Personal' })
        .dispatchEvent('click');
      await win.getByRole('dialog').first().waitFor();
    };
    await screen('project-add-property', async () => {
      await newProject();
      await win.getByRole('button', { name: 'Add property' }).click();
      await win.getByRole('menuitem', { name: /^Colour/ }).waitFor();
    });
    await screen('project-choose-views', async () => {
      await newProject();
      await win.getByRole('button', { name: /^Views:/ }).click();
      await win.getByRole('group', { name: 'Available project views' }).waitFor();
    });
    await screen('project-edit', async () => {
      await myDay();
      await sidebar().locator('button[title="City planner"]').click({ button: 'right' });
      await win.getByText(/^Edit project$/).click();
      await win.getByRole('dialog').first().waitFor();
    });
    await screen('new-area', async () => {
      await myDay();
      await sidebar().getByRole('button', { name: 'New area' }).first().click();
      await win.getByRole('dialog').first().waitFor();
    });
    for (const [name, label] of [
      ['area-menu', 'Personal'],
      ['tag-menu', 'reading'],
    ]) {
      await screen(name, async () => {
        await myDay();
        await sidebar().getByText(label, { exact: true }).first().click({ button: 'right' });
        await win.getByRole('menu').first().waitFor();
      });
    }
    await screen('list-menu', async () => {
      await myDay();
      await sidebar().getByRole('button', { name: /^Inbox/ }).first().click({ button: 'right' });
      await win.getByText('Export list').waitFor();
    });
    // Focus mode asks for a task when none is open.
    await screen('focus-mode-choose', async () => {
      await myDay();
      await win.keyboard.press('Control+Shift+F');
      await win.getByText('Deep Focus Mode').waitFor();
    });
    await screen('focus-mode', async () => {
      await myDay();
      await details('Review the sidebar design');
      await win.keyboard.press('Control+Shift+F');
      await win.getByText('Exit Focus').waitFor();
      await win.getByText('Deep Focus Mode').waitFor({ state: 'hidden' });
    });

    // 6. Goals, timer, dashboard and weekly review.
    await screen('goals', async () => {
      await menu('Goals');
      await see('Ship a calmer OS11');
    });
    await screen('goals-row-menu', async () => {
      await menu('Goals');
      await main().getByRole('button', { name: 'Goal options' }).first().click();
      await win.getByRole('menu').first().waitFor();
    });
    await screen('goals-search', async () => {
      await menu('Goals');
      await main().getByRole('button', { name: 'Search Goals' }).click();
      await win.keyboard.type('twelve');
      await see('Key result:');
    });
    await screen('goal-detail', async () => {
      await menu('Goals');
      await main().getByText('Ship a calmer OS11').first().click();
      await see('Restyle twelve screens');
    });
    const goalPage = async (title) => {
      await menu('Goals');
      await main().getByText(title).first().click();
      await main().getByRole('button', { name: 'Goal options' }).waitFor();
    };
    await screen('goal-detail-menu', async () => {
      await goalPage('Ship a calmer OS11');
      await main().getByRole('button', { name: 'Goal options' }).click();
      await win.getByRole('menu').first().waitFor();
    });
    await screen('goal-detail-rhythm', async () => {
      await goalPage('Ship a calmer OS11');
      await main().getByRole('button', { name: 'Check-in rhythm' }).click();
      await win.getByRole('menu').first().waitFor();
    });
    await screen('goal-habit-week', async () => {
      await goalPage('Look after my health');
      await main().getByRole('button', { name: /^Details of / }).first().click();
      await main().getByRole('region', { name: 'This week' }).waitFor();
    });
    await screen('goal-delete', async () => {
      await goalPage('Ship a calmer OS11');
      await main().getByRole('button', { name: 'Goal options' }).click();
      await win.getByRole('menuitem', { name: 'Delete goal' }).click();
      await win.getByRole('dialog').getByText('You can undo this').waitFor();
    });
    await screen('goal-detail-period', async () => {
      await goalPage('Ship a calmer OS11');
      await main().getByRole('button', { name: 'Edit period dates' }).click();
      await win.getByRole('dialog').first().waitFor();
    });
    // A key result opened in place. "Link work" is only visible in an opened row.
    const keyResult = async (goal, title) => {
      await goalPage(goal);
      await main().getByText(title).click();
      await main().locator('button:visible', { hasText: 'Link work' }).first().waitFor();
    };
    await screen('goal-kr-closed', async () => {
      await goalPage('Ship a calmer OS11');
      await see('Restyle twelve screens');
    });
    await screen('goal-kr-open', async () =>
      keyResult('Ship a calmer OS11', 'Restyle twelve screens')
    );
    await screen('goal-kr-habit', async () =>
      keyResult('Look after my health', 'Walk five days a week')
    );
    await screen('goal-kr-menu', async () => {
      await goalPage('Ship a calmer OS11');
      await main().getByText('Restyle twelve screens').hover();
      await main().getByRole('button', { name: 'Key result options' }).first().click();
      await win.getByRole('menu').first().waitFor();
    });
    // The check-in window of a goal.
    const checkIn = async (title) => {
      await goalPage(title);
      await main().getByRole('button', { name: 'Check in', exact: true }).click();
      await win.getByRole('dialog').first().waitFor();
    };
    await screen('goal-checkin', async () => checkIn('Ship a calmer OS11'));
    await screen('goal-checkin-note', async () => {
      await checkIn('Ship a calmer OS11');
      await win.getByRole('dialog').getByRole('radio', { name: 'At risk' }).first().click();
      await win.keyboard.type('Waiting for the new icons.');
    });
    // The window that adds or edits a key result.
    const addKeyResult = async () => {
      await goalPage('Ship a calmer OS11');
      await main().getByRole('button', { name: 'Add key result' }).click();
      await win.getByRole('dialog').first().waitFor();
      await win.waitForTimeout(300);
    };
    const editKeyResult = async () => {
      await goalPage('Ship a calmer OS11');
      await main().getByText('Restyle twelve screens').hover();
      await main().getByRole('button', { name: 'Key result options' }).last().click();
      await win.getByRole('menuitem', { name: 'Edit' }).click();
      await win.getByRole('dialog').first().waitFor();
      await win.waitForTimeout(300);
    };
    // The choice is a tab in the old window and a row of a menu in the new one.
    const measure = async (label) => {
      const dialog = win.getByRole('dialog').first();
      const tab = dialog.getByRole('tab', { name: label });
      if (await tab.count()) return tab.click();
      await dialog.getByRole('button', { name: /^Measured by/ }).click();
      await win.getByRole('radio', { name: new RegExp(`^${label}`) }).click();
    };
    await screen('goal-krw-add', addKeyResult);
    await screen('goal-krw-menu', async () => {
      await addKeyResult();
      const button = win.getByRole('button', { name: /^Measured by/ });
      if (await button.count()) await button.click();
    });
    await screen('goal-krw-work', async () => {
      await addKeyResult();
      await measure('Work I complete');
    });
    await screen('goal-krw-habit', async () => {
      await addKeyResult();
      await win.keyboard.type('Run three times a week');
      await measure('A habit');
    });
    await screen('goal-krw-edit', editKeyResult);
    await screen('goal-krw-same', async () => {
      await editKeyResult();
      await win.getByRole('dialog').first().locator('#kr-modal-target').fill('0');
    });
    await screen('habits', async () => {
      await menu('Goals');
      await main().getByRole('button', { name: 'Habits' }).click();
      await see('Habit Tracker & Chains');
    });
    await screen('new-goal', async () => {
      await menu('Goals');
      await main().getByRole('button', { name: 'New goal' }).first().click();
      await win.getByRole('dialog').first().waitFor();
    });
    const newGoal = async () => {
      await menu('Goals');
      await main().getByRole('button', { name: 'New goal' }).first().click();
      await win.getByRole('dialog').first().waitFor();
    };
    await screen('goal-new-wrong-dates', async () => {
      await newGoal();
      await win.getByRole('button', { name: /^Period:/ }).click();
      await win.getByRole('button', { name: 'Custom dates' }).click();
      // Four months back is before the start of any quarter.
      await win.getByRole('button', { name: /^End date:/ }).click();
      for (let i = 0; i < 4; i++) {
        await win.getByRole('button', { name: 'Previous month' }).click();
      }
      await win.locator('[data-date]').nth(10).click();
      await win.getByRole('alert').first().waitFor();
    });
    await screen('goal-new-untitled', async () => {
      await newGoal();
      await win.getByRole('button', { name: 'Create goal' }).click();
      await win.getByText('Goal title is required.').waitFor();
    });
    async function pomodoro() {
      await menu('Pomodoro');
      await see('Start focus');
    }
    await screen('pomodoro', pomodoro);
    await screen('pomodoro-running', async () => {
      await pomodoro();
      await win.getByRole('button', { name: 'Choose a task' }).click();
      await win.getByRole('option').first().click();
      await win.getByRole('button', { name: 'Start focus' }).click();
      await see('Pause');
    });
    await screen('pomodoro-choose', async () => {
      await pomodoro();
      await win.getByRole('button', { name: 'Choose a task' }).click();
      await win.getByRole('option').first().waitFor();
    });
    await screen('pomodoro-settings', async () => {
      await pomodoro();
      await win.getByRole('button', { name: 'Timer settings' }).click();
      await win.getByText('Intervals before a long break').waitFor();
    });
    await screen('dashboard', async () => {
      await menu('Dashboard');
      await see('Dashboard & Statistics');
      await win.waitForTimeout(1500);
    });
    const reviewSteps = [
      'Step 1: Clear the Inbox',
      'Step 2: Review Stalled Projects',
      'Step 3: Review Waiting For',
      'Step 4: Review Someday / Maybe',
      'Step 5: Celebrate & Wrap Up',
    ];
    for (const [index, title] of reviewSteps.entries()) {
      await screen(`weekly-review-${index + 1}`, async () => {
        await win.evaluate(() => window.dispatchEvent(new Event('os11:start-weekly-review')));
        await see(reviewSteps[0]);
        if (index > 0) {
          await win
            .locator('nav[aria-label="Review Steps"]')
            .getByRole('button')
            .nth(index)
            .click();
        }
        await see(title);
      });
    }

    // 7. Settings.
    for (const [name, tab, heading] of [
      ['general', 'General', 'General'],
      ['appearance', 'Appearance', 'Appearance'],
      ['modules', 'Modules', 'Modules'],
      ['keyboard', 'Keyboard', 'Keyboard'],
      ['notifications', 'Notifications', 'Notifications'],
      ['privacy', 'Privacy & Lock', 'Privacy & Lock'],
      ['data', 'Data & Backup', 'Data & Backup'],
      ['sync', 'Sync', 'Sync'],
      ['advanced', 'Advanced', 'Advanced'],
    ]) {
      // The Appearance page shows which theme is chosen, so it is opened once for each.
      await screen(`settings-${name}`, async () => settings(tab, heading), {
        perTheme: name === 'appearance',
      });
    }

    await screen('monthly-review', async () => {
      await win.evaluate(() => window.dispatchEvent(new Event('os11:start-monthly-review')));
      await win.getByRole('dialog', { name: 'Monthly Review' }).waitFor();
    });
    // The pop-up message with "Undo", which closes by itself after a few seconds. The task that is
    // deleted to bring it up is put back afterwards.
    await screen('toast', async () => {
      await myDay();
      await row('Buy groceries').click({ button: 'right' });
      await win.getByRole('menu').first().getByText('Delete task').click();
      await win.getByRole('button', { name: 'Undo' }).waitFor();
    });
    if (wanted('toast')) await call(win, 'tasks:restore', sample.tasks['Buy groceries'].id);

    // A finished and an archived goal, made this late so that no other picture shows them.
    if (wanted('goals-sections')) {
      const month = Math.floor(today.getMonth() / 3) * 3;
      for (const [title, status] of [
        ['Move to the new laptop', 'completed'],
        ['Learn the piano', 'archived'],
      ]) {
        const goal = await call(win, 'okr:objective-create', {
          title,
          period_kind: 'quarter',
          period_start: day(new Date(today.getFullYear(), month, 1), 0),
          period_end: day(new Date(today.getFullYear(), month + 3, 0), 0),
          cadence: 'weekly',
        });
        await call(win, 'okr:objective-update', { id: goal.id, fields: { status } });
      }
      await screen('goals-sections', async () => {
        await menu('Goals');
        await main().getByRole('button', { name: /^Completed/ }).click();
        await main().getByRole('button', { name: /^Archived/ }).click();
      });
      await screen('goals-sections-completed', async () => {
        await menu('Goals');
        await main().getByRole('button', { name: /^Completed/ }).click();
        await main().getByText('Move to the new laptop').click();
        await main().getByRole('button', { name: 'Reopen', exact: true }).waitFor();
      });
    }

    // A project and two tasks linked to a key result, made this late for the same reason.
    if (wanted('goal-kr-work')) {
      const { keyResults } = await call(win, 'okr:load-all');
      const { id } = keyResults.find((kr) => kr.title === 'Finish the release tasks');
      await call(win, 'projects:update', {
        id: sample.projects['Writing desk'].id,
        fields: { key_result_id: id },
      });
      for (const [title, done] of [
        ['Buy groceries', 0],
        ['Build the task row', 1],
      ]) {
        await call(win, 'tasks:update', {
          id: sample.tasks[title].id,
          key_result_id: id,
          is_completed: done,
        });
      }
      await screen('goal-kr-work', async () =>
        keyResult('Ship a calmer OS11', 'Finish the release tasks')
      );
    }

    // A goal with long names and more key results than the window can show, also made late.
    if (wanted('goal-checkin-long')) {
      const title = 'Release the desktop and Android apps, installed on real devices and synced';
      const goal = await call(win, 'okr:objective-create', {
        title,
        period_kind: 'custom',
        period_start: day(today, -10),
        period_end: day(today, 80),
        cadence: 'weekly',
      });
      for (const [name, kind, unit, target, value] of [
        ['Finish every task in the desktop and Android projects, including pairing, discovery and the release notes, before the beta goes out to friends', 'work', null, 100, 0],
        ['Collect written feedback from people who used the app for at least one full week', 'metric', 'feedback responses', 2000, 1250],
        ['Write or review code on five separate days every week, not counting meetings or planning', 'habit', null, 5, 0],
        ['Bring the open bugs reported by testers down to zero', 'metric', 'bugs', 0, 9],
        ['Answer every message from a tester within a day', 'metric', 'replies', 50, 12],
        ['Publish a short note about each release', 'metric', 'notes', 6, 1],
        ['Keep the app starting in under two seconds', 'metric', 'seconds', 2, 3],
      ]) {
        await call(win, 'okr:key-result-create', {
          objective_id: goal.id,
          title: name,
          kind,
          unit,
          start_value: kind === 'metric' && target === 0 ? 24 : 0,
          target_value: target,
          current_value: value,
        });
      }
      await screen('goal-checkin-long', async () => checkIn(title));
    }

    // A goal with no key results, also made late.
    if (wanted('goal-detail-empty')) {
      await call(win, 'okr:objective-create', {
        title: 'Read twelve books',
        period_kind: 'custom',
        period_start: day(today, -10),
        period_end: day(today, 80),
        cadence: 'weekly',
      });
      await screen('goal-detail-empty', async () => goalPage('Read twelve books'));
    }

    // 7b. Carrying a task: the dark layer, the white row, the small box, the landing and the number's pop.
    // The script's usual "reduced motion" is switched off here, so that the animations really run, and
    // each step waits for them. Words in the names: `drag-` pictures, with the checks that go with them.
    // Only when asked for by name (`drag-`), because these scenes move tasks about for good.
    if (only.some((word) => word.startsWith('drag'))) {
      await win.emulateMedia({ reducedMotion: 'no-preference' });
      const check = (name, ok, detail) => {
        if (ok) {
          console.log(`  ok  ${name}`);
        } else {
          failed.push(`${name}: ${detail}`);
          console.error(`  BAD ${name}: ${detail}`);
        }
      };
      const sideRow = (name) =>
        sidebar().getByRole('button', { name: new RegExp(`^${name}`) }).first();
      const centre = async (locator) => {
        const box = await locator.boundingBox();
        return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
      };
      /** What the page shows right now: the layers, the white rows, the card, the cursor. */
      const looks = () =>
        win.evaluate(() => {
          const shell = document.querySelector('[data-drag-zone]');
          const side = document.querySelector('aside[aria-label="Application Sidebar"]');
          const veil = (el) => (el ? Number(getComputedStyle(el, '::after').opacity) : null);
          const card = document.querySelector('[data-drag-card="live"]');
          const box = card ? card.getBoundingClientRect() : null;
          return {
            zone: shell.getAttribute('data-drag-zone'),
            kind: shell.getAttribute('data-drag-kind'),
            main: veil(document.querySelector('main')),
            sidebar: veil(side && side.parentElement),
            card: box && { width: box.width, height: box.height, left: box.left, top: box.top },
            landings: document.querySelectorAll('[data-shrunk]:not([data-drag-card="live"])').length,
            lit: [...document.querySelectorAll('[data-drop-id]')]
              .filter((el) => getComputedStyle(el).zIndex === '301')
              .map((el) => ({
                id: el.getAttribute('data-drop-id'),
                background: getComputedStyle(el).backgroundColor,
              })),
            notAllowed: document.body.classList.contains('dnd-cursor-not-allowed'),
          };
        });
      /** Notes every animation that plays on a landing copy, and every long stall of the page. */
      const recordLandings = () =>
        win.evaluate(() => {
          window.__landingSteps = [];
          window.__stalls = [];
          const seen = new Set();
          setInterval(() => {
            for (const el of document.querySelectorAll('[data-shrunk]:not([data-drag-card="live"])')) {
              const box = el.parentElement;
              for (const a of box.getAnimations()) {
                const frames = a.effect.getKeyframes();
                const first = frames[0];
                const last = frames[frames.length - 1];
                const step = {
                  fromOpacity: first.opacity ?? null,
                  toOpacity: last.opacity ?? null,
                  fromTransform: first.transform,
                  toTransform: last.transform,
                  duration: a.effect.getTiming().duration,
                };
                const key = JSON.stringify(step);
                if (!seen.has(key)) {
                  seen.add(key);
                  window.__landingSteps.push(step);
                }
              }
            }
          }, 5);
          try {
            new PerformanceObserver((list) => {
              for (const entry of list.getEntries()) window.__stalls.push(Math.round(entry.duration));
            }).observe({ type: 'longtask' });
          } catch {
            // no long task entries here
          }
        });
      const landingSteps = () => win.evaluate(() => ({ steps: window.__landingSteps, stalls: window.__stalls }));
      /** Waits until the layers and the landing copy are gone, and says how long that took. */
      async function settled(limit = 3000) {
        const begin = Date.now();
        for (;;) {
          const state = await looks().catch(() => null);
          const done = state && state.zone === 'none' && state.main === 0 && state.sidebar === 0 && state.card === null && state.landings === 0;
          if (done || Date.now() - begin > limit) return { done, state, took: Date.now() - begin };
          await win.waitForTimeout(50);
        }
      }
      /** Picks "Morning walk" up and carries it a little way down, still over the main view. */
      async function carry(title, { opened = false, held = 200 } = {}) {
        if (!opened) await myDay();
        const box = await row(title).boundingBox();
        const from = { x: box.x + held, y: box.y + box.height / 2 };
        await win.mouse.move(from.x, from.y);
        await win.mouse.down();
        await win.mouse.move(from.x + 30, from.y + 50, { steps: 6 });
        await win.waitForTimeout(700);
        return { x: from.x + 30, y: from.y + 50 };
      }
      async function moveTo(point) {
        await win.mouse.move(point.x, point.y, { steps: 12 });
        await win.waitForTimeout(800);
      }
      /** Samples every frame for a while, for what plays after the pointer lets go. */
      const watchFrames = (rowId, ms) =>
        win.evaluate(
          ([id, duration]) =>
            new Promise((resolve) => {
              const frames = [];
              const begin = performance.now();
              const rowEl = () => document.querySelector(`[data-drop-id="${id}"]`);
              const tick = () => {
                const now = performance.now() - begin;
                const landing = [...document.querySelectorAll('[aria-hidden="true"]')].find(
                  (el) => getComputedStyle(el).position === 'fixed' && el.children[0]?.hasAttribute('data-shrunk')
                );
                const target = rowEl();
                const count = target && target.querySelector('[class*="rowCount"]');
                const box = landing && landing.getBoundingClientRect();
                const row = target && target.getBoundingClientRect();
                const scale = count ? new DOMMatrix(getComputedStyle(count).transform).a : null;
                frames.push({
                  t: Math.round(now),
                  landing: Boolean(landing),
                  opacity: landing ? Number(getComputedStyle(landing).opacity) : null,
                  width: box ? box.width : null,
                  distance:
                    box && row
                      ? Math.hypot(
                          box.x + box.width / 2 - (row.x + row.width / 2),
                          box.y + box.height / 2 - (row.y + row.height / 2)
                        )
                      : null,
                  scale,
                  number: count ? count.textContent : null,
                });
                if (now < duration) requestAnimationFrame(tick);
                else resolve(frames);
              };
              tick();
            }),
          [rowId, ms]
        );

      // `drag-fold` runs the pictures and checks of the folding subtasks only; `drag-` runs them all
      const run77 = only.some((word) => word === 'drag' || word === 'drag-');
      const run78 = run77 || only.some((word) => word.startsWith('drag-fold'));
      // Plan 79 has a scene each for the Planned days, the My Day schedule and the board
      const runDates = run77 || only.includes('drag-dates');
      const runSchedule = run77 || only.includes('drag-schedule');
      const runBoard = run77 || only.includes('drag-board');
      for (const theme of run77 ? THEMES : []) {
        const white = theme === 'light' ? 'rgb(255, 255, 255)' : 'rgb(53, 53, 53)';
        // A drop moves a task for good, so each theme carries its own tasks
        const [first, second] = theme === 'light'
          ? ['Morning walk', 'Buy groceries']
          : ['Send the monthly invoice', 'Read two papers on change detection'];

        // The layer on the main view, then on the sidebar, then the white row and the small box
        await reload(theme);
        await carry(first);
        let now = await looks();
        check(`${theme} grab: layer on the main view only`, now.zone === 'main' && now.main === 1 && now.sidebar === 0, JSON.stringify(now));
        check(`${theme} grab: card keeps its size`, now.card && now.card.width > 150, JSON.stringify(now.card));
        await picture(win, `drag-grab`, [theme]);

        await moveTo({ x: 100, y: 70 });
        now = await looks();
        check(`${theme} sidebar gap: layer moved to the sidebar`, now.zone === 'sidebar' && now.sidebar === 1 && now.main === 0, JSON.stringify(now));
        check(`${theme} sidebar gap: no row is white, the card is full size`, now.lit.length === 0 && now.card.width > 150, JSON.stringify(now));
        await picture(win, `drag-sidebar-gap`, [theme]);

        await moveTo(await centre(sideRow('Anytime')));
        now = await looks();
        check(`${theme} Anytime row: only it is white (${white})`, now.lit.length === 1 && now.lit[0].id === 'list:smart_anytime' && now.lit[0].background === white, JSON.stringify(now.lit));
        check(`${theme} Anytime row: card is the 25 x 15 box`, now.card && Math.abs(now.card.width - 25) < 1.5 && Math.abs(now.card.height - 15) < 1.5, JSON.stringify(now.card));
        await picture(win, `drag-sidebar-row`, [theme]);

        await moveTo({ x: 700, y: 300 });
        now = await looks();
        check(`${theme} back over the main view: layer and card come back`, now.zone === 'main' && now.main === 1 && now.sidebar === 0 && now.card.width > 150 && now.lit.length === 0, JSON.stringify(now));

        // Rows that refuse: the open view's own row, and All Tasks
        for (const name of ['My Day', 'All Tasks']) {
          await moveTo(await centre(sideRow(name)));
          now = await looks();
          check(`${theme} ${name}: refused (not white, card whole, cursor not allowed)`, now.lit.length === 0 && now.card.width > 150 && now.notAllowed, JSON.stringify(now));
          if (name === 'All Tasks') await picture(win, `drag-refused`, [theme]);
        }

        // Esc: the layer and the card fade
        await recordLandings();
        await win.keyboard.press('Escape');
        await win.mouse.up();
        const afterEsc = await settled();
        const escSteps = await landingSteps();
        check(`${theme} Esc: the card fades where it is`, escSteps.steps.some((st) => Number(st.fromOpacity) === 1 && Number(st.toOpacity) === 0 && st.fromTransform === st.toTransform), JSON.stringify(escSteps));
        check(`${theme} Esc: nothing is left behind (${afterEsc.took} ms)`, afterEsc.done, JSON.stringify(afterEsc.state));
        check(`${theme} Esc: the task stays in My Day`, (await row(first).count()) === 1, 'the row is gone');

        // A drop on Anytime: the box slides in, the layer fades, then the number pops
        await reload(theme);
        await carry(first);
        const before = Number(await sideRow('Anytime').locator('[class*="rowCount"]').textContent().catch(() => '0'));
        // The pointer is let go a little way from the middle of the row, so the box has a way to slide
        const anytimeBox = await sideRow('Anytime').boundingBox();
        await moveTo({ x: anytimeBox.x + anytimeBox.width - 60, y: anytimeBox.y + anytimeBox.height / 2 });
        const landing = watchFrames('list:smart_anytime', 1400);
        await win.mouse.up();
        const played = await landing;
        const slid = played.filter((f) => f.landing && f.distance !== null);
        check(`${theme} drop: a box slides toward the row`, slid.length > 2 && slid[slid.length - 1].distance < slid[0].distance - 5, JSON.stringify(slid.slice(0, 3)));
        const lastLanding = Math.max(...played.map((f, i) => (f.landing ? i : -1)));
        const firstPop = played.findIndex((f) => f.scale !== null && f.scale > 1.05);
        check(`${theme} drop: the number pops after the box has landed`, firstPop > lastLanding - 2 && firstPop !== -1, `landing ends at frame ${lastLanding}, pop starts at ${firstPop}`);
        check(`${theme} drop: the number reaches 1.5 times its size`, Math.max(...played.map((f) => f.scale ?? 0)) > 1.4, `largest scale ${Math.max(...played.map((f) => f.scale ?? 0))}`);
        await win.waitForTimeout(600);
        const after = Number(await sideRow('Anytime').locator('[class*="rowCount"]').textContent());
        check(`${theme} drop: the number rose by one`, after === before + 1, `${before} -> ${after}`);
        check(`${theme} drop: the layers are gone`, (await looks()).main === 0 && (await looks()).sidebar === 0, JSON.stringify(await looks()));

        // A task held near its left edge: the small box forms where the pointer is, not at the card's middle
        await reload(theme);
        const near = await carry(first, { held: 40 });
        const anytime = await centre(sideRow('Anytime'));
        await moveTo(anytime);
        now = await looks();
        check(`${theme} held near the left edge: the box forms at the pointer`, now.card && anytime.x >= now.card.left - 6 && anytime.x <= now.card.left + 25 + 6, JSON.stringify({ pointer: anytime, card: now.card, near }));
        await win.keyboard.press('Escape');
        await win.mouse.up();
        await settled();

        // A drop on Important: its number comes from the tasks themselves and rises at the drop, yet it still pops after the landing
        await reload(theme);
        await carry(second);
        const importantRow = sideRow('Important');
        const importantId = await importantRow.getAttribute('data-drop-id');
        const importantBefore = Number(await importantRow.locator('[class*="rowCount"]').textContent().catch(() => '0'));
        await moveTo(await centre(importantRow));
        const importantWatch = watchFrames(importantId, 1400);
        await win.mouse.up();
        const importantFrames = await importantWatch;
        const importantLanded = Math.max(...importantFrames.map((f, i) => (f.landing ? i : -1)));
        const importantPop = importantFrames.findIndex((f) => f.scale !== null && f.scale > 1.05);
        check(`${theme} drop on Important: the number pops after the box has landed`, importantPop !== -1 && importantPop > importantLanded - 2, `landing ends at frame ${importantLanded}, pop starts at ${importantPop}`);
        check(`${theme} drop on Important: the number reaches 1.5 times its size`, Math.max(...importantFrames.map((f) => f.scale ?? 0)) > 1.4, `largest scale ${Math.max(...importantFrames.map((f) => f.scale ?? 0))}`);
        await win.waitForTimeout(900);
        const importantAfter = Number(await importantRow.locator('[class*="rowCount"]').textContent());
        check(`${theme} drop on Important: the number rose by one`, importantAfter === importantBefore + 1, `${importantBefore} -> ${importantAfter}`);
        check(`${theme} drop on Important: the pop class is gone again`, (await importantRow.locator('[class*="rowCountPop"]').count()) === 0, 'the number keeps its pop class');

        // Waiting For: the box waits on the row while the question is open, and grows back on Cancel
        await reload(theme);
        await carry(second);
        await moveTo(await centre(sideRow('Waiting For')));
        await win.mouse.up();
        await win.getByRole('dialog').waitFor();
        await win.waitForTimeout(500);
        const waiting = await watchFrames('list:smart_waiting_for', 200);
        const hold = waiting[waiting.length - 1];
        check(`${theme} Waiting For: the box waits on the row`, hold.landing && hold.distance !== null && hold.distance < 40 && hold.width < 40, JSON.stringify(hold));
        await picture(win, `drag-waiting`, [theme]);
        await recordLandings();
        await win.getByRole('button', { name: 'Cancel' }).click();
        const afterCancel = await settled();
        const cancelSteps = await landingSteps();
        check(`${theme} Waiting For, Cancel: the box grows back and fades`, cancelSteps.steps.some((st) => st.toOpacity !== null && Number(st.toOpacity) === 0 && st.toTransform === 'none' && st.fromTransform !== 'none'), JSON.stringify(cancelSteps));
        check(`${theme} Waiting For, Cancel: nothing is left behind (${afterCancel.took} ms)`, afterCancel.done, JSON.stringify(afterCancel.state));
        check(`${theme} Waiting For, Cancel: the task is unchanged`, (await row(second).count()) === 1, 'the row is gone');

        // A "To place" item can only land on the time grid: the layer stays on the main view, even with
        // the pointer over the sidebar, and no row is white. A task row cannot be picked up with the
        // keyboard in this app (its own keys take over), so the keyboard is tried on this item.
        await reload(theme);
        await myDay();
        if ((await win.locator('[aria-label="Time blocking scheduler"]').count()) === 0) {
          await win.getByRole('button', { name: 'Toggle scheduler panel' }).click();
        }
        await win.getByRole('button', { name: /^To place/ }).click();
        const item = win.locator('li > div[role="button"][title]').first();
        await item.waitFor();
        const itemAt = await centre(item);
        await win.mouse.move(itemAt.x, itemAt.y);
        await win.mouse.down();
        await win.mouse.move(itemAt.x - 60, itemAt.y - 40, { steps: 6 });
        await moveTo(await centre(sideRow('Anytime')));
        now = await looks();
        check(`${theme} To place over the sidebar: the layer stays on the main view`, now.kind === 'to-place' && now.zone === 'main' && now.main === 1 && now.sidebar === 0, JSON.stringify(now));
        check(`${theme} To place over the sidebar: no row is white, the card is whole`, now.lit.length === 0 && now.card && now.card.width > 100, JSON.stringify(now));
        await picture(win, `drag-to-place`, [theme]);
        await win.keyboard.press('Escape');
        await win.mouse.up();
        await win.waitForTimeout(700);
        await item.focus();
        await win.keyboard.press('Space');
        await win.waitForTimeout(600);
        now = await looks().catch(() => null);
        check(`${theme} keyboard: main view dim, card whole`, now && now.zone === 'main' && now.main === 1 && now.card && now.card.width > 100, JSON.stringify(now));
        await win.keyboard.press('Escape');
        await win.waitForTimeout(600);
        now = await looks().catch(() => null);
        check(`${theme} keyboard, Esc: nothing is left behind`, now && now.zone === 'none' && now.main === 0, JSON.stringify(now));

        // The sidebar hidden: the pointer left of the old edge is still over the main view
        await reload(theme);
        await myDay();
        await win.getByRole('button', { name: 'Collapse sidebar' }).click();
        await win.waitForTimeout(600);
        await carry(second, { opened: true });
        await moveTo({ x: 100, y: 300 });
        now = await looks();
        check(`${theme} sidebar hidden: the layer stays on the main view`, now.zone === 'main' && now.main === 1, JSON.stringify(now));
        await win.keyboard.press('Escape');
        await win.mouse.up();
        await win.getByRole('button', { name: 'Expand sidebar' }).click();
        await win.waitForTimeout(600);
      }

      // Helpers shared by the plan 78 and plan 79 scenes
      const PARENT = 'Review the sidebar design';
      const SUBS = ['Check hover and focus states', 'Write down open questions'];
      /** Samples, every frame, the height of the rows with these titles (null: not in the list). */
      const watchRows = (titles, ms) =>
        win.evaluate(
          ([names, duration]) =>
            new Promise((resolve) => {
              const frames = [];
              const begin = performance.now();
              const tick = () => {
                const now = performance.now() - begin;
                frames.push({
                  t: Math.round(now),
                  rows: names.map((title) => {
                    const el = [...document.querySelectorAll('main [role="row"]')].find((r) => (r.textContent || '').includes(title));
                    return el ? Math.round(el.getBoundingClientRect().height * 10) / 10 : null;
                  }),
                });
                if (now < duration) requestAnimationFrame(tick);
                else resolve(frames);
              };
              requestAnimationFrame(tick);
            }),
          [titles, ms]
        );
      /** The rows of the open view, top to bottom, with their indent and height. */
      const rowInfo = () =>
        win.evaluate(() =>
          [...document.querySelectorAll('main [role="row"]')].map((el) => ({
            title: (el.querySelector('[data-peek-title]')?.textContent ?? '').trim(),
            left: el.style.marginLeft || '0px',
            height: Math.round(el.getBoundingClientRect().height),
            folded: el.getAttribute('data-folded') === 'true',
          }))
        );
      const titlesOf = async () => (await rowInfo()).map((r) => r.title);
      /** The card that is carried: its text, and whether it has the label and the ring. */
      const cardText = () =>
        win.evaluate(() => document.querySelector('[data-drag-card="live"]')?.textContent ?? null);
      /** A task with subtasks: two open ones and one done. In My Day, unless `myDay` is false. */
      async function fixture(title, { myDay = true, area = 'Personal', bucket, project_id } = {}) {
        const area_id = sample.areas[area].id;
        const parent = await call(win, 'tasks:create', {
          title,
          area_id,
          ...(myDay ? { my_day_date: day(today, 0) } : {}),
          ...(bucket ? { bucket } : {}),
          ...(project_id ? { project_id } : {}),
        });
        for (const [index, name] of [`${title} one`, `${title} two`, `${title} done`].entries()) {
          const child = await call(win, 'tasks:create', {
            title: name,
            parent_task_id: parent.id,
            area_id,
            ...(bucket ? { bucket } : {}),
            ...(project_id ? { project_id } : {}),
          });
          if (index === 2) await call(win, 'tasks:toggle-complete', { id: child.id });
        }
        return parent;
      }
      /** Picks a row up in the empty space right of its title, and carries it a few pixels. */
      async function grab(title, { x = 600, settle = 700 } = {}) {
        const box = await row(title).boundingBox();
        const from = { x: box.x + x, y: box.y + box.height / 2 };
        await win.mouse.move(from.x, from.y);
        await win.mouse.down();
        await win.mouse.move(from.x + 12, from.y + 12, { steps: 3 });
        // The subtasks have closed up and left the list, so the rows are where they will stay
        if (settle) await win.waitForTimeout(settle);
        if (settle) {
          const grabbed = await looks();
          check(`grab ${title}: the drag has started`, grabbed.zone === 'main' && grabbed.card !== null, JSON.stringify(grabbed));
        }
        return from;
      }
      /** Carries the card so that its middle is at `target`: the drop spots near the middle of the card win. */
      async function carryCardTo(from, target) {
        const card = (await looks()).card;
        const pointer = { x: from.x + 12, y: from.y + 12 };
        const shift = { x: card.left + card.width / 2 - pointer.x, y: card.top + card.height / 2 - pointer.y };
        await win.mouse.move(target.x - shift.x, target.y - shift.y, { steps: 14 });
        await win.waitForTimeout(700);
      }
      /** The drop line, if one shows: where it is, and what stacks it. */
      const dropLine = () =>
        win.evaluate(() => {
          const el = document.querySelector('[class*="dropLine"]');
          if (!el) return null;
          const box = el.getBoundingClientRect();
          return { top: Math.round(box.top), zIndex: getComputedStyle(el).zIndex, position: getComputedStyle(el).position };
        });
      /** Lets the pointer go over the lower (or upper) part of a row, `dx` to the right of where it was grabbed. */
      async function dropBelow(title, from, dx = 0, part = 0.8) {
        const box = await row(title).boundingBox();
        // the row under the card's middle is the one that counts, and the card hangs a little off the pointer
        const card = (await looks()).card;
        const hang = from.y + 12 - (card.top + card.height / 2);
        await win.mouse.move(from.x + dx, box.y + box.height * part + hang, { steps: 14 });
        await win.waitForTimeout(500);
        const line = await dropLine();
        await win.mouse.up();
        await win.waitForTimeout(1200);
        return line;
      }

      // Plan 78: the subtasks fold into the card, and a list with groups dims and clears them one by one
      if (run78) {
        for (const theme of THEMES) {
          // The sample task: two open subtasks and one done. Its rows fold, its card says "+2 subtasks".
          await reload(theme);
          await myDay();
          const first = await rowInfo();
          const names = first.map((r) => r.title);
          const at = names.indexOf(PARENT);
          check(`${theme} fold: the two open subtasks are under the task at level 1`, SUBS.every((t, i) => names[at + 1 + i] === t) && first[at + 1].left === '20px', JSON.stringify(names));
          const sub = first[at + 1];

          // Frame by frame from the grab: the two rows close up to nothing, and then they leave the list
          const watching = watchRows(SUBS, 1000);
          const from = await grab(PARENT, { settle: 0 });
          const frames = await watching;
          const heightsOf = (index) => frames.map((f) => f.rows[index]);
          for (const [index, title] of SUBS.entries()) {
            const heights = heightsOf(index);
            const start = heights[0];
            const shrinking = frames.filter((f) => f.rows[index] !== null && f.rows[index] < start - 0.5 && f.rows[index] > 0.5);
            const firstGone = frames.find((f) => f.rows[index] === null);
            const afterStart = heights.slice(heights.findIndex((h) => h !== null && h < start - 0.5));
            const settles = afterStart.filter((h) => h !== null).every((h, i, all) => i === 0 || h <= all[i - 1] + 0.5);
            check(`${theme} fold: "${title}" closes up over several frames, never growing`, shrinking.length >= 3 && settles, `${shrinking.length} frames in between, heights ${JSON.stringify(heights.filter((h, i) => i % 4 === 0))}`);
            const lastSeen = [...heights].reverse().find((h) => h !== null);
            check(`${theme} fold: "${title}" has closed up before it leaves the list`, firstGone && lastSeen <= 2, firstGone ? `gone at ${firstGone.t} ms, last height ${lastSeen}` : 'still in the list');
          }
          await win.mouse.move(from.x + 30, from.y + 50, { steps: 6 });
          await win.waitForTimeout(400);
          const during = await titlesOf();
          check(`${theme} fold: the rows have left the list`, SUBS.every((t) => !during.includes(t)) && during.includes(PARENT), JSON.stringify(during));
          const text = await cardText();
          check(`${theme} fold: the card says "+2 subtasks" and keeps its ring "1/3"`, text && text.includes('+2 subtasks') && text.includes('1/3'), String(text));
          const now = await looks();
          check(`${theme} fold: the layer is on the main view, the card is whole`, now.zone === 'main' && now.main === 1 && now.card && now.card.width > 150, JSON.stringify(now));
          await picture(win, 'drag-fold', [theme]);

          // Esc: the rows open where they were
          await win.keyboard.press('Escape');
          await win.mouse.up();
          await win.waitForTimeout(900);
          const restored = await rowInfo();
          check(`${theme} Esc: the same rows in the same order, at level 1`, JSON.stringify(restored.map((r) => [r.title, r.left])) === JSON.stringify(first.map((r) => [r.title, r.left])), JSON.stringify(restored.map((r) => [r.title, r.left])));
          check(`${theme} Esc: the rows have their height again`, restored.every((r, i) => !r.folded && Math.abs(r.height - first[i].height) <= 1), JSON.stringify(restored.map((r) => r.height)));
          check(`${theme} Esc: nothing is left behind`, (await settled()).done, JSON.stringify(await looks()));
        }

        // A list with groups: the group under the pointer clears, the others and the title dim. A drop on a
        // group heading keeps the subtasks folded until it is saved, then they open under the task.
        const groupTask = 'Fold drop on heading';
        await fixture(groupTask);
        await reload('light');
        await myDay();
        {
          // "Group by" in the list's menu shows the "Group by:" choice, which then has the groupings
          await main().getByRole('button', { name: 'List options' }).click();
          await win.getByRole('menuitem', { name: 'Group by' }).click();
          const groupChoice = main().getByRole('button', { name: /^Group by:/ });
          await groupChoice.click();
          await win.getByRole('menuitem', { name: /^Area/ }).click();
          await win.waitForTimeout(600);
          const regions = await main().getByRole('region').evaluateAll((els) => els.map((el) => el.getAttribute('aria-label')));
          console.log(`  (groups: ${regions.join(' | ')})`);
          const from = await grab(groupTask);
          const groupLooks = () =>
            win.evaluate(() => ({
              root: document.querySelector('[data-drag-areas]') !== null,
              layer: Number(getComputedStyle(document.querySelector('main'), '::after').opacity),
              areas: [...document.querySelectorAll('[data-drag-area]')].map((el) => ({
                name: el.getAttribute('aria-label') ?? el.className.replace(/_[a-z0-9]{6}/g, '').split(' ')[0],
                look: el.getAttribute('data-drag-area'),
                veil: getComputedStyle(el, '::after').content !== 'none' && getComputedStyle(el, '::after').content !== 'normal',
                background: getComputedStyle(el, '::after').backgroundColor,
              })),
            }));
          const own = await groupLooks();
          const ownGroup = own.areas.find((a) => a.look === 'clear');
          check('groups: with the pointer over a task, its group is clear and every other part is dim', own.root && own.layer === 0 && ownGroup && own.areas.filter((a) => a.look === 'dim').length === own.areas.length - 1, JSON.stringify(own));
          check('groups: the dim parts have their layer, the clear one has none', own.areas.every((a) => (a.look === 'dim') === a.veil), JSON.stringify(own.areas));
          const other = regions.find((name) => name !== ownGroup.name);
          const heading = main().getByRole('region', { name: other }).locator('> *').first();
          await carryCardTo(from, await centre(heading));
          const over = await groupLooks();
          const clearNow = over.areas.filter((a) => a.look === 'clear').map((a) => a.name);
          check('groups: over another group\'s heading, that group is clear and the first one dim', clearNow.length === 1 && clearNow[0] === other, JSON.stringify(over.areas));
          await picture(win, 'drag-groups', THEMES);
          await call(win, 'settings:set', { key: 'theme', value: 'light' });
          await win.evaluate(() => document.documentElement.removeAttribute('data-theme'));
          const line = await dropLine();
          check('groups: no drop line over a heading', line === null, JSON.stringify(line));
          await win.mouse.up();
          await win.waitForTimeout(250);
          console.log(`  (a quarter second after the drop: ${JSON.stringify((await rowInfo()).map((r) => [r.title, r.folded, r.height]))})`);
          await win.waitForTimeout(1300);
          const region = await main().getByRole('region', { name: other }).locator('[role="row"]').evaluateAll((els) => els.map((el) => ({ title: (el.querySelector('[data-peek-title]')?.textContent ?? '').trim(), left: el.style.marginLeft || '0px', folded: el.getAttribute('data-folded') === 'true' })));
          console.log(`  (rows in "${other}": ${JSON.stringify(region)})`);
          const mineHere = [groupTask, `${groupTask} one`, `${groupTask} two`];
          check('groups: the task is in the group it was dropped on, with its two open subtasks', mineHere.every((t) => region.some((r) => r.title === t)), JSON.stringify(region));
          check('groups: its subtasks are under it, one level in', region.filter((r) => mineHere.includes(r.title) && r.title !== groupTask).every((r) => r.left === '20px'), JSON.stringify(region));
          check('groups: no row is left folded', (await rowInfo()).every((r) => !r.folded), JSON.stringify(await rowInfo()));
          await groupChoice.click();
          await win.getByRole('menuitem', { name: /^None/ }).click();
          await win.waitForTimeout(400);
        }
        // A drop in the list: the subtasks open again under the task's new place. The sample task is
        // pinned, which keeps it on top, so this one is a task of its own with the same kind of subtasks.
        const listTask = 'Fold drop in list';
        await fixture(listTask);
        await reload('light');
        await myDay();
        {
          const before = await titlesOf();
          const target = 'Buy groceries';
          const from = await grab(listTask);
          const line = await dropBelow(target, from, 0, 0.8);
          check('list drop: the drop line shows above the dark layer (z-index 301)', line && line.zIndex === '301' && line.position === 'fixed', JSON.stringify(line));
          const after = await rowInfo();
          const names = after.map((r) => r.title);
          const at = names.indexOf(listTask);
          check('list drop: the task is below the row it was dropped under', at !== -1 && at > names.indexOf(target) && at > before.indexOf(listTask), JSON.stringify(names));
          const mine = [`${listTask} one`, `${listTask} two`];
          check('list drop: its two open subtasks are right under it, at level 1', mine.includes(names[at + 1]) && mine.includes(names[at + 2]) && names[at + 1] !== names[at + 2] && after[at + 1].left === '20px' && after[at + 2].left === '20px', JSON.stringify(after.map((r) => [r.title, r.left])));
          check('list drop: no row is left folded', after.every((r) => !r.folded && r.height > 20), JSON.stringify(after.map((r) => r.height)));
          check('list drop: nothing is left behind', (await settled()).done, JSON.stringify(await looks()));
        }

        // A drop as a subtask of another task: the subtasks come along, one level deeper
        const nestTask = 'Fold drop as subtask';
        await fixture(nestTask);
        await reload('light');
        await myDay();
        {
          const from = await grab(nestTask);
          const nestLine = await dropBelow('Morning walk', from, 40, 0.8);
          console.log(`  (drop line before the drop: ${JSON.stringify(nestLine)})`);
          const after = await rowInfo();
          const names = after.map((r) => r.title);
          const at = names.indexOf(nestTask);
          check('subtask drop: the task is a subtask of "Morning walk" (level 1)', at === names.indexOf('Morning walk') + 1 && after[at].left === '20px', JSON.stringify(after.map((r) => [r.title, r.left])));
          const mine = [`${nestTask} one`, `${nestTask} two`];
          check('subtask drop: its subtasks are right under it, one level deeper (level 2)', mine.includes(names[at + 1]) && mine.includes(names[at + 2]) && after[at + 1].left === '48px' && after[at + 2].left === '48px', JSON.stringify(after.map((r) => [r.title, r.left])));
          check('subtask drop: no row is left folded', after.every((r) => !r.folded && r.height > 20), JSON.stringify(after.map((r) => r.height)));
        }


        // A drop on a sidebar list: the subtasks go along, and nothing is left folded
        const sideTask = 'Fold drop on sidebar';
        await fixture(sideTask);
        await reload('light');
        await myDay();
        {
          const from = await grab(sideTask, { x: 300 });
          const someday = await centre(sideRow('Someday'));
          await win.mouse.move(someday.x, someday.y, { steps: 14 });
          await win.waitForTimeout(800);
          const over = await looks();
          check('sidebar drop: the layer has moved to the sidebar and the card is a small box', over.zone === 'sidebar' && over.sidebar === 1 && over.main === 0 && over.card && over.card.width < 40, JSON.stringify(over));
          await picture(win, 'drag-fold-sidebar', ['light']);
          await win.mouse.up();
          await win.waitForTimeout(1600);
          // Someday does not take a task out of My Day, so the task is still here: the gap has opened again
          const rows = await rowInfo();
          const stay = rows.map((r) => r.title);
          const here = stay.indexOf(sideTask);
          const sub = [`${sideTask} one`, `${sideTask} two`];
          check('sidebar drop: the task is still in My Day with its two subtasks open under it, nothing folded', here !== -1 && sub.includes(stay[here + 1]) && sub.includes(stay[here + 2]) && rows[here + 1].left === '20px' && rows.every((r) => !r.folded && r.height > 20), JSON.stringify(rows.map((r) => [r.title, r.left, r.height])));
          check('sidebar drop: nothing is left behind', (await settled()).done, JSON.stringify(await looks()));
          await open('Someday');
          await win.waitForTimeout(500);
          const there = await rowInfo();
          const names = there.map((r) => r.title);
          // Someday lists a subtask as a row of its own, so the three rows only have to be there
          check('sidebar drop: in Someday the task and its two open subtasks are all there', [sideTask, `${sideTask} one`, `${sideTask} two`].every((t) => names.includes(t)), JSON.stringify(names));
        }

        // A drop on a project tile in an area: the subtasks go along
        const tileTask = 'Fold drop on tile';
        await fixture(tileTask, { myDay: false, area: 'Work' });
        await reload('light');
        await area('Work');
        await win.waitForTimeout(500);
        {
          const from = await grab(tileTask, { x: 300 });
          const tile = main().getByRole('button', { name: /^Privacy review,/ });
          const tileCentre = await centre(tile);
          const areaRows = await titlesOf();
          check('tile drop: the two subtasks have left the list during the drag', ![`${tileTask} one`, `${tileTask} two`].some((t) => areaRows.includes(t)) && areaRows.includes(tileTask), JSON.stringify(areaRows));
          await moveTo(tileCentre);
          const parts = await win.evaluate(() =>
            [...document.querySelectorAll('[data-drag-area]')].map((el) => ({
              name: el.getAttribute('aria-label') ?? el.className.replace(/_[a-z0-9]{6}/g, '').split(' ')[0],
              look: el.getAttribute('data-drag-area'),
            }))
          );
          const clear = parts.filter((p) => p.look === 'clear').map((p) => p.name);
          check('tile drop: over the tile, only that tile is clear', clear.length === 1 && /^Privacy review,/.test(clear[0]) && parts.filter((p) => p.look === 'dim').length === parts.length - 1, JSON.stringify(parts));
          await picture(win, 'drag-fold-tile', ['light']);
          await win.mouse.up();
          await win.waitForTimeout(1600);
          const left = await titlesOf();
          check('tile drop: the task and its subtasks have left the area list', ![tileTask, `${tileTask} one`, `${tileTask} two`].some((t) => left.includes(t)), JSON.stringify(left));
          await open('Privacy review');
          await win.waitForTimeout(600);
          const there = await rowInfo();
          const names = there.map((r) => r.title);
          const at = names.indexOf(tileTask);
          const mine = [`${tileTask} one`, `${tileTask} two`];
          check('tile drop: in the project the task has its two open subtasks under it, at level 1', at !== -1 && mine.includes(names[at + 1]) && mine.includes(names[at + 2]) && there[at + 1].left === '20px', JSON.stringify(there.map((r) => [r.title, r.left])));
          check('tile drop: nothing is left behind or folded', (await settled()).done && there.every((r) => !r.folded), JSON.stringify(await looks()));
        }

        // A project list with groups: its dim layers stop at the edge of the list's scroll box, so the list
        // does not get a sideways scroll while a task is carried
        {
          await project('OS11', 'List');
          await win.getByRole('button', { name: 'Project actions' }).click();
          await win.getByRole('menuitem', { name: 'Group by' }).click();
          await win.getByRole('menuitemradio', { name: /Priority/ }).click();
          await win.waitForTimeout(700);
          const scrollBox = () =>
            win.evaluate(() => {
              const root = document.querySelector('[data-drag-areas]');
              let box = root?.parentElement ?? null;
              while (box && !['auto', 'scroll'].includes(getComputedStyle(box).overflowY)) box = box.parentElement;
              const veils = [...document.querySelectorAll('[data-drag-area="dim"]')].map((el) => {
                const after = getComputedStyle(el, '::after');
                return { left: after.left, right: after.right };
              });
              return box
                ? { scrollWidth: box.scrollWidth, clientWidth: box.clientWidth, overflowX: getComputedStyle(box).overflowX, veils }
                : null;
            });
          const idle = await scrollBox();
          check('project groups: before the drag the list does not scroll sideways', idle && idle.scrollWidth === idle.clientWidth, JSON.stringify(idle));
          await grab(PARENT);
          const carried = await scrollBox();
          check('project groups: while a task is carried some part is dim', carried && carried.veils.length > 0, JSON.stringify(carried));
          check('project groups: a dim layer reaches 10 px past its part, as far as the scroll box', carried && carried.veils.length > 0 && carried.veils.every((v) => v.left === '-10px' && v.right === '-10px'), JSON.stringify(carried && carried.veils));
          check('project groups: the list still does not scroll sideways', carried && carried.scrollWidth === carried.clientWidth, JSON.stringify(carried));
          await picture(win, 'drag-fold-project-groups', ['light']);
          await win.keyboard.press('Escape');
          await win.mouse.up();
          await win.waitForTimeout(900);
          await win.getByRole('button', { name: 'Project actions' }).click();
          await win.getByRole('menuitem', { name: 'Group by' }).click();
          await win.getByRole('menuitemradio', { name: /None/ }).click();
          await win.waitForTimeout(500);
        }

        // A quick drop: the task is let go while the rows are still closing up (inside the first 0.3 s), over the
        // row that will sit where the pointer is once they have closed. It must land there, not a row too high.
        {
          const quick = 'Fold quick drop';
          const City = sample.projects['City planner'].id;
          await fixture(quick, { myDay: false, project_id: City });
          await call(win, 'tasks:create', { title: 'Quick after one', project_id: City, area_id: sample.areas.Personal.id });
          await call(win, 'tasks:create', { title: 'Quick after two', project_id: City, area_id: sample.areas.Personal.id });
          await reload('light');
          await project('City planner', 'List');
          await win.waitForTimeout(500);
          const target = 'Quick after two';
          const rowsBefore = await rowInfo();
          check('quick drop: the list is the parent, its two subtasks and the two rows after them', ['Fold quick drop', 'Fold quick drop one', 'Fold quick drop two', 'Quick after one', 'Quick after two'].every((t) => rowsBefore.some((r) => r.title === t)), JSON.stringify(rowsBefore.map((r) => r.title)));
          // First a slow run, only to learn where the target row is once the others have closed, and how the card hangs
          const slowFrom = await grab(quick, { x: 300 });
          const slowCard = (await looks()).card;
          const hang = slowFrom.y + 12 - (slowCard.top + slowCard.height / 2);
          const settledBox = await row(target).boundingBox();
          await win.keyboard.press('Escape');
          await win.mouse.up();
          await win.waitForTimeout(900);
          const homeBox = await row(quick).boundingBox();
          const targetPoint = { x: slowFrom.x + 12, y: settledBox.y + settledBox.height * 0.8 + hang };
          // Now the quick one
          await win.mouse.move(slowFrom.x, homeBox.y + homeBox.height / 2);
          const t0 = Date.now();
          await win.mouse.down();
          await win.mouse.move(slowFrom.x + 12, homeBox.y + homeBox.height / 2 + 12, { steps: 1 });
          await win.mouse.move(targetPoint.x, targetPoint.y, { steps: 1 });
          const heldFor = Date.now() - t0;
          await win.mouse.up();
          await win.waitForTimeout(1500);
          const quickRows = await rowInfo();
          const quickNames = quickRows.map((r) => r.title);
          console.log(`  (quick drop: pointer let go ${heldFor} ms after the grab)`);
          check('quick drop: it was let go well inside the first 0.3 s', heldFor < 220, `${heldFor} ms`);
          check('quick drop: the task landed right after "Quick after two", with its subtasks under it', quickNames.indexOf(quick) === quickNames.indexOf(target) + 1 && quickRows[quickNames.indexOf(quick) + 1].left === '20px' && quickRows[quickNames.indexOf(quick) + 2].left === '20px', JSON.stringify(quickRows.map((r) => [r.title, r.left])));
          check('quick drop: nothing is left folded', quickRows.every((r) => !r.folded && r.height > 20) && (await settled()).done, JSON.stringify(quickRows.map((r) => r.height)));
        }

        // Anytime and Someday: the card carries the label there too. A picture of each.
        for (const [bucket, name] of [['anytime', 'Anytime'], ['someday', 'Someday']]) {
          const title = `Fold in ${name}`;
          await fixture(title, { myDay: false, bucket });
          await reload('light');
          await open(name);
          await win.waitForTimeout(500);
          const before = await rowInfo();
          const from = await grab(title);
          const text = await cardText();
          check(`${name}: the card says "+2 subtasks"`, text && text.includes('+2 subtasks'), String(text));
          // These views list a subtask as a row of its own: the label only, and the rows stay as they are
          const during = await rowInfo();
          check(`${name}: the rows stay as they are during the drag (label only, nothing folded)`, JSON.stringify(during.map((r) => [r.title, r.left, r.height])) === JSON.stringify(before.map((r) => [r.title, r.left, r.height])) && during.every((r) => !r.folded), JSON.stringify(during.map((r) => [r.title, r.folded, r.height])));
          await picture(win, `drag-fold-${bucket}`, ['light']);
          await win.keyboard.press('Escape');
          await win.mouse.up();
          await win.waitForTimeout(900);
          const back = await rowInfo();
          check(`${name} Esc: the same rows come back`, JSON.stringify(back.map((r) => [r.title, r.left])) === JSON.stringify(before.map((r) => [r.title, r.left])), JSON.stringify(back.map((r) => [r.title, r.left])));
        }
      }
      // Plan 79: the Planned days, the My Day schedule and the board
      if (runDates || runSchedule || runBoard) {
        /** The marked parts of the open view: what each one holds, and whether it is dim or clear. */
        const marks = () =>
          win.evaluate(() =>
            [...document.querySelectorAll('main [data-drag-area]')].map((el) => {
              const veil = getComputedStyle(el, '::after');
              return {
                id: el.id || null,
                look: el.getAttribute('data-drag-area'),
                text: (el.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 70),
                veil: veil.content !== 'none' && veil.content !== 'normal',
                width: Math.round(el.getBoundingClientRect().width),
                height: Math.round(el.getBoundingClientRect().height),
              };
            })
          );
        /** How see-through a row or card really is: its own opacity times that of everything around it. */
        const seen = (selector, title, stop = null) =>
          win.evaluate(
            ([sel, text, last]) => {
              const el = [...document.querySelectorAll(sel)].find((e) => (e.textContent || '').includes(text));
              if (!el) return null;
              let opacity = 1;
              for (let node = el; node && node !== document.body; node = node.parentElement) {
                opacity *= Number(getComputedStyle(node).opacity);
                if (last && node.matches(last)) break;
              }
              return Math.round(opacity * 100) / 100;
            },
            [selector, title, stop]
          );
        let now;

        // Planned: the day under the card clears, the other days dim, and Overdue never clears
        if (runDates) {
          for (const theme of THEMES) {
            // A drop moves a task for good, so each theme carries its own tasks
            const [pick, target] = theme === 'light'
              ? ['Build the task row', 'Draw the empty states']
              : ['Test drag and drop', 'Agree the retention period'];
            const overdue = 'Send the monthly invoice';
            await reload(theme);
            await open('Planned');
            await row(pick).waitFor();
            await win.waitForTimeout(500);
            check(`${theme} Planned: nothing is marked before a grab`, (await marks()).length === 0, JSON.stringify(await marks()));
            // On Planned the day is the one on the pointer's line, so the pointer is what moves
            await grab(pick, { x: 480 });
            check(`${theme} Planned: the picked row stays at 35%`, Math.abs((await seen('main [role="row"]', pick)) - 0.35) <= 0.02, String(await seen('main [role="row"]', pick)));

            await moveTo(await centre(row(target)));
            let parts = await marks();
            const clearParts = parts.filter((m) => m.look === 'clear');
            now = await looks();
            check(`${theme} Planned: the day under the card is clear, the others are dim`, clearParts.length > 0 && clearParts.some((m) => m.text.includes(target)) && parts.some((m) => m.look === 'dim'), JSON.stringify(parts));
            check(`${theme} Planned: only the dim parts have a layer`, parts.every((m) => (m.look === 'dim') === m.veil), JSON.stringify(parts));
            check(`${theme} Planned: Overdue stays dim`, parts.filter((m) => m.text.includes(overdue)).every((m) => m.look === 'dim'), JSON.stringify(parts.filter((m) => m.text.includes(overdue))));
            check(`${theme} Planned: no whole-view layer on top of the parts`, now.main === 0, JSON.stringify(now));
            await picture(win, 'drag-planned', [theme]);

            await moveTo(await centre(row(overdue)));
            parts = await marks();
            now = await looks();
            check(`${theme} Planned, over Overdue: nothing is clear and the cursor says not allowed`, parts.length > 0 && parts.every((m) => m.look === 'dim') && now.notAllowed, JSON.stringify({ parts, notAllowed: now.notAllowed }));
            await picture(win, 'drag-planned-overdue', [theme]);

            // The drop: the task joins the day it was let go over
            const dayOf = (title) =>
              win.evaluate((wanted) => {
                const pieces = [...document.querySelectorAll('main [class*="virtualItem"]')].sort((a, b) => Number(a.dataset.index) - Number(b.dataset.index));
                const at = pieces.findIndex((p) => p.querySelector('[role="row"]') && (p.textContent || '').includes(wanted));
                for (let i = at; i >= 0; i--) if (!pieces[i].querySelector('[role="row"]')) return (pieces[i].textContent || '').trim().slice(0, 40);
                return null;
              }, title);
            const dayBefore = await dayOf(pick);
            const dayTarget = await dayOf(target);
            await moveTo(await centre(row(target)));
            await win.mouse.up();
            await win.waitForTimeout(1200);
            const dayAfter = await dayOf(pick);
            check(`${theme} Planned, drop: the task was in another day before, and now sits in the day of "${target}"`, !!dayBefore && !!dayTarget && dayBefore !== dayTarget && dayAfter === dayTarget, JSON.stringify({ dayBefore, dayTarget, dayAfter }));
            check(`${theme} Planned, drop: nothing is left marked or dimmed`, (await marks()).length === 0 && (await settled()).done, JSON.stringify(await marks()));

            // The calendar open: its layer reaches down the whole column, not only as far as the calendar
            await win.getByRole('button', { name: 'Calendar' }).click();
            await win.waitForTimeout(700);
            await grab(pick, { x: 480 });
            await moveTo(await centre(row(target)));
            const column = await win.evaluate(() => {
              const wrap = document.querySelector('main [class*="calendarDrag"]');
              const split = wrap && wrap.parentElement;
              if (!wrap || !split) return null;
              const bar = parseFloat(getComputedStyle(split).paddingBottom) || 0;
              return {
                look: wrap.getAttribute('data-drag-area'),
                height: Math.round(wrap.getBoundingClientRect().height),
                column: Math.round(split.getBoundingClientRect().height - bar),
                veil: getComputedStyle(wrap, '::after').content !== 'none',
              };
            });
            check(`${theme} Planned, calendar open: the layer over it is as tall as the column`, !!column && column.look === 'dim' && column.veil && column.height >= column.column - 2 && column.height > 400, JSON.stringify(column));
            await picture(win, 'drag-planned-calendar', [theme]);
            await win.keyboard.press('Escape');
            await win.mouse.up();
            await settled();
            await win.getByRole('button', { name: 'Calendar' }).click();
            await win.waitForTimeout(400);
          }
        }

        // The My Day schedule: the panel never dims; a block over the list clears the list
        if (runSchedule) {
          // The panel slides in inside a wrapper that this run leaves see-through, so the climb stops at the panel
          const PANEL = '[aria-label="Time blocking scheduler"]';
          for (const theme of THEMES) {
            await reload(theme);
            await myDay();
            if ((await win.locator('[aria-label="Time blocking scheduler"]').count()) === 0) {
              await win.getByRole('button', { name: 'Toggle scheduler panel' }).click();
            }
            const panel = win.locator('[aria-label="Time blocking scheduler"]');
            await panel.waitFor();
            const panelDim = () =>
              win.evaluate(() => {
                const el = document.querySelector('[aria-label="Time blocking scheduler"]');
                const veil = getComputedStyle(el, '::after');
                return { dimmed: el.closest('[data-drag-area]') !== null, own: veil.content !== 'none' && veil.content !== 'normal' };
              });

            // A "To place" item: the main view dims, the panel does not, the source row is at 35%
            await win.getByRole('button', { name: /^To place/ }).click();
            const item = win.locator('li > div[role="button"][title]').first();
            await item.waitFor();
            const itemTitle = await item.getAttribute('title');
            const itemAt = await centre(item);
            await win.mouse.move(itemAt.x, itemAt.y);
            await win.mouse.down();
            await win.mouse.move(itemAt.x - 60, itemAt.y - 40, { steps: 6 });
            const grid = win.locator('[data-testid="scheduler-scroll-container"]');
            await moveTo(await centre(grid));
            now = await looks();
            check(`${theme} To place over the grid: the main view is dim, the card has a shadow`, now.kind === 'to-place' && now.main === 1, JSON.stringify(now));
            check(`${theme} To place over the grid: the panel is not dimmed`, JSON.stringify(await panelDim()) === JSON.stringify({ dimmed: false, own: false }), JSON.stringify(await panelDim()));
            check(`${theme} To place over the grid: the row it came from is at 35%`, Math.abs((await seen('li > div[role="button"][title]', itemTitle, PANEL)) - 0.35) <= 0.02, String(await seen('li > div[role="button"][title]', itemTitle, PANEL)));
            check(`${theme} To place over the grid: the dashed outline shows`, (await win.locator('[class*="ghostBlock"]').count()) > 0, 'no outline');
            await picture(win, 'drag-schedule-to-place', [theme]);
            await win.mouse.up();
            await win.waitForTimeout(900);
            const block = win.locator('[data-dnd-kind="time-block"]').filter({ hasText: itemTitle }).first();
            check(`${theme} To place, drop: the block is on the grid`, (await block.count()) === 1, 'no block');

            // A block carried over the grid, then over the list
            await block.scrollIntoViewIfNeeded();
            const blockAt = await centre(block);
            await win.mouse.move(blockAt.x, blockAt.y);
            await win.mouse.down();
            await win.mouse.move(blockAt.x, blockAt.y + 30, { steps: 6 });
            await win.waitForTimeout(500);
            now = await looks();
            let parts = await marks();
            check(`${theme} block over the grid: it is a block drag with the list dim`, now.kind === 'block' && parts.length > 0 && parts.every((m) => m.look === 'dim'), JSON.stringify({ kind: now.kind, parts }));
            check(`${theme} block over the grid: the block you carry stays in place at 35%`, Math.abs((await seen('[data-dnd-kind="time-block"]', itemTitle, PANEL)) - 0.35) <= 0.02, String(await seen('[data-dnd-kind="time-block"]', itemTitle, PANEL)));
            const floating = await win.evaluate(() => {
              const el = document.querySelector('[class*="dragOverlayBlock"]');
              if (!el) return null;
              const style = getComputedStyle(el);
              return { background: style.backgroundImage, animation: style.animationName, shadow: style.boxShadow, transform: style.transform };
            });
            check(`${theme} block: the floating block has no gradient, no lift animation and keeps a soft shadow`, floating && floating.background === 'none' && floating.animation === 'none' && floating.shadow !== 'none', JSON.stringify(floating));
            await picture(win, 'drag-schedule-block-grid', [theme]);

            await moveTo(await centre(main().locator('[role="row"]').nth(3)));
            parts = await marks();
            check(`${theme} block over the list: the list is clear`, parts.some((m) => m.look === 'clear'), JSON.stringify(parts));
            check(`${theme} block over the list: the pill says "Drop to unschedule"`, (await win.getByText('Drop to unschedule').count()) > 0, 'no pill');
            await picture(win, 'drag-schedule-block-list', [theme]);

            // Esc: the block that was at 35% comes back up from there and never dips lower
            const rising = win.evaluate(
              ([title, stop, duration]) =>
                new Promise((resolve) => {
                  const frames = [];
                  const begin = performance.now();
                  const tick = () => {
                    const el = [...document.querySelectorAll('[data-dnd-kind="time-block"]')].find((b) => (b.textContent || '').includes(title));
                    let opacity = el ? 1 : null;
                    for (let node = el; node && opacity !== null; node = node.parentElement) {
                      opacity *= Number(getComputedStyle(node).opacity);
                      if (node.matches(stop)) break;
                    }
                    frames.push(opacity);
                    if (performance.now() - begin < duration) requestAnimationFrame(tick);
                    else resolve(frames);
                  };
                  requestAnimationFrame(tick);
                }),
              [itemTitle, PANEL, 700]
            );
            await win.keyboard.press('Escape');
            await win.mouse.up();
            const opacities = (await rising).filter((o) => o !== null);
            check(`${theme} block, Esc: it comes back up from 35% and never dips below it`, opacities.length > 5 && Math.min(...opacities) >= 0.33 && opacities[opacities.length - 1] >= 0.98, JSON.stringify({ lowest: Math.min(...opacities), last: opacities[opacities.length - 1], frames: opacities.length }));
            check(`${theme} block, Esc: nothing is left marked`, (await marks()).length === 0 && (await settled()).done && (await block.count()) === 1, JSON.stringify(await marks()));

            // Carried again, this time let go over the list
            await block.scrollIntoViewIfNeeded();
            const again = await centre(block);
            await win.mouse.move(again.x, again.y);
            await win.mouse.down();
            await win.mouse.move(again.x, again.y + 30, { steps: 6 });
            await win.waitForTimeout(400);
            await moveTo(await centre(main().locator('[role="row"]').nth(3)));
            await win.waitForTimeout(300);
            await win.mouse.up();
            await win.waitForTimeout(900);
            check(`${theme} block, drop on the list: the time is removed`, (await win.locator('[data-dnd-kind="time-block"]').filter({ hasText: itemTitle }).count()) === 0, 'the block is still there');
            check(`${theme} block, drop on the list: nothing is left marked`, (await marks()).length === 0 && (await settled()).done, JSON.stringify(await marks()));
          }
        }

        // The board: the column under the card clears, the others dim; a card's subtasks fold into it
        if (runBoard) {
          const proj = sample.projects.OS11;
          const columns = await call(win, 'sections:get-all', proj.id);
          const colId = (name) => `col_${columns.find((c) => c.name === name).id}`;
          const colNode = (name) => `main [id="${colId(name)}"]`;
          /** The cards of one column, top to bottom: their text and height. */
          const cardsIn = (name) =>
            win.evaluate(
              (selector) =>
                [...document.querySelectorAll(`${selector} [class*="boardCard"]`)].map((c) => ({
                  text: (c.textContent || '').replace(/\s+/g, ' ').trim(),
                  height: Math.round(c.getBoundingClientRect().height),
                  width: Math.round(c.getBoundingClientRect().width),
                })),
              colNode(name)
            );
          const cardNames = async (name, titles) => {
            const longest = [...titles].sort((a, b) => b.length - a.length);
            return (await cardsIn(name)).map((c) => longest.find((t) => c.text.includes(t)) ?? c.text.slice(0, 24));
          };
          /** Samples, every frame, which column each of these cards is in and how tall it is. */
          const watchColumns = (titles, ms) =>
            win.evaluate(
              ([names, duration]) =>
                new Promise((resolve) => {
                  const frames = [];
                  const begin = performance.now();
                  const tick = () => {
                    const now = performance.now() - begin;
                    frames.push({
                      t: Math.round(now),
                      at: names.map((title) => {
                        const el = [...document.querySelectorAll('main [class*="boardCard"]')].find((c) => (c.textContent || '').includes(title));
                        return el ? { column: el.closest('[id^="col_"]')?.id ?? null, height: Math.round(el.getBoundingClientRect().height) } : null;
                      }),
                    });
                    if (now < duration) requestAnimationFrame(tick);
                    else resolve(frames);
                  };
                  requestAnimationFrame(tick);
                }),
              [titles, ms]
            );
          /** A card with followers: two in its own column (one of them done) and one in another column. */
          async function boardFixture(title, column, elsewhere) {
            const make = (name, extra) =>
              call(win, 'tasks:create', { title: name, project_id: proj.id, area_id: proj.area_id, ...extra });
            const parent = await make(title, { section_id: columns.find((c) => c.name === column).id });
            const same = columns.find((c) => c.name === column).id;
            await make(`${title} one`, { parent_task_id: parent.id, section_id: same });
            const done = await make(`${title} two`, { parent_task_id: parent.id, section_id: same });
            await call(win, 'tasks:toggle-complete', { id: done.id });
            await make(`${title} apart`, { parent_task_id: parent.id, section_id: columns.find((c) => c.name === elsewhere).id });
            return { parent, followers: [`${title} one`, `${title} two`], apart: `${title} apart` };
          }
          /** Samples, every frame, the height of the cards with these titles (null: not in the board). */
          const watchCards = (titles, ms) =>
            win.evaluate(
              ([names, duration]) =>
                new Promise((resolve) => {
                  const frames = [];
                  const begin = performance.now();
                  const tick = () => {
                    const now = performance.now() - begin;
                    frames.push({
                      t: Math.round(now),
                      cards: names.map((title) => {
                        const el = [...document.querySelectorAll('main [class*="boardCard"]')].find((c) => (c.textContent || '').includes(title));
                        return el ? Math.round(el.getBoundingClientRect().height * 10) / 10 : null;
                      }),
                    });
                    if (now < duration) requestAnimationFrame(tick);
                    else resolve(frames);
                  };
                  requestAnimationFrame(tick);
                }),
              [titles, ms]
            );
          const boardCard = (title) => main().locator('[class*="boardCard"]').filter({ hasText: title }).first();
          async function grabCard(title) {
            const box = await boardCard(title).boundingBox();
            const from = { x: box.x + box.width * 0.6, y: box.y + box.height / 2 };
            await win.mouse.move(from.x, from.y);
            await win.mouse.down();
            await win.mouse.move(from.x + 12, from.y + 12, { steps: 3 });
            return { from, box };
          }

          for (const theme of THEMES) {
            const title = `Board card ${theme}`;
            const { followers, apart } = await boardFixture(title, 'Design', 'Release');
            await reload(theme);
            await project('OS11', 'Board');
            await boardCard(title).waitFor();
            await win.waitForTimeout(500);
            const beforeCards = await cardsIn('Design');
            const everyone = [title, ...followers];
            const orderBefore = (await cardNames('Design', everyone)).filter((n) => followers.includes(n));
            check(`${theme} board: nothing is marked before a grab`, (await marks()).length === 0, JSON.stringify(await marks()));

            // The grab: followers in the same column fold, the one in another column stays
            const watching = watchCards(followers, 1000);
            const { from, box } = await grabCard(title);
            const frames = await watching;
            for (const [index, name] of followers.entries()) {
              const heights = frames.map((f) => f.cards[index]);
              const start = heights[0];
              const shrinking = frames.filter((f) => f.cards[index] !== null && f.cards[index] < start - 0.5 && f.cards[index] > 0.5);
              const gone = frames.find((f) => f.cards[index] === null);
              const lastSeen = [...heights].reverse().find((h) => h !== null);
              check(`${theme} board fold: "${name}" closes up over several frames, never growing`, shrinking.length >= 3 && heights.filter((h) => h !== null).every((h, i, all) => i === 0 || h <= all[i - 1] + 0.5), `${shrinking.length} frames in between, heights ${JSON.stringify(heights.filter((h, i) => i % 4 === 0))}`);
              check(`${theme} board fold: "${name}" has closed up before it leaves the column`, gone && lastSeen <= 2, gone ? `gone at ${gone.t} ms, last height ${lastSeen}` : 'still in the column');
            }
            await win.waitForTimeout(500);
            now = await looks();
            const text = await cardText();
            check(`${theme} board fold: the floating card has the card's shape at column width`, now.card && Math.abs(now.card.width - box.width) <= 8 && now.card.height >= box.height - 8, JSON.stringify({ card: now.card, source: { width: box.width, height: box.height } }));
            check(`${theme} board fold: the card says "+N subtasks"`, text && /\+\d+ subtasks?/.test(text), String(text));
            check(`${theme} board fold: the subtask in another column stays`, (await cardsIn('Release')).some((c) => c.text.includes(apart)), JSON.stringify(await cardsIn('Release')));
            check(`${theme} board fold: the folded cards left the column`, (await cardsIn('Design')).every((c) => followers.every((f) => !c.text.includes(f))), JSON.stringify(await cardsIn('Design')));
            let parts = await marks();
            check(`${theme} board: the card's own column is clear, every other part dim`, parts.length >= 3 && parts.filter((m) => m.look === 'clear').length === 1 && parts.find((m) => m.look === 'clear').id === colId('Design') && parts.every((m) => (m.look === 'dim') === m.veil), JSON.stringify(parts));
            check(`${theme} board: the card you picked stays at 35%`, Math.abs((await seen('main [class*="boardCard"]', title, '[id^="col_"]')) - 0.35) <= 0.02, String(await seen('main [class*="boardCard"]', title, '[id^="col_"]')));
            await picture(win, 'drag-board-fold', [theme]);

            // Over another column: that one clears
            await carryCardTo(from, await centre(win.locator(colNode('Build'))));
            parts = await marks();
            check(`${theme} board: over "Build" that column is clear and "Design" is dim`, parts.filter((m) => m.look === 'clear').length === 1 && parts.find((m) => m.look === 'clear').id === colId('Build') && parts.find((m) => m.id === colId('Design')).look === 'dim', JSON.stringify(parts));
            await picture(win, 'drag-board', [theme]);

            // The drop: the card and its followers go to "Build", in their old order; the other one stays
            const settling = watchColumns(followers, 1100);
            await win.mouse.up();
            const dropFrames = await settling;
            await win.waitForTimeout(500);
            const build = await cardNames('Build', everyone);
            check(`${theme} board, drop: the card and its subtasks sit together in "Build", in their old order`, JSON.stringify(build.slice(build.indexOf(title), build.indexOf(title) + 3)) === JSON.stringify([title, ...orderBefore]), JSON.stringify({ build, orderBefore }));
            const strays = dropFrames.filter((f) => f.at.some((c) => c && c.column === colId('Design') && c.height > 2));
            check(`${theme} board, drop: the subtasks never show up in the old column again`, strays.length === 0, `${strays.length} frames, first at ${strays[0]?.t} ms: ${JSON.stringify(strays[0])}`);
            check(`${theme} board, drop: the subtask from another column did not move`, (await cardsIn('Release')).some((c) => c.text.includes(apart)), JSON.stringify(await cardsIn('Release')));
            check(`${theme} board, drop: nothing is left marked or folded`, (await marks()).length === 0 && (await cardsIn('Build')).every((c) => c.height > 20) && (await settled()).done, JSON.stringify(await marks()));
            console.log(`  (Design before: ${beforeCards.length} cards; after the drop: ${(await cardsIn('Design')).length})`);

            // Esc: the cards open again where they were
            await grabCard(title);
            await win.waitForTimeout(700);
            await win.keyboard.press('Escape');
            await win.mouse.up();
            await win.waitForTimeout(900);
            check(`${theme} board, Esc: the subtasks are back next to the card`, (await cardNames('Build', [title, ...followers])).filter((n) => n === title || followers.includes(n)).length === 3, JSON.stringify(await cardNames('Build', [title, ...followers])));

            // Over the sidebar the card is the small box again, as in every other list
            await grabCard(title);
            await win.waitForTimeout(700);
            await moveTo(await centre(sideRow('Anytime')));
            now = await looks();
            check(`${theme} board over the sidebar: the layer moved there and the card is the 25 x 15 box`, now.zone === 'sidebar' && now.sidebar === 1 && now.card && Math.abs(now.card.width - 25) < 1.5 && Math.abs(now.card.height - 15) < 1.5, JSON.stringify(now));
            await win.keyboard.press('Escape');
            await win.mouse.up();
            await settled();

            // A drop on a sidebar row: the cards open again and nothing stays folded or marked
            await grabCard(title);
            await win.waitForTimeout(700);
            await moveTo(await centre(sideRow('Someday')));
            await win.mouse.up();
            await win.waitForTimeout(1500);
            const folded = await win.evaluate(() => document.querySelectorAll('main [data-folded="true"]').length);
            const after = await cardNames('Build', everyone);
            check(`${theme} board, drop on a sidebar row: nothing is left folded or marked, the subtasks are back`, folded === 0 && (await marks()).length === 0 && (await settled()).done && followers.every((f) => after.includes(f)), JSON.stringify({ folded, after, marks: await marks() }));
          }
        }
      }
      // Plan 80: the calendar's chips, the timeline's bars and the sidebar's reordering.
      // Run on their own, as `drag-calendar`, `drag-timeline` and `drag-sidebar`, or all three as `drag-other`.
      const runOther = only.includes('drag-other');
      const runCalendar = runOther || only.includes('drag-calendar');
      const runTimeline = runOther || only.includes('drag-timeline');
      const runSidebar = runOther || only.includes('drag-sidebar');
      if (runCalendar || runTimeline || runSidebar) {
        /** A drag made with the mouse API reports the pointer one move late; a small extra move brings it up to date. */
        const nudge = async (point) => {
          await win.mouse.move(point.x + 1, point.y);
          await win.mouse.move(point.x, point.y);
        };
        /** The marked parts of the open view: what each holds, and whether it is dim or clear. */
        const marksOf = () =>
          win.evaluate(() =>
            [...document.querySelectorAll('main [data-drag-area]')].map((el) => {
              const veil = getComputedStyle(el, '::after').content;
              return {
                look: el.getAttribute('data-drag-area'),
                text: (el.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 40),
                veil: veil !== 'none' && veil !== 'normal',
              };
            })
          );
        const opacityOf = (locator) => locator.evaluate((el) => Number(getComputedStyle(el).opacity));
        const dueOf = async (title) => (await call(win, 'tasks:get-by-id', sample.tasks[title].id)).due_date;
        let now;

        // The project calendar: a chip is carried like a list task, and the day under it clears
        if (runCalendar) {
          for (const theme of THEMES) {
            // A drop moves a task for good, so each theme carries its own tasks
            const [pick, second] = theme === 'light'
              ? ['Add the colour tokens', 'Draw the empty states']
              : ['Test drag and drop', 'Build the task row'];
            // A day of this month that is far from the chips
            const number = today.getDate() > 15 ? today.getDate() - 10 : today.getDate() + 10;
            const targetDate = day(today, number - today.getDate());
            const chip = (title) => main().locator('[class*="taskPill"]').filter({ hasText: title }).first();
            const dayCell = (n) =>
              main()
                .locator('[class*="dayCell"]:not([class*="dayCellOtherMonth"])')
                .filter({ has: win.locator('[class*="dayNumber"]', { hasText: exactly(String(n)) }) })
                .first();
            const pickUp = async (title) => {
              const box = await chip(title).boundingBox();
              const start = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
              await win.mouse.move(start.x, start.y);
              await win.mouse.down();
              await win.mouse.move(start.x + 12, start.y + 12, { steps: 3 });
              await win.waitForTimeout(700);
              return box;
            };
            await reload(theme);
            await project('OS11', 'Calendar');
            await chip(pick).waitFor();
            await win.waitForTimeout(500);
            check(`${theme} calendar: nothing is marked before a grab`, (await marksOf()).length === 0, JSON.stringify(await marksOf()));

            const chipBox = await pickUp(pick);
            now = await looks();
            check(`${theme} calendar: the drag has started and the card is wider than the chip`, now.zone === 'main' && now.card !== null && now.card.width > chipBox.width + 4, JSON.stringify({ card: now.card, chipWidth: chipBox.width }));
            const chipOpacity = await opacityOf(chip(pick));
            check(`${theme} calendar: the picked chip stays on its day at 35%`, Math.abs(chipOpacity - 0.35) <= 0.02, String(chipOpacity));

            await moveTo(await centre(dayCell(number)));
            let parts = await marksOf();
            now = await looks();
            const clearParts = parts.filter((m) => m.look === 'clear');
            check(`${theme} calendar: only the day under the card is clear`, clearParts.length === 1 && clearParts[0].text.startsWith(String(number)) && parts.every((m) => m.look === 'clear' || m.look === 'dim'), JSON.stringify(parts));
            check(`${theme} calendar: the other days, the month header and the weekday row are dim`, parts.filter((m) => m.look === 'dim').length === parts.length - 1 && parts.filter((m) => m.look === 'dim' && !/^\d/.test(m.text)).length >= 2, JSON.stringify(parts.filter((m) => !/^\d/.test(m.text))));
            check(`${theme} calendar: only the dim parts have a layer, and there is no layer over the whole view`, parts.every((m) => (m.look === 'dim') === m.veil) && now.main === 0, JSON.stringify({ parts, main: now.main }));
            await picture(win, 'drag-calendar', [theme]);

            // Between the days there is no target: the month header clears nothing
            await moveTo(await centre(main().locator('[class*="calendarNav"]').first()));
            parts = await marksOf();
            check(`${theme} calendar, over the month header: no day is clear`, parts.length > 0 && parts.every((m) => m.look === 'dim'), JSON.stringify(parts));

            // Over the sidebar the layer moves there and the calendar is clear. Its own project refuses the chip.
            await moveTo(await centre(sideRow('OS11')));
            now = await looks();
            check(`${theme} calendar, over its own project in the sidebar: the cursor says not allowed and the calendar is clear`, now.zone === 'sidebar' && now.notAllowed && (await marksOf()).length === 0, JSON.stringify({ now, marks: await marksOf() }));
            await moveTo(await centre(sideRow('Anytime')));
            now = await looks();
            check(`${theme} calendar, over a sidebar list: the layer is on the sidebar and the card is the 25 x 15 box`, now.zone === 'sidebar' && now.sidebar === 1 && now.main === 0 && now.card && Math.abs(now.card.width - 25) <= 3 && Math.abs(now.card.height - 15) <= 3, JSON.stringify(now));
            await picture(win, 'drag-calendar-sidebar', [theme]);

            // Esc: the chip is back at full strength and nothing is left marked
            await win.keyboard.press('Escape');
            await win.mouse.up();
            const cancelled = await settled();
            check(`${theme} calendar, Esc: nothing is left behind`, cancelled.done && (await marksOf()).length === 0 && Math.abs((await opacityOf(chip(pick))) - 1) <= 0.02, JSON.stringify(cancelled.state));

            // A drop on a day sets the due date
            const dateBefore = await dueOf(pick);
            await pickUp(pick);
            await moveTo(await centre(dayCell(number)));
            await win.mouse.up();
            await win.waitForTimeout(1200);
            const dateAfter = await dueOf(pick);
            check(`${theme} calendar, drop on day ${number}: the due date is ${targetDate} (it was ${dateBefore})`, dateAfter === targetDate && dateBefore !== targetDate, `${dateBefore} -> ${dateAfter}`);
            check(`${theme} calendar, drop: the chip sits on that day and nothing is left marked`, (await dayCell(number).locator('[class*="taskPill"]').filter({ hasText: pick }).first().count()) === 1 && (await marksOf()).length === 0 && (await settled()).done, JSON.stringify(await marksOf()));

            // A drop on a sidebar list: the box slides in and the number pops
            await pickUp(second);
            const anytimeBox = await sideRow('Anytime').boundingBox();
            await moveTo({ x: anytimeBox.x + anytimeBox.width - 60, y: anytimeBox.y + anytimeBox.height / 2 });
            const countBefore = Number(await sideRow('Anytime').locator('[class*="rowCount"]').textContent().catch(() => '0'));
            const landing = watchFrames('list:smart_anytime', 1400);
            await win.mouse.up();
            const played = await landing;
            const slid = played.filter((f) => f.landing && f.distance !== null);
            check(`${theme} calendar, drop on a sidebar list: a box slides toward the row`, slid.length > 2 && slid[slid.length - 1].distance < slid[0].distance - 5, JSON.stringify(slid.slice(0, 3)));
            await win.waitForTimeout(700);
            const countAfter = Number(await sideRow('Anytime').locator('[class*="rowCount"]').textContent().catch(() => '0'));
            check(`${theme} calendar, drop on a sidebar list: the number rose by one`, countAfter === countBefore + 1, `${countBefore} -> ${countAfter}`);
            check(`${theme} calendar, drop on a sidebar list: nothing is left behind`, (await settled()).done && (await marksOf()).length === 0, JSON.stringify(await marksOf()));
          }
        }

        // The timeline: a bar follows the pointer, the original stays at 35%, a click does not dim it
        if (runTimeline) {
          for (const theme of THEMES) {
            const pick = theme === 'light' ? 'Add the colour tokens' : 'Test drag and drop';
            const bar = main().locator(`[title^="${pick} (Due:"]`).first();
            const copies = () => main().locator('[class*="taskBarPreview"]');
            await reload(theme);
            await project('OS11', 'Timeline');
            await bar.waitFor();
            await bar.scrollIntoViewIfNeeded();
            await win.waitForTimeout(500);
            const restOpacity = await opacityOf(bar);
            const done = main().locator('[title^="Choose the app icon ("]').first();
            if ((await done.count()) > 0) {
              const doneOpacity = await opacityOf(done);
              console.log(`  (a done bar rests at ${doneOpacity}; before plan 80 it was drawn at 1)`);
            }
            const dateBefore = await dueOf(pick);

            // A plain click: no copy and no dimming, pressed or let go
            let box = await bar.boundingBox();
            let at = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
            await win.mouse.move(at.x, at.y);
            await win.mouse.down();
            await win.waitForTimeout(250);
            check(`${theme} timeline, plain press: no copy and the bar is not dimmed`, (await copies().count()) === 0 && Math.abs((await opacityOf(bar)) - restOpacity) <= 0.01, `copies ${await copies().count()}, opacity ${await opacityOf(bar)}`);
            await win.mouse.move(at.x + 2, at.y);
            await win.waitForTimeout(200);
            check(`${theme} timeline, a 2 px nudge is still a click: no copy and no dimming`, (await copies().count()) === 0 && Math.abs((await opacityOf(bar)) - restOpacity) <= 0.01, `copies ${await copies().count()}, opacity ${await opacityOf(bar)}`);
            await win.mouse.up();
            await win.waitForTimeout(700);
            check(`${theme} timeline, after a click: the date is the same`, (await dueOf(pick)) === dateBefore, `${dateBefore} -> ${await dueOf(pick)}`);

            // A drag: the copy follows the pointer sideways, the original stays at 35%
            await bar.scrollIntoViewIfNeeded();
            box = await bar.boundingBox();
            at = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
            await win.mouse.move(at.x, at.y);
            await win.mouse.down();
            await win.mouse.move(at.x + 60, at.y, { steps: 6 });
            await win.waitForTimeout(300);
            const copy = copies().first();
            await copy.waitFor({ timeout: 2000 }).catch(() => undefined);
            check(`${theme} timeline, carried: one copy shows and the original stays at 35%`, (await copies().count()) === 1 && Math.abs((await opacityOf(bar)) - 0.35) <= 0.02, `copies ${await copies().count()}, opacity ${await opacityOf(bar)}`);
            if ((await copies().count()) === 1) {
              const first = await copy.boundingBox();
              check(`${theme} timeline, carried: the copy is 60 px to the right of the original`, Math.abs(first.x - box.x - 60) <= 2, `${first.x - box.x}`);
              const style = await copy.evaluate((el) => ({
                events: getComputedStyle(el).pointerEvents,
                shift: el.style.getPropertyValue('--bar-shift'),
                shadow: getComputedStyle(el).boxShadow,
                hidden: el.getAttribute('aria-hidden'),
                title: el.getAttribute('title'),
              }));
              check(`${theme} timeline, carried: the copy ignores the pointer, has a shadow and is hidden from readers`, style.events === 'none' && style.shadow !== 'none' && style.hidden === 'true' && style.title === null, JSON.stringify(style));
              await win.mouse.move(at.x + 120, at.y, { steps: 5 });
              await win.waitForTimeout(150);
              const second = await copy.boundingBox();
              check(`${theme} timeline, carried further: the copy is 120 px to the right`, Math.abs(second.x - box.x - 120) <= 2, `${second.x - box.x}`);
              await picture(win, 'drag-timeline', [theme]);
            }
            await win.mouse.up();
            await win.waitForTimeout(1200);
            const dateAfter = await dueOf(pick);
            check(`${theme} timeline, drop: the date moved later (${dateBefore} -> ${dateAfter})`, dateAfter > dateBefore, `${dateBefore} -> ${dateAfter}`);
            check(`${theme} timeline, drop: the copy is gone and the bar is at full strength`, (await copies().count()) === 0 && Math.abs((await opacityOf(bar)) - restOpacity) <= 0.01, `copies ${await copies().count()}, opacity ${await opacityOf(bar)}`);
          }
        }

        // The sidebar: the row carried at 35%, a thin line where it will land, the main view clear
        if (runSidebar) {
          for (const theme of THEMES) {
            // Moving a project changes the order for good, so each theme carries its own two
            const [moved, target, targetArea] = theme === 'light'
              ? ['City planner', 'Privacy review', 'Work']
              : ['Thesis reading list', 'Writing desk', 'Personal'];
            const movedId = `project:${sample.projects[moved].id}`;
            const targetId = `project:${sample.projects[target].id}`;
            const dragged = () =>
              win.evaluate(() => ({
                held: [...document.querySelectorAll('aside [class*="rowHeld"]')].map((el) => el.getAttribute('data-drop-id')),
                lines: [...document.querySelectorAll('aside [data-landing]')].map((el) => {
                  const line = getComputedStyle(el, '::after');
                  return { id: el.getAttribute('data-drop-id'), side: el.getAttribute('data-landing'), content: line.content, height: parseFloat(line.height), position: line.position };
                }),
                outlines: [...document.querySelectorAll('aside [class*="groupDragOver"]')].map((el) => getComputedStyle(el).outlineStyle),
              }));
            await reload(theme);
            await sideRow(moved).waitFor();
            await sideRow(target).waitFor();
            const order = await win.evaluate(() => [...document.querySelectorAll('aside [data-drop-id^="project:"]')].map((el) => el.getAttribute('data-drop-id')));
            const expected = order.indexOf(movedId) < order.indexOf(targetId) ? 'below' : 'above';
            check(`${theme} sidebar: nothing is held or lined before a grab`, JSON.stringify(await dragged()) === JSON.stringify({ held: [], lines: [], outlines: [] }), JSON.stringify(await dragged()));

            const a = await centre(sideRow(moved));
            const b = await centre(sideRow(target));
            await win.mouse.move(a.x, a.y);
            await win.mouse.down();
            await win.mouse.move(a.x + 6, a.y + 6, { steps: 3 });
            await win.mouse.move(b.x, b.y, { steps: 16 });
            await nudge(b);
            await win.waitForTimeout(500);
            let during = await dragged();
            check(`${theme} sidebar: the carried row is held at 35%`, during.held.length === 1 && during.held[0] === movedId && Math.abs((await opacityOf(sideRow(moved))) - 0.35) <= 0.02, JSON.stringify(during));
            check(`${theme} sidebar: one line shows on ${target}, on its ${expected === 'below' ? 'lower' : 'upper'} edge, thin and inside the row`, during.lines.length === 1 && during.lines[0].id === targetId && during.lines[0].side === expected && during.lines[0].content !== 'none' && during.lines[0].height > 0 && during.lines[0].height <= 3 && during.lines[0].position === 'absolute', JSON.stringify(during.lines));
            now = await looks();
            check(`${theme} sidebar: the main view stays clear`, now.main === 0 && now.sidebar === 0 && now.card === null, JSON.stringify(now));
            await picture(win, 'drag-sidebar-reorder', [theme]);

            // Over the area's own header: its outline is plain, and no line shows
            const header = await centre(sidebar().getByTitle(`Open ${targetArea} Overview`));
            await win.mouse.move(header.x, header.y, { steps: 8 });
            await nudge(header);
            await win.waitForTimeout(400);
            during = await dragged();
            check(`${theme} sidebar, over the area ${targetArea}: the outline is solid, not dashed, and no line shows`, during.outlines.length >= 1 && during.outlines.every((style) => style === 'solid') && during.lines.length === 0, JSON.stringify(during));
            await picture(win, 'drag-sidebar-area', [theme]);

            // The drop: the project joins the other one's area, and the marks are gone
            await win.mouse.move(b.x, b.y, { steps: 8 });
            await nudge(b);
            await win.waitForTimeout(300);
            await win.mouse.up();
            await win.waitForTimeout(1000);
            during = await dragged();
            check(`${theme} sidebar, drop: nothing is held or lined`, JSON.stringify(during) === JSON.stringify({ held: [], lines: [], outlines: [] }), JSON.stringify(during));
            const moved1 = await call(win, 'projects:get-by-id', sample.projects[moved].id);
            check(`${theme} sidebar, drop: ${moved} now belongs to ${targetArea}`, moved1.area_id === sample.areas[targetArea].id, JSON.stringify({ area: moved1.area_id, wanted: sample.areas[targetArea].id }));

            // Let go over the main view: nothing is dropped, and nothing stays held or lined
            const c = await centre(sideRow(target));
            await win.mouse.move(c.x, c.y);
            await win.mouse.down();
            await win.mouse.move(c.x + 6, c.y + 6, { steps: 3 });
            await win.mouse.move(700, 450, { steps: 16 });
            await nudge({ x: 700, y: 450 });
            await win.waitForTimeout(500);
            console.log(`  (over the main view: ${JSON.stringify(await dragged())})`);
            await win.mouse.up();
            await win.waitForTimeout(800);
            during = await dragged();
            check(`${theme} sidebar, let go over the main view: nothing is held or lined`, JSON.stringify(during) === JSON.stringify({ held: [], lines: [], outlines: [] }), JSON.stringify(during));
          }
        }
      }
      await win.emulateMedia({ reducedMotion: 'reduce' });
    }

    // 8. A task left in yesterday's My Day brings up the rollover prompt on every screen, so it comes last.
    if (wanted('rollover')) {
      await call(win, 'tasks:create', {
        title: 'Finish yesterday’s notes',
        area_id: sample.areas.Work.id,
        my_day_date: day(today, -1),
      });
      await screen('rollover', async () => {
        await win.getByText('Finish yesterday’s notes').first().waitFor();
      });
    }

    // 9. The small windows, which are hidden until asked for.
    for (const [name, hash] of [
      ['omnibar', 'omnibar'],
      ['quick-add', 'quickadd-modal'],
      ['mini-timer', 'mini-timer'],
    ]) {
      if (!wanted(name)) continue;
      try {
        // The mini timer grows when the pointer is over it: give it a pointer of its own
        const point = (at) =>
          app.evaluate(({ screen }, p) => {
            screen.getCursorScreenPoint = () => p;
          }, at);
        if (hash === 'mini-timer') {
          await point({ x: -9999, y: -9999 });
          await call(win, 'pomodoro:action', { action: 'start', minutes: 25 });
          await call(win, 'pomodoro:show-mini-window');
        }
        let page;
        for (let i = 0; i < 20 && !page; i++) {
          page = app.windows().find((w) => w.url().endsWith(`#${hash}`));
          if (!page) await win.waitForTimeout(500);
        }
        if (!page) throw new Error('The window was not created.');
        const show = (visible) =>
          app.evaluate(
            ({ BrowserWindow }, [h, v]) => {
              const found = BrowserWindow.getAllWindows().find((w) =>
                w.webContents.getURL().endsWith(`#${h}`)
              );
              if (v) found?.showInactive();
              else found?.hide();
            },
            [hash, visible]
          );
        await show(true);
        // These windows read the tasks when they get focus, which a quiet show does not give
        await page.evaluate(() => window.dispatchEvent(new Event('focus')));
        await page.waitForTimeout(800);
        await picture(page, `window-${name}`);
        if (name === 'omnibar') {
          for (const [state, words] of [
            ['search', 'grocer'],
            ['add', 'Call the dentist tomorrow 4pm #health !high'],
            ['focus', 'focus'],
          ]) {
            await page.getByRole('combobox').fill(words);
            await page.waitForTimeout(800);
            await picture(page, `window-omnibar-${state}`);
          }
          await page.getByRole('combobox').fill('');
        }
        if (name === 'quick-add') {
          const title = page.getByRole('textbox', { name: 'Task title' });
          await title.fill('Book the dentist');
          for (const [state, button] of [
            ['date', /^Due date/],
            ['tags', /^Tags/],
            ['priority', /^Priority/],
          ]) {
            await page.getByRole('button', { name: button }).click();
            await page.waitForTimeout(400);
            await picture(page, `window-quick-add-${state}`);
            await page.keyboard.press('Escape');
          }
          await title.fill('');
        }
        if (name === 'mini-timer') {
          const middle = await app.evaluate(({ BrowserWindow }) => {
            const box = BrowserWindow.getAllWindows()
              .find((w) => w.webContents.getURL().endsWith('#mini-timer'))
              .getBounds();
            return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
          });
          await point(middle);
          await page.waitForTimeout(800);
          await picture(page, 'window-mini-timer-pointer');
          await call(win, 'pomodoro:action', 'reset');
          await page.waitForTimeout(500);
          await call(win, 'pomodoro:show-mini-window');
          await page.waitForTimeout(800);
          await picture(page, 'window-mini-timer-idle');
          await point({ x: -9999, y: -9999 });
        }
        await show(false);
        console.log(`saved window-${name}`);
      } catch (error) {
        failed.push(`window-${name}: ${error.message.split('\n')[0]}`);
        console.error(`FAILED window-${name}: ${error.message.split('\n')[0]}`);
      }
    }
  } finally {
    await stop(app, data);
  }

  console.log(`\n${saved.length} pictures in ${path.relative(root, out)}`);
  if (failed.length > 0) {
    throw new Error(`${failed.length} screens failed:\n  ${failed.join('\n  ')}`);
  }
}

run().then(
  () => process.exit(0),
  (error) => {
    console.error(error.message);
    process.exit(1);
  }
);
