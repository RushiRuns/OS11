import { describe, it, expect } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import type { SyncPairingView, SyncPeerView, SyncUiState } from '../../src/shared/types/index.js';
import { SyncSettingsView, type SyncSettingsViewProps } from '../../src/renderer/features/settings/SyncSettingsView.js';
import { describeDiscovery, describeLastSync, describeSwitch, formatCountdown, qrDisplaySize } from '../../src/renderer/features/settings/syncFormat.js';

const NOW = Date.parse('2026-11-17T12:00:00.000Z');

const off: SyncUiState = {
  enabled: false,
  running: false,
  busy: false,
  address: null,
  noNetwork: true,
  error: null,
  fingerprintShort: null,
  certificateReplacedBecause: null,
  discovery: { state: 'off', name: null, error: null },
  peers: [],
  waitingChanges: 0,
  rejectedChanges: 0,
};
const on: SyncUiState = { ...off, enabled: true, running: true, address: '192.168.1.20:7411', noNetwork: false, fingerprintShort: 'ab12cd34ef56ab78', discovery: { state: 'announcing', name: 'OS11 Rushi-Desktop', error: null } };
const phone: SyncPeerView = { id: 'phone-1', name: 'Pixel 8', pairedAt: '2026-11-10T08:00:00.000Z', lastSyncedAt: '2026-11-17T11:58:00.000Z', connected: true, clockWarning: null, applyingAnyway: false };
const code: SyncPairingView = { ok: true, svg: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 8 8"><rect width="8" height="8" fill="#fff"/></svg>', expiresAt: NOW + 272_000, address: '192.168.1.20:7411' };

const noop = () => undefined;
function render(overrides: Partial<SyncSettingsViewProps>): string {
  return renderToStaticMarkup(
    <SyncSettingsView state={off} pairing={null} now={NOW} loadError={null} confirmingUnpair={null} onToggle={noop} onNewCode={noop} onAskUnpair={noop} onUnpair={noop} onApplyAnyway={noop} {...overrides} />
  );
}

describe('Settings > Sync: what the page says', () => {
  it('says what sync is, in words that need no networking knowledge, and promises nothing leaves the home network', () => {
    const html = render({});
    expect(html).toContain('Sync with your phone');
    expect(html).toContain('over your home Wi-Fi');
    expect(html).toContain('nothing goes');
    expect(html).not.toMatch(/websocket|mdns|tls|certificate|fingerprint|hlc/i);
  });

  it('waits quietly for the first answer, and says when it could not ask', () => {
    expect(render({ state: null })).toContain('Loading');
    const html = render({ state: null, loadError: 'IPC request failed' });
    expect(html).toContain('Sync could not be reached: IPC request failed');
    expect(html).not.toContain('Loading');
  });

  describe('when it is off', () => {
    it('shows it as disabled with a plain explanation, and no code, no phones, no details', () => {
      const html = render({ state: off });
      expect(html).toContain('Disabled');
      expect(html).toContain('Off. Turn it on to let your phone connect to this computer.');
      expect(html).not.toContain('QR code');
      expect(html).not.toContain('Paired phones');
      expect(html).not.toContain('Details');
    });

    it('cannot be switched while it is starting or stopping', () => {
      expect(render({ state: { ...on, busy: true } })).toMatch(/<button[^>]*disabled=""[^>]*>Enabled<\/button>/);
      expect(render({ state: off })).not.toMatch(/disabled=""/);
    });
  });

  describe('when it is on', () => {
    it('shows the QR code as an image with the countdown, the address to type if scanning fails, and a way to get a new code', () => {
      const html = render({ state: on, pairing: code });
      expect(html).toContain('Enabled');
      expect(html).toContain('waiting for your phone at 192.168.1.20:7411');
      expect(html).toContain('alt="QR code for pairing your phone"');
      expect(html).toContain('src="data:image/svg+xml;utf8,');
      expect(html).toContain('in 4:32');
      expect(html).toContain('The code works once');
      expect(html).toContain('The phone connects to 192.168.1.20:7411.');
      expect(html).toContain('ab12cd34ef56ab78');
      expect(html).toContain('New code');
      expect(html).toContain('Make sure your phone is on the same Wi-Fi');
    });

    it('does not put the raw code text, or any token, into the page: only the picture', () => {
      const html = render({ state: on, pairing: code });
      expect(html).not.toMatch(/otp|"v":1|deviceSecret/);
      expect(decodeURIComponent(/src="data:image\/svg\+xml;utf8,([^"]+)"/.exec(html)![1]!)).toContain('<svg');
    });

    it('says the code has stopped working once it has, instead of a negative time', () => {
      expect(render({ state: on, pairing: { ...code, expiresAt: NOW - 1000 } })).toContain('It stops working now.');
    });

    it('says there is nothing to scan without a network, and what to do', () => {
      const html = render({ state: { ...on, noNetwork: true, address: null }, pairing: { ok: false, reason: 'no_network' } });
      expect(html).toContain('not connected to a network');
      expect(html).not.toContain('alt="QR code');
    });

    it('shows the reason when it could not start, as an alert, and no code', () => {
      const html = render({ state: { ...off, enabled: true, error: 'The credential store is not available' } });
      expect(html).toContain('role="alert"');
      expect(html).toContain('Sync could not start: The credential store is not available');
      expect(html).not.toContain('alt="QR code');
    });

    it('tells the owner when phones paired before must pair again', () => {
      expect(render({ state: { ...on, certificateReplacedBecause: 'its private key is missing' }, pairing: code })).toContain('Phones paired before must be paired again');
    });
  });

  describe('paired phones', () => {
    it('says none is paired yet', () => {
      expect(render({ state: on, pairing: code })).toContain('No phone is paired yet.');
    });

    it('lists a phone with whether it is connected and when it last synced', () => {
      const html = render({ state: { ...on, peers: [phone] }, pairing: code });
      expect(html).toContain('Pixel 8');
      expect(html).toContain('Connected now');
      expect(html).toContain('Last synced: 2 minutes ago');
      expect(html).toContain('Unpair…');
      expect(html).not.toContain('Apply anyway');
    });

    it('says when a phone has not synced yet or is not connected', () => {
      const html = render({ state: { ...on, peers: [{ ...phone, connected: false, lastSyncedAt: null }] }, pairing: code });
      expect(html).toContain('Not connected');
      expect(html).toContain('Last synced: Not synced yet');
    });

    it('asks twice before unpairing, and says what it means', () => {
      const html = render({ state: { ...on, peers: [phone] }, pairing: code, confirmingUnpair: 'phone-1' });
      expect(html).toContain('>Unpair</button>');
      expect(html).toContain('>Keep</button>');
      expect(html).not.toContain('Unpair…');
      expect(html).toContain('has to scan a new code');
      expect(html).toContain('Nothing is deleted on either side.');
    });

    it('shows a clock warning with "Apply anyway", and stops offering it once chosen', () => {
      const warned = { ...phone, clockWarning: "This phone's clock is more than a day ahead of this computer's, so its changes were not applied." };
      const before = render({ state: { ...on, peers: [warned] }, pairing: code });
      expect(before).toContain('more than a day ahead');
      expect(before).toContain('Apply anyway');

      const after = render({ state: { ...on, peers: [{ ...warned, applyingAnyway: true }] }, pairing: code });
      expect(after).not.toContain('>Apply anyway<');
      expect(after).toContain('Accepting this phone’s changes until it disconnects.');
    });
  });

  describe('details', () => {
    it('says whether the phone can find this computer by itself, and that scanning works regardless', () => {
      expect(render({ state: on, pairing: code })).toContain('Your phone can find this computer on its own (as “OS11 Rushi-Desktop”).');
      const failed = render({ state: { ...on, discovery: { state: 'failed', name: null, error: 'bind EADDRINUSE 0.0.0.0:5353' } }, pairing: code });
      expect(failed).toContain('cannot find this computer by itself');
      expect(failed).toContain('bind EADDRINUSE');
      expect(failed).toContain('Scanning the code still works');
    });

    it('mentions waiting and refused changes only when there are some, in the singular and the plural', () => {
      const plain = (html: string) => html.replace(/<!-- -->/g, ''); // the server renderer marks the joins of text pieces
      expect(plain(render({ state: on, pairing: code }))).not.toMatch(/changes? (is|are) waiting|could not be applied/);
      const one = plain(render({ state: { ...on, waitingChanges: 1, rejectedChanges: 1 }, pairing: code }));
      expect(one).toContain('1 change is waiting');
      expect(one).toContain('1 change could not be applied');
      const many = plain(render({ state: { ...on, waitingChanges: 3, rejectedChanges: 2 }, pairing: code }));
      expect(many).toContain('3 changes are waiting');
      expect(many).toContain('2 changes could not be applied');
    });
  });
});

describe('Settings > Sync: the wording helpers', () => {
  it('describes when a phone last synced', () => {
    expect(describeLastSync(null, NOW)).toBe('Not synced yet');
    expect(describeLastSync('not a date', NOW)).toBe('Not synced yet');
    expect(describeLastSync(new Date(NOW - 10_000).toISOString(), NOW)).toBe('Just now');
    expect(describeLastSync(new Date(NOW - 60_000).toISOString(), NOW)).toBe('1 minute ago');
    expect(describeLastSync(new Date(NOW - 17 * 60_000).toISOString(), NOW)).toBe('17 minutes ago');
    expect(describeLastSync(new Date(NOW - 3_600_000).toISOString(), NOW)).toBe('1 hour ago');
    expect(describeLastSync(new Date(NOW - 5 * 3_600_000).toISOString(), NOW)).toBe('5 hours ago');
    expect(describeLastSync(new Date(NOW - 3 * 86_400_000).toISOString(), NOW)).toMatch(/2026/);
    expect(describeLastSync(new Date(NOW + 5_000).toISOString(), NOW)).toBe('Just now'); // a clock a little ahead is not "in the future"
  });

  it('counts down to when the code stops working', () => {
    expect(formatCountdown(NOW + 300_000, NOW)).toBe('5:00');
    expect(formatCountdown(NOW + 61_000, NOW)).toBe('1:01');
    expect(formatCountdown(NOW + 9_100, NOW)).toBe('0:10');
    expect(formatCountdown(NOW, NOW)).toBe('expired');
    expect(formatCountdown(NOW - 5, NOW)).toBe('expired');
  });

  it('shows the QR code at a whole number of pixels per square', () => {
    const svg = (n: number) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${n} ${n}"></svg>`;
    expect(qrDisplaySize(svg(73))).toBe(219); // 3 px
    expect(qrDisplaySize(svg(65))).toBe(195); // 3 px
    expect(qrDisplaySize(svg(37))).toBe(222); // 6 px
    expect(qrDisplaySize(svg(177))).toBe(531); // never below 3 px per square, even for a huge code
    expect(qrDisplaySize('not an svg')).toBe(220);
  });

  it('describes the switch and discovery in plain sentences', () => {
    expect(describeSwitch({ ...off, busy: true, enabled: true })).toBe('Starting…');
    expect(describeSwitch({ ...off, busy: true })).toBe('Stopping…');
    expect(describeSwitch({ ...on, address: null })).toContain('not connected to a network');
    expect(describeSwitch({ ...off, enabled: true })).toBe('On, but it could not start.');
    expect(describeDiscovery({ state: 'off', name: null, error: null })).toContain('Not announced');
  });
});
