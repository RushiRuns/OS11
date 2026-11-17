import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import Database from 'better-sqlite3';
import path from 'path';
import { runMigrations } from '../../src/main/migrations/runner.js';
import { AreaRepository } from '../../src/main/repositories/AreaRepository.js';
import { ProjectRepository } from '../../src/main/repositories/ProjectRepository.js';
import { TaskRepository } from '../../src/main/repositories/TaskRepository.js';
import { AreaService } from '../../src/main/services/area/AreaService.js';

describe('The default area is shared with the phone, so it can be renamed but never deleted', () => {
  let db: Database.Database;
  let service: AreaService;

  beforeEach(() => {
    db = new Database(':memory:');
    db.pragma('foreign_keys = ON');
    runMigrations(db, path.resolve(__dirname, '../../src/main/migrations'));
    service = new AreaService(new AreaRepository(db), new ProjectRepository(db), new TaskRepository(db));
  });

  afterEach(() => db.close());

  it('refuses to delete area_default even when another area exists and it is empty', () => {
    service.create({ name: 'Work' });
    expect(() => service.delete('area_default')).toThrow('The default Area can be renamed but not deleted.');
    expect(service.getById('area_default').id).toBe('area_default');
  });

  it('still says "at least one area" when it is the only one, as before', () => {
    expect(() => service.delete('area_default')).toThrow('At least one Area must always exist.');
  });

  it('can still rename it, and can still delete any other empty area', () => {
    expect(service.update('area_default', { name: 'My life' }).name).toBe('My life');
    const other = service.create({ name: 'Temporary' });
    service.delete(other.id);
    expect(() => service.getById(other.id)).toThrow();
  });
});
