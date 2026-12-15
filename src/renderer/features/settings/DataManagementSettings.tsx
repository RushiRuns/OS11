import React, { useState, useEffect } from 'react';
import { format as formatDate } from 'date-fns';
import { invoke, on } from '../../services/ipc.js';
import { IPC } from '@shared/ipc-channels.js';
import type {
  BackupInfo,
  BackupSettings,
  ExportFormat,
  ImportFormat,
  ImportProgress,
  ImportResult,
  List,
} from '@shared/types/index.js';
import { ImportTextModal } from './ImportTextModal.js';
import { SettingSwitch } from './SettingSwitch.js';
import baseStyles from './SettingsView.module.css';
import styles from './DataManagementSettings.module.css';

/** A deep folder is shown from its last four names; the full folder is in the tooltip. */
function shortFolder(folder: string): string {
  const names = folder.split(/[\\/]/).filter(Boolean);
  return names.length > 5 ? `...\\${names.slice(-4).join('\\')}` : folder;
}

const EXPORTS: { format: ExportFormat; label: string }[] = [
  { format: 'json', label: 'JSON (full)' },
  { format: 'csv', label: 'CSV' },
  { format: 'markdown', label: 'Markdown' },
  { format: 'attachments_zip', label: 'Attachments (ZIP)' },
  { format: 'print_pdf', label: 'Print / PDF' },
];

/** The export and backup messages say "failed" or "error" when something went wrong. */
function messageClass(message: string): string {
  return /^(Export error|Backup failed|Restore failed)/.test(message)
    ? baseStyles.errorMessage
    : baseStyles.doneMessage;
}

