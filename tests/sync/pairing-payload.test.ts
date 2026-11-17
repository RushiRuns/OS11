import { describe, it, expect } from 'vitest';
import type os from 'node:os';
import { buildPairingPayload, encodePairingPayload, MAX_PAYLOAD_TEXT } from '../../src/main/sync/pairing-payload.js';
import { listLanAddresses, pickAdvertisedHost } from '../../src/main/sync/lan-address.js';

/**
 * What the phone's `PairingPayloads.parse` (domain/.../Pairing.kt) accepts, written out as it is there: text of at most
 * 2,048 characters, JSON, version 1, a host without whitespace or "/", a port in 1..65535, a 64-hex-character
 * fingerprint (colons allowed), a non-blank token and device id.
 */
function phoneAccepts(text: string): { ok: true } | { ok: false; reason: string } {
  if (text.length > 2048) return { ok: false, reason: 'too_long' };
  let raw: { v?: number; host?: string; port?: number; fp?: string; otp?: string; dev?: string; name?: string };
  try {
    raw = JSON.parse(text);
  } catch {
    return { ok: false, reason: 'not_json' };
  }
  const fp = String(raw.fp ?? '').replace(/:/g, '').toLowerCase();
  if (raw.v !== 1) return { ok: false, reason: 'unsupported_version' };
  if (!raw.host || raw.host.trim() === '' || /[\s/]/.test(raw.host)) return { ok: false, reason: 'bad_host' };
  if (!Number.isInteger(raw.port) || raw.port! < 1 || raw.port! > 65535) return { ok: false, reason: 'bad_port' };
  if (fp.length !== 64 || !/^[0-9a-f]+$/.test(fp)) return { ok: false, reason: 'bad_fingerprint' };
  if (!raw.otp || raw.otp.trim() === '') return { ok: false, reason: 'bad_token' };
  if (!raw.dev || raw.dev.trim() === '') return { ok: false, reason: 'bad_device' };
  return { ok: true };
}

const good = {
  host: '192.168.1.20',
  port: 7411,
  fingerprint: 'AB:CD:' + 'ef'.repeat(30),
  otp: 'Zk3p9Qw1Xv7Lm2Rt',
  deviceId: '3f2b8c1e-9d4a-4b6e-8a17-0c5d2e9f1a64',
  name: "Krishna's PC",
};

describe('The pairing QR code payload (SYNC.md section 9)', () => {
  it('has the documented fields, in the documented order', () => {
    const text = encodePairingPayload(buildPairingPayload(good));
    expect(Object.keys(JSON.parse(text))).toEqual(['v', 'host', 'port', 'fp', 'otp', 'dev', 'name']);
    expect(JSON.parse(text)).toEqual({
      v: 1,
      host: '192.168.1.20',
      port: 7411,
      fp: 'abcd' + 'ef'.repeat(30), // lower case, no colons
      otp: 'Zk3p9Qw1Xv7Lm2Rt',
      dev: '3f2b8c1e-9d4a-4b6e-8a17-0c5d2e9f1a64',
      name: "Krishna's PC",
    });
  });

  it('is accepted by the phone, and is far under its size limit', () => {
    const text = encodePairingPayload(buildPairingPayload(good));
    expect(phoneAccepts(text)).toEqual({ ok: true });
    expect(text.length).toBeLessThan(300);
    expect(text.length).toBeLessThan(MAX_PAYLOAD_TEXT);
  });

  it('is still accepted with the longest name, with non-ASCII text, and with a port at either end', () => {
    for (const extra of [{ name: 'x'.repeat(500) }, { name: 'Büro-PC 🏠' }, { port: 1 }, { port: 65535 }]) {
      const text = encodePairingPayload(buildPairingPayload({ ...good, ...extra }));
      expect(phoneAccepts(text), JSON.stringify(extra)).toEqual({ ok: true });
    }
    expect(buildPairingPayload({ ...good, name: 'x'.repeat(500) }).name).toHaveLength(80);
  });

  it('shows how the phone judges the ways a payload can be wrong (so this checker is not toothless)', () => {
    const base = JSON.parse(encodePairingPayload(buildPairingPayload(good)));
    expect(phoneAccepts('nonsense')).toEqual({ ok: false, reason: 'not_json' });
    expect(phoneAccepts(JSON.stringify({ ...base, v: 2 }))).toEqual({ ok: false, reason: 'unsupported_version' });
    expect(phoneAccepts(JSON.stringify({ ...base, host: 'a b' }))).toEqual({ ok: false, reason: 'bad_host' });
    expect(phoneAccepts(JSON.stringify({ ...base, port: 0 }))).toEqual({ ok: false, reason: 'bad_port' });
    expect(phoneAccepts(JSON.stringify({ ...base, fp: 'abc' }))).toEqual({ ok: false, reason: 'bad_fingerprint' });
    expect(phoneAccepts(JSON.stringify({ ...base, otp: ' ' }))).toEqual({ ok: false, reason: 'bad_token' });
    expect(phoneAccepts(JSON.stringify({ ...base, dev: '' }))).toEqual({ ok: false, reason: 'bad_device' });
  });
});

