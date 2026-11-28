// Made-up tasks, projects and goals for the rebuild screenshots. Written through the app's own messages,
// into the throwaway data folder only. The timer sessions make the app send notifications, which
// app.cjs turns off. No reminders, and follow-up dates are in the future.
const { call } = require('./app.cjs');

/** A local calendar day, `YYYY-MM-DD`, counted from `today`. */
function day(today, offset) {
  const d = new Date(today.getFullYear(), today.getMonth(), today.getDate() + offset);
  const two = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;
}

async function seed(win, today) {
  const on = (offset) => day(today, offset);
  const send = (channel, payload) => call(win, channel, payload);

  await send('identity:update', { displayName: 'Sample User', avatarEmoji: '⚡' });
  for (const moduleName of [
    'my_day',
    'project_management',
    'pomodoro',
    'agenda',
    'goals_habits',
    'dashboard',
    'file_attachments',
    'anytime',
    'someday',
    'waiting_for',
    'habit_tracker',
  ]) {
    await send('modules:toggle', { moduleName, enabled: true });
  }
  await send('settings:set', { key: 'sidebar_show_all_tasks', value: true });
  await send('settings:set', { key: 'sidebar_show_completed', value: true });

  // A new database already has the "Personal" area.
  const existing = await send('areas:get-all');
  const areas = { Personal: existing.find((a) => a.name === 'Personal') ?? existing[0] };
  for (const [index, name] of ['Work', 'Learning'].entries()) {
    areas[name] = await send('areas:create', { name, sort_order: index + 1 });
  }

  const projects = {};
  const projectList = [
    ['OS11', 'Personal', 'A calm desktop task app.', 24],
    ['City planner', 'Personal', 'Walking routes and places to visit.', null],
    ['Writing desk', 'Personal', 'Drafts and published pieces.', null],
    ['Privacy review', 'Work', 'Check what each tool stores.', 12],
    ['Disaster damage map', 'Work', 'Estimate damage from satellite pictures.', 40],
    ['Thesis reading list', 'Learning', 'Papers to read before the first draft.', null],
  ];
  for (const [index, [name, area, description, due]] of projectList.entries()) {
    projects[name] = await send('projects:create', {
      name,
      description,
      area_id: areas[area].id,
      due_date: due === null ? null : on(due),
      sort_order: index,
    });
  }

  const sections = {};
  for (const [index, name] of ['Design', 'Build', 'Release'].entries()) {
    sections[name] = await send('sections:create', {
      project_id: projects.OS11.id,
      name,
      sort_order: index,
    });
  }
  for (const [title, offset] of [
    ['Screens agreed', -3],
    ['First build', 9],
    ['Release', 22],
  ]) {
    await send('milestones:create', {
      project_id: projects.OS11.id,
      title,
      due_date: on(offset),
      is_completed: offset < 0 ? 1 : 0,
    });
  }

  const tags = {};
  const tagList = [
    ['health', '#27AE60'],
    ['work', '#1B88FF'],
    ['errands', '#F39C12'],
    ['reading', '#8E44AD'],
    ['deep-work', '#E74C3C'],
  ];
  for (const [index, [name, color]] of tagList.entries()) {
    tags[name] = await send('tags:create', { name, color, sort_order: index });
  }

  let order = 0;
  const made = {};
  async function task(title, fields = {}, tagNames = []) {
    const { project, area, section, done, parent, ...rest } = fields;
    const created = await send('tasks:create', {
      title,
      sort_order: ++order,
      ...(project ? { project_id: projects[project].id } : {}),
      ...(project || area
        ? { area_id: area ? areas[area].id : projects[project].area_id }
        : {}),
      ...(section ? { section_id: sections[section].id } : {}),
      ...(parent ? { parent_task_id: made[parent].id } : {}),
      ...rest,
    });
    for (const name of tagNames) {
      await send('tags:add-to-task', { taskId: created.id, tagId: tags[name].id });
    }
    if (done) await send('tasks:toggle-complete', { id: created.id });
    made[title] = created;
    return created;
  }

  const inbox = { list_id: 'list_inbox' };
  await task('Call the dentist', inbox, ['health']);
  await task('Idea: weekly summary by email', inbox);
  await task('Renew the domain name', { ...inbox, priority: 3 });
  await task('Look at the new keyboard', inbox);
  await task('Reply to the landlord', { ...inbox, notes: 'About the repair visit.' });
  await task('Sort the downloads folder', inbox);
  await task('Book train tickets', inbox, ['errands']);

  await task(
    'Review the sidebar design',
    {
      project: 'OS11',
      section: 'Design',
      my_day_date: on(0),
      due_date: on(0),
      priority: 4,
      is_starred: true,
      estimated_minutes: 45,
      notes: 'Compare light and dark. Check the narrow width.',
    },
    ['deep-work', 'work']
  );
  await task('Compare the spacing of task rows', {
    parent: 'Review the sidebar design',
    project: 'OS11',
    done: true,
  });
  await task('Check hover and focus states', {
    parent: 'Review the sidebar design',
    project: 'OS11',
  });
  await task('Write down open questions', {
    parent: 'Review the sidebar design',
    project: 'OS11',
  });
  await task(
    'Morning walk',
    { area: 'Personal', my_day_date: on(0), recurrence_rule: 'FREQ=DAILY', due_date: on(0) },
    ['health']
  );
  await task('Send the monthly invoice', {
    area: 'Work',
    my_day_date: on(0),
    due_date: on(-1),
    due_time: '17:00',
    all_day: false,
    priority: 3,
  });
  await task(
    'Read two papers on change detection',
    { project: 'Thesis reading list', my_day_date: on(0), estimated_minutes: 60 },
    ['reading']
  );
  await task('Buy groceries', { area: 'Personal', my_day_date: on(0), priority: 1 }, ['errands']);
  await task('Plan the week', { area: 'Work', my_day_date: on(0), priority: 2, done: true });

  await task('Choose the app icon', { project: 'OS11', section: 'Design', done: true });
  await task('Draw the empty states', { project: 'OS11', section: 'Design', due_date: on(2) });
  await task(
    'Build the task row',
    { project: 'OS11', section: 'Build', due_date: on(3), priority: 3, estimated_minutes: 120 },
    ['deep-work']
  );
  await task('Add the colour tokens', { project: 'OS11', section: 'Build', due_date: on(1), priority: 2 });
  await task('Test drag and drop', { project: 'OS11', section: 'Build', due_date: on(6) });
  await task('Write the release notes', { project: 'OS11', section: 'Release', due_date: on(20) });
  await task('Package the installer', { project: 'OS11', section: 'Release', due_date: on(22), priority: 1 });

  await task('Map three walking routes', { project: 'City planner', due_date: on(5) });
  await task('Photograph the old market', { project: 'City planner' });
  await task('Draft the opening piece', { project: 'Writing desk', due_date: on(10), priority: 2 });
  await task('Edit last month’s draft', { project: 'Writing desk', done: true });
  await task(
    'List the tools that store personal data',
    { project: 'Privacy review', due_date: on(-2), priority: 4 },
    ['work']
  );
  await task('Agree the retention period', { project: 'Privacy review', due_date: on(4) });
  await task('Download the sample imagery', { project: 'Disaster damage map', due_date: on(8) });
  await task('Label one hundred tiles', { project: 'Disaster damage map', due_date: on(15) });
  await task('Summarise the survey paper', { project: 'Thesis reading list', due_date: on(25) }, [
    'reading',
  ]);

  await task('Replace the desk lamp', { area: 'Personal', bucket: 'anytime' }, ['errands']);
  await task('Clean up old photos', { area: 'Personal', bucket: 'anytime' });
  await task('Update the portfolio page', { area: 'Work', bucket: 'anytime', priority: 1 });
  await task('Practise touch typing', { area: 'Learning', bucket: 'anytime' });
  await task('Back up the laptop', { area: 'Personal', bucket: 'anytime' });
  await task('Learn to bake sourdough', { area: 'Personal', bucket: 'someday' });
  await task('Visit the mountains', { area: 'Personal', bucket: 'someday' });
  await task('Try a drawing course', { area: 'Learning', bucket: 'someday' });

  for (const [title, area, who, since, followUp] of [
    ['Contract signature', 'Work', 'Alex', -6, 2],
    ['Quote for the repair', 'Personal', 'Repair shop', -3, 4],
    ['Feedback on the draft', 'Learning', 'Supervisor', -1, 7],
  ]) {
    const created = await task(title, { area });
    await send('tasks:set-waiting', { taskId: created.id, waitingOn: who, followUpDate: on(followUp) });
    await send('tasks:update', { id: created.id, waiting_since: on(since) });
  }

  // Time blocks for the My Day scheduler.
  for (const [title, startMin, durationMin] of [
    ['Morning walk', 8 * 60, 30],
    ['Review the sidebar design', 9 * 60, 60],
    ['Read two papers on change detection', 11 * 60, 60],
  ]) {
    await send('tasks:set-time-block', { id: made[title].id, startMin, durationMin });
  }

  // Goals for the quarter that holds today.
  const first = Math.floor(today.getMonth() / 3) * 3;
  const quarterStart = day(new Date(today.getFullYear(), first, 1), 0);
  const quarterEnd = day(new Date(today.getFullYear(), first + 3, 0), 0);
  const period = { period_kind: 'quarter', period_start: quarterStart, period_end: quarterEnd };
  const release = await send('okr:objective-create', {
    ...period,
    title: 'Ship a calmer OS11',
    notes: 'Fewer borders, clearer lists.',
    cadence: 'weekly',
  });
  const health = await send('okr:objective-create', {
    ...period,
    title: 'Look after my health',
    cadence: 'weekly',
  });
  const screens = await send('okr:key-result-create', {
    objective_id: release.id,
    title: 'Restyle twelve screens',
    kind: 'metric',
    unit: 'screens',
    start_value: 0,
    target_value: 12,
    sort_order: 0,
  });
  await send('okr:key-result-create', {
    objective_id: release.id,
    title: 'Finish the release tasks',
    kind: 'work',
    sort_order: 1,
  });
  const walk = await send('okr:key-result-create', {
    objective_id: health.id,
    title: 'Walk five days a week',
    kind: 'habit',
    target_value: 5,
    sort_order: 0,
  });
  await send('okr:check-in-record', {
    entries: [{ keyResultId: screens.id, value: 5, status: 'on_track', note: 'Five screens agreed.' }],
    effectiveToday: on(0),
  });
  for (const offset of [-6, -5, -3, -2, -1]) {
    await send('okr:habit-toggle', { keyResultId: walk.id, logDate: on(offset) });
  }

  // Finished focus sessions, so that the dashboard and timer have something to show.
  for (const title of ['Review the sidebar design', 'Build the task row']) {
    const session = await send('pomodoro:start', {
      task_id: made[title].id,
      type: 'work',
      duration_seconds: 25 * 60,
    });
    await send('pomodoro:stop', { id: session.id });
  }

  return { areas, projects, tags, tasks: made };
}

module.exports = { seed, day };
