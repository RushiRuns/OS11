import Database from 'better-sqlite3';
import path from 'node:path';
import { runMigrations } from '../../../src/main/migrations/runner.js';
import { trackDatabase } from '../../../src/main/sync/tracked-db.js';
import { flushDirty, getDeviceId } from '../../../src/main/sync/tracker.js';
import { DesktopPeerStore } from '../../../src/main/sync/peer-store.js';
import { RemoteWriter } from '../../../src/main/sync/remote-writer.js';
import { SyncSession, type SessionOptions } from '../../../src/main/sync/sync-session.js';
import { SYNCED_ENTITIES, readSyncedRow, entityIdOf, syncedRowsFilter } from '../../../src/main/sync/synced-fields.js';
import type { Frame } from '../../../src/main/sync/protocol.js';
import { TaskRepository } from '../../../src/main/repositories/TaskRepository.js';
import { ProjectRepository } from '../../../src/main/repositories/ProjectRepository.js';
import { AreaRepository } from '../../../src/main/repositories/AreaRepository.js';
import { SectionRepository } from '../../../src/main/repositories/SectionRepository.js';
import { TagRepository } from '../../../src/main/repositories/TagRepository.js';
import { ReminderRepository } from '../../../src/main/repositories/ReminderRepository.js';
import { MilestoneRepository } from '../../../src/main/repositories/MilestoneRepository.js';
import { DependencyRepository } from '../../../src/main/repositories/DependencyRepository.js';

const migrationsDir = path.resolve(__dirname, '../../../src/main/migrations');

/** One complete desktop: its own database with tracking, the remote writer, the peer store, the repositories. */
export class TestDevice {
  readonly raw: Database.Database;
  readonly db: Database.Database;
  readonly id: string;
  readonly writer: RemoteWriter;
  readonly store: DesktopPeerStore;
  readonly tasks: TaskRepository;
  readonly projects: ProjectRepository;
  readonly areas: AreaRepository;
  readonly sections: SectionRepository;
  readonly tags: TagRepository;
  readonly reminders: ReminderRepository;
  readonly milestones: MilestoneRepository;
  readonly dependencies: DependencyRepository;
  allowSkew = false;

  constructor(
    readonly name: string,
    readonly options: { now?: () => number } = {}
  ) {
    this.raw = new Database(':memory:');
    this.raw.pragma('foreign_keys = ON');
    runMigrations(this.raw, migrationsDir);
    this.raw.prepare('DELETE FROM sync_queue').run();
    this.db = trackDatabase(this.raw);
    this.id = getDeviceId(this.raw);
    this.writer = new RemoteWriter(this.raw, options.now);
    this.store = new DesktopPeerStore(this.raw, this.writer, { now: options.now, allowSkew: () => this.allowSkew });
    this.tasks = new TaskRepository(this.db);
    this.projects = new ProjectRepository(this.db);
    this.areas = new AreaRepository(this.db);
    this.sections = new SectionRepository(this.db);
    this.tags = new TagRepository(this.db);
    this.reminders = new ReminderRepository(this.db);
    this.milestones = new MilestoneRepository(this.db);
    this.dependencies = new DependencyRepository(this.db);
  }

  /** Makes `other` a paired peer of this device (what pairing does), so cursors can be kept for it. */
  pairWith(other: TestDevice): void {
    this.raw
      .prepare("INSERT OR IGNORE INTO devices (id, device_name, device_type, last_connected, is_trusted, created_at) VALUES (?, ?, 'android', NULL, 1, ?)")
      .run(other.id, other.name, new Date().toISOString());
    this.raw.prepare('INSERT OR IGNORE INTO sync_peer_state (peer_device_id) VALUES (?)').run(other.id);
  }

  outbox() {
    return (this.raw.prepare('SELECT seq, id, operation, entity, entity_id, payload FROM sync_queue ORDER BY seq').all() as Array<{ seq: number; id: string; operation: string; entity: string; entity_id: string; payload: string }>).map((r) => ({
      ...r,
      payload: JSON.parse(r.payload) as Record<string, { value: unknown; hlc: string }> & { delete_hlc?: string },
    }));
  }

  dirty(): number {
    return (this.raw.prepare('SELECT COUNT(*) AS n FROM sync_dirty').get() as { n: number }).n;
  }

  flush(): void {
    flushDirty(this.raw);
  }

  close(): void {
    this.raw.close();
  }

