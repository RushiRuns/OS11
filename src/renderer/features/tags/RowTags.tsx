import React from 'react';
import type { Tag } from '@shared/types/Tag.js';
import styles from './RowTags.module.css';

interface RowTagsProps {
  tags: Tag[];
  /** Puts a dot before the first tag, where something comes before it on the line */
  after: boolean;
}

/** A task's tags on the second line of its row: a "#" in the tag's own colour, then its name. */
export function RowTags({ tags, after }: RowTagsProps): React.ReactElement {
  return (
    <>
      {tags.map((tag, index) => (
        <span key={tag.id} className={styles.tag} data-testid="row-tag">
          {after && index === 0 && (
            <span className={styles.dot} aria-hidden="true">
              ·
            </span>
          )}
          {/* The colour is the tag's own, saved with it */}
          <span className={styles.hash} style={{ color: tag.color ?? 'var(--tag-gray)' }}>
            #
          </span>
          {tag.name}
        </span>
      ))}
    </>
  );
}
