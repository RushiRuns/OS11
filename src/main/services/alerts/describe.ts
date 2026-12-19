import { ListRepository } from '../../repositories/ListRepository.js';
import { AreaRepository } from '../../repositories/AreaRepository.js';
import { ProjectRepository } from '../../repositories/ProjectRepository.js';
import { TagRepository } from '../../repositories/TagRepository.js';
import { humanReadableRRule } from '../../../shared/utils/recurrence.js';
import type { OutsideAlert } from '../../../shared/types/OutsideAlert.js';
import type { Task } from '../../../shared/types/index.js';

export function repeatsText(rule: string): string {
  const words = humanReadableRRule(rule);
  return words === rule ? 'Repeats' : `Repeats ${words}`;
}

/** Where a task is, its tags and how it repeats, for its card. A part that cannot be read is left out. */
export function describeTask(task: Task): Pick<OutsideAlert, 'place' | 'tags' | 'repeats'> {
  const about: Pick<OutsideAlert, 'place' | 'tags' | 'repeats'> = {};
  try {
    const project = task.project_id ? new ProjectRepository().getById(task.project_id) : null;
    const area = !project && task.area_id ? new AreaRepository().getById(task.area_id) : null;
    const list = !project && !area && task.list_id ? new ListRepository().getById(task.list_id) : null;
    about.place = project?.name ?? area?.name ?? list?.name;
    about.tags = new TagRepository().getTagsForTask(task.id).map((tag) => ({ name: tag.name, color: tag.color }));
    if (task.recurrence_rule) about.repeats = repeatsText(task.recurrence_rule);
  } catch (err) {
    console.error('[OS11 Alerts] Could not describe a task:', err);
  }
  return about;
}
