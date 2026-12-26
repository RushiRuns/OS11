import React, { useState, useRef, useEffect } from 'react';
import { createPortal } from 'react-dom';
import type { Project, Section, Milestone, Task, CustomGroup } from '@shared/types/index.js';
import { ViewSwitcher, type ProjectViewMode } from './ViewSwitcher.js';
import { exportProjectToCsv, exportProjectToMarkdown, exportProjectToPdf } from './projectExport.js';
import { useProjectStore } from '../../stores/projectStore.js';
import { useAppStore } from '../../stores/app-store.js';
import { useModuleStore } from '../../stores/moduleStore.js';
import { useViewGroupStore, GROUP_BY_LABELS, type GroupByOption } from '../../stores/viewGroupStore.js';
import { useCustomGroupStore } from '../../stores/customGroupStore.js';
import { CustomGroupPickerModal } from './CustomGroupPickerModal.js';
import { CustomGroupEditorModal } from './CustomGroupEditorModal.js';
import { isStalled } from '@shared/utils/project-health.js';
import { ViewSearch } from '../search/ViewSearch.js';
import { SortFilterMenu, type SortFilterPanel } from '../tasks/SortFilterMenu.js';
import { useViewSortFilter } from '../../hooks/useViewSortFilter.js';
import type { ViewSearchState } from '../search/ViewSearchContext.js';
import styles from './ProjectHeader.module.css';
import menuStyles from '../lists/ListContextMenu.module.css';
import { ProjectMenuIcon } from './ProjectMenuIcons.js';

const PROJECT_GROUP_BY_OPTIONS: GroupByOption[] = [
  'none',
  'custom',
  'time',
  'date',
  'tag',
  'priority',
];

type Submenu = 'group' | 'export';

interface ProjectHeaderProps {
  project: Project;
  sections: Section[];
  tasks: Task[];
  milestones: Milestone[];
  currentView: ProjectViewMode;
  searchState?: ViewSearchState;
  onViewChange: (view: ProjectViewMode) => void;
  onUpdateViews?: (views: ProjectViewMode[]) => void | Promise<void>;
  onOpenMilestones: () => void;
  onOpenTemplates: () => void;
}

