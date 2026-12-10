import assert from "node:assert/strict";
import test from "node:test";

import { AdminApprovalError } from "../errors/AdminApprovalError";
import { firebaseService } from "../firebaseService";
import { adminApprovalService } from "./AdminApprovalService";
import { paymentService } from "./PaymentService";

const DAY_MS = 24 * 60 * 60 * 1_000;

function isoDaysAgo(days: number): string {
  return new Date(Date.now() - days * DAY_MS).toISOString();
}

function basePayment(overrides: Record<string, unknown> = {}) {
  return {
    id: "PAY-GRACE",
    propertyNumber: "PROP-GRACE",
    packageId: "PKG-GRACE",
    status: "قيد المراجعة",
    action: "new",
    amount: 100,
    finalAmount: 100,
    ...overrides,
  } as any;
}

function baseProperty(overrides: Record<string, unknown> = {}) {
  return {
    propertyNumber: "PROP-GRACE",
    name: "Grace Property",
    whatsappNumber: "",
    createdAt: isoDaysAgo(10),
    verificationStatus: "pending",
    ...overrides,
  } as any;
}

function completeApproval(property: any) {
  return {
    property,
    imageCount: 3,
    validation: {
      isComplete: true,
      missingFields: [],
      warnings: [],
      completionScore: 100,
    },
  };
}

function installMocks(options: {
  payment: any;
  property: any;
  currentSubscription?: any;
  requireComplete?: (propertyNumber: string) => Promise<any>;
  requireCompleteLinked?: (propertyNumbers: string[]) => Promise<void>;
}) {
  const originals = {
    getPaymentById: firebaseService.getPaymentById,
    getPackageById: firebaseService.getPackageById,
    getSubscriptionByPropertyNumber:
      firebaseService.getSubscriptionByPropertyNumber,
    getPropertyByNumber: firebaseService.getPropertyByNumber,
    getMultiPropertySubscriptions: firebaseService.getMultiPropertySubscriptions,
    claimPaymentFulfillment: firebaseService.claimPaymentFulfillment,
    releasePaymentFulfillment: firebaseService.releasePaymentFulfillment,
    updatePayment: firebaseService.updatePayment,
    updateProperty: firebaseService.updateProperty,
    addVerificationLog: firebaseService.addVerificationLog,
    addSubscriptionToSheet: firebaseService.addSubscriptionToSheet,
    updateVerificationStatus: firebaseService.updateVerificationStatus,
    syncLinkedProperty: firebaseService.syncLinkedProperty,
    createMultiPropertySubscription:
      firebaseService.createMultiPropertySubscription,
    updateSubscription: firebaseService.updateSubscription,
    completePaymentFulfillment: firebaseService.completePaymentFulfillment,
    requireCompleteProperty: adminApprovalService.requireCompleteProperty,
    requireCompleteLinkedProperties:
      adminApprovalService.requireCompleteLinkedProperties,
  };

  const paymentUpdates: any[] = [];
  const propertyUpdates: any[] = [];
  const verificationWrites: any[] = [];
  const subscriptionWrites: any[] = [];
  let claimCalls = 0;

  (firebaseService as any).getPaymentById = async () => options.payment;
  (firebaseService as any).getPackageById = async () => ({
    id: "PKG-GRACE",
    name: "Grace Package",
    duration: 30,
    price: 100,
    type: "premium",
    maxProperties: 4,
  });
  (firebaseService as any).getSubscriptionByPropertyNumber = async () =>
    options.currentSubscription ?? null;
  (firebaseService as any).getPropertyByNumber = async () => options.property;
  (firebaseService as any).getMultiPropertySubscriptions = async () => [];
  (firebaseService as any).claimPaymentFulfillment = async () => {
    claimCalls += 1;
    return { status: "claimed", token: `claim-${claimCalls}` };
  };
  (firebaseService as any).releasePaymentFulfillment = async () => undefined;
  (firebaseService as any).updatePayment = async (_id: string, updates: any) => {
    paymentUpdates.push(updates);
    return { ...options.payment, ...updates };
  };
  (firebaseService as any).updateProperty = async (
    _propertyNumber: string,
    updates: any,
  ) => {
    propertyUpdates.push(updates);
    return { ...options.property, ...updates };
  };
  (firebaseService as any).addVerificationLog = async () => undefined;
  (firebaseService as any).addSubscriptionToSheet = async (
    propertyNumber: string,
    data: any,
  ) => {
    subscriptionWrites.push({ propertyNumber, ...data });
  };
  (firebaseService as any).updateVerificationStatus = async (
    propertyNumber: string,
    status: string,
  ) => {
    verificationWrites.push({ propertyNumber, status });
    return {};
  };
  (firebaseService as any).syncLinkedProperty = async () => undefined;
  (firebaseService as any).createMultiPropertySubscription = async () => ({});
  (firebaseService as any).updateSubscription = async () => ({});
  (firebaseService as any).completePaymentFulfillment = async () => undefined;
  (adminApprovalService as any).requireCompleteProperty =
    options.requireComplete ??
    (async (propertyNumber: string) => completeApproval(options.property));
  (adminApprovalService as any).requireCompleteLinkedProperties =
    options.requireCompleteLinked ?? (async () => undefined);

  return {
    paymentUpdates,
    propertyUpdates,
    verificationWrites,
    subscriptionWrites,
    get claimCalls() {
      return claimCalls;
    },
    restore() {
      (firebaseService as any).getPaymentById = originals.getPaymentById;
      (firebaseService as any).getPackageById = originals.getPackageById;
      (firebaseService as any).getSubscriptionByPropertyNumber =
        originals.getSubscriptionByPropertyNumber;
      (firebaseService as any).getPropertyByNumber =
        originals.getPropertyByNumber;
      (firebaseService as any).getMultiPropertySubscriptions =
        originals.getMultiPropertySubscriptions;
      (firebaseService as any).claimPaymentFulfillment =
        originals.claimPaymentFulfillment;
      (firebaseService as any).releasePaymentFulfillment =
        originals.releasePaymentFulfillment;
      (firebaseService as any).updatePayment = originals.updatePayment;
      (firebaseService as any).updateProperty = originals.updateProperty;
      (firebaseService as any).addVerificationLog =
        originals.addVerificationLog;
      (firebaseService as any).addSubscriptionToSheet =
        originals.addSubscriptionToSheet;
      (firebaseService as any).updateVerificationStatus =
        originals.updateVerificationStatus;
      (firebaseService as any).syncLinkedProperty =
        originals.syncLinkedProperty;
      (firebaseService as any).createMultiPropertySubscription =
        originals.createMultiPropertySubscription;
      (firebaseService as any).updateSubscription = originals.updateSubscription;
      (firebaseService as any).completePaymentFulfillment =
        originals.completePaymentFulfillment;
      (adminApprovalService as any).requireCompleteProperty =
        originals.requireCompleteProperty;
      (adminApprovalService as any).requireCompleteLinkedProperties =
        originals.requireCompleteLinkedProperties;
    },
  };
}