  /** Every synced row of this device, as the wire would carry it, by entity and id. */
  state(): Record<string, Record<string, Record<string, unknown>>> {
    const out: Record<string, Record<string, Record<string, unknown>>> = {};
    for (const def of SYNCED_ENTITIES) {
      const rows = this.raw.prepare(`SELECT ${def.idColumns.join(', ')} FROM ${def.table} WHERE ${syncedRowsFilter(def)}`).all() as Array<Record<string, unknown>>;
      const byId: Record<string, Record<string, unknown>> = {};
      for (const row of rows) {
        const id = entityIdOf(def, row);
        byId[id] = readSyncedRow(this.raw, def, id) ?? {};
      }
      out[def.entity] = Object.fromEntries(Object.entries(byId).sort(([a], [b]) => (a < b ? -1 : 1)));
    }
    return out;
  }
}

// --- a link between two devices that can lose, repeat and reorder frames ---------------------------------------------

export interface LinkOptions {
  /** Chance that a frame is dropped. */
  drop?: number;
  /** Chance that a frame is delivered twice. */
  duplicate?: number;
  /** Chance that a frame is delayed behind the one after it. */
  reorder?: number;
  /** Seeded random numbers, so a failure can be replayed. */
  random?: () => number;
  /** Stop after this many frames have been delivered (cuts the session mid-way). */
  cutAfter?: number;
  maxRounds?: number;
  session?: SessionOptions;
}

export interface LinkResult {
  delivered: number;
  rounds: number;
  idle: boolean;
  /** The frames that went each way, in order, as sent (before faults). */
  sentByA: Frame[];
  sentByB: Frame[];
}

/**
 * One sync session between A (the phone's role: it connects and says hello) and B (the desktop's role). Frames travel
 * through two queues; a timer-like step sends unanswered frames again whenever nothing is in flight, and each round
 * checks for new local changes, as the real transport does.
 */
export function syncSession(a: TestDevice, b: TestDevice, options: LinkOptions = {}): LinkResult {
  a.pairWith(b);
  b.pairWith(a);
  const random = options.random ?? Math.random;
  const sa = new SyncSession(a.store, b.id, options.session);
  const sb = new SyncSession(b.store, a.id, options.session);
  const toA: Frame[] = [];
  const toB: Frame[] = [];
  const result: LinkResult = { delivered: 0, rounds: 0, idle: false, sentByA: [], sentByB: [] };

  const send = (queue: Frame[], sent: Frame[], frames: Frame[]) => {
    for (const frame of frames) {
      sent.push(frame);
      if (random() < (options.drop ?? 0)) continue;
      const copy = JSON.parse(JSON.stringify(frame)) as Frame; // what travels is text
      if (random() < (options.reorder ?? 0) && queue.length > 0) queue.splice(queue.length - 1, 0, copy);
      else queue.push(copy);
      if (random() < (options.duplicate ?? 0)) queue.push(JSON.parse(JSON.stringify(frame)) as Frame);
    }
  };

  send(toB, result.sentByA, sa.start());
  const maxRounds = options.maxRounds ?? 400;
  for (; result.rounds < maxRounds; result.rounds++) {
    let moved = false;
    while (toB.length > 0 || toA.length > 0) {
      if (options.cutAfter !== undefined && result.delivered >= options.cutAfter) return result;
      if (toB.length > 0) {
        const frame = toB.shift()!;
        result.delivered++;
        send(toA, result.sentByB, sb.receive(frame));
        moved = true;
      }
      if (toA.length > 0) {
        const frame = toA.shift()!;
        result.delivered++;
        send(toB, result.sentByA, sa.receive(frame));
        moved = true;
      }
    }
    // Nothing in flight: new local changes are pushed, and anything unanswered is sent again (the retry timer).
    send(toB, result.sentByA, sa.poll());
    send(toA, result.sentByB, sb.poll());
    if (toA.length === 0 && toB.length === 0) {
      if (sa.isIdle() && sb.isIdle()) {
        result.idle = true;
        return result;
      }
      send(toB, result.sentByA, sa.retry());
      send(toA, result.sentByB, sb.retry());
    }
    if (!moved && toA.length === 0 && toB.length === 0 && sa.finished && sb.finished) return result;
  }
  return result;
}

/** Syncs until nothing more moves, retrying a cut or faulty session as the phone's timers would. */
export function syncUntilQuiet(a: TestDevice, b: TestDevice, options: LinkOptions = {}): void {
  for (let attempt = 0; attempt < 12; attempt++) {
    const clean = { ...options, drop: attempt < 8 ? options.drop : 0, duplicate: attempt < 8 ? options.duplicate : 0, reorder: attempt < 8 ? options.reorder : 0, cutAfter: undefined };
    const result = syncSession(a, b, attempt === 0 ? options : clean);
    if (result.idle) return;
  }
  throw new Error('The two devices never became quiet');
}
