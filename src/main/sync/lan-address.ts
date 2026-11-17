import os from 'node:os';

/**
 * Which of this computer's addresses to put in the pairing QR code. A PC often has several: the Wi-Fi card, a cable,
 * and virtual adapters made by WSL, Hyper-V, VirtualBox, VMware or Docker. Only a real one on the home network can be
 * reached by the phone. The phone also finds the desktop by name on the network (mDNS) and tries the addresses on its
 * own subnet first, so this only has to be a good first guess (SYNC.md section 9, "Discovery"). IPv4 only for now.
 */

export interface LanAddress {
  address: string;
  /** The adapter's name, for showing the user which one it is. */
  interfaceName: string;
  /** An adapter made by software on this computer: a phone cannot reach the home network through it. */
  virtual: boolean;
}

type Interfaces = ReturnType<typeof os.networkInterfaces>;

const VIRTUAL_NAME = /vethernet|virtualbox|vbox|vmware|vmnet|hyper-v|wsl|docker|^br-|^veth|loopback|pseudo|bluetooth|tailscale|zerotier|hamachi|^tun|^tap|^utun|^awdl|^llw|^bridge|^vboxnet/i;

function isPrivateIpv4(address: string): boolean {
  const [a, b] = address.split('.').map(Number);
  return a === 10 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168);
}

function isLinkLocal(address: string): boolean {
  return address.startsWith('169.254.');
}

/** Every private IPv4 address of this computer, real adapters first, in the order the system lists them. */
export function listLanAddresses(interfaces: Interfaces = os.networkInterfaces()): LanAddress[] {
  const found: LanAddress[] = [];
  for (const [name, entries] of Object.entries(interfaces)) {
    for (const entry of entries ?? []) {
      const family = String(entry.family);
      if (family !== 'IPv4' && family !== '4') continue;
      if (entry.internal || isLinkLocal(entry.address) || !isPrivateIpv4(entry.address)) continue;
      found.push({ address: entry.address, interfaceName: name, virtual: VIRTUAL_NAME.test(name) });
    }
  }
  return [...found.filter((a) => !a.virtual), ...found.filter((a) => a.virtual)];
}

/** The address for the QR code: the first real one, or null when there is none (not on a network). */
export function pickAdvertisedHost(interfaces?: Interfaces): LanAddress | null {
  return listLanAddresses(interfaces).find((a) => !a.virtual) ?? null;
}
