import React, { useEffect, useMemo, useState } from 'react';
import { Dialog } from '../../components/primitives/Dialog/Dialog.js';
import { Checkbox } from '../../components/Checkbox/Checkbox.js';
import { useAreaStore } from '../../stores/areaStore.js';
import { useProjectStore } from '../../stores/projectStore.js';
import { useTagStore } from '../../stores/tagStore.js';
import { useTaskStore } from '../../stores/taskStore.js';
import { formatForDisplay, toISODate } from '@shared/utils/date.js';
import { readImportText, type ImportTaskDraft } from '@shared/utils/import-text-reader.js';
import { IMPORT_TEXT_RULES } from '@shared/utils/import-text-rules.js';
import { saveImportDrafts, type ImportDestination } from './importTextSave.js';
// The window is built like the New area window
import frame from '../projects/CreateProjectModal.module.css';
import baseStyles from './SettingsView.module.css';
import styles from './ImportTextModal.module.css';

const MAX_ROWS = 300;
const PRIORITY_NAMES = ['', 'Low', 'Medium', 'High', 'Critical'];
const PRIORITY_CLASSES = ['', 'priorityLow', 'priorityMedium', 'priorityHigh', 'priorityCritical'];

interface ImportTextModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onImported: (count: number) => void;
}

function parseDestination(value: string): ImportDestination {
  if (value.startsWith('area:')) return { kind: 'area', id: value.slice(5) };
  if (value.startsWith('project:')) return { kind: 'project', id: value.slice(8) };
  return { kind: 'inbox' };
}

