import type Database from 'better-sqlite3';

/**
 * A database can be reached through more than one handle: the raw `better-sqlite3` object, and the wrapper that tracks
 * its writes (tracked-db.ts). Everything that must exist once per database (the clock, the device id, the "does this
 * database have sync tables" answer) is kept per *raw* handle, so the two ways in can never disagree.
 */
const rawOf = new WeakMap<object, Database.Database>();

export function registerWrapper(wrapper: Database.Database, raw: Database.Database): void {
  rawOf.set(wrapper, raw);
}

/** The raw handle behind a wrapper, or the handle itself. */
export function unwrapDatabase(db: Database.Database): Database.Database {
  return rawOf.get(db) ?? db;
}
