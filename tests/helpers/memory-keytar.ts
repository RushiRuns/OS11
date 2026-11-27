/**
 * `keytar` in memory. The test runner can load the real one, and a test that sets or removes a secret would then do it
 * in this computer's credential store. Use as: `vi.mock('keytar', () => import('../helpers/memory-keytar.js'))`.
 */
export const entries = new Map<string, string>();

export async function getPassword(service: string, account: string): Promise<string | null> {
  return entries.get(`${service}/${account}`) ?? null;
}

export async function setPassword(service: string, account: string, password: string): Promise<void> {
  entries.set(`${service}/${account}`, password);
}

export async function deletePassword(service: string, account: string): Promise<boolean> {
  return entries.delete(`${service}/${account}`);
}

export default { getPassword, setPassword, deletePassword };
