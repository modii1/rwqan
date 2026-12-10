import assert from "node:assert/strict";
import test from "node:test";

import {
  activateVerifiedPaymentSubscription,
  calculateActionDates,
  hasPriorSubscription,
  isLegacyPaymentFulfillment,
  normalizeSubscriptionBoundaryEndDate,
  queueVerifiedNewPropertyForAdminApproval,
  requiresInitialPropertyApproval,
  syncMultiPropertyRecord,
  validatePaymentSubscriptionAction,
  validateSubscriptionAction,
} from "./paymentScenarioFlow";
import { firebaseService } from "../firebaseService";
import { PartialMutationError } from "../errors/AdminApprovalError";

function subscription(status: string, daysFromNow: number) {
  const endDate = new Date();
  endDate.setUTCDate(endDate.getUTCDate() + daysFromNow);

  return {
    id: "sub-test",
    propertyNumber: "12345",
    packageId: "pkg-test",
    startDate: new Date().toISOString(),
    endDate: endDate.toISOString(),
    status,
  } as any;
}

test("keeps inactive subscriptions out of upgrade and extension flows", () => {
  const inactive = subscription("غير نشط", 30);

  assert.equal(validateSubscriptionAction("upgrade", inactive).ok, false);
  assert.equal(validateSubscriptionAction("extend", inactive).ok, false);
});

test("starts a new activation from today for a prior inactive subscription", () => {
  const inactive = subscription("غير نشط", 30);
  const before = Date.now();
  const dates = calculateActionDates("new", inactive, 30);
  const after = Date.now();

  assert.equal(hasPriorSubscription(inactive), true);
  assert.ok(dates.startDate.getTime() <= after);
  assert.ok(dates.startDate.getTime() >= before - 24 * 60 * 60 * 1000);
  assert.ok(dates.endDate.getTime() > dates.startDate.getTime());
});

test("recognizes cancelled subscription history even when its end date was cleared", () => {
  const cancelledHistory = {
    id: "SUB-12345",
    propertyNumber: "12345",
    packageId: "pkg-test",
    paymentId: "PAY-OLD",
    startDate: "2026-08-02",
    endDate: "",
    status: "منتهي",
  } as any;

  assert.equal(hasPriorSubscription(cancelledHistory), true);
  assert.equal(hasPriorSubscription(null), false);
  assert.equal(
    hasPriorSubscription({ ...cancelledHistory, isPlaceholder: true }),
    false,
  );
});

test("does not request initial approval again for a previously approved property", () => {
  assert.equal(
    requiresInitialPropertyApproval(
      { verificationStatus: "approved" } as any,
      null,
    ),
    false,
  );
  assert.equal(
    requiresInitialPropertyApproval(
      { verificationStatus: "verified" } as any,
      null,
    ),
    false,
  );
  assert.equal(
    requiresInitialPropertyApproval(
      { verificationStatus: "pending" } as any,
      null,
    ),
    true,
  );
});

test("keeps the ten-day extension window for active subscriptions", () => {
  const elevenDays = validateSubscriptionAction("extend", subscription("نشط", 11));
  const tenDays = validateSubscriptionAction("extend", subscription("نشط", 10));
  const lastDay = validateSubscriptionAction("extend", subscription("نشط", 0));
  const expiringStatus = validateSubscriptionAction("extend", subscription("expiring", 5));
  const expired = validateSubscriptionAction("extend", subscription("نشط", -1));

  assert.equal(elevenDays.ok, false);
  assert.deepEqual(tenDays, { ok: true });
  assert.deepEqual(lastDay, { ok: true });
  assert.deepEqual(expiringStatus, { ok: true });
  assert.equal(expired.ok, false);
});

test("new activation cannot replace an active subscription", () => {
  assert.equal(validatePaymentSubscriptionAction("new", subscription("نشط", 20)).ok, false);
  assert.deepEqual(
    validatePaymentSubscriptionAction("new", subscription("منتهي", -1)),
    { ok: true },
  );
  assert.equal(validatePaymentSubscriptionAction("unknown", null).ok, false);
});