export function ImportTextModal({
  open,
  onOpenChange,
  onImported,
}: ImportTextModalProps): React.ReactElement {
  const areasById = useAreaStore((s) => s.areasById);
  const orderedAreaIds = useAreaStore((s) => s.orderedAreaIds);
  const projectsById = useProjectStore((s) => s.projectsById);
  const tagsById = useTagStore((s) => s.tagsById);

  const [text, setText] = useState('');
  const [unticked, setUnticked] = useState<Set<number>>(new Set());
  const [saved, setSaved] = useState<Map<number, string>>(new Map());
  const [destination, setDestination] = useState('inbox');
  const [showRules, setShowRules] = useState(false);
  const [copied, setCopied] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setText('');
    setUnticked(new Set());
    setSaved(new Map());
    setDestination('inbox');
    setShowRules(false);
    setCopied(false);
    setSaving(false);
    setError(null);
    void useTagStore.getState().loadTags();
  }, [open]);

  useEffect(() => {
    if (!copied) return;
    const timer = window.setTimeout(() => setCopied(false), 2000);
    return () => window.clearTimeout(timer);
  }, [copied]);

  const areas = orderedAreaIds.map((id) => areasById[id]).filter(Boolean);
  const projects = useMemo(
    () =>
      Object.values(projectsById)
        .filter((p) => p.status === 'active')
        .sort((a, b) => a.sort_order - b.sort_order),
    [projectsById]
  );
  const knownTags = useMemo(
    () => new Set(Object.values(tagsById).map((t) => t.name.toLowerCase())),
    [tagsById]
  );

  const read = useMemo(() => readImportText(text, toISODate()), [text]);

  const allLines = useMemo(() => {
    const lines: number[] = [];
    for (const task of read.tasks) {
      lines.push(task.line);
      for (const sub of task.subtasks) lines.push(sub.line);
    }
    return lines;
  }, [read]);

  const warningsByLine = useMemo(() => {
    const map = new Map<number, string[]>();
    for (const w of read.warnings) map.set(w.line, [...(map.get(w.line) ?? []), w.message]);
    return map;
  }, [read]);

  const taskLines = useMemo(() => new Set(allLines), [allLines]);
  const skipped = read.warnings.filter((w) => !taskLines.has(w.line));

  const ticked = new Set(allLines.filter((line) => !unticked.has(line)));
  const selectedCount = allLines.filter((line) => ticked.has(line) && !saved.has(line)).length;
  const tooMany = allLines.length > MAX_ROWS;

  const handleTextChange = (value: string) => {
    setText(value);
    setUnticked(new Set());
    setError(null);
  };

  const toggle = (draft: ImportTaskDraft, checked: boolean) => {
    setUnticked((previous) => {
      const next = new Set(previous);
      const lines = [draft.line, ...draft.subtasks.map((s) => s.line)];
      for (const line of lines) {
        if (checked) next.delete(line);
        else next.add(line);
      }
      return next;
    });
  };

  const copyRules = async () => {
    try {
      await navigator.clipboard.writeText(IMPORT_TEXT_RULES);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving || selectedCount === 0 || tooMany) return;

    setSaving(true);
    setError(null);
    const tagState = useTagStore.getState();
    const result = await saveImportDrafts(
      read.tasks,
      parseDestination(destination),
      { ticked, alreadySaved: saved },
      {
        createTask: useTaskStore.getState().createTask,
        createTag: (name) => tagState.createTag({ name }),
        addTagToTask: tagState.addTagToTask,
        existingTags: Object.values(tagState.tagsById),
      },
      Date.now()
    );

    const nextSaved = new Map(saved);
    for (const item of result.saved) nextSaved.set(item.line, item.id);
    setSaved(nextSaved);
    setSaving(false);

    if (result.failure) {
      const total = selectedCount + saved.size;
      setError(
        `Imported ${nextSaved.size} of ${total}. Stopped at line ${result.failure.line}: ${result.failure.message}`
      );
      return;
    }
    onImported(nextSaved.size);
    onOpenChange(false);
  };

  const renderRow = (draft: ImportTaskDraft, parent: ImportTaskDraft | null) => {
    const isSaved = saved.has(draft.line);
    const warnings = warningsByLine.get(draft.line) ?? [];
    const newTags = draft.tagNames.filter((name) => !knownTags.has(name.toLowerCase()));
    return (
      <div key={draft.line} className={parent ? styles.subRow : styles.row}>
        <div className={styles.check}>
          <Checkbox
            checked={ticked.has(draft.line) && !isSaved}
            onChange={(checked) => toggle(draft, checked)}
            ariaLabel={`Import ${draft.title}`}
            disabled={saving || isSaved}
          />
        </div>
        <div className={styles.rowBody}>
          <div className={styles.rowTitle}>
            <span className={styles.titleText}>{draft.title}</span>
            {isSaved && <span className={styles.savedLabel}>Imported</span>}
          </div>
          {(draft.priority > 0 || draft.tagNames.length > 0 || draft.dueDate) && (
            <div className={styles.meta}>
              {draft.priority > 0 && (
                <span className={styles.chip}>
                  <span className={`${styles.dot} ${styles[PRIORITY_CLASSES[draft.priority]]}`} />
                  {PRIORITY_NAMES[draft.priority]}
                </span>
              )}
              {draft.dueDate && <span className={styles.chip}>{formatForDisplay(draft.dueDate)}</span>}
              {draft.tagNames.map((name) => (
                <span key={name} className={styles.chip}>
                  #{name}
                  {newTags.includes(name) && <span className={styles.newTag}>New tag</span>}
                </span>
              ))}
            </div>
          )}
          {draft.note && <div className={styles.note}>{draft.note}</div>}
          {warnings.map((message) => (
            <div key={message} className={styles.warning}>
              Line {draft.line}: {message}
            </div>
          ))}
        </div>
      </div>
    );
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!saving) onOpenChange(next);
      }}
      title="Import tasks from text"
      className={styles.window}
      bare
    >
      <form onSubmit={handleSubmit} className={frame.form}>
        <div className={frame.head}>
          <div className={frame.headText}>
            <span className={styles.title}>Import tasks from text</span>
            <span className={styles.about}>Write one task per line, starting with &ldquo;- &rdquo;</span>
          </div>
          <button
            type="button"
            className={frame.textButton}
            onClick={() => setShowRules((previous) => !previous)}
            aria-expanded={showRules}
          >
            How to write tasks
          </button>
        </div>

        <div className={frame.properties}>
          {showRules && (
            <div className={styles.rules}>
              <pre className={styles.rulesText}>{IMPORT_TEXT_RULES}</pre>
              <button type="button" className={frame.textButton} onClick={copyRules}>
                {copied ? 'Copied' : 'Copy rules'}
              </button>
            </div>
          )}

          <textarea
            className={styles.textarea}
            aria-label="Tasks to import"
            placeholder="Paste your list here"
            value={text}
            onChange={(e) => handleTextChange(e.target.value)}
            readOnly={saving || saved.size > 0}
            rows={8}
            autoFocus
          />

          <div className={styles.preview}>
            {!text.trim() && (
              <div className={styles.empty}>Paste your list above. Each task starts with &ldquo;- &rdquo;.</div>
            )}
            {text.trim() && read.tasks.length === 0 && <div className={styles.empty}>No tasks found</div>}
            {read.tasks.map((task) => (
              <React.Fragment key={task.line}>
                {renderRow(task, null)}
                {task.subtasks.map((sub) => renderRow(sub, task))}
              </React.Fragment>
            ))}
            {skipped.length > 0 && (
              <div className={styles.skipped}>
                <div className={styles.skippedTitle}>Skipped</div>
                {skipped.map((w) => (
                  <div key={`${w.line}-${w.message}`} className={styles.warning}>
                    Line {w.line}: {w.message}
                  </div>
                ))}
              </div>
            )}
          </div>

          {tooMany && (
            <div className={styles.warning}>Too many tasks (max {MAX_ROWS}). Split your text.</div>
          )}
          {error && (
            <div className={styles.error} role="alert">
              {error}
            </div>
          )}
        </div>

        <div className={frame.footer}>
          <span className={frame.hint}>
            {selectedCount} {selectedCount === 1 ? 'task' : 'tasks'} selected
          </span>
          <select
            className={baseStyles.selectInput}
            aria-label="Move to"
            value={destination}
            onChange={(e) => setDestination(e.target.value)}
            disabled={saving}
          >
            <option value="inbox">Inbox</option>
            {areas.length > 0 && (
              <optgroup label="Areas">
                {areas.map((area) => (
                  <option key={area.id} value={`area:${area.id}`}>
                    {area.name}
                  </option>
                ))}
              </optgroup>
            )}
            {projects.length > 0 && (
              <optgroup label="Projects">
                {projects.map((project) => (
                  <option key={project.id} value={`project:${project.id}`}>
                    {project.name}
                  </option>
                ))}
              </optgroup>
            )}
          </select>
          <button
            type="button"
            className={frame.cancelBtn}
            onClick={() => onOpenChange(false)}
            disabled={saving}
          >
            Cancel
          </button>
          <button
            type="submit"
            className={frame.submitBtn}
            disabled={saving || selectedCount === 0 || tooMany}
          >
            {saving
              ? 'Importing...'
              : selectedCount > 0
                ? `Import ${selectedCount} ${selectedCount === 1 ? 'task' : 'tasks'}`
                : 'Import'}
          </button>
        </div>
      </form>
    </Dialog>
  );
}

export default ImportTextModal;
