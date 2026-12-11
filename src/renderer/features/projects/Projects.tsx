import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { motion, AnimatePresence, useReducedMotion } from 'framer-motion';
import { useProjectStore } from '../../stores/projectStore.js';
import { useTaskStore } from '../../stores/taskStore.js';
import { useAppStore } from '../../stores/app-store.js';
import { ProjectHeader } from './ProjectHeader.js';
import { ProjectListView } from './ProjectListView.js';
import { ProjectBoardView } from './ProjectBoardView.js';
import { ProjectTimelineView } from './ProjectTimelineView.js';
import { ProjectCalendarView } from './ProjectCalendarView.js';
import { ProjectTableView } from './ProjectTableView.js';
import { MilestonesModal } from './MilestonesModal.js';
import { TemplateModal } from './TemplateModal.js';
import { CreateProjectModal } from './CreateProjectModal.js';
import { EmptyState } from '../../components/EmptyState/EmptyState.js';
import type { ProjectViewMode } from './ViewSwitcher.js';
import type { Task } from '@shared/types/index.js';
import { useViewSearch } from '../../hooks/useViewSearch.js';
import { ViewSearchContext } from '../search/ViewSearchContext.js';
import styles from './Projects.module.css';
import { isHiddenUntilTime } from '@shared/utils/repeat-time.js';

