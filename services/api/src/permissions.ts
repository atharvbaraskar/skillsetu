// Staff permission matrix (PRODUCT_BLUEPRINT §7.11, Phase H). This file is the one source of truth:
// every staff route takes its allowed roles from here, the console asks /staff/permissions what to
// show, and test/permissions.integration.ts checks every staff route against this table for every
// role. The console only hides what the API already forbids.
export const STAFF_ROLES = ['super_admin', 'verifier', 'finance', 'support'] as const;
export type StaffRole = (typeof STAFF_ROLES)[number];

const ALL: readonly StaffRole[] = STAFF_ROLES;
const MATRIX = new Map<string, readonly StaffRole[]>([
  ['overview.read', ALL],
  // Verification and physical checks (FR-14/15).
  ['verification.review', ['verifier', 'super_admin']],
  // Bookings and support work.
  ['bookings.read', ['support', 'finance', 'super_admin']],
  ['disputes.resolve', ['support', 'super_admin']],
  ['chat.dispute_read', ['support', 'super_admin']],
  ['reports.manage', ['support', 'super_admin']],
  ['tickets.manage', ['support', 'super_admin']],
  // Fraud signals: investigate; thresholds and manual runs stay with the super admin.
  ['fraud.read', ['support', 'verifier', 'super_admin']],
  ['fraud.run', ['super_admin']],
  // People.
  ['professionals.read', ['support', 'verifier', 'super_admin']],
  ['customers.read', ['support', 'super_admin']],
  ['accounts.suspend', ['support', 'super_admin']],
  // Money.
  ['receipts.read', ['finance', 'support', 'super_admin']],
  ['payouts.manage', ['finance', 'super_admin']],
  ['analytics.money', ['finance', 'super_admin']],
  // Platform.
  ['analytics.operations', ['super_admin']],
  ['catalogue.manage', ['super_admin']],
  ['settings.edit', ['super_admin']],
  ['audit.read', ['super_admin']],
]);
export type Permission =
  | 'overview.read' | 'verification.review' | 'bookings.read' | 'disputes.resolve' | 'chat.dispute_read' | 'reports.manage'
  | 'tickets.manage' | 'fraud.read' | 'fraud.run' | 'professionals.read' | 'customers.read' | 'accounts.suspend'
  | 'receipts.read' | 'payouts.manage' | 'analytics.money' | 'analytics.operations' | 'catalogue.manage' | 'settings.edit' | 'audit.read';

/** The staff roles allowed a permission (a copy, so callers cannot change the matrix). */
export function rolesWith(permission: Permission): string[] {
  return [...(MATRIX.get(permission) ?? [])];
}
export function can(role: string, permission: Permission) {
  return (MATRIX.get(permission) ?? []).some((r) => r === role);
}
/** Every permission a role holds, for the console's navigation. */
export function permissionsOf(role: string): Permission[] {
  return [...MATRIX].filter(([, roles]) => roles.some((r) => r === role)).map(([p]) => p as Permission);
}
/** The whole matrix, for the permission-matrix test and the console's read-only view. */
export function matrix(): Record<string, string[]> {
  return Object.fromEntries([...MATRIX].map(([p, roles]) => [p, [...roles]]));
}