export function ProjectHeader({
  project,
  sections,
  tasks,
  milestones,
  currentView,
  searchState,
  onViewChange,
  onUpdateViews,
  onOpenMilestones,
  onOpenTemplates,
}: ProjectHeaderProps): React.ReactElement {
  const { archiveProject, updateProject, deleteProject } = useProjectStore();
  const setActiveListId = useAppStore((state) => state.setActiveListId);
  const isSomedayEnabled = useModuleStore((state) => state.isEnabled('someday'));
  const stalled = isStalled(project, tasks);

  const viewId = `project:${project.id}`;
  const groupBy = useViewGroupStore((state) => state.getGroupBy(viewId));
  const activeCustomGroupId = useViewGroupStore((state) => state.getActiveCustomGroup(viewId));
  const isHideEmpty = useViewGroupStore((state) => state.isHideEmpty(viewId));
  const { setGroupBy, setHideEmpty } = useViewGroupStore.getState();

  const customGroups = useCustomGroupStore((state) => state.groups);
  const activeCustomGroup = customGroups.find((g) => g.id === activeCustomGroupId);

  // The list and the board can be sorted and filtered; they share one choice per project
  const sortable = currentView === 'list' || currentView === 'board';
  const { config: sortFilter, setConfig: setSortFilter } = useViewSortFilter(viewId);
  const [panel, setPanel] = useState<SortFilterPanel | null>(null);

  const [isCustomPickerOpen, setIsCustomPickerOpen] = useState(false);
  const [isCustomEditorOpen, setIsCustomEditorOpen] = useState(false);
  const [editingGroup, setEditingGroup] = useState<CustomGroup | null>(null);

  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const [submenu, setSubmenu] = useState<Submenu | null>(null);

  const menuRef = useRef<HTMLDivElement>(null);
  const submenuRef = useRef<HTMLDivElement>(null);
  const menuTriggerRef = useRef<HTMLButtonElement>(null);
  /** Set when a side list is opened with the keyboard, which then moves into it */
  const enterSubmenuRef = useRef(false);

  const closeMenu = () => {
    setIsMenuOpen(false);
    setSubmenu(null);
  };

  const toggleMenu = () => {
    setSubmenu(null);
    setIsMenuOpen((prev) => !prev);
  };

  const focusChosen = () => {
    const list = submenuRef.current;
    (list?.querySelector<HTMLElement>('[aria-checked="true"]') ?? list?.querySelector('button'))?.focus();
  };

  const focusOpener = (name: Submenu) =>
    menuRef.current?.querySelector<HTMLElement>(`[data-submenu="${name}"]`)?.focus();

  const openSubmenu = (name: Submenu, byKeys: boolean) => {
    if (byKeys && submenu === name) focusChosen();
    enterSubmenuRef.current = byKeys && submenu !== name;
    setSubmenu(name);
  };

  useEffect(() => {
    if (isMenuOpen) menuRef.current?.focus();
  }, [isMenuOpen]);

  useEffect(() => {
    if (!submenu || !enterSubmenuRef.current) return;
    enterSubmenuRef.current = false;
    focusChosen();
  }, [submenu]);

  // Escape closes the side list first, then the menu
  useEffect(() => {
    if (!isMenuOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (submenu) {
        focusOpener(submenu);
        setSubmenu(null);
      } else {
        closeMenu();
        menuTriggerRef.current?.focus();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isMenuOpen, submenu]);

  const handleMenuKeys = (e: React.KeyboardEvent) => {
    const target = e.target as HTMLElement;
    const list = target.closest('[role="menu"]');
    if (!list) return;
    const items = Array.from(list.querySelectorAll<HTMLElement>('button'));
    const at = items.indexOf(target);
    const opens = items[at]?.dataset.submenu as Submenu | undefined;

    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      const step = e.key === 'ArrowDown' ? 1 : -1;
      const next = at === -1 ? (step === 1 ? 0 : items.length - 1) : (at + step + items.length) % items.length;
      items[next]?.focus();
    } else if (e.key === 'ArrowRight' && opens) {
      openSubmenu(opens, true);
    } else if (e.key === 'ArrowLeft' && submenu && list === submenuRef.current) {
      focusOpener(submenu);
      setSubmenu(null);
    } else if (e.key === 'Tab') {
      closeMenu();
      menuTriggerRef.current?.focus();
    } else if (e.key === 'Enter' || e.key === ' ') {
      // The button takes it; the screen behind must not
      e.stopPropagation();
      return;
    } else {
      return;
    }
    e.preventDefault();
    e.stopPropagation();
  };

  const openPanel = (next: SortFilterPanel) => {
    closeMenu();
    setPanel(next);
  };

  const chooseGroup = (option: GroupByOption) => {
    closeMenu();
    menuTriggerRef.current?.focus();
    if (option === 'custom') {
      setIsCustomPickerOpen(true);
    } else {
      setGroupBy(viewId, option);
    }
  };

  // Menu positioning
  const triggerRect = menuTriggerRef.current?.getBoundingClientRect();
  const menuWidth = 206;
  const menuHeight = 320;
  const posX = triggerRect
    ? Math.max(8, Math.min(triggerRect.right - menuWidth, window.innerWidth - menuWidth - 8))
    : 8;
  const posY = triggerRect
    ? Math.max(8, Math.min(triggerRect.bottom + 6, window.innerHeight - menuHeight - 8))
    : 8;

  const sideBySide = (width: number) =>
    posX + menuWidth + width <= window.innerWidth - 8 ? posX + menuWidth - 4 : Math.max(8, posX - width + 4);
  const exportSubmenuWidth = 170;
  const groupSubmenuWidth = 206;
  const groupSubmenuHeight = groupBy === 'custom' ? 240 : 200;
  const groupSubmenuPosY = Math.max(8, Math.min(posY, window.innerHeight - groupSubmenuHeight - 8));
  // How far down the menu the "Export" row is: the list has "Group by" above it, the list and the
  // board have "Sort by" and "Filter"
  const exportRowTop = currentView === 'list' ? 161 : currentView === 'board' ? 131 : 60;
  const exportSubmenuPosY = Math.max(8, Math.min(posY + exportRowTop, window.innerHeight - 150));

  const subline =
    currentView === 'table'
      ? `${tasks.length} ${tasks.length === 1 ? 'task' : 'tasks'} · ${tasks.filter((task) => task.is_completed === 1).length} completed`
      : project.description;

  return (
    <header className={styles.headerContainer} aria-label="Project Details Header">
      <div className={styles.topRow}>
        <div className={styles.titleArea}>
          <div className={styles.titleRow}>
            <h1 className={styles.titleHeading}>
              <span className={styles.projectIcon}>{project.icon || '📁'}</span>
              {project.name}
            </h1>
            {project.status === 'archived' && (
              <span className={`${styles.statusBadge} ${styles.statusArchived}`}>Archived</span>
            )}
            {project.status === 'completed' && (
              <span className={`${styles.statusBadge} ${styles.statusCompleted}`}>Completed</span>
            )}
            {project.is_someday === 1 && (
              <span className={styles.somedayBadge} title="Parked in Someday / Maybe">
                Someday / Maybe
              </span>
            )}
          </div>
          {(subline || stalled) && (
            <p className={styles.description}>
              {subline}
              {subline && stalled ? ' · ' : null}
              {stalled && (
                <span
                  className={styles.stalled}
                  title="No incomplete active tasks scheduled. Add a next action or park it in Someday."
                >
                  Stalled: no next action
                </span>
              )}
            </p>
          )}
        </div>

        {/* Header Controls: View Cycle Button to the left of the Three-Dot Menu */}
        <div className={styles.headerControls}>
          {sortable && (
            <SortFilterMenu
              config={sortFilter}
              onChange={setSortFilter}
              panel={panel}
              onPanelChange={setPanel}
              hidden={['project', 'area']}
            />
          )}
          <ViewSearch searchState={searchState} />

          <ViewSwitcher
            currentView={currentView}
            availableViews={project.views}
            onViewChange={onViewChange}
            onUpdateViews={onUpdateViews}
          />

          {currentView === 'table' && <span id="project-view-tools" className={styles.viewToolSlot} />}

          <button
            ref={menuTriggerRef}
            type="button"
            className={styles.moreBtn}
            aria-label="Project actions"
            aria-expanded={isMenuOpen}
            title="Project actions"
            onClick={toggleMenu}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                toggleMenu();
              }
            }}
          >
            <svg
              width="16"
              height="16"
              viewBox="0 0 24 24"
              fill="currentColor"
              aria-hidden="true"
            >
              <circle cx="12" cy="12" r="2" />
              <circle cx="19" cy="12" r="2" />
              <circle cx="5" cy="12" r="2" />
            </svg>
          </button>
        </div>
      </div>

      {/* Floating Three-Dot Menu Portal */}
      {isMenuOpen &&
        createPortal(
          <div
            className={menuStyles.overlay}
            onKeyDown={handleMenuKeys}
            onClick={closeMenu}
            onContextMenu={(e) => {
              e.preventDefault();
              closeMenu();
            }}
          >
            <div
              ref={menuRef}
              role="menu"
              aria-label="Project actions"
              tabIndex={-1}
              data-state="open"
              className={`${menuStyles.menu} ${styles.actionsMenu}`}
              style={{ left: posX, top: posY, minWidth: menuWidth }}
              onClick={(e) => e.stopPropagation()}
            >
              {sortable && (
                <>
                  {currentView === 'list' && (
                    <button
                      type="button"
                      role="menuitem"
                      className={`${menuStyles.menuItem} ${menuStyles.submenuTrigger}`}
                      data-submenu="group"
                      aria-haspopup="menu"
                      aria-expanded={submenu === 'group'}
                      onMouseEnter={() => setSubmenu('group')}
                      onClick={(e) => openSubmenu('group', e.detail === 0)}
                    >
                      <span className={menuStyles.itemIcon}>
                        <ProjectMenuIcon name="group" />
                      </span>
                      <span>Group by</span>
                      <span className={menuStyles.submenuArrow}>
                        <ProjectMenuIcon name="chevron" />
                      </span>
                    </button>
                  )}
                  <button
                    type="button"
                    role="menuitem"
                    className={menuStyles.menuItem}
                    onMouseEnter={() => setSubmenu(null)}
                    onClick={() => openPanel({ sort: true, filter: false })}
                  >
                    <span className={menuStyles.itemIcon}>
                      <ProjectMenuIcon name="sort" />
                    </span>
                    <span>Sort by</span>
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    className={menuStyles.menuItem}
                    onMouseEnter={() => setSubmenu(null)}
                    onClick={() => openPanel({ sort: false, filter: true })}
                  >
                    <span className={menuStyles.itemIcon}>
                      <ProjectMenuIcon name="filter" />
                    </span>
                    <span>Filter</span>
                  </button>
                  <div className={menuStyles.separator} />
                </>
              )}

              <button
                type="button"
                role="menuitem"
                className={menuStyles.menuItem}
                onMouseEnter={() => setSubmenu(null)}
                onClick={() => {
                  setIsMenuOpen(false);
                  onOpenMilestones();
                }}
              >
                <span className={menuStyles.itemIcon}>
                  <ProjectMenuIcon name="milestone" />
                </span>
                <span>Milestones</span>
                {milestones.length > 0 && (
                  <span className={menuStyles.itemNote}>{milestones.length}</span>
                )}
              </button>

              <button
                type="button"
                role="menuitem"
                className={menuStyles.menuItem}
                onMouseEnter={() => setSubmenu(null)}
                onClick={() => {
                  setIsMenuOpen(false);
                  onOpenTemplates();
                }}
              >
                <span className={menuStyles.itemIcon}>
                  <ProjectMenuIcon name="template" />
                </span>
                <span>Template</span>
              </button>

              <button
                type="button"
                role="menuitem"
                className={`${menuStyles.menuItem} ${menuStyles.submenuTrigger}`}
                data-submenu="export"
                aria-haspopup="menu"
                aria-expanded={submenu === 'export'}
                onMouseEnter={() => setSubmenu('export')}
                onClick={(e) => openSubmenu('export', e.detail === 0)}
              >
                <span className={menuStyles.itemIcon}>
                  <ProjectMenuIcon name="export" />
                </span>
                <span>Export</span>
                <span className={menuStyles.submenuArrow}>
                  <ProjectMenuIcon name="chevron" />
                </span>
              </button>

              <div className={menuStyles.separator} />

              <button
                type="button"
                role="menuitem"
                className={menuStyles.menuItem}
                onMouseEnter={() => setSubmenu(null)}
                onClick={async () => {
                  setIsMenuOpen(false);
                  if (project.status === 'archived') {
                    await updateProject(project.id, { status: 'active' });
                  } else {
                    await archiveProject(project.id);
                  }
                }}
              >
                <span className={menuStyles.itemIcon}>
                  <ProjectMenuIcon name="archive" />
                </span>
                <span>{project.status === 'archived' ? 'Unarchive project' : 'Archive project'}</span>
              </button>

              {isSomedayEnabled && (
                <button
                  type="button"
                  role="menuitem"
                  className={menuStyles.menuItem}
                  onMouseEnter={() => setSubmenu(null)}
                  onClick={async () => {
                    setIsMenuOpen(false);
                    if (project.is_someday === 1 || project.status === 'parked') {
                      await updateProject(project.id, { is_someday: 0, status: 'active' });
                    } else {
                      await updateProject(project.id, { is_someday: 1, status: 'parked' });
                    }
                  }}
                >
                  <span className={menuStyles.itemIcon}>
                    <ProjectMenuIcon name="someday" />
                  </span>
                  <span>{project.is_someday === 1 ? 'Unpark project' : 'Park in Someday'}</span>
                </button>
              )}

              <div className={menuStyles.separator} />

              <button
                type="button"
                role="menuitem"
                className={`${menuStyles.menuItem} ${menuStyles.menuItemDanger}`}
                onMouseEnter={() => setSubmenu(null)}
                onClick={async () => {
                  setIsMenuOpen(false);
                  if (window.confirm(`Are you sure you want to delete project "${project.name}"?`)) {
                    await deleteProject(project.id);
                    setActiveListId('smart_my_day');
                  }
                }}
              >
                <span className={menuStyles.itemIcon}>
                  <ProjectMenuIcon name="trash" />
                </span>
                <span>Delete project</span>
              </button>
            </div>

            {submenu === 'group' && currentView === 'list' && (
              <div
                ref={submenuRef}
                role="menu"
                aria-label="Group by"
                data-state="open"
                className={menuStyles.menu}
                style={{ left: sideBySide(groupSubmenuWidth), top: groupSubmenuPosY, width: groupSubmenuWidth, zIndex: 1002 }}
                onClick={(e) => e.stopPropagation()}
              >
                {PROJECT_GROUP_BY_OPTIONS.map((option) => (
                  <button
                    key={option}
                    type="button"
                    role="menuitemradio"
                    aria-checked={groupBy === option}
                    className={menuStyles.menuItem}
                    onClick={() => chooseGroup(option)}
                  >
                    <span className={menuStyles.itemIcon}>
                      {groupBy === option && <ProjectMenuIcon name="check" />}
                    </span>
                    <span className={styles.groupName}>
                      {option === 'custom' && activeCustomGroup
                        ? `Custom: ${activeCustomGroup.name}`
                        : GROUP_BY_LABELS[option]}
                    </span>
                  </button>
                ))}
                {groupBy === 'custom' && (
                  <>
                    <div className={menuStyles.separator} />
                    <button
                      type="button"
                      role="menuitemcheckbox"
                      aria-checked={isHideEmpty}
                      className={menuStyles.menuItem}
                      onClick={() => {
                        closeMenu();
                        menuTriggerRef.current?.focus();
                        setHideEmpty(viewId, !isHideEmpty);
                      }}
                    >
                      <span className={menuStyles.itemIcon}>
                        {isHideEmpty && <ProjectMenuIcon name="check" />}
                      </span>
                      <span>Hide empty sections</span>
                    </button>
                  </>
                )}
              </div>
            )}

            {/* Export Submenu */}
            {submenu === 'export' && (
              <div
                ref={submenuRef}
                role="menu"
                aria-label="Export"
                data-state="open"
                className={menuStyles.menu}
                style={{
                  left: sideBySide(exportSubmenuWidth),
                  top: exportSubmenuPosY,
                  minWidth: exportSubmenuWidth,
                  zIndex: 1002,
                }}
                onClick={(e) => e.stopPropagation()}
                onMouseEnter={() => setSubmenu('export')}
              >
                <button
                  type="button"
                  role="menuitem"
                  className={menuStyles.menuItem}
                  onClick={() => {
                    setIsMenuOpen(false);
                    setSubmenu(null);
                    exportProjectToCsv(project, sections, tasks);
                  }}
                >
                  <span>CSV spreadsheet</span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  className={menuStyles.menuItem}
                  onClick={() => {
                    setIsMenuOpen(false);
                    setSubmenu(null);
                    exportProjectToMarkdown(project, sections, tasks, milestones);
                  }}
                >
                  <span>Markdown outline</span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  className={menuStyles.menuItem}
                  onClick={() => {
                    setIsMenuOpen(false);
                    setSubmenu(null);
                    exportProjectToPdf();
                  }}
                >
                  <span>Print to PDF</span>
                </button>
              </div>
            )}
          </div>,
          document.getElementById('radix-portal') || document.body
        )}

      {/* Custom Group Modals */}
      {isCustomPickerOpen && (
        <CustomGroupPickerModal
          projectId={project.id}
          isOpen={isCustomPickerOpen}
          onClose={() => setIsCustomPickerOpen(false)}
          onOpenEditor={(g) => {
            setEditingGroup(g ?? null);
            setIsCustomEditorOpen(true);
          }}
        />
      )}

      {isCustomEditorOpen && (
        <CustomGroupEditorModal
          group={editingGroup}
          isOpen={isCustomEditorOpen}
          currentProjectId={project.id}
          onClose={() => {
            setIsCustomEditorOpen(false);
            setEditingGroup(null);
          }}
          onSaved={(savedGroup) => {
            if (!editingGroup) {
              setIsCustomPickerOpen(false);
              useViewGroupStore.getState().setActiveCustomGroup(viewId, savedGroup.id);
              useViewGroupStore.getState().setGroupBy(viewId, 'custom');
              useCustomGroupStore.getState().setActiveProjectAndGroup(project.id, savedGroup.id);
            }
          }}
        />
      )}
    </header>
  );
}

export default ProjectHeader;
