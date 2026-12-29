// Sliding-window limits. Counts live in memory (local development). The PHP admin locks a login identifier after
// 10 failed password attempts within 15 minutes (MMD_EmailLogin_Model_User); the same numbers are used here.

type Window = { count: number; first: number };
const windows = new Map<string, Window>();
const now = () => Date.now();

/** Count one attempt. Returns false once `max` attempts have been used inside `seconds`. */
export function allowAttempt(key: string, max: number, seconds: number): boolean {
  const current = windows.get(key);
  if (!current || now() - current.first > seconds * 1000) {
    windows.set(key, { count: 1, first: now() });
    return true;
  }
  current.count += 1;
  return current.count <= max;
}

export function isLocked(key: string, max: number, seconds: number): boolean {
  const current = windows.get(key);
  if (!current || now() - current.first > seconds * 1000) return false;
  return current.count >= max;
}

export function recordFailure(key: string, seconds: number): void {
  const current = windows.get(key);
  if (!current || now() - current.first > seconds * 1000) {
    windows.set(key, { count: 1, first: now() });
  } else {
    current.count += 1;
  }
}

export function clearFailures(key: string): void {
  windows.delete(key);
}
