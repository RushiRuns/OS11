import React from 'react';
import * as Menu from '@radix-ui/react-dropdown-menu';
import {
  clearFilter,
  clearSort,
  hasFilter,
  hasSort,
  type SortOption,
  type TaskFilterConfig,
} from '../../hooks/useFilteredTasks.js';
import { Button } from '../../components/Button/Button.js';
import { ProgressMark } from '../../components/ProgressMark/ProgressMark.js';
import { getRadixPortalContainer } from '../../components/primitives/portal.js';
import { useAreaStore } from '../../stores/areaStore.js';
import { useProjectStore } from '../../stores/projectStore.js';
import { useTagStore } from '../../stores/tagStore.js';
import { useTaskStore } from '../../stores/taskStore.js';
import { projectProgress } from '../sidebar/project-progress.js';
import menu from '../../components/primitives/DropdownMenu/DropdownMenu.module.css';
import header from './TaskListHeader.module.css';
import styles from './SortFilterMenu.module.css';

/** The columns asked for while the panel is open, chosen yet or not */
export interface SortFilterPanel {
  sort: boolean;
  filter: boolean;
}

interface SortFilterMenuProps {
  config: TaskFilterConfig;
  onChange: (config: TaskFilterConfig) => void;
  /** null while the panel is closed */
  panel: SortFilterPanel | null;
  onPanelChange: (panel: SortFilterPanel | null) => void;
  /** Filter rows that could not change this list: an area's own tasks have no project or other area */
  hidden?: ReadonlyArray<'project' | 'area'>;
}

const NOTHING_ASKED: SortFilterPanel = { sort: false, filter: false };

const SORT_OPTIONS: [SortOption, string][] = [
  ['manual', 'Manual'],
  ['due_date', 'Due date'],
  ['time', 'Time'],
  ['priority', 'Priority'],
  ['alphabetical', 'Title'],
  ['created_at', 'Date created'],
];

/** The two directions of each sort in plain words: first is 'asc', second 'desc' */
const DIRECTIONS: Record<Exclude<SortOption, 'manual'>, [string, string]> = {
  due_date: ['Earliest first', 'Latest first'],
  time: ['Earliest first', 'Latest first'],
  priority: ['Highest first', 'Lowest first'],
  alphabetical: ['A to Z', 'Z to A'],
  created_at: ['Newest first', 'Oldest first'],
};

const PRIORITIES: [number, string][] = [
  [4, 'Critical'],
  [3, 'High'],
  [2, 'Medium'],
  [1, 'Low'],
  [0, 'No priority'],
];

const ICONS = {
  sort: (
    <>
      <path d="m21 16-4 4-4-4" />
      <path d="M17 20V4" />
      <path d="m3 8 4-4 4 4" />
      <path d="M7 4v16" />
    </>
  ),
  filter: <path d="M22 3H2l8 9.46V19l4 2v-8.54L22 3z" />,
  both: <path d="M21 5h-7M10 5H3M21 12h-9M8 12H3M21 19h-5M12 19H3M14 3v4M8 10v4M16 17v4" />,
  check: <path d="M20 6 9 17l-5-5" />,
  flag: <path d="M4 22V4a1 1 0 0 1 1-1h13l-3 4.5L18 12H4" />,
  star: <path d="m12 3 2.8 5.7 6.2.9-4.5 4.4 1.1 6.2L12 17.3l-5.6 2.9 1.1-6.2L3 9.6l6.2-.9z" />,
  project: (
    <>
      <rect x="4" y="4" width="16" height="16" rx="3" />
      <path d="M12 4v16" />
    </>
  ),
  area: (
    <>
      <path d="m12 3 9 5-9 5-9-5z" />
      <path d="m3 13 9 5 9-5" />
    </>
  ),
  tag: <path d="M4 9h16M4 15h16M10 3 8 21M16 3l-2 18" />,
  chevron: <path d="m9 6 6 6-6 6" />,
};

function Icon({ name, size = 15, className }: { name: keyof typeof ICONS; size?: number; className?: string }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      {ICONS[name]}
    </svg>
  );
}

