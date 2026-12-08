import React, { useState, useEffect } from 'react';
import { Dialog } from '../../components/primitives/Dialog/Dialog.js';
import { DropdownMenu } from '../../components/primitives/DropdownMenu/DropdownMenu.js';
import type { DropdownMenuItemConfig } from '../../components/primitives/DropdownMenu/DropdownMenu.js';
import { Popover } from '../../components/Popover/Popover.js';
import { useProjectStore } from '../../stores/projectStore.js';
import { useListStore } from '../../stores/listStore.js';
import { useAreaStore } from '../../stores/areaStore.js';
import { useModuleStore } from '../../stores/moduleStore.js';
import { useOkrStore } from '../../stores/okrStore.js';
import { KeyResultPickerPopover } from '../goals/KeyResultPickerPopover.js';
import type { Project, ProjectViewMode } from '@shared/types/index.js';
import { EmojiPicker } from '../../components/EmojiPicker/EmojiPicker.js';
import { renderViewIcon, CheckIcon } from './ProjectViewIcons.js';
import { ProjectMenuIcon } from './ProjectMenuIcons.js';
import styles from './CreateProjectModal.module.css';

interface CreateProjectModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onCreated?: (project: Project) => void;
  projectToEdit?: Project | null;
  onSaved?: (project: Project) => void;
  initialGroupId?: string | null;
  initialAreaId?: string | null;
}

const PRESET_COLORS = [
  '#1B88FF', // Blue
  '#27AE60', // Green
  '#E67E22', // Orange
  '#E74C3C', // Red
  '#9B59B6', // Purple
  '#E91E63', // Pink
  '#34495E', // Slate
];

const ALL_VIEWS: Array<{ id: ProjectViewMode; label: string }> = [
  { id: 'list', label: 'List' },
  { id: 'board', label: 'Board' },
  { id: 'timeline', label: 'Timeline' },
  { id: 'calendar', label: 'Calendar' },
  { id: 'table', label: 'Table' },
];

/** A property that has a row only once it is set, or added with "Add property" */
type ExtraProperty = 'folder' | 'keyResult' | 'color' | 'someday';

function PropertyRow({
  icon,
  label,
  children,
}: {
  icon: React.ComponentProps<typeof ProjectMenuIcon>['name'];
  label: string;
  children: React.ReactNode;
}): React.ReactElement {
  return (
    <div className={styles.row}>
      <span className={styles.rowLabel}>
        <ProjectMenuIcon name={icon} />
        {label}
      </span>
      <div className={styles.rowValue}>{children}</div>
    </div>
  );
}

/** The quiet button that shows a value and opens its choices */
const ValueButton = React.forwardRef<HTMLButtonElement, React.ButtonHTMLAttributes<HTMLButtonElement>>(
  ({ children, ...props }, ref) => (
    <button ref={ref} type="button" className={styles.value} {...props}>
      <span className={styles.valueText}>{children}</span>
      <span className={styles.chevron}>
        <ProjectMenuIcon name="down" />
      </span>
    </button>
  )
);
ValueButton.displayName = 'ValueButton';

const tick = (on: boolean): React.ReactNode => (on ? <ProjectMenuIcon name="check" /> : null);