test("new incomplete property before ten days still rejects payment", async () => {
  const mocks = installMocks({
    payment: basePayment(),
    property: baseProperty({ createdAt: isoDaysAgo(9) }),
    requireComplete: async () => {
      throw new AdminApprovalError({
        status: 422,
        code: "PROPERTY_INCOMPLETE",
        message: "Property is incomplete.",
        missingFields: ["location", "images"],
      });
    },
  });
  try {
    await assert.rejects(
      () => paymentService.approveBankTransfer("PAY-GRACE"),
      (error: unknown) => {
        assert.ok(error instanceof AdminApprovalError);
        assert.equal(error.code, "PROPERTY_INCOMPLETE");
        return true;
      },
    );
    assert.equal(mocks.claimCalls, 0);
    assert.deepEqual(mocks.paymentUpdates, []);
  } finally {
    mocks.restore();
  }
});

test("new incomplete property at exactly ten days is queued without approving the property", async () => {
  const mocks = installMocks({
    payment: basePayment(),
    property: baseProperty({ createdAt: isoDaysAgo(10) }),
    requireComplete: async () => {
      throw new AdminApprovalError({
        status: 422,
        code: "PROPERTY_INCOMPLETE",
        message: "Property is incomplete.",
        missingFields: ["images"],
      });
    },
  });
  try {
    const result = await paymentService.approveBankTransfer("PAY-GRACE");
    assert.deepEqual(result, { outcome: "queued" });
    assert.ok(
      mocks.propertyUpdates.some(
        (update) => update.verificationStatus === "pending",
      ),
    );
    assert.ok(
      mocks.propertyUpdates.every(
        (update) => update.verificationStatus !== "approved",
      ),
    );
    assert.ok(
      mocks.paymentUpdates.some(
        (update) => update.pendingPropertyApproval === true,
      ),
    );
    assert.equal(mocks.subscriptionWrites.length, 1);
    assert.equal(mocks.subscriptionWrites[0].propertyNumber, "PROP-GRACE");
    assert.equal(mocks.subscriptionWrites[0].paymentId, "PAY-GRACE");
    assert.ok(mocks.subscriptionWrites[0].startDate);
    assert.ok(mocks.subscriptionWrites[0].endDate);
    assert.ok(
      mocks.propertyUpdates.every(
        (update) => update.smartVerificationPassed !== true,
      ),
    );
  } finally {
    mocks.restore();
  }
});