/** Picking a row leaves the panel open */
const keepOpen = (event: Event) => event.preventDefault();

const tick = (
  <Menu.ItemIndicator className={styles.tick}>
    <Icon name="check" className={styles.tickMark} />
  </Menu.ItemIndicator>
);

interface Choice {
  id: string;
  label: string;
  lead: React.ReactNode;
}

/** The rows of one flyout: tick as many as wanted */
function TickRows({
  choices,
  chosen,
  onChange,
}: {
  choices: Choice[];
  chosen: string[];
  onChange: (ids: string[]) => void;
}) {
  return (
    <>
      {choices.map((choice) => (
        <Menu.CheckboxItem
          key={choice.id}
          className={menu.item}
          checked={chosen.includes(choice.id)}
          onCheckedChange={(on) =>
            onChange(on ? [...chosen, choice.id] : chosen.filter((id) => id !== choice.id))
          }
          onSelect={keepOpen}
          title={choice.label}
        >
          {choice.lead}
          <span className={styles.name}>{choice.label}</span>
          {tick}
        </Menu.CheckboxItem>
      ))}
    </>
  );
}

const nothing = (text: string) => <Menu.Label className={menu.heading}>{text}</Menu.Label>;

function ProjectChoices({ chosen, onChange }: { chosen: string[]; onChange: (ids: string[]) => void }) {
  const projectsById = useProjectStore((s) => s.projectsById);
  const areasById = useAreaStore((s) => s.areasById);
  const tasksById = useTaskStore((s) => s.tasksById);

  const progress = projectProgress(Object.values(tasksById));
  const projects = Object.values(projectsById)
    .filter((p) => p.status !== 'archived')
    .sort((a, b) => a.sort_order - b.sort_order);
  const areas = Object.values(areasById).sort((a, b) => a.sort_order - b.sort_order);

  const choice = (p: (typeof projects)[number]): Choice => ({
    id: p.id,
    label: p.name,
    lead: <ProgressMark progress={progress[p.id] ?? 0} />,
  });

  // Under their area, as in the sidebar. With one area or none there is nothing to tell apart.
  const sections =
    areas.length > 1
      ? [
          ...areas.map((area) => ({ key: area.id, title: area.name, list: projects.filter((p) => p.area_id === area.id) })),
          { key: 'no-area', title: 'No area', list: projects.filter((p) => !p.area_id || !areasById[p.area_id]) },
        ]
      : [{ key: 'all', title: '', list: projects }];

  if (projects.length === 0) return nothing('No projects');
  return (
    <>
      {sections
        .filter((section) => section.list.length > 0)
        .map((section) => (
          <Menu.Group key={section.key}>
            {section.title && <Menu.Label className={menu.heading}>{section.title}</Menu.Label>}
            <TickRows choices={section.list.map(choice)} chosen={chosen} onChange={onChange} />
          </Menu.Group>
        ))}
    </>
  );
}

/** A filter row that opens its own list beside the panel */
function FlyRow({
  icon,
  label,
  chosen,
  names,
  children,
}: {
  icon: keyof typeof ICONS;
  label: string;
  chosen: string[];
  names: (id: string) => string | undefined;
  children: React.ReactNode;
}) {
  const note = chosen.length === 0 ? null : (chosen.length === 1 && names(chosen[0])) || `${chosen.length} chosen`;
  return (
    <Menu.Sub>
      <Menu.SubTrigger className={`${menu.item} ${styles.flyRow}`}>
        <Icon name={icon} />
        <span>{label}</span>
        <span className={styles.chosen}>{note}</span>
        <Icon name="chevron" size={14} />
      </Menu.SubTrigger>
      <Menu.Portal container={getRadixPortalContainer()}>
        <Menu.SubContent className={`${menu.content} ${styles.flyout}`} sideOffset={10} alignOffset={-7}>
          {children}
        </Menu.SubContent>
      </Menu.Portal>
    </Menu.Sub>
  );
}

