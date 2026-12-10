import test from "node:test";
import assert from "node:assert/strict";
import {
  PAYMENT_COMPLETION_GRACE_DAYS,
  hasValidPropertyCreatedAt,
  isPropertyCompletionGraceElapsed,
} from "./paymentCompletionPolicy";

test("payment completion grace is exactly ten days from property.createdAt", () => {
  const createdAt = "2026-12-01T00:00:00.000Z";
  assert.equal(PAYMENT_COMPLETION_GRACE_DAYS, 10);
  assert.equal(
    isPropertyCompletionGraceElapsed(
      { createdAt },
      new Date("2026-12-10T23:59:59.999Z"),
    ),
    false,
  );
  assert.equal(
    isPropertyCompletionGraceElapsed(
      { createdAt },
      new Date("2026-12-11T00:00:00.000Z"),
    ),
    true,
  );
});

test("missing createdAt never grants the payment grace period", () => {
  assert.equal(
    isPropertyCompletionGraceElapsed({}, new Date("2030-01-01T00:00:00.000Z")),
    false,
  );
  assert.equal(isPropertyCompletionGraceElapsed(null), false);
});

test("createdAt validity is checked explicitly and invalid values fail safe", () => {
  assert.equal(
    hasValidPropertyCreatedAt({ createdAt: "2026-12-01T00:00:00.000Z" }),
    true,
  );
  assert.equal(hasValidPropertyCreatedAt({ createdAt: "not-a-date" }), false);
  assert.equal(hasValidPropertyCreatedAt({}), false);
  assert.equal(hasValidPropertyCreatedAt(null), false);
});
