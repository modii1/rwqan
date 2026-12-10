import assert from "node:assert/strict";
import test from "node:test";

import { shouldApplyNewPropertyCompletionGrace } from "./paymentScenarioFlow";

const DAY_MS = 24 * 60 * 60 * 1_000;

function daysAgo(days: number): string {
  return new Date(Date.now() - days * DAY_MS).toISOString();
}

test("new incomplete property is not grace-eligible before ten days", () => {
  assert.equal(
    shouldApplyNewPropertyCompletionGrace(
      { verificationStatus: "pending", createdAt: daysAgo(9) } as any,
      null,
    ),
    false,
  );
});

test("new incomplete property is grace-eligible exactly at ten days and after", () => {
  assert.equal(
    shouldApplyNewPropertyCompletionGrace(
      { verificationStatus: "pending", createdAt: daysAgo(10) } as any,
      null,
    ),
    true,
  );
  assert.equal(
    shouldApplyNewPropertyCompletionGrace(
      { verificationStatus: "pending", createdAt: daysAgo(11) } as any,
      null,
    ),
    true,
  );
});

test("old property with a prior subscription never uses the new-property grace", () => {
  assert.equal(
    shouldApplyNewPropertyCompletionGrace(
      { verificationStatus: "pending", createdAt: daysAgo(20) } as any,
      { id: "SUB-1", propertyNumber: "PROP-1", status: "نشط" } as any,
    ),
    false,
  );
});

test("already approved or verified property never uses the new-property grace", () => {
  for (const verificationStatus of ["approved", "verified"]) {
    assert.equal(
      shouldApplyNewPropertyCompletionGrace(
        { verificationStatus, createdAt: daysAgo(20) } as any,
        null,
      ),
      false,
    );
  }
});

test("admin-rejected property never uses the new-property grace", () => {
  assert.equal(
    shouldApplyNewPropertyCompletionGrace(
      { verificationStatus: "rejected", createdAt: daysAgo(20) } as any,
      null,
    ),
    false,
  );
});

test("missing or invalid createdAt never grants the new-property grace", () => {
  assert.equal(
    shouldApplyNewPropertyCompletionGrace(
      { verificationStatus: "pending", createdAt: "" } as any,
      null,
    ),
    false,
  );
  assert.equal(
    shouldApplyNewPropertyCompletionGrace(
      { verificationStatus: "pending", createdAt: "not-a-date" } as any,
      null,
    ),
    false,
  );
});