describe('Which address goes into the QR code', () => {
  const entry = (address: string, internal = false, family: 'IPv4' | 'IPv6' = 'IPv4') =>
    ({ address, family, internal, netmask: '255.255.255.0', mac: '00:00:00:00:00:00', cidr: null }) as os.NetworkInterfaceInfo;

  // What a Windows laptop with WSL, VirtualBox and Docker installed really reports.
  const laptop: ReturnType<typeof os.networkInterfaces> = {
    'vEthernet (WSL)': [entry('172.28.16.1')],
    'VirtualBox Host-Only Network': [entry('192.168.56.1')],
    'Loopback Pseudo-Interface 1': [entry('127.0.0.1', true), entry('::1', true, 'IPv6')],
    'Bluetooth Network Connection': [entry('169.254.12.9')],
    'Wi-Fi': [entry('fe80::1234', false, 'IPv6'), entry('192.168.1.20')],
    'docker0': [entry('172.17.0.1')],
  };

  it('picks the Wi-Fi address even though virtual adapters are listed first', () => {
    expect(pickAdvertisedHost(laptop)).toEqual({ address: '192.168.1.20', interfaceName: 'Wi-Fi', virtual: false });
  });

  it('lists the real addresses first and marks the virtual ones', () => {
    expect(listLanAddresses(laptop).map((a) => `${a.address}${a.virtual ? '*' : ''}`)).toEqual([
      '192.168.1.20',
      '172.28.16.1*',
      '192.168.56.1*',
      '172.17.0.1*',
    ]);
  });

  it('leaves out loopback, link-local (169.254), IPv6 and addresses that are not private', () => {
    const addresses = listLanAddresses({
      lo: [entry('127.0.0.1', true)],
      eth0: [entry('169.254.1.1'), entry('8.8.8.8'), entry('100.64.0.5'), entry('fe80::1', false, 'IPv6'), entry('10.0.0.7')],
    });
    expect(addresses.map((a) => a.address)).toEqual(['10.0.0.7']);
  });

  it('accepts all three private ranges, and nothing just outside them', () => {
    const picked = (a: string) => listLanAddresses({ eth0: [entry(a)] }).length === 1;
    for (const ok of ['10.1.2.3', '172.16.0.1', '172.31.255.1', '192.168.0.9']) expect(picked(ok), ok).toBe(true);
    for (const no of ['172.15.0.1', '172.32.0.1', '192.169.0.1', '11.0.0.1']) expect(picked(no), no).toBe(false);
  });

  it('keeps the order of the system between two real adapters (cable and Wi-Fi)', () => {
    expect(pickAdvertisedHost({ Ethernet: [entry('192.168.1.5')], 'Wi-Fi': [entry('192.168.1.20')] })?.interfaceName).toBe('Ethernet');
  });

  it('has no address to offer when only virtual adapters are present (the computer is not on a network)', () => {
    expect(pickAdvertisedHost({ 'vEthernet (WSL)': [entry('172.28.16.1')], docker0: [entry('172.17.0.1')] })).toBeNull();
    expect(listLanAddresses({ 'vEthernet (WSL)': [entry('172.28.16.1')] })).toHaveLength(1); // still listed, as virtual
    expect(pickAdvertisedHost({})).toBeNull();
  });

  it('works on a Mac and on Linux names too', () => {
    expect(pickAdvertisedHost({ lo0: [entry('127.0.0.1', true)], utun3: [entry('10.8.0.2')], awdl0: [entry('10.9.9.9')], en0: [entry('192.168.0.77')] })?.interfaceName).toBe('en0');
    expect(pickAdvertisedHost({ lo: [entry('127.0.0.1', true)], 'br-1a2b3c': [entry('172.18.0.1')], wlp3s0: [entry('192.168.2.40')] })?.interfaceName).toBe('wlp3s0');
  });

  it('reads this computer when no fixture is given, without failing', () => {
    expect(() => listLanAddresses()).not.toThrow();
  });
});