test("multi-property sync keeps one canonical group and removes overlapping legacy duplicates", async () => {
  const originals = {
    getMultiPropertySubscriptions: firebaseService.getMultiPropertySubscriptions,
    updateMultiPropertySubscription: firebaseService.updateMultiPropertySubscription,
    deleteMultiPropertySubscription: firebaseService.deleteMultiPropertySubscription,
  };
  const updates: string[] = [];
  const deletions: string[] = [];
  (firebaseService as any).getMultiPropertySubscriptions = async () => [
    {
      id: "OLD-REVERSED",
      propertyNumber1: "PROP-CHILD",
      propertyNumber2: "PROP-MAIN",
      additionalProperties: ["PROP-MAIN"],
    },
    {
      id: "CANONICAL",
      propertyNumber1: "PROP-MAIN",
      propertyNumber2: "PROP-CHILD",
      additionalProperties: ["PROP-CHILD"],
    },
    {
      id: "UNRELATED",
      propertyNumber1: "PROP-OTHER",
      propertyNumber2: "PROP-SEPARATE",
    },
  ];
  (firebaseService as any).updateMultiPropertySubscription = async (id: string) => {
    updates.push(id);
  };
  (firebaseService as any).deleteMultiPropertySubscription = async (id: string) => {
    deletions.push(id);
  };

  try {
    await syncMultiPropertyRecord({
      mainPropertyNumber: "PROP-MAIN",
      linkedProperties: ["PROP-CHILD"],
      packageId: "PKG-VIP",
      startDate: new Date().toISOString(),
      endDate: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString(),
      paymentId: "PAY-1",
    });

    assert.deepEqual(updates, ["CANONICAL"]);
    assert.deepEqual(deletions, ["OLD-REVERSED"]);
  } finally {
    firebaseService.getMultiPropertySubscriptions = originals.getMultiPropertySubscriptions;
    firebaseService.updateMultiPropertySubscription = originals.updateMultiPropertySubscription;
    firebaseService.deleteMultiPropertySubscription = originals.deleteMultiPropertySubscription;
  }
});

test("legacy fulfillment detection never bypasses an existing claim state", () => {
  const matchingSubscription = { paymentId: "PAY-1" } as any;

  assert.equal(
    isLegacyPaymentFulfillment({ id: "PAY-1" }, matchingSubscription),
    true,
  );
  assert.equal(
    isLegacyPaymentFulfillment(
      { id: "PAY-1", fulfillmentState: "processing" },
      matchingSubscription,
    ),
    false,
  );
  assert.equal(
    isLegacyPaymentFulfillment(
      { id: "PAY-1", fulfillmentState: "failed" },
      matchingSubscription,
    ),
    false,
  );
  assert.equal(
    isLegacyPaymentFulfillment(
      { id: "PAY-1", fulfilledAt: new Date().toISOString() },
      matchingSubscription,
    ),
    false,
  );
});

test("administratively suspended subscriptions reject every payment action", () => {
  for (const status of ["موقوف مؤقتاً", " suspended "]) {
    const stopped = subscription(status, 20);
    for (const action of ["new", "extend", "upgrade"] as const) {
      const result = validatePaymentSubscriptionAction(action, stopped);
      assert.equal(result.ok, false);
      if (!result.ok) {
        assert.equal(result.status, 423);
        assert.match(result.error, /موقوف مؤقتاً/);
      }
    }
  }
});

test("payment fulfillment cannot overwrite a suspension created after payment", async () => {
  const originals = {
    getSubscriptionByPropertyNumber:
      firebaseService.getSubscriptionByPropertyNumber,
    claimPaymentFulfillment: firebaseService.claimPaymentFulfillment,
  };
  let fulfillmentClaims = 0;
  (firebaseService as any).getSubscriptionByPropertyNumber = async () => ({
    ...subscription("موقوف مؤقتاً", 20),
    suspendedAt: new Date().toISOString(),
    remainingDurationMs: 20 * 24 * 60 * 60 * 1000,
  });
  (firebaseService as any).claimPaymentFulfillment = async () => {
    fulfillmentClaims += 1;
    return { status: "claimed", token: "must-not-be-created" };
  };

  try {
    await assert.rejects(
      () =>
        activateVerifiedPaymentSubscription({
          payment: {
            id: "PAY-SUSPENDED",
            propertyNumber: "12345",
            packageId: "pkg-test",
            status: "نجح - قيد التحقق",
          } as any,
          property: { propertyNumber: "12345" } as any,
          pkg: {
            id: "pkg-test",
            duration: 30,
            price: 100,
            type: "مميز",
          } as any,
          startDate: new Date(),
          endDate: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
        }),
      (error: unknown) => {
        assert.ok(error instanceof Error);
        assert.equal((error as any).code, "PROPERTY_SUSPENDED");
        assert.equal((error as any).status, 423);
        return true;
      },
    );
    assert.equal(fulfillmentClaims, 0);
  } finally {
    firebaseService.getSubscriptionByPropertyNumber =
      originals.getSubscriptionByPropertyNumber;
    firebaseService.claimPaymentFulfillment =
      originals.claimPaymentFulfillment;
  }
});

