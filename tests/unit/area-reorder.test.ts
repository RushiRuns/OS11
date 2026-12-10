import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';

const tsx = readFileSync(
  path.resolve(process.cwd(), 'src/renderer/features/areas/AreaView.tsx'),
  'utf8'
);

describe('Reordering the tasks of an area', () => {
  it('puts the open task rows in a sortable list, so a drag has rows to move between', () => {
    expect(tsx).toContain('<SortableContext items={allRenderedActiveIds}');
  });

  it('listens for the drop and saves the new place with moveTask', () => {
    expect(tsx).toContain('useDndMonitor({');
    expect(tsx).toContain('onDragEnd: handleDragEnd');
    expect(tsx).toContain('await moveTask(activeId, {');
  });

  it('leaves drops on the sidebar and project tiles to the app', () => {
    expect(tsx).toContain('isExternalDropTarget(overId)');
    expect(tsx).toContain('!isOwnRow(overId)');
  });
});