export function DataManagementSettings(): React.ReactElement {
  // Export states
  const [exportLoading, setExportLoading] = useState(false);
  const [exportStatus, setExportStatus] = useState<string | null>(null);

  // Import states
  const [textImportOpen, setTextImportOpen] = useState(false);
  const [textImportMessage, setTextImportMessage] = useState<string | null>(null);
  const [importFormat, setImportFormat] = useState<ImportFormat>('os11_json');
  const [selectedFile, setSelectedFile] = useState<{ filePath: string; fileName: string; content: string } | null>(null);
  const [targetListId, setTargetListId] = useState<string>('list_inbox');
  const [lists, setLists] = useState<List[]>([]);
  const [importing, setImporting] = useState(false);
  const [importProgress, setImportProgress] = useState<ImportProgress | null>(null);
  const [importResult, setImportResult] = useState<ImportResult | null>(null);

  // Backup states
  const [backupSettings, setBackupSettings] = useState<BackupSettings>({
    autoBackupEnabled: true,
    backupFolder: '',
    retentionCount: 7,
  });
  const [backups, setBackups] = useState<BackupInfo[]>([]);
  const [backupLoading, setBackupLoading] = useState(false);
  const [backupStatus, setBackupStatus] = useState<string | null>(null);

  useEffect(() => {
    loadLists();
    loadBackups();
    loadBackupSettings();

    // Listen for import progress updates
    const unsubscribe = on(IPC.IMPORT.PROGRESS, (_event, progress) => {
      setImportProgress(progress as ImportProgress);
    });

    return () => {
      unsubscribe();
    };
  }, []);

  const loadLists = async () => {
    try {
      const res = await invoke<List[]>(IPC.LISTS.GET_ALL);
      if (res) {
        setLists(res.filter((l) => !l.is_smart));
      }
    } catch {
      // ignore
    }
  };

  const loadBackups = async () => {
    try {
      const list = await invoke<BackupInfo[]>(IPC.BACKUP.LIST);
      if (list) setBackups(list);
    } catch {
      // ignore
    }
  };

  const loadBackupSettings = async () => {
    try {
      const settings = await invoke<BackupSettings>(IPC.BACKUP.GET_SETTINGS);
      if (settings) setBackupSettings(settings);
    } catch {
      // ignore
    }
  };

  // ---------------- Export Handlers ----------------
  const handleExport = async (format: ExportFormat) => {
    setExportLoading(true);
    setExportStatus(null);
    try {
      if (format === 'print_pdf') {
        const html = await invoke<string>(IPC.EXPORT.PRINT_PDF);
        const win = window.open('', '_blank');
        if (win) {
          win.document.write(html);
          win.document.close();
          win.focus();
          win.print();
        }
        setExportStatus('Print window opened.');
        setExportLoading(false);
        return;
      }

      const destPath = await invoke<string | null>(IPC.EXPORT.SELECT_DESTINATION, format);
      if (!destPath) {
        setExportLoading(false);
        return;
      }

      if (format === 'json') {
        await invoke(IPC.EXPORT.JSON, { destinationPath: destPath, format: 'json' });
      } else if (format === 'csv') {
        await invoke(IPC.EXPORT.CSV, { destinationPath: destPath, format: 'csv' });
      } else if (format === 'markdown') {
        await invoke(IPC.EXPORT.MARKDOWN, { destinationPath: destPath, format: 'markdown' });
      } else if (format === 'attachments_zip') {
        await invoke(IPC.EXPORT.ATTACHMENTS, destPath);
      }

      setExportStatus(`Successfully exported to ${destPath}`);
    } catch (err: unknown) {
      setExportStatus(`Export error: ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setExportLoading(false);
    }
  };

  // ---------------- Import Handlers ----------------
  const handlePickImportFile = async () => {
    try {
      const fileData = await invoke<{ filePath: string; fileName: string; content: string } | null>(
        IPC.IMPORT.SELECT_FILE,
        importFormat
      );
      if (fileData) {
        setSelectedFile(fileData);
        setImportResult(null);
        setImportProgress(null);
      }
    } catch (err: unknown) {
      alert(`Could not select file: ${err instanceof Error ? err.message : String(err)}`);
    }
  };

  const handleExecuteImport = async () => {
    if (!selectedFile) return;
    setImporting(true);
    setImportResult(null);
    try {
      const result = await invoke<ImportResult>(IPC.IMPORT.EXECUTE, {
        format: importFormat,
        content: selectedFile.content,
        targetListId,
      });
      setImportResult(result);
    } catch (err: unknown) {
      setImportResult({
        success: false,
        importedTasks: 0,
        importedLists: 0,
        importedProjects: 0,
        importedTags: 0,
        error: err instanceof Error ? err.message : String(err),
      });
    } finally {
      setImporting(false);
      loadLists();
    }
  };

  // ---------------- Backup Handlers ----------------
  const handleToggleAutoBackup = async () => {
    const updated = !backupSettings.autoBackupEnabled;
    const newSettings = await invoke<BackupSettings>(IPC.BACKUP.SET_SETTINGS, {
      autoBackupEnabled: updated,
    });
    setBackupSettings(newSettings);
  };

  const handleChangeRetention = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = parseInt(e.target.value, 10);
    if (!isNaN(val) && val >= 1) {
      const newSettings = await invoke<BackupSettings>(IPC.BACKUP.SET_SETTINGS, {
        retentionCount: val,
      });
      setBackupSettings(newSettings);
    }
  };

  const handleSelectBackupFolder = async () => {
    try {
      const chosen = await invoke<string | null>(IPC.BACKUP.SELECT_FOLDER);
      if (chosen) {
        const newSettings = await invoke<BackupSettings>(IPC.BACKUP.SET_SETTINGS, {
          backupFolder: chosen,
        });
        setBackupSettings(newSettings);
        loadBackups();
      }
    } catch (err: unknown) {
      alert(`Folder error: ${err instanceof Error ? err.message : String(err)}`);
    }
  };

  const handleCreateManualBackup = async () => {
    setBackupLoading(true);
    setBackupStatus(null);
    try {
      const backup = await invoke<BackupInfo>(IPC.BACKUP.CREATE);
      setBackupStatus(`Created backup: ${backup.fileName}`);
      loadBackups();
      loadBackupSettings();
    } catch (err: unknown) {
      setBackupStatus(`Backup failed: ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setBackupLoading(false);
    }
  };

  const handleRestoreBackup = async (filePath?: string) => {
    if (!confirm('Restoring will import records from the backup archive. Proceed?')) {
      return;
    }
    setBackupLoading(true);
    setBackupStatus(null);
    try {
      const res = await invoke<{ success: boolean; message?: string; error?: string }>(
        IPC.BACKUP.RESTORE,
        filePath
      );
      if (res.success) {
        setBackupStatus(res.message || 'Backup restored successfully.');
      } else {
        setBackupStatus(`Restore failed: ${res.error}`);
      }
    } catch (err: unknown) {
      setBackupStatus(`Restore failed: ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setBackupLoading(false);
    }
  };

  return (
    <div className={baseStyles.containerWrapper}>
      <header className={baseStyles.sectionHeader}>
        <h2 className={baseStyles.sectionTitle}>Data &amp; Backup</h2>
        <p className={baseStyles.sectionDesc}>Export, import and automatic backups</p>
      </header>

      {/* 1. EXPORT SECTION */}
      <section className={baseStyles.settingGroup}>
        <div className={baseStyles.groupTitle}>Export</div>
        <div className={styles.buttonRow}>
          {EXPORTS.map(({ format, label }) => (
            <button
              key={format}
              type="button"
              className={baseStyles.rowButton}
              disabled={exportLoading}
              onClick={() => handleExport(format)}
            >
              {label}
            </button>
          ))}
        </div>

        {exportStatus && (
          <div className={messageClass(exportStatus)}>{exportStatus}</div>
        )}
      </section>

      {/* 2. IMPORT SECTION */}
      <section className={baseStyles.settingGroup}>
        <div className={baseStyles.groupTitle}>Import</div>
        <div className={baseStyles.settingRow}>
          <div className={baseStyles.settingInfo}>
            <span className={baseStyles.settingLabel}>Import from text</span>
            <span className={baseStyles.settingDescription}>
              Paste a list of tasks, or one written by an AI
            </span>
          </div>
          <button type="button" className={baseStyles.rowButton} onClick={() => setTextImportOpen(true)}>
            Paste text
          </button>
        </div>
        {textImportMessage && <div className={baseStyles.doneMessage}>{textImportMessage}</div>}
        <ImportTextModal
          open={textImportOpen}
          onOpenChange={setTextImportOpen}
          onImported={(count) =>
            setTextImportMessage(`Imported ${count} ${count === 1 ? 'task' : 'tasks'}.`)
          }
        />
        <div className={baseStyles.settingRow}>
          <div className={baseStyles.settingInfo}>
            <span className={baseStyles.settingLabel}>Import from</span>
            <span className={baseStyles.settingDescription}>
              Tasks, tags and projects
            </span>
          </div>
          <select
            className={baseStyles.selectInput}
            aria-label="Import from"
            value={importFormat}
            onChange={(e) => {
              setImportFormat(e.target.value as ImportFormat);
              setSelectedFile(null);
              setImportResult(null);
            }}
          >
            <option value="os11_json">OS11 JSON export</option>
            <option value="todoist_json">Todoist JSON</option>
            <option value="ms_todo_csv">Microsoft To Do (CSV)</option>
            <option value="notion_csv">Notion database (CSV)</option>
          </select>
        </div>

        {importFormat !== 'os11_json' && (
          <div className={baseStyles.settingRow}>
            <div className={baseStyles.settingInfo}>
              <span className={baseStyles.settingLabel}>Target list</span>
              <span className={baseStyles.settingDescription}>
                Imported tasks go to this list
              </span>
            </div>
            <select
              className={baseStyles.selectInput}
              aria-label="Target list"
              value={targetListId}
              onChange={(e) => setTargetListId(e.target.value)}
            >
              <option value="list_inbox">Inbox</option>
              {lists.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.name}
                </option>
              ))}
            </select>
          </div>
        )}

        <div className={styles.filePickBox}>
          <div className={styles.fileDetails}>
            <span className={styles.fileName}>
              {selectedFile ? selectedFile.fileName : 'No file selected'}
            </span>
            <span className={styles.fileMeta}>
              {selectedFile ? `${Math.round(selectedFile.content.length / 1024)} KB` : 'Choose a file to import'}
            </span>
          </div>
          <div className={styles.buttonRow}>
            <button type="button" className={baseStyles.rowButton} onClick={handlePickImportFile}>
              Select file
            </button>
            {selectedFile && (
              <button
                type="button"
                className={styles.solidButton}
                disabled={importing}
                onClick={handleExecuteImport}
              >
                {importing ? 'Importing...' : 'Start import'}
              </button>
            )}
          </div>
        </div>

        {importProgress && importing && (
          <div className={styles.progressBarContainer}>
            <div className={styles.progressBarTrack}>
              <div
                className={styles.progressBarFill}
                style={{
                  width: `${importProgress.total > 0 ? (importProgress.current / importProgress.total) * 100 : 0}%`,
                }}
              />
            </div>
            <span className={styles.progressText}>
              {importProgress.message} ({importProgress.current} / {importProgress.total})
            </span>
          </div>
        )}

        {importResult && (
          <div className={importResult.success ? baseStyles.doneMessage : baseStyles.errorMessage}>
            {importResult.success
              ? `Imported: ${importResult.importedTasks} tasks, ${importResult.importedLists} lists, ${importResult.importedProjects} projects, ${importResult.importedTags} tags.${importResult.skippedCount ? ` (${importResult.skippedCount} duplicates skipped)` : ''}`
              : `Import failed: ${importResult.error}`}
          </div>
        )}
      </section>

      {/* 3. AUTO-BACKUP & RESTORE SECTION */}
      <section className={baseStyles.settingGroup}>
        <div className={baseStyles.groupTitle}>Backups</div>

        <div className={baseStyles.settingRow}>
          <div className={baseStyles.settingInfo}>
            <span className={baseStyles.settingLabel}>Daily automatic backup</span>
            <span className={baseStyles.settingDescription}>
              Once a day, when the app starts
            </span>
          </div>
          <SettingSwitch
            label="Daily automatic backup"
            checked={backupSettings.autoBackupEnabled}
            onToggle={handleToggleAutoBackup}
          />
        </div>

        <div className={baseStyles.settingRow}>
          <div className={baseStyles.settingInfo}>
            <span className={baseStyles.settingLabel}>Backups to keep</span>
            <span className={baseStyles.settingDescription}>
              Older ones are removed
            </span>
          </div>
          <input
            type="number"
            min="1"
            max="365"
            className={`${baseStyles.textInput} ${baseStyles.countInput}`}
            aria-label="Backups to keep"
            value={backupSettings.retentionCount}
            onChange={handleChangeRetention}
          />
        </div>

        <div className={baseStyles.settingRow}>
          <div className={baseStyles.settingInfo}>
            <span className={baseStyles.settingLabel}>Backup folder</span>
            <span
              className={baseStyles.settingDescription}
              title={backupSettings.backupFolder || undefined}
            >
              {backupSettings.backupFolder
                ? shortFolder(backupSettings.backupFolder)
                : 'Default system directory'}
            </span>
          </div>
          <button type="button" className={baseStyles.rowButton} onClick={handleSelectBackupFolder}>
            Change
          </button>
        </div>

        <div className={`${styles.buttonRow} ${styles.backupActions}`}>
          <button
            type="button"
            className={styles.solidButton}
            disabled={backupLoading}
            onClick={handleCreateManualBackup}
          >
            {backupLoading ? 'Backing up...' : 'Back up now'}
          </button>
          <button
            type="button"
            className={baseStyles.rowButton}
            disabled={backupLoading}
            onClick={() => handleRestoreBackup()}
          >
            Restore from file
          </button>
        </div>

        {backupStatus && (
          <div className={messageClass(backupStatus)}>{backupStatus}</div>
        )}

        {/* Recent backups table */}
        {backups.length > 0 && (
          <table className={styles.backupTable}>
            <thead>
              <tr>
                <th>Backup</th>
                <th className={styles.dateColumn}>Date</th>
                <th className={styles.sizeColumn}>Size</th>
                <th className={styles.actionColumn} aria-label="Restore" />
              </tr>
            </thead>
            <tbody>
              {backups.map((b) => (
                <tr key={b.fileName}>
                  <td title={b.fileName}>{b.fileName}</td>
                  <td className={styles.quiet}>
                    {formatDate(new Date(b.createdAt), 'd MMM yyyy, h:mm a')}
                  </td>
                  <td className={styles.quiet}>{Math.round(b.sizeBytes / 1024)} KB</td>
                  <td className={styles.actionColumn}>
                    <button
                      type="button"
                      className={baseStyles.linkButton}
                      aria-label={`Restore ${b.fileName}`}
                      disabled={backupLoading}
                      onClick={() => handleRestoreBackup(b.filePath)}
                    >
                      Restore
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
    </div>
  );
}

export default DataManagementSettings;