test("new incomplete property after ten days is queued", async () => {
  const mocks = installMocks({
    payment: basePayment(),
    property: baseProperty({ createdAt: isoDaysAgo(11) }),
    requireComplete: async () => {
      throw new AdminApprovalError({
        status: 422,
        code: "PROPERTY_INCOMPLETE",
        message: "Property is incomplete.",
        missingFields: ["images"],
      });
    },
  });
  try {
    const result = await paymentService.approveBankTransfer("PAY-GRACE");
    assert.deepEqual(result, { outcome: "queued" });
    assert.equal(mocks.subscriptionWrites.length, 1);
    assert.equal(mocks.subscriptionWrites[0].paymentId, "PAY-GRACE");
  } finally {
    mocks.restore();
  }
});

test("a complete new property past ten days still waits for admin approval", async () => {
  const mocks = installMocks({
    payment: basePayment(),
    property: baseProperty({ createdAt: isoDaysAgo(11) }),
  });
  try {
    const result = await paymentService.approveBankTransfer("PAY-GRACE");
    assert.deepEqual(result, { outcome: "queued" });
    assert.equal(mocks.subscriptionWrites.length, 0);
    assert.ok(
      mocks.propertyUpdates.some(
        (update) => update.verificationStatus === "pending",
      ),
    );
    assert.ok(
      mocks.propertyUpdates.every(
        (update) => update.verificationStatus !== "approved",
      ),
    );
  } finally {
    mocks.restore();
  }
});

test("missing or invalid property.createdAt never grants the grace", async () => {
  for (const createdAt of [undefined, "", "not-a-date"]) {
    const mocks = installMocks({
      payment: basePayment(),
      property: baseProperty({ createdAt }),
      requireComplete: async () => {
        throw new AdminApprovalError({
          status: 422,
          code: "PROPERTY_INCOMPLETE",
          message: "Property is incomplete.",
          missingFields: ["images"],
        });
      },
    });
    try {
      await assert.rejects(
        () => paymentService.approveBankTransfer("PAY-GRACE"),
        (error: unknown) =>
          error instanceof AdminApprovalError &&
          error.code === "PROPERTY_INCOMPLETE",
      );
    } finally {
      mocks.restore();
    }
  }
});

test("old complete property still uses the existing activation and approved write", async () => {
  const currentSubscription = {
    id: "SUB-PROP-GRACE",
    propertyNumber: "PROP-GRACE",
    packageId: "PKG-OLD",
    startDate: isoDaysAgo(25),
    endDate: isoDaysAgo(-5),
    status: "نشط",
    paymentId: "PAY-OLD",
  };
  const mocks = installMocks({
    payment: basePayment({ action: "upgrade" }),
    property: baseProperty({
      createdAt: isoDaysAgo(20),
      verificationStatus: "approved",
    }),
    currentSubscription,
  });
  try {
    const result = await paymentService.approveBankTransfer("PAY-GRACE");
    assert.deepEqual(result, { outcome: "activated" });
    assert.ok(
      mocks.verificationWrites.some(
        (write) =>
          write.propertyNumber === "PROP-GRACE" &&
          write.status === "approved",
      ),
    );
    assert.equal(mocks.subscriptionWrites.length, 1);
  } finally {
    mocks.restore();
  }
});

test("linked-property completeness preflight still runs for the grace case", async () => {
  let linkedPreflight = false;
  const mocks = installMocks({
    payment: basePayment(),
    property: baseProperty({ createdAt: isoDaysAgo(11) }),
    requireComplete: async () => {
      throw new AdminApprovalError({
        status: 422,
        code: "PROPERTY_INCOMPLETE",
        message: "Property is incomplete.",
        missingFields: ["images"],
      });
    },
    requireCompleteLinked: async () => {
      linkedPreflight = true;
      throw new AdminApprovalError({
        status: 422,
        code: "PROPERTY_INCOMPLETE",
        message: "Linked property is incomplete.",
        missingFields: ["PROP-LINK: images"],
      });
    },
  });
  try {
    await assert.rejects(
      () => paymentService.approveBankTransfer("PAY-GRACE"),
      (error: unknown) =>
        error instanceof AdminApprovalError &&
        error.code === "PROPERTY_INCOMPLETE",
    );
    assert.equal(linkedPreflight, true);
  } finally {
    mocks.restore();
  }
});

