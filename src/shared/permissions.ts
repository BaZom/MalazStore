// Who can do what. Used by the server (checks) and the app (what to show).
// The owner can always do everything; an employee needs the matching flag (users.can_*).

export const PERMISSIONS = ['sell', 'dailyClose', 'purchase', 'addProducts', 'return', 'stockCount', 'viewCosts'] as const;
export type Permission = (typeof PERMISSIONS)[number];
export type Permissions = Record<Permission, boolean>;

export type Role = 'owner' | 'employee';

/** The logged-in user, as GET /api/me returns it. */
export type Me = {
  id: string;
  username: string;
  displayName: string;
  role: Role;
  permissions: Permissions;
};

/** An employee as the owner's employees page sees it. */
export type Employee = {
  id: string;
  username: string;
  displayName: string;
  active: boolean;
  permissions: Permissions;
};

export function can(user: Pick<Me, 'role' | 'permissions'>, permission: Permission): boolean {
  return user.role === 'owner' || user.permissions[permission];
}

export const MIN_PASSWORD_LENGTH = 8;

/** Owner decision (block 01): at least 8 characters, nothing else. Returns an Arabic message, or null if fine. */
export function passwordProblem(password: unknown): string | null {
  if (typeof password !== 'string' || password.length < MIN_PASSWORD_LENGTH) {
    return `الباسورد لازم يكون ${MIN_PASSWORD_LENGTH} حروف أو أرقام على الأقل.`;
  }
  return null;
}
