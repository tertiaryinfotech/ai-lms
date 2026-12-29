// Staff roles, as in the PHP RoleManager helper (app/code/local/MMD/RoleManager/Helper/Data.php).
// The code is what is stored in mmd_user_role_map.role_code; the label is what staff see.

export const ROLES = [
  "learner",
  "trainer",
  "developer",
  "marketing",
  "admin",
  "training_provider",
] as const;

export type RoleCode = (typeof ROLES)[number];

export const ROLE_LABELS: Record<RoleCode, string> = {
  learner: "Learner",
  trainer: "Trainer",
  developer: "Developer",
  marketing: "Marketing",
  admin: "Admin",
  training_provider: "Training Provider",
};

// Display order when a user has several roles (PHP _rolePriority).
export const ROLE_PRIORITY: Record<RoleCode, number> = {
  learner: 1,
  trainer: 2,
  developer: 3,
  marketing: 4,
  admin: 5,
  training_provider: 6,
};

export function isRoleCode(value: unknown): value is RoleCode {
  return typeof value === "string" && (ROLES as readonly string[]).includes(value);
}

export function sortRoles(roles: RoleCode[]): RoleCode[] {
  return [...roles].sort((a, b) => ROLE_PRIORITY[a] - ROLE_PRIORITY[b]);
}
