import React from 'react';
import groups from './Groups.module.css';

interface GroupActionsProps {
  /** Adds a task to this group */
  onAdd?: () => void;
  /** Rename, hide and reset, for a section of the user's own */
  section?: {
    renameLabel: string;
    hideLabel: string;
    canHide: boolean;
    onRename: () => void;
    onHide?: () => void;
    onReset?: () => void;
  };
}

function Icon({ path }: { path: string }): React.ReactElement {
  return (
    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={path} />
    </svg>
  );
}

/** The buttons under a group's name. Using one does not open or close the group. */
export function GroupActions({ onAdd, section }: GroupActionsProps): React.ReactElement {
  return (
    <div
      className={groups.groupActions}
      onClick={(e) => e.stopPropagation()}
      onKeyDown={(e) => e.stopPropagation()}
    >
      {onAdd && (
        <button type="button" className={groups.groupActionBtn} title="Add a task" aria-label="Add a task" onClick={onAdd}>
          <Icon path="M12 5v14M5 12h14" />
        </button>
      )}
      {section && (
        <>
          <button
            type="button"
            className={groups.groupActionBtn}
            title={section.renameLabel}
            aria-label={section.renameLabel}
            onClick={section.onRename}
          >
            <Icon path="M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z" />
          </button>
          <button
            type="button"
            className={groups.groupActionBtn}
            title={
              section.canHide
                ? section.hideLabel
                : 'Cannot hide a section with active tasks. Move or complete tasks first.'
            }
            aria-label={section.hideLabel}
            disabled={!section.canHide}
            onClick={section.onHide}
          >
            <Icon path="M3 3l18 18M10.6 5.1A10 10 0 0 1 12 5c6 0 10 7 10 7a17 17 0 0 1-3 3.7M6.6 6.6C3.8 8.4 2 12 2 12s4 7 10 7a10 10 0 0 0 5.4-1.6M9.9 9.9a3 3 0 0 0 4.2 4.2" />
          </button>
          {section.onReset && (
            <button
              type="button"
              className={groups.groupActionBtn}
              title="Reset to group default"
              aria-label="Reset to group default"
              onClick={section.onReset}
            >
              <Icon path="M3 12a9 9 0 1 0 3-6.7L3 8M3 3v5h5" />
            </button>
          )}
        </>
      )}
    </div>
  );
}