function SortColumn({
  config,
  onPick,
  onClear,
}: {
  config: TaskFilterConfig;
  onPick: (config: TaskFilterConfig) => void;
  onClear: () => void;
}) {
  return (
    <div className={styles.column}>
      <Menu.Label className={menu.heading}>Sort by</Menu.Label>
      <Menu.RadioGroup
        value={config.sortBy}
        onValueChange={(value) => onPick({ ...config, sortBy: value as SortOption, sortDirection: 'asc' })}
      >
        {SORT_OPTIONS.map(([id, label]) => (
          <Menu.RadioItem key={id} value={id} className={menu.item} onSelect={keepOpen}>
            <span className={styles.name}>{label}</span>
            {tick}
          </Menu.RadioItem>
        ))}
      </Menu.RadioGroup>
      {config.sortBy !== 'manual' && (
        <>
          <Menu.Separator className={menu.separator} />
          <Menu.RadioGroup
            value={config.sortDirection}
            onValueChange={(value) => onPick({ ...config, sortDirection: value === 'desc' ? 'desc' : 'asc' })}
          >
            {DIRECTIONS[config.sortBy].map((label, index) => (
              <Menu.RadioItem
                key={label}
                value={index === 0 ? 'asc' : 'desc'}
                className={menu.item}
                onSelect={keepOpen}
              >
                <span className={styles.name}>{label}</span>
                {tick}
              </Menu.RadioItem>
            ))}
          </Menu.RadioGroup>
          <Menu.Separator className={menu.separator} />
          <Menu.Item
            className={`${menu.item} ${styles.clear}`}
            onSelect={(event) => {
              keepOpen(event);
              onClear();
            }}
          >
            Clear sort
          </Menu.Item>
        </>
      )}
    </div>
  );
}

function FilterColumn({
  config,
  onPick,
  onClear,
  hidden,
}: {
  config: TaskFilterConfig;
  onPick: (config: TaskFilterConfig) => void;
  onClear: () => void;
  hidden: ReadonlyArray<'project' | 'area'>;
}) {
  const projectsById = useProjectStore((s) => s.projectsById);
  const areasById = useAreaStore((s) => s.areasById);
  const tagsById = useTagStore((s) => s.tagsById);
  const { projectIds = [], areaIds = [], tagIds = [] } = config;

  const areas = Object.values(areasById).sort((a, b) => a.sort_order - b.sort_order);
  const tags = Object.values(tagsById);

  return (
    <div className={styles.column}>
      <Menu.Label className={menu.heading}>Show priority</Menu.Label>
      <Menu.RadioGroup
        value={String(config.priorityFilter ?? 'any')}
        onValueChange={(value) => onPick({ ...config, priorityFilter: value === 'any' ? null : Number(value) })}
      >
        <Menu.RadioItem value="any" className={menu.item} onSelect={keepOpen}>
          <span className={styles.slot} />
          <span className={styles.name}>Any priority</span>
          {tick}
        </Menu.RadioItem>
        {PRIORITIES.map(([level, label]) => (
          <Menu.RadioItem key={level} value={String(level)} className={menu.item} onSelect={keepOpen}>
            {level > 0 ? <Icon name="flag" className={styles[`priority${level}`]} /> : <span className={styles.slot} />}
            <span className={styles.name}>{label}</span>
            {tick}
          </Menu.RadioItem>
        ))}
      </Menu.RadioGroup>
      <Menu.Separator className={menu.separator} />
      <Menu.CheckboxItem
        className={menu.item}
        checked={config.starredOnly}
        onCheckedChange={(on) => onPick({ ...config, starredOnly: on === true })}
        onSelect={keepOpen}
      >
        <Icon name="star" className={styles.star} />
        <span className={styles.name}>Starred only</span>
        {tick}
      </Menu.CheckboxItem>
      <Menu.Separator className={menu.separator} />
      {!hidden.includes('project') && (
        <FlyRow icon="project" label="Project" chosen={projectIds} names={(id) => projectsById[id]?.name}>
          <ProjectChoices chosen={projectIds} onChange={(ids) => onPick({ ...config, projectIds: ids })} />
        </FlyRow>
      )}
      {!hidden.includes('area') && (
        <FlyRow icon="area" label="Area" chosen={areaIds} names={(id) => areasById[id]?.name}>
          {areas.length === 0 ? (
            nothing('No areas')
          ) : (
            <TickRows
              choices={areas.map((area) => ({ id: area.id, label: area.name, lead: <Icon name="area" /> }))}
              chosen={areaIds}
              onChange={(ids) => onPick({ ...config, areaIds: ids })}
            />
          )}
        </FlyRow>
      )}
      <FlyRow icon="tag" label="Tag" chosen={tagIds} names={(id) => tagsById[id]?.name}>
        {tags.length === 0 ? (
          nothing('No tags')
        ) : (
          <TickRows
            choices={tags.map((tag) => ({
              id: tag.id,
              label: tag.name,
              lead: (
                // The colour is the tag's own, saved with it
                <b className={styles.hash} style={{ color: tag.color ?? 'var(--tag-gray)' }} aria-hidden="true">
                  #
                </b>
              ),
            }))}
            chosen={tagIds}
            onChange={(ids) => onPick({ ...config, tagIds: ids })}
          />
        )}
      </FlyRow>
      {hasFilter(config) && (
        <>
          <Menu.Separator className={menu.separator} />
          <Menu.Item
            className={`${menu.item} ${styles.clear}`}
            onSelect={(event) => {
              keepOpen(event);
              onClear();
            }}
          >
            Clear filter
          </Menu.Item>
        </>
      )}
    </div>
  );
}

