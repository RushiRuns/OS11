import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import Database from 'better-sqlite3';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { SyncUiState } from '../../src/shared/types/index.js';
import { AppSync, SYNC_ENABLED_SETTING, type SettingsLike } from '../../src/main/sync/app-sync.js';
import { qrMatrix, qrSvg } from '../../src/main/sync/qr-svg.js';
import { qrDisplaySize } from '../../src/renderer/features/settings/syncFormat.js';
import { MemorySecretStore } from '../../src/main/sync/secret-store.js';
import type { SyncServiceOptions } from '../../src/main/sync/sync-service.js';
import { encodePairingPayload, buildPairingPayload } from '../../src/main/sync/pairing-payload.js';
import { TestDevice } from './helpers/devices.js';
import { PhoneConnection, pairPhone, until } from './helpers/phone.js';

const wifi = (): ReturnType<typeof os.networkInterfaces> => ({
  'Wi-Fi': [{ address: '192.168.1.20', family: 'IPv4', internal: false, netmask: '255.255.255.0', mac: '00:11:22:33:44:55', cidr: null }],
});
const offline = (): ReturnType<typeof os.networkInterfaces> => ({});

function memorySettings(initial: Record<string, unknown> = {}): SettingsLike & { values: Record<string, unknown> } {
  const values = { ...initial };
  return {
    values,
    get: <T,>(key: string, def: T) => (key in values ? (values[key] as T) : def),
    set: (key, value) => {
      values[key] = value;
    },
  };
}

describe('The QR code', () => {
  const text = encodePairingPayload(buildPairingPayload({ host: '192.168.1.20', port: 7411, fingerprint: 'ab'.repeat(32), otp: 'A1b2C3d4E5f6G7h8', deviceId: '3f2c9a54-0d51-4a52-9d52-6a0a58b6f7f1', name: 'Rushi-Desktop' }));

  it('is a real QR code of the pairing text: finder squares in three corners, a white border, a size the standard allows', () => {
    const m = qrMatrix(text);
    const n = m.length;
    expect((n - 17) % 4).toBe(0); // 21, 25, ... 177
    for (const [r0, c0] of [[0, 0], [0, n - 7], [n - 7, 0]] as const) {
      for (let i = 0; i < 7; i++) {
        for (let j = 0; j < 7; j++) {
          const ring = i === 0 || i === 6 || j === 0 || j === 6;
          const core = i >= 2 && i <= 4 && j >= 2 && j <= 4;
          expect(m[r0 + i]![c0 + j], `finder pattern at ${r0},${c0} cell ${i},${j}`).toBe(ring || core);
        }
      }
    }
    expect(n).toBeLessThanOrEqual(73); // what the scanner has to read: a code for ~250 characters stays small
  });

  it('is drawn as black on white with a four-module quiet border, and the picture is the matrix', () => {
    const svg = qrSvg(text);
    const m = qrMatrix(text);
    const total = m.length + 8;
    expect(svg.startsWith('<svg ')).toBe(true);
    expect(svg).toContain(`viewBox="0 0 ${total} ${total}"`);
    expect(svg).toContain('fill="#fff"');
    expect(svg).not.toMatch(/<script|onload|href=/i);

    // read the picture back: every dark module is drawn and nothing else is
    const drawn = Array.from({ length: total }, () => Array<boolean>(total).fill(false));
    const d = /<path d="([^"]+)"/.exec(svg)![1]!;
    for (const [, x, y, w] of d.matchAll(/M(\d+) (\d+)h(\d+)v1h-\d+z/g)) {
      for (let i = 0; i < Number(w); i++) drawn[Number(y)]![Number(x) + i] = true;
    }
    for (let r = 0; r < total; r++) {
      for (let c = 0; c < total; c++) {
        const inCode = r >= 4 && r < 4 + m.length && c >= 4 && c < 4 + m.length;
        expect(drawn[r]![c], `module ${r},${c}`).toBe(inCode ? m[r - 4]![c - 4]! : false);
      }
    }
  });

  it('can be shown at a whole number of pixels per square: the page reads the size from the picture', () => {
    const total = qrMatrix(text).length + 8;
    const size = qrDisplaySize(qrSvg(text));
    expect(size % total).toBe(0);
    expect(size / total).toBeGreaterThanOrEqual(3);
  });

  it('is the same picture for the same text, and a different one for another text', () => {
    expect(qrSvg(text)).toBe(qrSvg(text));
    expect(qrSvg(text.replace('A1b2', 'Z9y8'))).not.toBe(qrSvg(text));
  });

  it('holds the longest text a phone reads (2,048 characters) and refuses more than a code can carry', () => {
    expect(() => qrSvg('x'.repeat(2048))).not.toThrow();
    expect(() => qrSvg('x'.repeat(4000))).toThrow();
  });
});

