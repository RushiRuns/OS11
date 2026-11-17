import type Database from 'better-sqlite3';
import { getDb } from './db.js';
import { trackDatabase } from '../sync/tracked-db.js';

export abstract class BaseRepository {
  protected customDb?: Database.Database;

  constructor(customDb?: Database.Database) {
    // A handle given to a repository (tests, workers) tracks its writes like the app's own, see sync/tracker.ts.
    this.customDb = customDb ? trackDatabase(customDb) : undefined;
  }

  protected get db(): Database.Database {
    return this.customDb ?? getDb();
  }
}

export default BaseRepository;