export function Projects(): React.ReactElement {
  const shouldReduceMotion = useReducedMotion();
  const {
    projectsById,
    selectedProjectId,
    setSelectedProjectId,
    sectionsById,
    milestonesById,
    loadProjects,
    updateProject,
  } = useProjectStore();

  const tasksById = useTaskStore((state) => state.tasksById);
  const activeListId = useAppStore((state) => state.activeListId);

  const [isMilestonesModalOpen, setIsMilestonesModalOpen] = useState(false);
  const [isTemplateModalOpen, setIsTemplateModalOpen] = useState(false);
  const [isCreateProjectModalOpen, setIsCreateProjectModalOpen] = useState(false);
  const selectedTaskId = useTaskStore((state) => state.selectedTaskId);
  const openDetail = useTaskStore((state) => state.openDetail);

  const handleSelectTask = (task: Task | null) => {
    if (task) {
      openDetail(task.id);
    }
  };

  useEffect(() => {
    loadProjects();
  }, [loadProjects]);

  useEffect(() => {
    if (activeListId.startsWith('project:')) {
      const projId = activeListId.slice(8);
      if (projId && projectsById[projId] && selectedProjectId !== projId) {
        setSelectedProjectId(projId);
      }
    }
  }, [activeListId, projectsById, selectedProjectId, setSelectedProjectId]);

  const projects = useMemo(
    () => Object.values(projectsById).sort((a, b) => a.sort_order - b.sort_order),
    [projectsById]
  );

  const currentProject = selectedProjectId ? projectsById[selectedProjectId] : null;

  const availableViews: ProjectViewMode[] = useMemo(() => {
    if (!currentProject?.views || currentProject.views.length === 0) {
      return ['list', 'board', 'timeline', 'calendar', 'table'];
    }
    return currentProject.views;
  }, [currentProject?.views]);

  const currentView: ProjectViewMode = useMemo(() => {
    if (currentProject?.default_view && availableViews.includes(currentProject.default_view)) {
      return currentProject.default_view;
    }
    return availableViews[0] ?? 'list';
  }, [currentProject?.default_view, availableViews]);

  const handleViewChange = async (view: ProjectViewMode) => {
    if (currentProject) {
      await updateProject(currentProject.id, { default_view: view });
    }
  };

  const handleUpdateViews = async (views: ProjectViewMode[]) => {
    if (currentProject) {
      const nextDefaultView = views.includes(currentProject.default_view)
        ? currentProject.default_view
        : views[0];
      await updateProject(currentProject.id, {
        views,
        default_view: nextDefaultView,
      });
    }
  };

  const projectSections = useMemo(() => {
    if (!currentProject) return [];
    return Object.values(sectionsById)
      .filter((s) => s.project_id === currentProject.id)
      .sort((a, b) => a.sort_order - b.sort_order);
  }, [sectionsById, currentProject]);

  const projectMilestones = useMemo(() => {
    if (!currentProject) return [];
    return Object.values(milestonesById)
      .filter((m) => m.project_id === currentProject.id)
      .sort((a, b) => a.due_date.localeCompare(b.due_date));
  }, [milestonesById, currentProject]);

  const projectTasks = useMemo(() => {
    if (!currentProject) return [];
    return Object.values(tasksById).filter(
      (t) => t.project_id === currentProject.id && t.is_trashed === 0
    );
  }, [tasksById, currentProject]);

  // The list, board and table wait for a repeating task's time; the timeline and calendar show it on its day
  const shownProjectTasks = useMemo(
    () => projectTasks.filter((t) => !isHiddenUntilTime(t, tasksById)),
    [projectTasks, tasksById]
  );

  const handleOpenTaskDetail = useCallback(
    (taskId: string) => {
      openDetail(taskId);
    },
    [openDetail]
  );

  const search = useViewSearch({
    tasks: projectTasks,
    viewKey: currentProject ? `project:${currentProject.id}` : 'project',
    viewName: currentProject?.name ?? 'Project',
    onOpenTaskDetail: handleOpenTaskDetail,
  });

  const handleCreateNewProject = () => {
    setIsCreateProjectModalOpen(true);
  };

  if (projects.length === 0) {
    return (
      <div className={styles.container}>
        <EmptyState
          icon="📁"
          title="No Projects Yet"
          description="Create structured multi-phase projects with sections, milestones, and 5 interactive views."
          action={
            <button
              type="button"
              className={styles.newProjectBtn}
              onClick={handleCreateNewProject}
            >
              + Create Project
            </button>
          }
        />
        <CreateProjectModal
          open={isCreateProjectModalOpen}
          onOpenChange={setIsCreateProjectModalOpen}
        />
      </div>
    );
  }

  return (
    <ViewSearchContext.Provider value={search}>
      <div className={styles.container}>
        {currentProject && (
          <>
            {/* Project Header Overview */}
            <ProjectHeader
              project={currentProject}
              sections={projectSections}
              tasks={projectTasks}
              milestones={projectMilestones}
              currentView={currentView}
              searchState={search}
              onViewChange={handleViewChange}
              onUpdateViews={handleUpdateViews}
              onOpenMilestones={() => setIsMilestonesModalOpen(true)}
              onOpenTemplates={() => setIsTemplateModalOpen(true)}
            />

          {/* Crossfade Animated View Container (< 200ms per Phase 10 spec) */}
          <div
            className={`${styles.viewWrapper} ${
              currentView === 'list' || currentView === 'table' ? styles.viewWrapperAboveBar : ''
            }`}
          >
            <AnimatePresence mode="wait">
              <motion.div
                key={`${currentProject.id}_${currentView}`}
                className={styles.animatedView}
                initial={shouldReduceMotion ? false : { opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={shouldReduceMotion ? undefined : { opacity: 0 }}
                transition={{ duration: 0.16 }} // Crossfade < 200ms (Site #6)
              >
                {currentView === 'list' && (
                  <ProjectListView
                    project={currentProject}
                    milestones={projectMilestones}
                    onOpenMilestones={() => setIsMilestonesModalOpen(true)}
                    sections={projectSections}
                    tasks={shownProjectTasks}
                    onSelectTask={handleSelectTask}
                    selectedTaskId={selectedTaskId}
                  />
                )}

                {currentView === 'board' && (
                  <ProjectBoardView
                    project={currentProject}
                    sections={projectSections}
                    tasks={shownProjectTasks}
                    onSelectTask={handleSelectTask}
                    selectedTaskId={selectedTaskId}
                  />
                )}

                {currentView === 'timeline' && (
                  <ProjectTimelineView
                    project={currentProject}
                    tasks={projectTasks}
                    milestones={projectMilestones}
                    onSelectTask={handleSelectTask}
                    selectedTaskId={selectedTaskId ?? undefined}
                  />
                )}

                {currentView === 'calendar' && (
                  <ProjectCalendarView
                    project={currentProject}
                    tasks={projectTasks}
                    onSelectTask={handleSelectTask}
                    selectedTaskId={selectedTaskId ?? undefined}
                  />
                )}

                {currentView === 'table' && (
                  <ProjectTableView
                    project={currentProject}
                    sections={projectSections}
                    tasks={shownProjectTasks}
                    onSelectTask={handleSelectTask}
                    selectedTaskId={selectedTaskId}
                  />
                )}
              </motion.div>
            </AnimatePresence>
          </div>

          {/* Milestones Modal */}
          {isMilestonesModalOpen && (
            <MilestonesModal
              projectId={currentProject.id}
              milestones={projectMilestones}
              onClose={() => setIsMilestonesModalOpen(false)}
            />
          )}

          {/* Templates Modal */}
          {isTemplateModalOpen && (
            <TemplateModal
              project={currentProject}
              sections={projectSections}
              tasks={projectTasks}
              onClose={() => setIsTemplateModalOpen(false)}
            />
          )}

          {/* Create Project Modal */}
          <CreateProjectModal
            open={isCreateProjectModalOpen}
            onOpenChange={setIsCreateProjectModalOpen}
          />
        </>
      )}
    </div>
  </ViewSearchContext.Provider>
);
}

export default Projects;
