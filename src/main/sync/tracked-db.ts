import type Database from 'better-sqlite3';
import { registerWrapper } from './db-handle.js';
import { flushDirtySafely, hasDirtyRows } from './tracker.js';

/**
 * Makes a database handle track its own writes (see tracker.ts).
 *
 * The triggers already mark every changed row, so no write is ever missed. What this adds is *when* the marks are
 * turned into clocks and outbox entries: right after the write, so the clock is the time of the edit.
 *  - inside a transaction (`db.transaction(fn)`): at the end of `fn`, in the same transaction, so the write and its
 *    tracking commit or roll back together;
 *  - outside one: right after each `INSERT`/`UPDATE`/`DELETE` statement runs.
 * A handle that is not wrapped (raw SQL somewhere) still marks its rows; the sweeper, the start of a sync session and
 * closing the database pick those up.
 */

const wrapped = new WeakMap<Database.Database, Database.Database>();
const WRITE = /^\s*(INSERT|UPDATE|DELETE|REPLACE)\b/i;

export function isWriteStatement(sql: string): boolean {
  return WRITE.test(sql);
}

function wrapStatement(statement: Database.Statement, afterWrite: () => void): Database.Statement {
  return new Proxy(statement, {
    get(target, prop) {
      if (prop === 'run') {
        return (...args: unknown[]) => {
          const result = (target.run as (...a: unknown[]) => Database.RunResult)(...args);
          afterWrite();
          return result;
        };
      }
      const value = Reflect.get(target, prop, target);
      return typeof value === 'function' ? value.bind(target) : value;
    },
  });
}

/** Wraps a handle once; asking again for the same handle (or for its wrapper) returns the same wrapper. */
export function trackDatabase(db: Database.Database): Database.Database {
  const existing = wrapped.get(db);
  if (existing) return existing;

  const afterWrite = () => {
    // Inside a transaction the transaction wrapper does it, before the commit.
    if (!db.inTransaction) flushDirtySafely(db);
  };

  const proxy = new Proxy(db, {
    get(target, prop) {
      if (prop === 'prepare') {
        return (sql: string) => {
          const statement = target.prepare(sql);
          return isWriteStatement(sql) ? wrapStatement(statement, afterWrite) : statement;
        };
      }
      if (prop === 'exec') {
        return (sql: string) => {
          const result = target.exec(sql);
          if (isWriteStatement(sql)) afterWrite();
          return result;
        };
      }
      if (prop === 'transaction') {
        return (fn: (...args: unknown[]) => unknown) =>
          target.transaction(function (this: unknown, ...args: unknown[]) {
            const result = fn.apply(this, args);
            flushDirtySafely(target);
            return result;
          });
      }
      const value = Reflect.get(target, prop, target);
      return typeof value === 'function' ? value.bind(target) : value;
    },
  });
  wrapped.set(db, proxy);
  wrapped.set(proxy, proxy);
  registerWrapper(proxy, db);
  return proxy;
}

/**
 * Picks up marks that no wrapper turned into tracking: writes through a raw handle. Runs on a timer, unref'd so it
 * never keeps the app alive. Returns a function that stops it.
 */
export function startSweeper(db: Database.Database, intervalMs = 2000): () => void {
  const timer = setInterval(() => {
    try {
      if (hasDirtyRows(db)) flushDirtySafely(db);
    } catch {
      // a closed database: nothing to sweep
    }
  }, intervalMs);
  timer.unref?.();
  return () => clearInterval(timer);
}
