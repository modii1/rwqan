import { z } from "zod";

/**
 * Package-scoped commission policy.
 *
 * The existing booking-commission collection path is intentionally untouched:
 * this module only resolves and snapshots the policy that will be applied when
 * a commission obligation is created. The current accrual path keeps using the
 * legacy 10% calculation until the stay-completion flow is activated by a
 * separate, explicit decision.
 */

export const COMMISSION_BASIS_POINTS_DEFAULT = 1_000 as const;
export const COMMISSION_BASIS_POINTS_DENOMINATOR = 10_000 as const;
export const COMMISSION_POLICY_LEGACY_VERSION = "legacy-10pct" as const;

export const commissionRateBasisPointsSchema = z
  .number()
  .int()
  .min(0)
  .max(COMMISSION_BASIS_POINTS_DENOMINATOR);

export const packageCommissionPolicyInputSchema = z.object({
  commissionRateBasisPoints: commissionRateBasisPointsSchema.optional(),
  commissionExempt: z.boolean().optional(),
  commissionPolicyEffectiveFrom: z.string().datetime().nullable().optional(),
  commissionPolicyVersion: z.string().trim().min(1).max(80).optional(),
});

export type PackageCommissionPolicyInput = z.infer<
  typeof packageCommissionPolicyInputSchema
>;

export const commissionPolicySnapshotSchema = z.object({
  packageId: z.string().nullable(),
  packageType: z.string().nullable(),
  rateBasisPoints: commissionRateBasisPointsSchema,
  exempt: z.boolean(),
  policyVersion: z.string().trim().min(1).max(80),
  effectiveFrom: z.string().datetime().nullable(),
  capturedAt: z.string().datetime(),
  source: z.enum(["package", "legacy"]),
});

export type CommissionPolicySnapshot = z.infer<
  typeof commissionPolicySnapshotSchema
>;

export interface ResolvedCommissionPolicy {
  rateBasisPoints: number;
  exempt: boolean;
  policyVersion: string;
  effectiveFrom: string | null;
  source: "package" | "legacy";
}

/**
 * Resolve the policy that applies at a specific instant. A policy whose
 * effective date is in the future never applies retroactively; the legacy 10%
 * default remains in force until that date.
 */
export function resolveCommissionPolicy(
  input: PackageCommissionPolicyInput | null | undefined,
  at: string,
): ResolvedCommissionPolicy {
  if (!input) {
    return {
      rateBasisPoints: COMMISSION_BASIS_POINTS_DEFAULT,
      exempt: false,
      policyVersion: COMMISSION_POLICY_LEGACY_VERSION,
      effectiveFrom: null,
      source: "legacy",
    };
  }

  const effectiveFrom = input.commissionPolicyEffectiveFrom ?? null;
  if (effectiveFrom && Date.parse(at) < Date.parse(effectiveFrom)) {
    return {
      rateBasisPoints: COMMISSION_BASIS_POINTS_DEFAULT,
      exempt: false,
      policyVersion: COMMISSION_POLICY_LEGACY_VERSION,
      effectiveFrom: null,
      source: "legacy",
    };
  }

  return {
    rateBasisPoints:
      input.commissionRateBasisPoints ?? COMMISSION_BASIS_POINTS_DEFAULT,
    exempt: input.commissionExempt === true,
    policyVersion:
      input.commissionPolicyVersion?.trim() ||
      COMMISSION_POLICY_LEGACY_VERSION,
    effectiveFrom,
    source: "package",
  };
}

export function buildCommissionPolicySnapshot(input: {
  packageId: string | null;
  packageType: string | null;
  policy: ResolvedCommissionPolicy;
  at: string;
}): CommissionPolicySnapshot {
  return commissionPolicySnapshotSchema.parse({
    packageId: input.packageId,
    packageType: input.packageType,
    rateBasisPoints: input.policy.rateBasisPoints,
    exempt: input.policy.exempt,
    policyVersion: input.policy.policyVersion,
    effectiveFrom: input.policy.effectiveFrom,
    capturedAt: input.at,
    source: input.policy.source,
  });
}

/**
 * General commission calculator for a resolved basis-points rate. The existing
 * legacy helper (`calculateBookingCommissionHalalas`) remains the only path
 * used by the live accrual flow.
 */
export function calculateCommissionForBasisPoints(
  priceHalalas: number,
  basisPoints: number,
): number {
  if (!Number.isSafeInteger(priceHalalas) || priceHalalas <= 0) {
    throw new RangeError("priceHalalas must be a positive safe integer");
  }
  if (
    !Number.isInteger(basisPoints) ||
    basisPoints < 0 ||
    basisPoints > COMMISSION_BASIS_POINTS_DENOMINATOR
  ) {
    throw new RangeError("basisPoints is out of range");
  }
  const numerator = priceHalalas * basisPoints;
  const whole = Math.floor(numerator / COMMISSION_BASIS_POINTS_DENOMINATOR);
  const remainder = numerator % COMMISSION_BASIS_POINTS_DENOMINATOR;
  return whole + (remainder * 2 >= COMMISSION_BASIS_POINTS_DENOMINATOR ? 1 : 0);
}