const emptyPropertyPlan = {
  kept: [],
  unlinked: [],
  maxProperties: 1,
  allowedLinkedCount: 0,
};

test("new-property queue stores and returns the same capped legacy pending end date", async () => {
  const originals = {
    getSubscriptionByPropertyNumber:
      firebaseService.getSubscriptionByPropertyNumber,
    claimPaymentFulfillment: firebaseService.claimPaymentFulfillment,
    updatePayment: firebaseService.updatePayment,
    updateProperty: firebaseService.updateProperty,
    releasePaymentFulfillment: firebaseService.releasePaymentFulfillment,
  };
  let paymentUpdate: any = {};
  const queueOperations: string[] = [];
  (firebaseService as any).getSubscriptionByPropertyNumber = async () => null;
  (firebaseService as any).claimPaymentFulfillment = async () => ({
    status: "claimed",
    token: "queue-token",
  });
  (firebaseService as any).updatePayment = async (_id: string, updates: any) => {
    paymentUpdate = { ...paymentUpdate, ...updates };
    queueOperations.push(
      updates.propertyApprovalQueuedAt ? "queue-marker" : "payment-pending",
    );
    return updates;
  };
  (firebaseService as any).updateProperty = async () => {
    queueOperations.push("property-pending");
  };
  (firebaseService as any).releasePaymentFulfillment = async () => {
    queueOperations.push("claim-release");
  };

  try {
    const farFuture = new Date(Date.now() + 365 * 24 * 60 * 60 * 1000);
    const result = await queueVerifiedNewPropertyForAdminApproval({
      payment: {
        id: "PAY-QUEUE-DATE",
        propertyNumber: "PROP-QUEUE",
        packageId: "PKG-1",
        amount: 100,
        finalAmount: 100,
        discountAmount: 0,
        status: "pending",
        action: "new",
      } as any,
      property: { propertyNumber: "PROP-QUEUE" } as any,
      pkg: {
        id: "PKG-1",
        name: "Package",
        duration: 30,
        price: 100,
        type: "premium",
      } as any,
      startDate: new Date(),
      endDate: farFuture,
      propertyPlan: emptyPropertyPlan,
    });

    assert.equal(result.endDate, paymentUpdate.pendingEndDate);
    assert.equal(paymentUpdate.pendingPropertyApproval, true);
    assert.ok(Number.isFinite(Date.parse(paymentUpdate.propertyApprovalQueuedAt)));
    assert.deepEqual(queueOperations, [
      "payment-pending",
      "property-pending",
      "queue-marker",
      "claim-release",
    ]);
    assert.ok(new Date(result.endDate).getTime() < farFuture.getTime());
  } finally {
    firebaseService.getSubscriptionByPropertyNumber =
      originals.getSubscriptionByPropertyNumber;
    firebaseService.claimPaymentFulfillment =
      originals.claimPaymentFulfillment;
    firebaseService.updatePayment = originals.updatePayment;
    firebaseService.updateProperty = originals.updateProperty;
    firebaseService.releasePaymentFulfillment =
      originals.releasePaymentFulfillment;
  }
});

