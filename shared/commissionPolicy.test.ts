import test from "node:test";
import assert from "node:assert/strict";
import {
  buildCommissionPolicySnapshot,
  calculateCommissionForBasisPoints,
  resolveCommissionPolicy,
} from "./commissionPolicy";

test("missing package policy resolves to the legacy 10% default", () => {
  const resolved = resolveCommissionPolicy(null, "2026-12-07T00:00:00.000Z");
  assert.equal(resolved.rateBasisPoints, 1_000);
  assert.equal(resolved.exempt, false);
  assert.equal(resolved.source, "legacy");
});

test("a future effective date does not apply retroactively", () => {
  const resolved = resolveCommissionPolicy(
    {
      commissionRateBasisPoints: 500,
      commissionExempt: false,
      commissionPolicyEffectiveFrom: "2027-01-01T00:00:00.000Z",
      commissionPolicyVersion: "2027-v1",
    },
    "2026-12-07T00:00:00.000Z",
  );
  assert.equal(resolved.rateBasisPoints, 1_000);
  assert.equal(resolved.source, "legacy");
});

test("an effective package policy applies its rate or exemption", () => {
  const resolved = resolveCommissionPolicy(
    {
      commissionRateBasisPoints: 700,
      commissionExempt: true,
      commissionPolicyEffectiveFrom: "2026-12-01T00:00:00.000Z",
      commissionPolicyVersion: "2026-12-v1",
    },
    "2026-12-07T00:00:00.000Z",
  );
  assert.equal(resolved.rateBasisPoints, 700);
  assert.equal(resolved.exempt, true);
  assert.equal(resolved.policyVersion, "2026-12-v1");
  assert.equal(resolved.source, "package");
});

test("policy snapshot preserves the package, rate, exemption and version", () => {
  const policy = resolveCommissionPolicy(
    {
      commissionRateBasisPoints: 1_000,
      commissionPolicyVersion: "2026-12-v1",
    },
    "2026-12-07T00:00:00.000Z",
  );
  const snapshot = buildCommissionPolicySnapshot({
    packageId: "PKG-1",
    packageType: "مميز",
    policy,
    at: "2026-12-07T00:00:00.000Z",
  });
  assert.equal(snapshot.packageId, "PKG-1");
  assert.equal(snapshot.rateBasisPoints, 1_000);
  assert.equal(snapshot.exempt, false);
  assert.equal(snapshot.policyVersion, "2026-12-v1");
});

test("basis-point calculator keeps the legacy 10% result", () => {
  assert.equal(calculateCommissionForBasisPoints(10_000, 1_000), 1_000);
  assert.equal(calculateCommissionForBasisPoints(9_999, 1_000), 1_000);
  assert.equal(calculateCommissionForBasisPoints(10_000, 500), 500);
  assert.equal(calculateCommissionForBasisPoints(199, 1_000), 20);
});
