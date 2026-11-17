import { describe, it, expect, vi, afterEach } from 'vitest';
import { EventEmitter } from 'node:events';
import os from 'node:os';
import {
  advertiseWithBonjour,
  announcedAddresses,
  buildServiceConfig,
  pickBonjourConstructor,
  serviceName,
  type BonjourLike,
  type BonjourLoader,
  type ServiceConfig,
} from '../../src/main/sync/discovery.js';
import type { SyncLogEvent } from '../../src/main/sync/protocol.js';

/** A stand-in for the package that records what it is asked and can be made to fail. No network is touched. */
function fakeBonjour(options: { publishThrows?: boolean; neverCalls?: boolean } = {}) {
  const mdns = new EventEmitter();
  const calls: string[] = [];
  const published: ServiceConfig[] = [];
  let reportError: (err: Error) => void = () => undefined;
  const bonjour: BonjourLike = {
    server: { mdns },
    publish(config) {
      if (options.publishThrows) throw new Error('cannot publish');
      published.push(config);
      calls.push('publish');
      return Object.assign(new EventEmitter(), { name: config.name });
    },
    unpublishAll(callback) {
      calls.push('unpublishAll');
      if (!options.neverCalls) callback?.();
    },
    destroy(callback) {
      calls.push('destroy');
      callback?.();
    },
  };
  const load: BonjourLoader = async (onError) => {
    reportError = onError;
    return bonjour;
  };
  return { load, calls, published, mdns, report: (err: Error) => reportError(err) };
}

const device = { deviceId: '3f2c9a54-0d51-4a52-9d52-6a0a58b6f7f1', deviceName: 'Rushi-Desktop', port: 7411 };

