import React, { useState, useEffect } from 'react';
import { Dialog } from '../../components/primitives/Dialog/Dialog.js';
import { EmojiPicker } from '../../components/EmojiPicker/EmojiPicker.js';
import { useAreaStore } from '../../stores/areaStore.js';
import type { Area } from '@shared/types/Area.js';
import { ProjectMenuIcon } from '../projects/ProjectMenuIcons.js';
// The New area window is built like the New project window
import frame from '../projects/CreateProjectModal.module.css';
import styles from './CreateAreaModal.module.css';

interface CreateAreaModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  areaToEdit?: Area | null;
  onSaved?: (area: Area) => void;
}

const PRESET_COLORS = [
  { value: '#1B88FF', name: 'Blue' },
  { value: '#27AE60', name: 'Green' },
  { value: '#E67E22', name: 'Orange' },
  { value: '#E74C3C', name: 'Red' },
  { value: '#9B59B6', name: 'Purple' },
  { value: '#E91E63', name: 'Pink' },
  { value: '#34495E', name: 'Slate' },
];

export function CreateAreaModal({
  open,
  onOpenChange,
  areaToEdit,
  onSaved,
}: CreateAreaModalProps): React.ReactElement {
  const { createArea, updateArea } = useAreaStore();

  const [name, setName] = useState('');
  const [icon, setIcon] = useState('📁');
  const [color, setColor] = useState(PRESET_COLORS[0].value);
  const [showEmojiPicker, setShowEmojiPicker] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (areaToEdit) {
      setName(areaToEdit.name);
      setIcon(areaToEdit.icon ?? '📁');
      setColor(areaToEdit.color ?? PRESET_COLORS[0].value);
      setShowEmojiPicker(false);
      setError(null);
    } else if (open) {
      setName('');
      setIcon('📁');
      setColor(PRESET_COLORS[0].value);
      setShowEmojiPicker(false);
      setError(null);
    }
  }, [areaToEdit, open]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;

    setIsSubmitting(true);
    setError(null);

    try {
      if (areaToEdit) {
        const updated = await updateArea(areaToEdit.id, {
          name: name.trim(),
          icon,
          color,
        });
        onSaved?.(updated);
      } else {
        const created = await createArea({
          name: name.trim(),
          icon,
          color,
        });
        onSaved?.(created);
      }
      onOpenChange(false);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title={areaToEdit ? 'Edit area' : 'New area'}
      className={styles.window}
      bare
    >
      <form onSubmit={handleSubmit} className={frame.form}>
        <div className={frame.head}>
          <div className={frame.iconWrap}>
            <button
              type="button"
              className={frame.iconButton}
              onClick={() => setShowEmojiPicker((prev) => !prev)}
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
          <div className={frame.headText}>
            <input
              type="text"
              className={frame.nameInput}
              aria-label="Area name"
              placeholder="Area name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              autoFocus
              maxLength={100}
            />
            <span className={styles.about}>An ongoing part of life, with no finish date</span>
          </div>
        </div>

        <div className={frame.properties}>
          <div className={frame.row}>
            <span className={frame.rowLabel}>
              <ProjectMenuIcon name="colour" />
              Colour
            </span>
            <div className={frame.rowValue}>
              <div className={frame.swatches}>
                {PRESET_COLORS.map((preset) => (
                  <button
                    key={preset.value}
                    type="button"
                    className={`${frame.swatch} ${color === preset.value ? frame.swatchActive : ''}`}
                    style={{ backgroundColor: preset.value }}
                    onClick={() => setColor(preset.value)}
                    aria-label={preset.name}
                    aria-pressed={color === preset.value}
                  />
                ))}
              </div>
            </div>
          </div>
          {error && (
            <div className={styles.error} role="alert">
              {error}
            </div>
          )}
        </div>

        <div className={frame.footer}>
          <span className={frame.hint}>{areaToEdit ? 'Enter to save' : 'Enter to create'}</span>
          <button
            type="button"
            className={frame.cancelBtn}
            onClick={() => onOpenChange(false)}
            disabled={isSubmitting}
          >
            Cancel
          </button>
          <button
            type="submit"
            className={frame.submitBtn}
            disabled={isSubmitting || !name.trim()}
          >
            {areaToEdit ? 'Save changes' : 'Create area'}
          </button>
        </div>
      </form>
    </Dialog>
  );
}

export default CreateAreaModal;
