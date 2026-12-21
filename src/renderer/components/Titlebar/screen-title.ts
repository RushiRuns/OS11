import { useListStore } from '../../stores/listStore.js';
import { useProjectStore } from '../../stores/projectStore.js';
import { useAreaStore } from '../../stores/areaStore.js';
import { useTagStore } from '../../stores/tagStore.js';

const SCREEN_NAMES: Record<string, string> = {
  list_inbox: 'Inbox',
  smart_inbox: 'Inbox',
  smart_my_day: 'My Day',
  smart_important: 'Important',
  smart_planned: 'Planned',
  smart_all: 'All Tasks',
  smart_all_tasks: 'All Tasks',
  smart_completed: 'Completed',
  smart_anytime: 'Anytime',
  smart_someday: 'Someday',
  smart_waiting_for: 'Waiting For',
  view_weekly_review: 'Weekly Review',
  view_dashboard: 'Dashboard',
  view_agenda: 'Goals',
  view_goals: 'Goals',
  view_projects: 'Projects',
  view_pomodoro: 'Pomodoro',
};

export interface ScreenNameSources {
  lists: Record<string, { name: string }>;
  projects: Record<string, { name: string }>;
  areas: Record<string, { name: string }>;
  tags: Record<string, { name: string }>;
}

/** The name of the screen that is open, as the titlebar shows it. */
export function screenTitle(id: string, sources: ScreenNameSources): string {
  if (SCREEN_NAMES[id]) return SCREEN_NAMES[id];
  if (id.startsWith('project:')) return sources.projects[id.slice(8)]?.name ?? 'Project';
  if (id.startsWith('area:')) return sources.areas[id.slice(5)]?.name ?? 'Area';
  if (id.startsWith('tag:')) {
    const name = sources.tags[id.slice(4)]?.name;
    return name ? `# ${name}` : 'Tag';
  }
  return sources.lists[id]?.name ?? 'Tasks';
}

export function useScreenTitle(id: string): string {
  const lists = useListStore((s) => s.listsById);
  const projects = useProjectStore((s) => s.projectsById);
  const areas = useAreaStore((s) => s.areasById);
  const tags = useTagStore((s) => s.tagsById);
  return screenTitle(id, { lists, projects, areas, tags });
}