describe('AppSync: the app side of syncing with the phone', () => {
  let desktop: TestDevice;
  let phone: TestDevice;
  let dir: string;
  let settings: ReturnType<typeof memorySettings>;
  let states: SyncUiState[];
  let dataNotices: string[][];
  let afterApplied: string[][];
  let sync: AppSync;
  let connections: PhoneConnection[];
  let interfaces: () => ReturnType<typeof os.networkInterfaces>;

  const make = (initial: Record<string, unknown> = {}, service: Partial<SyncServiceOptions> = {}) => {
    settings = memorySettings(initial);
    sync = new AppSync({
      db: desktop.raw as Database.Database,
      secrets: new MemorySecretStore(),
      directory: dir,
      settings,
      notifyState: (s) => states.push(s),
      notifyDataChanged: (s) => dataNotices.push(s.entities),
      afterApplied: (s) => afterApplied.push(s.entities),
      dataChangedDelayMs: 40,
      service: { host: '127.0.0.1', port: 0, deviceName: 'Rushi-Desktop', interfaces: () => interfaces(), pushDelayMs: 30, ...service },
    });
    return sync;
  };

  beforeEach(() => {
    desktop = new TestDevice('Desktop');
    phone = new TestDevice('Pixel 8');
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'os11-app-sync-'));
    states = [];
    dataNotices = [];
    afterApplied = [];
    connections = [];
    interfaces = wifi;
  });
  afterEach(async () => {
    for (const c of connections) c.close();
    await sync?.shutdown();
    desktop.close();
    phone.close();
    fs.rmSync(dir, { recursive: true, force: true });
  });

  /** The phone scans the code and connects. */
  async function pairAndConnect(): Promise<PhoneConnection> {
    const secret = await pairPhone(sync.service, phone, desktop);
    const { port, fingerprint } = sync.service.status();
    const connection = new PhoneConnection(phone, desktop.id, port!, fingerprint!, secret);
    connections.push(connection);
    await connection.open();
    return connection;
  }

  describe('the owner\'s choice', () => {
    it('is off until the owner turns it on: nothing listens, and starting the app starts nothing', async () => {
      make();
      await sync.init();
      expect(sync.getState()).toMatchObject({ enabled: false, running: false, busy: false, error: null, address: null, peers: [] });
      expect(sync.getPairing()).toEqual({ ok: false, reason: 'not_running' });
    });

    it('turning it on starts the server, shows the address, and remembers the choice', async () => {
      make();
      const state = await sync.setEnabled(true);
      expect(settings.values[SYNC_ENABLED_SETTING]).toBe(true);
      expect(state).toMatchObject({ enabled: true, running: true, busy: false, error: null, noNetwork: false });
      expect(state.address).toMatch(/^192\.168\.1\.20:\d+$/);
      expect(state.fingerprintShort).toMatch(/^[0-9a-f]{16}$/);
      expect(states.some((s) => s.busy)).toBe(true); // the page can show "starting..."
      expect(states.at(-1)!.running).toBe(true);
    });

    it('starts again by itself at the next start of the app when it was left on, and not when it was turned off', async () => {
      make({ [SYNC_ENABLED_SETTING]: true });
      await sync.init();
      expect(sync.getState().running).toBe(true);
      await sync.shutdown();

      make({ [SYNC_ENABLED_SETTING]: false });
      await sync.init();
      expect(sync.getState().running).toBe(false);
    });

    it('turning it off stops the server and remembers that too; quitting the app does not change the choice', async () => {
      make();
      await sync.setEnabled(true);
      expect((await sync.setEnabled(false)).running).toBe(false);
      expect(settings.values[SYNC_ENABLED_SETTING]).toBe(false);

      await sync.setEnabled(true);
      await sync.shutdown();
      expect(settings.values[SYNC_ENABLED_SETTING]).toBe(true);
    });

    it('says so when this computer is not on a network, and still runs', async () => {
      interfaces = offline;
      make();
      const state = await sync.setEnabled(true);
      expect(state).toMatchObject({ running: true, noNetwork: true, address: null });
      expect(sync.getPairing()).toEqual({ ok: false, reason: 'no_network' });
    });
  });

  describe('the QR code', () => {
    it('is an image the page can show, with the address, and a new one replaces the old', async () => {
      make();
      await sync.setEnabled(true);
      const first = sync.getPairing();
      const second = sync.newPairing();
      if (!first.ok || !second.ok) throw new Error('expected codes');
      expect(first.svg.startsWith('<svg ')).toBe(true);
      expect(first.address).toBe(sync.getState().address);
      expect(first.expiresAt).toBeGreaterThan(Date.now());
      expect(second.svg).not.toBe(first.svg);
      expect(JSON.stringify(sync.getState())).not.toContain('otp'); // the token is only ever in the picture
    });
  });

  describe('the phone', () => {
    it('shows up as paired and connected, and can be unpaired from the page', async () => {
      make();
      await sync.setEnabled(true);
      await pairAndConnect();
      await until('listed as connected', () => sync.getState().peers[0]?.connected === true);
      expect(sync.getState().peers[0]).toMatchObject({ id: phone.id, name: 'Pixel 8', clockWarning: null, applyingAnyway: false });

      const after = await sync.unpair(phone.id);
      expect(after.peers).toEqual([]);
      await until('disconnected', () => connections[0]!.closeCode !== null);
    });

    it('tells the page when something changed, without a flood for one event', async () => {
      make();
      await sync.setEnabled(true);
      const before = states.length;
      await pairAndConnect();
      await until('connected', () => sync.getState().peers[0]?.connected === true);
      await new Promise((r) => setTimeout(r, 120));
      expect(states.length).toBeGreaterThan(before);
      expect(states.length - before).toBeLessThan(12);
      expect(states.at(-1)!.peers[0]).toMatchObject({ id: phone.id, connected: true });
    });
  });

  describe("when the phone's changes arrive", () => {
    it('tells the screens once, with what kinds of rows changed, and then lets the app schedule reminders and the like', async () => {
      make();
      await sync.setEnabled(true);
      await pairAndConnect();
      await until('connected', () => sync.getState().peers[0]?.connected === true);

      const task = phone.tasks.create({ title: 'From the phone' });
      await until('the task is here', () => desktop.state().tasks[task.id] !== undefined);
      await until('the screens were told', () => dataNotices.length >= 1);
      expect(dataNotices[0]).toContain('tasks');
      await until('the app was asked to follow up', () => afterApplied.length >= 1);
      expect(afterApplied[0]).toContain('tasks');
    });

    it('reads a first sync of several batches once, not once per batch', async () => {
      for (let i = 0; i < 12; i++) phone.tasks.create({ title: `Old task ${i}` });
      make({}, { session: { maxBatchItems: 3 } }); // small batches, so the first sync is several of them
      await sync.setEnabled(true);
      await pairAndConnect();
      await until('all twelve arrived', () => Object.keys(desktop.state().tasks).length >= 12);
      await until('the screens were told', () => dataNotices.length >= 1);
      await new Promise((r) => setTimeout(r, 150));
      expect(dataNotices).toHaveLength(1);
    });

    it('says nothing when the batch changed nothing', async () => {
      make();
      await sync.setEnabled(true);
      await pairAndConnect();
      await until('connected', () => sync.getState().peers[0]?.connected === true);
      await new Promise((r) => setTimeout(r, 150));
      expect(dataNotices).toEqual([]);
    });
  });

  it('can be shut down while a notice is waiting, without calling anyone afterwards', async () => {
    make();
    await sync.setEnabled(true);
    await pairAndConnect();
    await until('connected', () => sync.getState().peers[0]?.connected === true);
    phone.tasks.create({ title: 'Last one' });
    await until('applied', () => Object.keys(desktop.state().tasks).length >= 1);
    await sync.shutdown();
    const seen = dataNotices.length;
    await new Promise((r) => setTimeout(r, 120));
    expect(dataNotices.length).toBe(seen);
  });
});
