import { IPC } from '@shared/ipc-channels.js';
import type { Milestone, Section } from '@shared/types/index.js';
import { useAreaStore } from '../stores/areaStore.js';
import { useAttachmentStore } from '../stores/attachmentStore.js';
import { useCountsStore } from '../stores/countsStore.js';
import { useListStore } from '../stores/listStore.js';
import { useProjectStore } from '../stores/projectStore.js';
import { useTagStore } from '../stores/tagStore.js';
import { useTaskStore } from '../stores/taskStore.js';
import { ipc } from './ipc.js';

/**
 * The phone's changes were written to the database behind the screens' backs, so every store that holds a copy reads it
 * again. Sections and milestones are only ever added to by their normal load (they are loaded one project at a time), so
 * for the projects that are in memory they are replaced here: one the phone deleted must disappear, not stay on screen.
 */
export async function reloadAfterSync(): Promise<void> {
  await Promise.allSettled([
    useTaskStore.getState().loadTasks(),
    useListStore.getState().loadLists(),
    useProjectStore.getState().loadProjects(),
    useAreaStore.getState().loadAreas(),
    useTagStore.getState().loadTags(),
    useCountsStore.getState().loadCounts(),
    useAttachmentStore.getState().loadCounts(),
  ]);

  const { sectionsById, milestonesById, selectedProjectId } = useProjectStore.getState();
  const projectIds = new Set<string>();
  for (const s of Object.values(sectionsById)) projectIds.add(s.project_id);
  for (const m of Object.values(milestonesById)) projectIds.add(m.project_id);
  if (selectedProjectId) projectIds.add(selectedProjectId);

  await Promise.allSettled(
    [...projectIds].map(async (projectId) => {
      const [sections, milestones] = await Promise.all([
        ipc.invoke<Section[]>(IPC.SECTIONS.GET_ALL, projectId),
        ipc.invoke<Milestone[]>(IPC.MILESTONES.GET_ALL, projectId),
      ]);
      useProjectStore.setState((state) => {
        const nextSections: Record<string, Section> = {};
        for (const [id, s] of Object.entries(state.sectionsById)) if (s.project_id !== projectId) nextSections[id] = s;
        for (const s of sections) nextSections[s.id] = s;
        const nextMilestones: Record<string, Milestone> = {};
        for (const [id, m] of Object.entries(state.milestonesById)) if (m.project_id !== projectId) nextMilestones[id] = m;
        for (const m of milestones) nextMilestones[m.id] = m;
        return { sectionsById: nextSections, milestonesById: nextMilestones };
      });
    })
  );
  await useProjectStore.getState().loadDependencies(selectedProjectId ?? undefined);
}