test("activation persists and returns one canonical capped end date", async () => {
  const originals = {
    getSubscriptionByPropertyNumber:
      firebaseService.getSubscriptionByPropertyNumber,
    claimPaymentFulfillment: firebaseService.claimPaymentFulfillment,
    addSubscriptionToSheet: firebaseService.addSubscriptionToSheet,
    updatePayment: firebaseService.updatePayment,
    updateVerificationStatus: firebaseService.updateVerificationStatus,
    getMultiPropertySubscriptions:
      firebaseService.getMultiPropertySubscriptions,
    completePaymentFulfillment: firebaseService.completePaymentFulfillment,
  };
  let storedSubscription: any;
  (firebaseService as any).getSubscriptionByPropertyNumber = async () => null;
  (firebaseService as any).claimPaymentFulfillment = async () => ({
    status: "claimed",
    token: "activation-token",
  });
  (firebaseService as any).addSubscriptionToSheet = async (
    _propertyNumber: string,
    data: any,
  ) => {
    storedSubscription = data;
  };
  (firebaseService as any).updatePayment = async () => undefined;
  (firebaseService as any).updateVerificationStatus = async () => undefined;
  (firebaseService as any).getMultiPropertySubscriptions = async () => [];
  (firebaseService as any).completePaymentFulfillment = async () => undefined;

  try {
    const legacyPendingEnd = "2030-12-31T23:59:59.999Z";
    const expected = normalizeSubscriptionBoundaryEndDate(legacyPendingEnd);
    const result = await activateVerifiedPaymentSubscription({
      payment: {
        id: "PAY-ACTIVATE-DATE",
        propertyNumber: "PROP-ACTIVATE",
        packageId: "PKG-1",
        amount: 100,
        finalAmount: 100,
        discountAmount: 0,
        status: "نجح - قيد التحقق",
        action: "new",
      } as any,
      property: { propertyNumber: "PROP-ACTIVATE" } as any,
      pkg: {
        id: "PKG-1",
        name: "Package",
        duration: 30,
        price: 100,
        type: "premium",
      } as any,
      startDate: new Date(),
      endDate: legacyPendingEnd,
      propertyPlan: emptyPropertyPlan,
    });

    assert.equal(storedSubscription.endDate, expected);
    assert.equal(result.endDate, expected);
  } finally {
    firebaseService.getSubscriptionByPropertyNumber =
      originals.getSubscriptionByPropertyNumber;
    firebaseService.claimPaymentFulfillment =
      originals.claimPaymentFulfillment;
    firebaseService.addSubscriptionToSheet =
      originals.addSubscriptionToSheet;
    firebaseService.updatePayment = originals.updatePayment;
    firebaseService.updateVerificationStatus =
      originals.updateVerificationStatus;
    firebaseService.getMultiPropertySubscriptions =
      originals.getMultiPropertySubscriptions;
    firebaseService.completePaymentFulfillment =
      originals.completePaymentFulfillment;
  }
});

test("later approval reuses an immediately activated subscription without duplicating it", async () => {
  const originals = {
    getSubscriptionByPropertyNumber:
      firebaseService.getSubscriptionByPropertyNumber,
    claimPaymentFulfillment: firebaseService.claimPaymentFulfillment,
    addSubscriptionToSheet: firebaseService.addSubscriptionToSheet,
    updatePayment: firebaseService.updatePayment,
    updateProperty: firebaseService.updateProperty,
    updateVerificationStatus: firebaseService.updateVerificationStatus,
    getMultiPropertySubscriptions:
      firebaseService.getMultiPropertySubscriptions,
    completePaymentFulfillment: firebaseService.completePaymentFulfillment,
  };
  const paidAt = "2026-12-01T00:00:00.000Z";
  const paidUntil = "2026-12-31T20:59:59.999Z";
  const existingSubscription = {
    id: "SUB-PROP-GRACE",
    propertyNumber: "PROP-GRACE",
    packageId: "PKG-GRACE",
    startDate: paidAt,
    endDate: paidUntil,
    status: "نشط",
    subscriptionType: "مميز",
    paymentId: "PAY-GRACE",
  } as any;
  let addSubscriptionCalls = 0;
  let verificationWrite: any = null;
  const propertyWrites: any[] = [];

  (firebaseService as any).getSubscriptionByPropertyNumber = async () =>
    existingSubscription;
  // The queue path releases its short-lived claim, so the later approval sees
  // the previous "failed" state rather than the legacy undefined state.
  (firebaseService as any).claimPaymentFulfillment = async () => ({
    status: "claimed",
    token: "admin-approval-token",
    previousState: "failed",
  });
  (firebaseService as any).addSubscriptionToSheet = async () => {
    addSubscriptionCalls += 1;
  };
  (firebaseService as any).updatePayment = async () => undefined;
  (firebaseService as any).updateProperty = async (_n: string, updates: any) => {
    propertyWrites.push(updates);
  };
  (firebaseService as any).updateVerificationStatus = async (
    _n: string,
    status: string,
  ) => {
    verificationWrite = status;
    return { propertyNumber: "PROP-GRACE", verificationStatus: status } as any;
  };
  (firebaseService as any).getMultiPropertySubscriptions = async () => [];
  (firebaseService as any).completePaymentFulfillment = async () => undefined;

  try {
    // The admin approval handler always passes freshly calculated dates, but
    // the subscription already created for this payment must win: no second
    // subscription, no extension, and the original start/end stay untouched.
    const result = await activateVerifiedPaymentSubscription({
      payment: {
        id: "PAY-GRACE",
        propertyNumber: "PROP-GRACE",
        packageId: "PKG-GRACE",
        amount: 100,
        finalAmount: 100,
        status: "نجح - قيد التحقق",
        action: "new",
        pendingStartDate: paidAt,
        pendingEndDate: paidUntil,
      } as any,
      property: { propertyNumber: "PROP-GRACE" } as any,
      pkg: {
        id: "PKG-GRACE",
        name: "Grace Package",
        duration: 30,
        price: 100,
        type: "premium",
      } as any,
      startDate: new Date(),
      endDate: new Date(),
      propertyPlan: emptyPropertyPlan,
      allowedPaymentStatuses: ["نجح - قيد التحقق"],
    });

    assert.equal(addSubscriptionCalls, 0);
    assert.equal(result.startDate, paidAt);
    assert.equal(result.endDate, paidUntil);
    assert.equal(verificationWrite, "approved");
    assert.ok(
      propertyWrites.some((update) => update.pendingPaidSubscription === false),
    );
  } finally {
    firebaseService.getSubscriptionByPropertyNumber =
      originals.getSubscriptionByPropertyNumber;
    firebaseService.claimPaymentFulfillment =
      originals.claimPaymentFulfillment;
    firebaseService.addSubscriptionToSheet =
      originals.addSubscriptionToSheet;
    firebaseService.updatePayment = originals.updatePayment;
    firebaseService.updateProperty = originals.updateProperty;
    firebaseService.updateVerificationStatus =
      originals.updateVerificationStatus;
    firebaseService.getMultiPropertySubscriptions =
      originals.getMultiPropertySubscriptions;
    firebaseService.completePaymentFulfillment =
      originals.completePaymentFulfillment;
  }
});

