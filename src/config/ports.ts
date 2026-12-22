/** Shared by Vite and the API so the browser proxy always reaches the same server. */
export const DEFAULT_API_PORT = 4317;
export function apiPort(value: string | undefined): number {
  if (value === undefined) return DEFAULT_API_PORT;
  if (!/^[0-9]+$/.test(value)) throw new Error('HIZAKI_API_PORT must be an integer from 1 to 65535, excluding 3000 and 3001.');
  const port = Number(value);
  if (!Number.isInteger(port) || port < 1 || port > 65535 || port === 3000 || port === 3001) throw new Error('HIZAKI_API_PORT must be an integer from 1 to 65535, excluding 3000 and 3001.');
  return port;
}