describe('Discovery: what the desktop announces on the Wi-Fi (SYNC.md section 9)', () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  describe('the announcement', () => {
    it('is the service os11-sync over tcp on the server port, with the TXT records dev and v as text', () => {
      expect(buildServiceConfig(device)).toEqual({
        name: 'OS11 Rushi-Desktop',
        type: 'os11-sync',
        protocol: 'tcp',
        port: 7411,
        txt: { dev: device.deviceId, v: '1' },
        disableIPv6: true,
      });
    });

    it('turns into the records the phone browses for, with the real package and no network', async () => {
      const mod = (await import('bonjour-service')) as unknown as { default?: { Service?: unknown }; Service?: unknown };
      const ServiceClass = (mod.default?.Service ?? mod.Service) as new (config: ServiceConfig, start: () => void, stop: () => void) => { records(): Array<{ name: string; type: string; data: unknown }> };
      vi.spyOn(os, 'networkInterfaces').mockReturnValue({
        'Wi-Fi': [
          { address: '192.168.1.20', family: 'IPv4', internal: false, netmask: '255.255.255.0', mac: 'aa:bb:cc:dd:ee:ff', cidr: null },
          { address: 'fe80::1234', family: 'IPv6', internal: false, netmask: 'ffff:ffff:ffff:ffff::', mac: 'aa:bb:cc:dd:ee:ff', cidr: null, scopeid: 3 },
        ],
        Loopback: [{ address: '127.0.0.1', family: 'IPv4', internal: true, netmask: '255.0.0.0', mac: '00:00:00:00:00:00', cidr: null }],
      } as ReturnType<typeof os.networkInterfaces>);

      const records = new ServiceClass(buildServiceConfig(device), () => undefined, () => undefined).records();
      const by = (type: string) => records.filter((r) => r.type === type);

      expect(by('PTR').map((r) => [r.name, r.data])).toContainEqual(['_os11-sync._tcp.local', 'OS11 Rushi-Desktop._os11-sync._tcp.local']);
      expect(by('SRV')[0]).toMatchObject({ name: 'OS11 Rushi-Desktop._os11-sync._tcp.local', data: { port: 7411 } });
      const txt = (by('TXT')[0]!.data as Array<Buffer>).map((b) => Buffer.from(b).toString('utf8')).sort();
      expect(txt).toEqual([`dev=${device.deviceId}`, 'v=1']);
      expect(by('A').map((r) => r.data)).toEqual(['192.168.1.20']); // not the loopback address
      expect(by('AAAA')).toEqual([]); // the phone looks for IPv4 only
    });

    it('names the service after the computer, shortened to fit a DNS label without cutting a character in half', () => {
      expect(serviceName('Rushi-Desktop')).toBe('OS11 Rushi-Desktop');
      expect(serviceName('My.PC')).toBe('OS11 My PC'); // a dot would split the name
      expect(serviceName('  ')).toBe('OS11 computer');
      for (const long of ['x'.repeat(200), 'é'.repeat(100), '日本語'.repeat(40), '😀'.repeat(60)]) {
        const name = serviceName(long);
        expect(Buffer.byteLength(name, 'utf8')).toBeLessThanOrEqual(63);
        expect(name).not.toContain('�');
        expect(Array.from(name).every((c) => c.codePointAt(0)! < 0xd800 || c.codePointAt(0)! > 0xdfff)).toBe(true);
      }
    });
  });

  describe('starting and stopping', () => {
    it('publishes once and reports the name; stopping withdraws it, closes the library, and can be repeated', async () => {
      const fake = fakeBonjour();
      const events: SyncLogEvent[] = [];
      const result = await advertiseWithBonjour({ ...device, load: fake.load, log: (e) => events.push(e) });
      if (!result.ok) throw new Error(result.reason);

      expect(fake.published).toHaveLength(1);
      expect(fake.published[0]).toMatchObject({ type: 'os11-sync', protocol: 'tcp', port: 7411, txt: { dev: device.deviceId, v: '1' } });
      expect(result.advertiser.name).toBe('OS11 Rushi-Desktop');
      expect(events).toContainEqual({ event: 'advertising', name: 'OS11 Rushi-Desktop', port: 7411 });

      await result.advertiser.stop();
      expect(fake.calls).toEqual(['publish', 'unpublishAll', 'destroy']); // withdrawn first, then closed
      await result.advertiser.stop();
      expect(fake.calls).toEqual(['publish', 'unpublishAll', 'destroy']);
    });

    it('does not hang the app when the library never calls back while stopping', async () => {
      vi.useFakeTimers();
      const fake = fakeBonjour({ neverCalls: true });
      const result = await advertiseWithBonjour({ ...device, load: fake.load });
      if (!result.ok) throw new Error(result.reason);
      const stopping = result.advertiser.stop();
      await vi.advanceTimersByTimeAsync(2000);
      await expect(stopping).resolves.toBeUndefined();
    });
  });

  describe('when something goes wrong it is reported, never thrown', () => {
    it('listens to the library socket, so "another program holds the port" or a firewall refusal is a message, not a crash', async () => {
      const fake = fakeBonjour();
      const problems: string[] = [];
      const result = await advertiseWithBonjour({ ...device, load: fake.load, onProblem: (m) => problems.push(m) });
      if (!result.ok) throw new Error(result.reason);

      expect(fake.mdns.listenerCount('error')).toBeGreaterThan(0); // an unheard 'error' event would be thrown
      expect(() => fake.mdns.emit('error', Object.assign(new Error('bind EADDRINUSE 0.0.0.0:5353'), { code: 'EADDRINUSE' }))).not.toThrow();
      expect(problems).toEqual(['bind EADDRINUSE 0.0.0.0:5353']);
    });

    it('gives the library an error handler of ours, because its own default throws', async () => {
      const fake = fakeBonjour();
      const problems: string[] = [];
      const result = await advertiseWithBonjour({ ...device, load: fake.load, onProblem: (m) => problems.push(m) });
      if (!result.ok) throw new Error(result.reason);
      expect(() => fake.report(new Error('a reply could not be sent'))).not.toThrow();
      expect(problems).toEqual(['a reply could not be sent']);
    });

    it('says nothing about problems once it was stopped on purpose', async () => {
      const fake = fakeBonjour();
      const problems: string[] = [];
      const result = await advertiseWithBonjour({ ...device, load: fake.load, onProblem: (m) => problems.push(m) });
      if (!result.ok) throw new Error(result.reason);
      await result.advertiser.stop();
      fake.mdns.emit('error', new Error('socket closed'));
      expect(problems).toEqual([]);
    });

    it('returns the reason when the package cannot be loaded', async () => {
      const events: SyncLogEvent[] = [];
      const result = await advertiseWithBonjour({
        ...device,
        load: async () => {
          throw new Error("Cannot find module 'bonjour-service'");
        },
        log: (e) => events.push(e),
      });
      expect(result).toEqual({ ok: false, reason: "Cannot find module 'bonjour-service'" });
      expect(events).toContainEqual({ event: 'advertise_failed', message: "Cannot find module 'bonjour-service'" });
    });

    it('closes what it opened when publishing fails', async () => {
      const fake = fakeBonjour({ publishThrows: true });
      const result = await advertiseWithBonjour({ ...device, load: fake.load });
      expect(result).toEqual({ ok: false, reason: 'cannot publish' });
      expect(fake.calls).toEqual(['destroy']);
    });
  });

  describe('the package itself', () => {
    it('is the class that loading it gives, whichever way it is loaded', async () => {
      const real = await import('bonjour-service');
      const Ctor = pickBonjourConstructor(real);
      expect(typeof Ctor).toBe('function');
      expect(Ctor.name).toBe('Bonjour');
      expect(pickBonjourConstructor({ default: Ctor })).toBe(Ctor);
      expect(pickBonjourConstructor({ Bonjour: Ctor })).toBe(Ctor);
      expect(pickBonjourConstructor({ default: { Bonjour: Ctor } })).toBe(Ctor);
      expect(() => pickBonjourConstructor({})).toThrow('unexpected shape');
    });
  });

  describe('noticing a change of network', () => {
    const adapter = (address: string, family: 'IPv4' | 'IPv6' = 'IPv4', internal = false, mac = 'aa:bb:cc:dd:ee:ff') => ({ address, family, internal, netmask: '', mac, cidr: null });

    it('lists the IPv4 addresses the library would announce, in a fixed order, and none of the others', () => {
      const interfaces = {
        Ethernet: [adapter('10.0.0.7'), adapter('fe80::1', 'IPv6')],
        'Wi-Fi': [adapter('192.168.1.20')],
        Loopback: [adapter('127.0.0.1', 'IPv4', true)],
        Virtual: [adapter('169.254.1.1', 'IPv4', false, '00:00:00:00:00:00')],
      } as ReturnType<typeof os.networkInterfaces>;
      expect(announcedAddresses(interfaces)).toBe('10.0.0.7,192.168.1.20');
      expect(announcedAddresses({} as ReturnType<typeof os.networkInterfaces>)).toBe('');
    });
  });
});