test("queued downgrade retry keeps the original unlink plan after payment arrays narrow", async () => {
  const originals = {
    getSubscriptionByPropertyNumber: firebaseService.getSubscriptionByPropertyNumber,
    claimPaymentFulfillment: firebaseService.claimPaymentFulfillment,
    updatePayment: firebaseService.updatePayment,
    updateProperty: firebaseService.updateProperty,
    updateSubscription: firebaseService.updateSubscription,
    releasePaymentFulfillment: firebaseService.releasePaymentFulfillment,
  };
  const basePayment: any = {
    id: "PAY-QUEUE-RETRY",
    propertyNumber: "PROP-MAIN",
    packageId: "PKG-DOWNGRADE",
    amount: 100,
    finalAmount: 100,
    discountAmount: 0,
    status: "pending",
    action: "upgrade",
    additionalProperties: ["PROP-KEEP", "PROP-UNLINK"],
    linkedProperties: ["PROP-KEEP", "PROP-UNLINK"],
  };
  const pkg: any = {
    id: "PKG-DOWNGRADE",
    name: "One linked property",
    duration: 30,
    price: 100,
    type: "premium",
    maxProperties: 2,
  };
  let persistedPaymentUpdate: any = null;
  let failFirstPropertyWrite = true;
  const propertyWrites: string[] = [];
  const subscriptionWrites: string[] = [];

  (firebaseService as any).getSubscriptionByPropertyNumber = async (
    propertyNumber: string,
  ) => propertyNumber === "PROP-UNLINK"
    ? { id: "LEGACY-UNLINK", propertyNumber }
    : null;
  (firebaseService as any).claimPaymentFulfillment = async () => ({
    status: "claimed",
    token: `queue-${Math.random()}`,
  });
  (firebaseService as any).updatePayment = async (_id: string, updates: any) => {
    persistedPaymentUpdate = { ...(persistedPaymentUpdate || {}), ...updates };
  };
  (firebaseService as any).updateProperty = async (propertyNumber: string) => {
    if (failFirstPropertyWrite) {
      failFirstPropertyWrite = false;
      throw new Error("simulated first queue write failure");
    }
    propertyWrites.push(propertyNumber);
  };
  (firebaseService as any).updateSubscription = async (id: string) => {
    subscriptionWrites.push(id);
  };
  (firebaseService as any).releasePaymentFulfillment = async () => undefined;

  try {
    await assert.rejects(
      queueVerifiedNewPropertyForAdminApproval({
        payment: basePayment,
        property: { propertyNumber: "PROP-MAIN" } as any,
        pkg,
        startDate: new Date(),
        endDate: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
      }),
      PartialMutationError,
    );
    assert.deepEqual(persistedPaymentUpdate.fulfillmentPlan.unlinked, [
      "PROP-UNLINK",
    ]);
    assert.deepEqual(persistedPaymentUpdate.additionalProperties, ["PROP-KEEP"]);

    const retryPayment = {
      ...basePayment,
      ...persistedPaymentUpdate,
    };
    const result = await queueVerifiedNewPropertyForAdminApproval({
      payment: retryPayment,
      property: { propertyNumber: "PROP-MAIN" } as any,
      pkg,
      startDate: new Date(),
      endDate: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
    });

    assert.deepEqual(result.unlinkedProperties, ["PROP-UNLINK"]);
    assert.ok(propertyWrites.includes("PROP-UNLINK"));
    assert.deepEqual(subscriptionWrites, ["LEGACY-UNLINK"]);
  } finally {
    firebaseService.getSubscriptionByPropertyNumber = originals.getSubscriptionByPropertyNumber;
    firebaseService.claimPaymentFulfillment = originals.claimPaymentFulfillment;
    firebaseService.updatePayment = originals.updatePayment;
    firebaseService.updateProperty = originals.updateProperty;
    firebaseService.updateSubscription = originals.updateSubscription;
    firebaseService.releasePaymentFulfillment = originals.releasePaymentFulfillment;
  }
});

