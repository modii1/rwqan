/**
 * Payment acceptance policy after the property-completion grace period.
 *
 * The rule is a pure helper used only by the bank-transfer approval path for a
 * new, still-incomplete property whose valid `createdAt` is at least ten days
 * old. It never implies property completeness, owner verification, approval,
 * or public visibility; those remain separate state transitions.
 */

export const PAYMENT_COMPLETION_GRACE_DAYS = 10 as const;
export const PAYMENT_COMPLETION_GRACE_MS =
  PAYMENT_COMPLETION_GRACE_DAYS * 24 * 60 * 60 * 1_000;

export function hasValidPropertyCreatedAt(
  property: { createdAt?: string | null } | null | undefined,
): boolean {
  return Number.isFinite(Date.parse(property?.createdAt || ""));
}

export function isPropertyCompletionGraceElapsed(
  property: { createdAt?: string | null } | null | undefined,
  now: Date = new Date(),
): boolean {
  if (!hasValidPropertyCreatedAt(property)) return false;
  const createdAt = Date.parse(property?.createdAt || "");
  return now.getTime() - createdAt >= PAYMENT_COMPLETION_GRACE_MS;
}
