// Storage for staff sign-in state: sessions, one-time sign-in codes and attempt counters.
// Two implementations behind one interface:
//  - memory (default, local MySQL): plain Maps, lost on restart.
//  - PostgreSQL (DB_DIALECT=pg, src/pg/adminStatePg.ts): shared tables, so it works on serverless hosting where
//    each request may run on a different instance.
// Callers always await these functions, so both implementations behave the same way.

export type Session = {
  userId: number;
  activeRole: string | null;       // null until a role is chosen (multi-role accounts)
  forcePasswordChange: boolean;
  expires: number;                 // unix seconds
};

export type Challenge = { userId: number; digest: string; tries: number; expires: number }; // expires: unix ms

export interface AdminState {
  sessionGet(digest: string): Promise<Session | null>;
  sessionPut(digest: string, session: Session): Promise<void>;
  sessionPatch(digest: string, patch: Partial<Session>): Promise<void>;
  sessionDelete(digest: string): Promise<void>;
  /** Count one attempt. Returns false once `max` attempts have been used inside `seconds`. */
  attempt(key: string, max: number, seconds: number): Promise<boolean>;
  locked(key: string, max: number, seconds: number): Promise<boolean>;
  fail(key: string, seconds: number): Promise<void>;
  clear(key: string): Promise<void>;
  challengePut(email: string, challenge: Challenge): Promise<void>;
  challengeGet(email: string): Promise<Challenge | null>;
  /** Adds one try and returns the new count (0 when there is no challenge). */
  challengeTry(email: string): Promise<number>;
  challengeDelete(email: string): Promise<void>;
}

const sessions = new Map<string, Session>();
const windows = new Map<string, { count: number; first: number }>();
const challenges = new Map<string, Challenge>();

function bump(key: string, seconds: number): number {
  const current = windows.get(key);
  const now = Date.now();
  if (!current || now - current.first > seconds * 1000) {
    windows.set(key, { count: 1, first: now });
    return 1;
  }
  current.count += 1;
  return current.count;
}

export const memoryState: AdminState = {
  async sessionGet(digest) {
    return sessions.get(digest) ?? null;
  },
  async sessionPut(digest, session) {
    sessions.set(digest, session);
  },
  async sessionPatch(digest, patch) {
    const session = sessions.get(digest);
    if (session) Object.assign(session, patch);
  },
  async sessionDelete(digest) {
    sessions.delete(digest);
  },
  async attempt(key, max, seconds) {
    return bump(key, seconds) <= max;
  },
  async locked(key, max, seconds) {
    const current = windows.get(key);
    if (!current || Date.now() - current.first > seconds * 1000) return false;
    return current.count >= max;
  },
  async fail(key, seconds) {
    bump(key, seconds);
  },
  async clear(key) {
    windows.delete(key);
  },
  async challengePut(email, challenge) {
    challenges.set(email, challenge);
  },
  async challengeGet(email) {
    return challenges.get(email) ?? null;
  },
  async challengeTry(email) {
    const challenge = challenges.get(email);
    if (!challenge) return 0;
    challenge.tries += 1;
    return challenge.tries;
  },
  async challengeDelete(email) {
    challenges.delete(email);
  },
};

let current: AdminState = memoryState;

/** The storage in use. Route setup (routeDb.ts) swaps in the PostgreSQL one for DB_DIALECT=pg. */
export const adminState = (): AdminState => current;

export function useAdminState(next: AdminState) {
  current = next;
}
