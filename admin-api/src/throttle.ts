// Sliding-window limits. Counts are stored by adminState.ts (in memory locally, shared PostgreSQL tables on the
// hosted API). The PHP admin locks a login identifier after 10 failed password attempts within 15 minutes
// (MMD_EmailLogin_Model_User); the same numbers are used here.

import { adminState } from "./adminState.js";

/** Count one attempt. Returns false once `max` attempts have been used inside `seconds`. */
export const allowAttempt = (key: string, max: number, seconds: number): Promise<boolean> =>
  adminState().attempt(key, max, seconds);

export const isLocked = (key: string, max: number, seconds: number): Promise<boolean> =>
  adminState().locked(key, max, seconds);

export const recordFailure = (key: string, seconds: number): Promise<void> => adminState().fail(key, seconds);

export const clearFailures = (key: string): Promise<void> => adminState().clear(key);