test("activation downgrade retry uses its persisted pre-mutation group snapshot", async () => {
  const originals = {
    getSubscriptionByPropertyNumber: firebaseService.getSubscriptionByPropertyNumber,
    claimPaymentFulfillment: firebaseService.claimPaymentFulfillment,
    updatePayment: firebaseService.updatePayment,
    addSubscriptionToSheet: firebaseService.addSubscriptionToSheet,
    updateProperty: firebaseService.updateProperty,
    updateVerificationStatus: firebaseService.updateVerificationStatus,
    syncLinkedProperty: firebaseService.syncLinkedProperty,
    updateSubscription: firebaseService.updateSubscription,
    getMultiPropertySubscriptions: firebaseService.getMultiPropertySubscriptions,
    createMultiPropertySubscription: firebaseService.createMultiPropertySubscription,
    completePaymentFulfillment: firebaseService.completePaymentFulfillment,
  };
  const basePayment: any = {
    id: "PAY-ACTIVATE-RETRY",
    propertyNumber: "PROP-MAIN",
    packageId: "PKG-DOWNGRADE",
    amount: 100,
    finalAmount: 100,
    discountAmount: 0,
    status: "نجح - قيد التحقق",
    action: "upgrade",
    additionalProperties: ["PROP-KEEP", "PROP-UNLINK"],
    linkedProperties: ["PROP-KEEP", "PROP-UNLINK"],
  };
  const pkg: any = {
    id: "PKG-DOWNGRADE",
    name: "One linked property",
    duration: 30,
    price: 100,
    type: "premium",
    maxProperties: 2,
  };
  let persistedPlan: any = null;
  let appliedMainSubscription: any = null;
  let failFirstVerification = true;
  let mainSubscriptionWrites = 0;
  let fulfillmentCompletions = 0;
  const propertyWrites: string[] = [];
  const unlinkedSubscriptionWrites: string[] = [];

  (firebaseService as any).getSubscriptionByPropertyNumber = async (
    propertyNumber: string,
  ) => {
    if (propertyNumber === "PROP-MAIN") return appliedMainSubscription;
    if (propertyNumber === "PROP-UNLINK") {
      return { id: "LEGACY-UNLINK", propertyNumber };
    }
    return null;
  };
  (firebaseService as any).claimPaymentFulfillment = async () => ({
    status: "claimed",
    token: `activation-${Math.random()}`,
    previousState: "processing",
  });
  (firebaseService as any).updatePayment = async (_id: string, updates: any) => {
    persistedPlan = updates.fulfillmentPlan || persistedPlan;
  };
  (firebaseService as any).addSubscriptionToSheet = async (
    propertyNumber: string,
    data: any,
  ) => {
    mainSubscriptionWrites += 1;
    appliedMainSubscription = {
      id: "LEGACY-MAIN",
      propertyNumber,
      ...data,
      status: "نشط",
    };
  };
  (firebaseService as any).updateProperty = async (propertyNumber: string) => {
    propertyWrites.push(propertyNumber);
  };
  (firebaseService as any).updateVerificationStatus = async () => {
    if (failFirstVerification) {
      failFirstVerification = false;
      throw new Error("simulated post-main failure");
    }
  };
  (firebaseService as any).syncLinkedProperty = async () => undefined;
  (firebaseService as any).updateSubscription = async (id: string) => {
    unlinkedSubscriptionWrites.push(id);
  };
  (firebaseService as any).getMultiPropertySubscriptions = async () => [];
  (firebaseService as any).createMultiPropertySubscription = async () => ({});
  (firebaseService as any).completePaymentFulfillment = async () => {
    fulfillmentCompletions += 1;
  };

  const requestedStartDate = new Date("2026-07-27T00:00:00.000Z");
  const requestedEndDate = new Date("2026-08-26T20:59:59.999Z");

  try {
    await assert.rejects(
      activateVerifiedPaymentSubscription({
        payment: basePayment,
        property: { propertyNumber: "PROP-MAIN" } as any,
        pkg,
        startDate: requestedStartDate,
        endDate: requestedEndDate,
      }),
      PartialMutationError,
    );
    assert.deepEqual(persistedPlan.unlinked, ["PROP-UNLINK"]);
    assert.deepEqual(appliedMainSubscription.linkedProperties, ["PROP-KEEP"]);
    const endDateAfterFirstWrite = appliedMainSubscription.endDate;
    assert.equal(mainSubscriptionWrites, 1);
    assert.equal(fulfillmentCompletions, 0);

    const result = await activateVerifiedPaymentSubscription({
      payment: {
        ...basePayment,
        additionalProperties: ["PROP-KEEP"],
        linkedProperties: ["PROP-KEEP"],
        fulfillmentPlan: persistedPlan,
      },
      property: { propertyNumber: "PROP-MAIN" } as any,
      pkg,
      startDate: requestedStartDate,
      endDate: requestedEndDate,
    });

    assert.deepEqual(result.unlinkedProperties, ["PROP-UNLINK"]);
    assert.equal(result.endDate, endDateAfterFirstWrite);
    assert.equal(appliedMainSubscription.endDate, endDateAfterFirstWrite);
    assert.equal(mainSubscriptionWrites, 1);
    assert.equal(fulfillmentCompletions, 1);
    assert.ok(propertyWrites.includes("PROP-UNLINK"));
    assert.deepEqual(unlinkedSubscriptionWrites, ["LEGACY-UNLINK"]);
  } finally {
    firebaseService.getSubscriptionByPropertyNumber = originals.getSubscriptionByPropertyNumber;
    firebaseService.claimPaymentFulfillment = originals.claimPaymentFulfillment;
    firebaseService.updatePayment = originals.updatePayment;
    firebaseService.addSubscriptionToSheet = originals.addSubscriptionToSheet;
    firebaseService.updateProperty = originals.updateProperty;
    firebaseService.updateVerificationStatus = originals.updateVerificationStatus;
    firebaseService.syncLinkedProperty = originals.syncLinkedProperty;
    firebaseService.updateSubscription = originals.updateSubscription;
    firebaseService.getMultiPropertySubscriptions = originals.getMultiPropertySubscriptions;
    firebaseService.createMultiPropertySubscription = originals.createMultiPropertySubscription;
    firebaseService.completePaymentFulfillment = originals.completePaymentFulfillment;
  }
});

