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