test("an invalid payment is rejected before the grace decision", async () => {
  const mocks = installMocks({
    payment: basePayment({ status: "مكتمل" }),
    property: baseProperty({ createdAt: isoDaysAgo(11) }),
    requireComplete: async () => {
      throw new Error("completeness preflight must not run for an invalid payment");
    },
  });
  try {
    await assert.rejects(
      () => paymentService.approveBankTransfer("PAY-GRACE"),
      (error: unknown) =>
        error instanceof AdminApprovalError &&
        error.code === "PAYMENT_NOT_PENDING",
    );
  } finally {
    mocks.restore();
  }
});

test("a complete new property still follows the existing queue path and is not approved", async () => {
  const mocks = installMocks({
    payment: basePayment(),
    property: baseProperty({ createdAt: isoDaysAgo(9) }),
  });
  try {
    const result = await paymentService.approveBankTransfer("PAY-GRACE");
    assert.deepEqual(result, { outcome: "queued" });
    assert.ok(
      mocks.propertyUpdates.every(
        (update) => update.verificationStatus !== "approved",
      ),
    );
  } finally {
    mocks.restore();
  }
});

test("an old property is unaffected by its age and still activates with approved", async () => {
  const currentSubscription = {
    id: "SUB-PROP-GRACE",
    propertyNumber: "PROP-GRACE",
    packageId: "PKG-OLD",
    startDate: isoDaysAgo(20),
    endDate: isoDaysAgo(-5),
    status: "نشط",
    paymentId: "PAY-OLD",
  };
  const mocks = installMocks({
    payment: basePayment({ action: "upgrade" }),
    property: baseProperty({
      createdAt: isoDaysAgo(1),
      verificationStatus: "approved",
    }),
    currentSubscription,
  });
  try {
    const result = await paymentService.approveBankTransfer("PAY-GRACE");
    assert.deepEqual(result, { outcome: "activated" });
    assert.ok(
      mocks.verificationWrites.some(
        (write) =>
          write.propertyNumber === "PROP-GRACE" &&
          write.status === "approved",
      ),
    );
  } finally {
    mocks.restore();
  }
});

test("a replay after immediate financial activation does not duplicate the subscription", async () => {
  const mocks = installMocks({
    payment: basePayment({
      status: "نجح - قيد التحقق",
      pendingPropertyApproval: true,
      propertyApprovalQueuedAt: "2026-12-07T00:00:00.000Z",
    }),
    property: baseProperty({ createdAt: isoDaysAgo(11) }),
    currentSubscription: {
      id: "SUB-PROP-GRACE",
      propertyNumber: "PROP-GRACE",
      packageId: "PKG-GRACE",
      paymentId: "PAY-GRACE",
      status: "نشط",
      startDate: isoDaysAgo(11),
      endDate: isoDaysAgo(-19),
    },
    requireComplete: async () => {
      throw new Error("replay must not run the completeness preflight");
    },
  });
  try {
    const result = await paymentService.approveBankTransfer("PAY-GRACE");
    assert.deepEqual(result, {
      outcome: "queued",
      alreadyProcessed: true,
    });
    assert.equal(mocks.subscriptionWrites.length, 0);
    assert.equal(mocks.claimCalls, 0);
  } finally {
    mocks.restore();
  }
});

test("a durably queued new property replay does not duplicate activation", async () => {
  const mocks = installMocks({
    payment: basePayment({
      status: "نجح - قيد التحقق",
      pendingPropertyApproval: true,
      propertyApprovalQueuedAt: "2026-12-07T00:00:00.000Z",
    }),
    property: baseProperty({ createdAt: isoDaysAgo(11) }),
    requireComplete: async () => {
      throw new Error("completeness preflight must not repeat for a queued payment");
    },
  });
  try {
    const result = await paymentService.approveBankTransfer("PAY-GRACE");
    assert.deepEqual(result, {
      outcome: "queued",
      alreadyProcessed: true,
    });
    assert.equal(mocks.claimCalls, 0);
  } finally {
    mocks.restore();
  }
});