test("new-property queue uses the atomic queue claim and performs no writes when already queued", async () => {
  const originals = {
    getSubscriptionByPropertyNumber:
      firebaseService.getSubscriptionByPropertyNumber,
    claimPaymentFulfillment: firebaseService.claimPaymentFulfillment,
    updatePayment: firebaseService.updatePayment,
    updateProperty: firebaseService.updateProperty,
    updateSubscription: firebaseService.updateSubscription,
    releasePaymentFulfillment: firebaseService.releasePaymentFulfillment,
  };
  const writes: string[] = [];
  let claimArguments: any[] | undefined;

  (firebaseService as any).getSubscriptionByPropertyNumber = async () => null;
  (firebaseService as any).claimPaymentFulfillment = async (...args: any[]) => {
    claimArguments = args;
    return { status: "queued" };
  };
  for (const methodName of [
    "updatePayment",
    "updateProperty",
    "updateSubscription",
    "releasePaymentFulfillment",
  ] as const) {
    (firebaseService as any)[methodName] = async () => {
      writes.push(methodName);
      throw new Error(`Unexpected write: ${methodName}`);
    };
  }

  try {
    const result = await queueVerifiedNewPropertyForAdminApproval({
      payment: {
        id: "PAY-ALREADY-QUEUED",
        propertyNumber: "PROP-ALREADY-QUEUED",
        packageId: "PKG-1",
        amount: 100,
        status: "provider-paid",
        action: "new",
      } as any,
      property: { propertyNumber: "PROP-ALREADY-QUEUED" } as any,
      pkg: {
        id: "PKG-1",
        duration: 30,
        price: 100,
        type: "premium",
      } as any,
      startDate: "2026-07-27T00:00:00.000Z",
      endDate: "2026-08-26T20:59:59.999Z",
      propertyPlan: emptyPropertyPlan,
      allowedPaymentStatuses: ["provider-paid"],
    });

    assert.equal(result.alreadyQueued, true);
    assert.equal(result.alreadyFulfilled, undefined);
    assert.deepEqual(claimArguments, [
      "PAY-ALREADY-QUEUED",
      ["provider-paid"],
      { purpose: "queue" },
    ]);
    assert.deepEqual(writes, []);
  } finally {
    firebaseService.getSubscriptionByPropertyNumber =
      originals.getSubscriptionByPropertyNumber;
    firebaseService.claimPaymentFulfillment =
      originals.claimPaymentFulfillment;
    firebaseService.updatePayment = originals.updatePayment;
    firebaseService.updateProperty = originals.updateProperty;
    firebaseService.updateSubscription = originals.updateSubscription;
    firebaseService.releasePaymentFulfillment =
      originals.releasePaymentFulfillment;
  }
});