/**
 * The header's sort and filter button. It is there only while a list is sorted or filtered,
 * or while the panel asked for from the three dots is open.
 */
export function SortFilterMenu({
  config,
  onChange,
  panel,
  onPanelChange,
  hidden = [],
}: SortFilterMenuProps): React.ReactElement | null {
  const asked = panel ?? NOTHING_ASKED;
  const showSort = hasSort(config) || asked.sort;
  const showFilter = hasFilter(config) || asked.filter;
  if (!showSort && !showFilter) return null;

  const kind = showSort && showFilter ? 'both' : showSort ? 'sort' : 'filter';
  const label = { sort: 'Sort', filter: 'Filter', both: 'Sort and filter' }[kind];
  const open = panel !== null;
  const applied = hasSort(config) || hasFilter(config);

  // A column picked from stays until the panel closes; a cleared one goes at once
  const pick = (column: keyof SortFilterPanel) => (next: TaskFilterConfig) => {
    onChange(next);
    onPanelChange({ ...asked, [column]: true });
  };
  const clear = (column: keyof SortFilterPanel, next: TaskFilterConfig) => {
    onChange(next);
    const rest = { ...asked, [column]: false };
    onPanelChange(rest.sort || rest.filter || hasSort(next) || hasFilter(next) ? rest : null);
  };

  return (
    <Menu.Root open={open} onOpenChange={(next) => onPanelChange(next ? NOTHING_ASKED : null)}>
      <Menu.Trigger asChild>
        <Button
          variant="ghost"
          size="sm"
          className={`${header.iconBtn} ${open ? header.iconBtnOn : applied ? header.iconBtnApplied : ''}`}
          aria-label={label}
          title={label}
        >
          <Icon name={kind} size={19} />
        </Button>
      </Menu.Trigger>
      <Menu.Portal container={getRadixPortalContainer()}>
        <Menu.Content className={`${menu.content} ${styles.panel}`} align="end" sideOffset={4}>
          {showSort && (
            <SortColumn config={config} onPick={pick('sort')} onClear={() => clear('sort', clearSort(config))} />
          )}
          {showFilter && (
            <FilterColumn
              config={config}
              hidden={hidden}
              onPick={pick('filter')}
              onClear={() => clear('filter', clearFilter(config))}
            />
          )}
        </Menu.Content>
      </Menu.Portal>
    </Menu.Root>
  );
}

export default SortFilterMenu;