export function CreateProjectModal({
  open,
  onOpenChange,
  onCreated,
  projectToEdit,
  onSaved,
  initialGroupId,
  initialAreaId,
}: CreateProjectModalProps): React.ReactElement {
  const { createProject, updateProject, setSelectedProjectId, addProjectFolder } = useProjectStore();
  const { listGroupsById, orderedGroupIds, createGroup } = useListStore();
  const { areasById, orderedAreaIds } = useAreaStore();
  const isSomedayEnabled = useModuleStore((state) => state.isEnabled('someday'));

  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [icon, setIcon] = useState('📁');
  const [color, setColor] = useState(PRESET_COLORS[0]);
  const [selectedViews, setSelectedViews] = useState<ProjectViewMode[]>(['list']);
  const [defaultView, setDefaultView] = useState<ProjectViewMode>('list');
  const [groupId, setGroupId] = useState<string>('');
  const [areaId, setAreaId] = useState<string>('');
  const [keyResultId, setKeyResultId] = useState<string | null>(projectToEdit?.key_result_id ?? null);
  const [isSomeday, setIsSomeday] = useState(false);
  const [showEmojiPicker, setShowEmojiPicker] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isCreatingFolder, setIsCreatingFolder] = useState(false);
  const [newFolderName, setNewFolderName] = useState('');
  const [extras, setExtras] = useState<ExtraProperty[]>([]);

  const keyResultsById = useOkrStore((s) => s.keyResultsById);
  const objectivesById = useOkrStore((s) => s.objectivesById);

  useEffect(() => {
    if (projectToEdit) {
      setName(projectToEdit.name);
      setDescription(projectToEdit.description ?? '');
      setIcon(projectToEdit.icon ?? '📁');
      setColor(projectToEdit.color ?? PRESET_COLORS[0]);
      const editViews =
        projectToEdit.views && projectToEdit.views.length > 0
          ? projectToEdit.views
          : [projectToEdit.default_view ?? 'list'];
      setSelectedViews(editViews);
      setDefaultView(
        projectToEdit.default_view && editViews.includes(projectToEdit.default_view)
          ? projectToEdit.default_view
          : editViews[0] ?? 'list'
      );
      setGroupId(projectToEdit.group_id ?? '');
      setAreaId(projectToEdit.area_id ?? orderedAreaIds[0] ?? 'area_default');
      setKeyResultId(projectToEdit.key_result_id ?? null);
      const parked = projectToEdit.is_someday === 1 || projectToEdit.status === 'parked';
      setIsSomeday(parked);
      const set: ExtraProperty[] = [];
      if (projectToEdit.group_id) set.push('folder');
      if (projectToEdit.key_result_id) set.push('keyResult');
      if (projectToEdit.color && projectToEdit.color !== PRESET_COLORS[0]) set.push('color');
      if (parked) set.push('someday');
      setExtras(set);
      setShowEmojiPicker(false);
      setIsSubmitting(false);
      setIsCreatingFolder(false);
      setNewFolderName('');
    } else if (open) {
      setName('');
      setDescription('');
      setIcon('📁');
      setColor(PRESET_COLORS[0]);
      setSelectedViews(['list']);
      setDefaultView('list');
      setGroupId(initialGroupId ?? '');
      setAreaId(initialAreaId ?? orderedAreaIds[0] ?? 'area_default');
      setKeyResultId(null);
      setIsSomeday(false);
      setExtras(initialGroupId ? ['folder'] : []);
      setShowEmojiPicker(false);
      setIsSubmitting(false);
      setIsCreatingFolder(false);
      setNewFolderName('');
    }
  }, [open, projectToEdit, initialGroupId, initialAreaId, orderedAreaIds]);

  const handleQuickCreateFolder = async (e: React.FormEvent | React.MouseEvent) => {
    e.preventDefault();
    if (!newFolderName.trim()) {
      setIsCreatingFolder(false);
      return;
    }
    try {
      const created = await createGroup({ name: newFolderName.trim() });
      addProjectFolder(created.id);
      setGroupId(created.id);
      setIsCreatingFolder(false);
      setNewFolderName('');
    } catch (err) {
      console.error('Failed to create folder:', err);
    }
  };

  const handleToggleViewSelection = (viewId: ProjectViewMode) => {
    if (selectedViews.includes(viewId)) {
      if (selectedViews.length <= 1) return;
      const remaining = selectedViews.filter((v) => v !== viewId);
      setSelectedViews(remaining);
      if (defaultView === viewId) {
        setDefaultView(remaining[0]);
      }
    } else {
      setSelectedViews([...selectedViews, viewId]);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;

    setIsSubmitting(true);
    try {
      if (projectToEdit) {
        const updated = await updateProject(projectToEdit.id, {
          name: name.trim(),
          description: description.trim() || null,
          color,
          icon,
          default_view: defaultView,
          views: selectedViews,
          area_id: areaId || 'area_default',
          group_id: groupId ? groupId : null,
          key_result_id: keyResultId,
          is_someday: isSomeday ? 1 : 0,
          status: isSomeday ? 'parked' : (projectToEdit.status === 'parked' ? 'active' : projectToEdit.status),
        });
        onSaved?.(updated);
        onOpenChange(false);
      } else {
        const created = await createProject({
          name: name.trim(),
          description: description.trim() || undefined,
          color,
          icon,
          default_view: defaultView,
          views: selectedViews,
          area_id: areaId || 'area_default',
          group_id: groupId ? groupId : null,
          key_result_id: keyResultId,
          is_someday: isSomeday ? 1 : 0,
          status: isSomeday ? 'parked' : 'active',
        });
        setSelectedProjectId(created.id);
        onCreated?.(created);
        onOpenChange(false);
      }
    } catch (err) {
      console.error('Failed to save project:', err);
    } finally {
      setIsSubmitting(false);
    }
  };

  const area = areasById[areaId];
  const keyResult = keyResultId ? keyResultsById[keyResultId] : undefined;
  const objective = keyResult ? objectivesById[keyResult.objective_id] : undefined;
  const viewNames = ALL_VIEWS.filter((v) => selectedViews.includes(v.id))
    .map((v) => v.label)
    .join(', ');

  const areaItems: DropdownMenuItemConfig[] = orderedAreaIds.map((id) => ({
    id,
    label: areasById[id]?.name ?? id,
    icon: areasById[id]?.icon || '📁',
    note: tick(id === areaId),
    onClick: () => setAreaId(id),
  }));

  const folderItems: DropdownMenuItemConfig[] = [
    { id: 'no-folder', label: 'No folder', note: tick(!groupId), onClick: () => setGroupId('') },
    ...orderedGroupIds.map((id) => ({
      id,
      label: listGroupsById[id]?.name ?? id,
      note: tick(id === groupId),
      onClick: () => setGroupId(id),
    })),
  ];

  const addExtra = (property: ExtraProperty) => setExtras((current) => [...current, property]);
  const addItems: DropdownMenuItemConfig[] = [];
  if (!extras.includes('folder')) {
    addItems.push({
      id: 'folder',
      label: 'Folder',
      icon: <ProjectMenuIcon name="folder" />,
      note: 'No folder',
      onClick: () => addExtra('folder'),
    });
  }
  if (!extras.includes('keyResult')) {
    addItems.push({
      id: 'keyResult',
      label: 'Key result (goal)',
      icon: <ProjectMenuIcon name="target" />,
      note: 'None',
      onClick: () => addExtra('keyResult'),
    });
  }
  if (!extras.includes('color')) {
    addItems.push({
      id: 'color',
      label: 'Colour',
      icon: <ProjectMenuIcon name="colour" />,
      note: 'Blue',
      onClick: () => addExtra('color'),
    });
  }
  if (isSomedayEnabled && !extras.includes('someday')) {
    addItems.push({
      id: 'someday',
      label: 'Park in Someday',
      icon: <ProjectMenuIcon name="someday" />,
      note: 'On hold',
      onClick: () => {
        addExtra('someday');
        setIsSomeday(true);
      },
    });
  }

  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title={projectToEdit ? 'Edit project' : 'New project'}
      bare
    >
      <form onSubmit={handleSubmit} className={styles.form}>
        <div className={styles.head}>
          <div className={styles.iconWrap}>
            <button
              type="button"
              className={styles.iconButton}
              onClick={() => setShowEmojiPicker((v) => !v)}
              title="Choose icon"
              aria-label="Choose icon"
            >
              {icon}
            </button>
            {showEmojiPicker && (
              <EmojiPicker
                selectedEmoji={icon}
                onSelect={(selected) => {
                  setIcon(selected);
                  setShowEmojiPicker(false);
                }}
                onClose={() => setShowEmojiPicker(false)}
              />
            )}
          </div>
          <div className={styles.headText}>
            <input
              type="text"
              className={styles.nameInput}
              aria-label="Project name"
              placeholder="Project name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              autoFocus
              required
            />
            <input
              type="text"
              className={styles.descriptionInput}
              aria-label="Description"
              placeholder="Add a description"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
            />
          </div>
        </div>

        <div className={styles.properties}>
          {orderedAreaIds.length >= 2 && (
            <PropertyRow icon="area" label="Area">
              <DropdownMenu
                align="start"
                className={styles.menu}
                items={areaItems}
                trigger={
                  <ValueButton aria-label={`Area: ${area?.name ?? 'none'}`}>
                    {area?.icon || '📁'} {area?.name ?? 'Choose an area'}
                  </ValueButton>
                }
              />
            </PropertyRow>
          )}

          <PropertyRow icon="group" label="Views">
            <Popover
              align="start"
              variant="glass"
              className={styles.viewsMenu}
              trigger={<ValueButton aria-label={`Views: ${viewNames}`}>{viewNames}</ValueButton>}
            >
              <div role="group" aria-label="Available project views">
                {ALL_VIEWS.map((v) => {
                  const isSelected = selectedViews.includes(v.id);
                  const isDefault = defaultView === v.id;
                  const isOnlySelected = isSelected && selectedViews.length === 1;

                  return (
                    <div key={v.id} className={styles.viewRow}>
                      <button
                        type="button"
                        className={styles.viewToggle}
                        onClick={() => handleToggleViewSelection(v.id)}
                        disabled={isOnlySelected}
                        title={isOnlySelected ? 'At least one view must be enabled' : undefined}
                        aria-pressed={isSelected}
                      >
                        <span className={styles.viewTick}>{isSelected && <CheckIcon size={13} />}</span>
                        <span className={styles.viewIcon}>{renderViewIcon(v.id, 15)}</span>
                        <span>{v.label}</span>
                      </button>
                      {isSelected &&
                        (isDefault ? (
                          <span className={styles.viewDefault}>Default</span>
                        ) : (
                          <button
                            type="button"
                            className={styles.makeDefault}
                            onClick={() => setDefaultView(v.id)}
                            aria-label={`Make ${v.label} the default view`}
                          >
                            Make default
                          </button>
                        ))}
                    </div>
                  );
                })}
              </div>
            </Popover>
          </PropertyRow>

          {extras.includes('folder') && (
            <PropertyRow icon="folder" label="Folder">
              {isCreatingFolder ? (
                <>
                  <input
                    type="text"
                    className={styles.folderInput}
                    aria-label="Folder name"
                    placeholder="Folder name"
                    value={newFolderName}
                    onChange={(e) => setNewFolderName(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        handleQuickCreateFolder(e);
                      } else if (e.key === 'Escape') {
                        e.preventDefault();
                        e.stopPropagation();
                        setIsCreatingFolder(false);
                      }
                    }}
                    autoFocus
                  />
                  <button
                    type="button"
                    className={styles.textButton}
                    onClick={handleQuickCreateFolder}
                    disabled={!newFolderName.trim()}
                  >
                    Add
                  </button>
                  <button
                    type="button"
                    className={styles.textButton}
                    onClick={() => setIsCreatingFolder(false)}
                  >
                    Cancel
                  </button>
                </>
              ) : (
                <>
                  <DropdownMenu
                    align="start"
                    className={styles.menu}
                    items={folderItems}
                    trigger={
                      <ValueButton aria-label={`Folder: ${listGroupsById[groupId]?.name ?? 'No folder'}`}>
                        {listGroupsById[groupId]?.name ?? 'No folder'}
                      </ValueButton>
                    }
                  />
                  <button
                    type="button"
                    className={styles.textButton}
                    onClick={() => setIsCreatingFolder(true)}
                  >
                    New folder
                  </button>
                </>
              )}
            </PropertyRow>
          )}

          {extras.includes('keyResult') && (
            <PropertyRow icon="target" label="Key result">
              <KeyResultPickerPopover
                value={keyResultId}
                onChange={setKeyResultId}
                trigger={
                  <ValueButton>
                    {keyResult
                      ? `${objective?.title ? objective.title + ' › ' : ''}${keyResult.title}`
                      : 'None'}
                  </ValueButton>
                }
              />
            </PropertyRow>
          )}

          {extras.includes('color') && (
            <PropertyRow icon="colour" label="Colour">
              <div className={styles.swatches}>
                {PRESET_COLORS.map((c) => (
                  <button
                    key={c}
                    type="button"
                    className={`${styles.swatch} ${color === c ? styles.swatchActive : ''}`}
                    style={{ backgroundColor: c }}
                    onClick={() => setColor(c)}
                    aria-label={`Color ${c}`}
                    aria-pressed={color === c}
                  />
                ))}
              </div>
            </PropertyRow>
          )}

          {isSomedayEnabled && extras.includes('someday') && (
            <PropertyRow icon="someday" label="Someday">
              <label className={styles.checkRow}>
                <input
                  type="checkbox"
                  checked={isSomeday}
                  onChange={(e) => setIsSomeday(e.target.checked)}
                />
                Parked: on hold, hidden from active focus
              </label>
            </PropertyRow>
          )}

          {addItems.length > 0 && (
            <DropdownMenu
              align="start"
              className={styles.menu}
              items={addItems}
              trigger={
                <button type="button" className={styles.addButton}>
                  <ProjectMenuIcon name="plus" />
                  Add property
                </button>
              }
            />
          )}
        </div>

        <div className={styles.footer}>
          <span className={styles.hint}>{projectToEdit ? 'Enter to save' : 'Enter to create'}</span>
          <button
            type="button"
            className={styles.cancelBtn}
            onClick={() => onOpenChange(false)}
            disabled={isSubmitting}
          >
            Cancel
          </button>
          <button
            type="submit"
            className={styles.submitBtn}
            disabled={isSubmitting || !name.trim()}
          >
            {isSubmitting
              ? projectToEdit ? 'Saving...' : 'Creating...'
              : projectToEdit ? 'Save changes' : 'Create project'}
          </button>
        </div>
      </form>
    </Dialog>
  );
}

export default CreateProjectModal;