test("activation returns the atomic fulfilled result without repeating writes", async () => {
  const originals = {
    getSubscriptionByPropertyNumber:
      firebaseService.getSubscriptionByPropertyNumber,
    claimPaymentFulfillment: firebaseService.claimPaymentFulfillment,
    updatePayment: firebaseService.updatePayment,
    addSubscriptionToSheet: firebaseService.addSubscriptionToSheet,
    updateProperty: firebaseService.updateProperty,
    updateVerificationStatus: firebaseService.updateVerificationStatus,
    completePaymentFulfillment: firebaseService.completePaymentFulfillment,
    releasePaymentFulfillment: firebaseService.releasePaymentFulfillment,
  };
  const writes: string[] = [];
  const existingSubscription = {
    id: "SUB-PROP-ALREADY-FULFILLED",
    propertyNumber: "PROP-ALREADY-FULFILLED",
    packageId: "PKG-1",
    startDate: "2026-07-27T00:00:00.000Z",
    endDate: "2026-08-26T20:59:59.999Z",
    status: "active",
    subscriptionType: "premium",
    linkedProperties: ["PROP-LINKED"],
  } as any;

  (firebaseService as any).getSubscriptionByPropertyNumber = async () =>
    existingSubscription;
  (firebaseService as any).claimPaymentFulfillment = async () => ({
    status: "fulfilled",
  });
  for (const methodName of [
    "updatePayment",
    "addSubscriptionToSheet",
    "updateProperty",
    "updateVerificationStatus",
    "completePaymentFulfillment",
    "releasePaymentFulfillment",
  ] as const) {
    (firebaseService as any)[methodName] = async () => {
      writes.push(methodName);
      throw new Error(`Unexpected write: ${methodName}`);
    };
  }

  try {
    const result = await activateVerifiedPaymentSubscription({
      payment: {
        id: "PAY-ALREADY-FULFILLED",
        propertyNumber: "PROP-ALREADY-FULFILLED",
        packageId: "PKG-1",
        amount: 100,
        status: "provider-paid",
        action: "upgrade",
      } as any,
      property: { propertyNumber: "PROP-ALREADY-FULFILLED" } as any,
      pkg: {
        id: "PKG-1",
        duration: 30,
        price: 100,
        type: "premium",
      } as any,
      startDate: "2026-07-27T00:00:00.000Z",
      endDate: "2026-08-26T20:59:59.999Z",
      propertyPlan: emptyPropertyPlan,
      allowedPaymentStatuses: ["provider-paid"],
    });

    assert.equal(result.alreadyFulfilled, true);
    assert.equal(result.startDate, existingSubscription.startDate);
    assert.equal(result.endDate, existingSubscription.endDate);
    assert.deepEqual(result.linkedProperties, ["PROP-LINKED"]);
    assert.deepEqual(writes, []);
  } finally {
    firebaseService.getSubscriptionByPropertyNumber =
      originals.getSubscriptionByPropertyNumber;
    firebaseService.claimPaymentFulfillment =
      originals.claimPaymentFulfillment;
    firebaseService.updatePayment = originals.updatePayment;
    firebaseService.addSubscriptionToSheet =
      originals.addSubscriptionToSheet;
    firebaseService.updateProperty = originals.updateProperty;
    firebaseService.updateVerificationStatus =
      originals.updateVerificationStatus;
    firebaseService.completePaymentFulfillment =
      originals.completePaymentFulfillment;
    firebaseService.releasePaymentFulfillment =
      originals.releasePaymentFulfillment;
  }
});
