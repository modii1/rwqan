import { activeFirestore as db } from "../config/dataEnvironment";
import { firebaseService } from "../firebaseService";
import {
  buildCommissionPolicySnapshot,
  resolveCommissionPolicy,
  type CommissionPolicySnapshot,
  type PackageCommissionPolicyInput,
  type ResolvedCommissionPolicy,
} from "../../shared/commissionPolicy";
import type { Package } from "../../shared/schema";
import { selectCurrentSubscriptionForProperty } from "../utils/subscriptionSelection";

const COMMISSION_POLICY_FIELDS = [
  "commissionRateBasisPoints",
  "commissionExempt",
  "commissionPolicyEffectiveFrom",
  "commissionPolicyVersion",
] as const;

function policyInputFromPackage(
  pkg: Package | null,
): PackageCommissionPolicyInput | null {
  if (!pkg) return null;
  const raw = pkg as Package & Record<string, unknown>;
  const input: PackageCommissionPolicyInput = {};
  if (typeof raw.commissionRateBasisPoints === "number") {
    input.commissionRateBasisPoints = raw.commissionRateBasisPoints;
  }
  if (typeof raw.commissionExempt === "boolean") {
    input.commissionExempt = raw.commissionExempt;
  }
  if (
    typeof raw.commissionPolicyEffectiveFrom === "string" ||
    raw.commissionPolicyEffectiveFrom === null
  ) {
    input.commissionPolicyEffectiveFrom =
      raw.commissionPolicyEffectiveFrom as string | null;
  }
  if (typeof raw.commissionPolicyVersion === "string") {
    input.commissionPolicyVersion = raw.commissionPolicyVersion;
  }
  return Object.keys(input).length > 0 ? input : null;
}

export interface AdminPackageCommissionPolicy {
  id: string;
  name: string;
  type: string;
  isActive: boolean;
  commissionRateBasisPoints: number;
  commissionExempt: boolean;
  commissionPolicyEffectiveFrom: string | null;
  commissionPolicyVersion: string;
  resolved: ResolvedCommissionPolicy;
}

export class CommissionPolicyService {
  async listForAdmin(now = new Date()): Promise<AdminPackageCommissionPolicy[]> {
    const packages = await firebaseService.getAllPackages();
    const at = now.toISOString();
    return packages.map((pkg) => {
      const input = policyInputFromPackage(pkg);
      const resolved = resolveCommissionPolicy(input, at);
      return {
        id: pkg.id,
        name: pkg.name,
        type: pkg.type,
        isActive: pkg.isActive !== false,
        commissionRateBasisPoints: resolved.rateBasisPoints,
        commissionExempt: resolved.exempt,
        commissionPolicyEffectiveFrom: resolved.effectiveFrom,
        commissionPolicyVersion: resolved.policyVersion,
        resolved,
      };
    });
  }

  async updatePackagePolicy(
    packageId: string,
    input: {
      commissionRateBasisPoints?: number;
      commissionExempt?: boolean;
      commissionPolicyEffectiveFrom?: string | null;
      commissionPolicyVersion?: string;
    },
  ): Promise<AdminPackageCommissionPolicy | null> {
    const updates: Record<string, unknown> = {};
    if (input.commissionRateBasisPoints !== undefined) {
      if (
        !Number.isInteger(input.commissionRateBasisPoints) ||
        input.commissionRateBasisPoints < 0 ||
        input.commissionRateBasisPoints > 10_000
      ) {
        throw new RangeError("نسبة العمولة يجب أن تكون بين 0% و100%.");
      }
      updates.commissionRateBasisPoints = input.commissionRateBasisPoints;
    }
    if (input.commissionExempt !== undefined) {
      updates.commissionExempt = input.commissionExempt === true;
    }
    if (input.commissionPolicyEffectiveFrom !== undefined) {
      if (input.commissionPolicyEffectiveFrom !== null) {
        const parsed = Date.parse(input.commissionPolicyEffectiveFrom);
        if (!Number.isFinite(parsed)) {
          throw new RangeError("تاريخ سريان سياسة العمولة غير صالح.");
        }
        updates.commissionPolicyEffectiveFrom = new Date(parsed).toISOString();
      } else {
        updates.commissionPolicyEffectiveFrom = null;
      }
    }
    if (input.commissionPolicyVersion !== undefined) {
      const version = input.commissionPolicyVersion.trim();
      if (!version) {
        throw new RangeError("إصدار سياسة العمولة مطلوب.");
      }
      updates.commissionPolicyVersion = version.slice(0, 80);
    }
    if (Object.keys(updates).length === 0) return null;
    const updated = await firebaseService.updatePackage(packageId, updates);
    if (!updated) return null;
    const inputPolicy = policyInputFromPackage(updated);
    const resolved = resolveCommissionPolicy(inputPolicy, new Date().toISOString());
    return {
      id: updated.id,
      name: updated.name,
      type: updated.type,
      isActive: updated.isActive !== false,
      commissionRateBasisPoints: resolved.rateBasisPoints,
      commissionExempt: resolved.exempt,
      commissionPolicyEffectiveFrom: resolved.effectiveFrom,
      commissionPolicyVersion: resolved.policyVersion,
      resolved,
    };
  }

  async resolveForPackage(
    packageId: string | null,
    at: string,
  ): Promise<ResolvedCommissionPolicy> {
    if (!packageId) return resolveCommissionPolicy(null, at);
    const pkg = await firebaseService.getPackageById(packageId);
    return resolveCommissionPolicy(policyInputFromPackage(pkg), at);
  }

  async snapshotForProperty(
    propertyNumber: string,
    at: string,
  ): Promise<CommissionPolicySnapshot> {
    const subscriptions = await firebaseService.getSubscriptions();
    const subscription = selectCurrentSubscriptionForProperty(
      subscriptions,
      propertyNumber,
    );
    const packageId = subscription?.packageId || null;
    const pkg = packageId
      ? await firebaseService.getPackageById(packageId)
      : null;
    const policy = resolveCommissionPolicy(policyInputFromPackage(pkg), at);
    return buildCommissionPolicySnapshot({
      packageId,
      packageType: pkg?.type ?? subscription?.packageType ?? null,
      policy,
      at,
    });
  }

  /**
   * Best-effort additive snapshot. It never changes the commission amount,
   * timing, or status; it only records which policy was in force when the
   * booking was confirmed. A failure here must not fail the booking.
   */
  async captureBookingPolicySnapshot(
    bookingId: string,
    at?: string,
  ): Promise<CommissionPolicySnapshot | null> {
    const ref = db.collection("booking_followups").doc(bookingId);
    const snapshot = await ref.get();
    if (!snapshot.exists) return null;
    const booking = snapshot.data() as Record<string, any>;
    if (booking.commissionPolicySnapshot) {
      return booking.commissionPolicySnapshot as CommissionPolicySnapshot;
    }
    const capturedAt =
      at ||
      (typeof booking.confirmedAt === "string"
        ? booking.confirmedAt
        : new Date().toISOString());
    const policy = await this.snapshotForProperty(
      String(booking.propertyNumber || ""),
      capturedAt,
    );
    await ref.update({
      commissionPolicySnapshot: policy,
      updatedAt: new Date().toISOString(),
    });
    return policy;
  }
}

export const commissionPolicyService = new CommissionPolicyService();
export { COMMISSION_POLICY_FIELDS };
