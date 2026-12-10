import { createHash, randomBytes } from "node:crypto";
import { activeFirestore as db } from "../config/dataEnvironment";
import { firebaseService } from "../firebaseService";
import { checkPropertyDataComplete } from "../utils/verification";
import { countR2ImagesStrict } from "../utils/r2";
import { getStartOfDayRiyadh } from "../utils/dateUtils";
import { selectCurrentSubscriptionForProperty } from "../utils/subscriptionSelection";
import { normalizeSaudiMobilePhone } from "../../shared/phone";
import { hasActivePropertyHold } from "../../shared/propertyAvailability";
import { sendPropertyOwnerWhatsApp } from "../integrations/whatsapp";
import {
  buildOwnerFollowupMessage,
  buildOwnerFollowupSchedule,
  defaultOwnerCompletionFollowupSettings,
  ownerCompletionFollowupJobSchema,
  ownerCompletionFollowupSettingsSchema,
  type OwnerCompletionFollowupJob,
  type OwnerCompletionFollowupSettings,
} from "../../shared/ownerCompletionFollowup";
import type { Package, Property, Subscription, Payment } from "../../shared/schema";

const SETTINGS_COLLECTION = "settings";
const SETTINGS_DOCUMENT = "owner_completion_followup";
const JOBS_COLLECTION = "owner_completion_followups";
const AUDIT_COLLECTION = "owner_completion_followup_audit";
const OWNER_ACCOUNTS_COLLECTION = "owner_accounts";
const OWNER_MEMBERSHIPS_COLLECTION = "owner_property_memberships";
const LEASE_MS = 2 * 60 * 1000;
const MAX_ATTEMPTS = 3;
const RETRY_MS = 30 * 60 * 1000;

function isoNow(): string {
  return new Date().toISOString();
}

function termsUrl(): string {
  const base = String(
    process.env.PUBLIC_BASE_URL ||
      process.env.NEXT_PUBLIC_BASE_URL ||
      "https://rwqan.sa",
  ).trim().replace(/\/+$/, "");
  return `${base}/terms`;
}

function jobId(propertyNumber: string, dayOffset: number): string {
  return `owner-completion-${propertyNumber}-${dayOffset}`;
}

function daysBetween(fromIso: string, now: Date): number | null {
  const from = Date.parse(fromIso);
  if (!Number.isFinite(from)) return null;
  return Math.floor((now.getTime() - from) / (24 * 60 * 60 * 1_000));
}

export interface OwnerFollowupPropertyRow {
  propertyNumber: string;
  name: string;
  createdAt: string | null;
  daysSinceRegistration: number | null;
  verificationStatus: string | null;
  publicVisible: boolean;
  dataComplete: boolean;
  completionScore: number;
  missingFields: string[];
  subscriptionStatus: string | null;
  subscriptionEndDate: string | null;
  packageId: string | null;
  packageName: string | null;
  paymentStatus: string | null;
  lastMessageAt: string | null;
  lastMessageKind: string | null;
  nextMessageAt: string | null;
  nextMessageKind: string | null;
}

export interface OwnerFollowupOwnerRow {
  ownerAccountId: string;
  phone: string;
  ownerStatus: string;
  ownerCreatedAt: string | null;
  properties: OwnerFollowupPropertyRow[];
  lastMessageAt: string | null;
  nextMessageAt: string | null;
  followUpActive: boolean;
}

export interface OwnerFollowupCounts {
  totalOwners: number;
  ownersWithIncompleteData: number;
  ownersWithIncompleteVerification: number;
  inactiveSubscriptions: number;
  pastTenDays: number;
  hiddenProperties: number;
  eligibleProperties: number;
  activeSubscriptions: number;
  messagesSent: number;
  messagesFailed: number;
  followUpEnabled: boolean;
  termsVisible: boolean;
}

export interface OwnerFollowupDashboard {
  counts: OwnerFollowupCounts;
  owners: OwnerFollowupOwnerRow[];
  settings: OwnerCompletionFollowupSettings;
  terms: { visible: boolean; publishedAt: string | null; url: string };
}

export interface OwnerFollowupDetail extends OwnerFollowupOwnerRow {
  jobs: OwnerCompletionFollowupJob[];
  audits: Array<Record<string, unknown>>;
}

function latestBy<T>(
  items: T[],
  getIso: (item: T) => string | null | undefined,
): T | null {
  let best: T | null = null;
  let bestTime = -1;
  for (const item of items) {
    const iso = getIso(item);
    const time = iso ? Date.parse(iso) : NaN;
    if (Number.isFinite(time) && time > bestTime) {
      best = item;
      bestTime = time;
    }
  }
  return best;
}

function earliestBy<T>(
  items: T[],
  getIso: (item: T) => string | null | undefined,
): T | null {
  let best: T | null = null;
  let bestTime = Number.POSITIVE_INFINITY;
  for (const item of items) {
    const iso = getIso(item);
    const time = iso ? Date.parse(iso) : NaN;
    if (Number.isFinite(time) && time < bestTime) {
      best = item;
      bestTime = time;
    }
  }
  return best;
}

export class OwnerCompletionFollowupService {
  private settingsRef() {
    return db.collection(SETTINGS_COLLECTION).doc(SETTINGS_DOCUMENT);
  }

  private jobsRef() {
    return db.collection(JOBS_COLLECTION);
  }

  async getSettings(): Promise<OwnerCompletionFollowupSettings> {
    const snapshot = await this.settingsRef().get();
    if (!snapshot.exists) return defaultOwnerCompletionFollowupSettings();
    const parsed = ownerCompletionFollowupSettingsSchema.safeParse(
      snapshot.data(),
    );
    return parsed.success
      ? parsed.data
      : defaultOwnerCompletionFollowupSettings();
  }

  async saveSettings(
    input: unknown,
    adminId: string,
  ): Promise<OwnerCompletionFollowupSettings> {
    const current = await this.getSettings();
    const raw = (input && typeof input === "object" ? input : {}) as Record<
      string,
      unknown
    >;
    const merged = {
      ...current,
      ...raw,
      updatedAt: isoNow(),
      updatedBy: adminId,
    };
    const parsed = ownerCompletionFollowupSettingsSchema.parse(merged);
    await this.settingsRef().set(parsed, { merge: true });
    return parsed;
  }

  private async evaluateProperty(
    property: Property | null,
    settings: OwnerCompletionFollowupSettings,
    now: Date,
  ): Promise<{
    eligible: boolean;
    reason: string;
    check?: Awaited<ReturnType<typeof checkPropertyDataComplete>>;
    phone?: string;
  }> {
    if (!property) return { eligible: false, reason: "property_not_found" };
    const createdAt = property.createdAt || "";
    const createdMs = Date.parse(createdAt);
    if (!Number.isFinite(createdMs)) {
      return { eligible: false, reason: "missing_created_at" };
    }
    if (
      settings.activationDate &&
      createdMs < Date.parse(settings.activationDate)
    ) {
      return { eligible: false, reason: "old_property" };
    }
    let imageCount: number | undefined;
    try {
      imageCount = await countR2ImagesStrict(property.propertyNumber);
    } catch {
      // R2 may be unavailable; fall back to the property's cached image fields
      // rather than falsely marking a property as incomplete.
      imageCount = undefined;
    }
    const check = await checkPropertyDataComplete(property, imageCount);
    if (check.isComplete) {
      return { eligible: false, reason: "data_complete", check };
    }
    const phone = normalizeSaudiMobilePhone(property.whatsappNumber);
    if (!phone) return { eligible: false, reason: "invalid_owner_phone", check };
    return { eligible: true, reason: "eligible", check, phone };
  }

  async scheduleForProperty(
    propertyNumber: string,
    now = new Date(),
  ): Promise<{ scheduled: number; reason: string }> {
    const settings = await this.getSettings();
    if (!settings.enabled) return { scheduled: 0, reason: "disabled" };
    const property = await firebaseService.getPropertyByNumber(propertyNumber);
    const evaluation = await this.evaluateProperty(property, settings, now);
    if (!evaluation.eligible || !evaluation.check || !property) {
      return { scheduled: 0, reason: evaluation.reason };
    }
    const delays = settings.delaysDays.length
      ? settings.delaysDays
      : [0, 2, 5, 8, 10];
    const schedule = buildOwnerFollowupSchedule(
      String(property.createdAt),
      delays,
    );
    const createdAt = isoNow();
    await db.runTransaction(async (transaction) => {
      const refs = schedule.map((entry) =>
        this.jobsRef().doc(jobId(propertyNumber, entry.dayOffset)),
      );
      const existing: boolean[] = [];
      for (const ref of refs) {
        const snapshot = await transaction.get(ref);
        existing.push(snapshot.exists);
      }
      schedule.forEach((entry, index) => {
        if (existing[index]) return;
        const job: OwnerCompletionFollowupJob = {
          id: refs[index].id,
          propertyNumber,
          ownerPhone: property.whatsappNumber || "",
          kind: entry.kind,
          dayOffset: entry.dayOffset,
          scheduledAt: entry.scheduledAt,
          status: "pending",
          attempts: 0,
          leaseToken: null,
          leaseExpiresAt: null,
          claimedAt: null,
          sentAt: null,
          failedAt: null,
          cancelledAt: null,
          providerError: null,
          missingFields: evaluation.check!.missingFields,
          manualResend: false,
          createdAt,
          updatedAt: createdAt,
        };
        transaction.set(refs[index], ownerCompletionFollowupJobSchema.parse(job));
      });
    });
    return { scheduled: schedule.length, reason: "scheduled" };
  }

  async ensureScheduledForRecentProperties(now = new Date()): Promise<{
    scanned: number;
    scheduled: number;
  }> {
    const settings = await this.getSettings();
    if (!settings.enabled) return { scanned: 0, scheduled: 0 };
    // Without an explicit activation date we never backfill old properties.
    // Only properties created after the feature is enabled (or after the admin
    // sets an activation date) are enrolled.
    const activation = settings.activationDate || now.toISOString();
    const snapshot = await db
      .collection("properties")
      .where("createdAt", ">=", activation)
      .limit(500)
      .get();
    let scheduled = 0;
    for (const doc of snapshot.docs) {
      try {
        const result = await this.scheduleForProperty(doc.id, now);
        if (result.reason === "scheduled") scheduled += 1;
      } catch (error) {
        console.error(
          `Owner follow-up scheduling failed for ${doc.id}:`,
          error,
        );
      }
    }
    return { scanned: snapshot.size, scheduled };
  }

  async cancelPendingForProperty(
    propertyNumber: string,
    reason: string,
  ): Promise<number> {
    const snapshot = await this.jobsRef()
      .where("propertyNumber", "==", propertyNumber)
      .get();
    const now = isoNow();
    const batch = db.batch();
    let cancelled = 0;
    for (const doc of snapshot.docs) {
      const job = doc.data() as OwnerCompletionFollowupJob;
      if (job.status !== "pending" && job.status !== "claimed") continue;
      batch.update(doc.ref, {
        status: "cancelled",
        cancelledAt: now,
        providerError: reason,
        updatedAt: now,
      });
      cancelled += 1;
    }
    if (cancelled > 0) await batch.commit();
    return cancelled;
  }

  private async notificationSettingsAllowsOwnerFollowup(): Promise<boolean> {
    try {
      const settings = (await firebaseService.getNotificationSettings()) as any;
      if (settings?.allNotifications === false) return false;
      if (settings?.ownerCompletionFollowUp === false) return false;
      return true;
    } catch (error) {
      console.error("Owner follow-up notification settings lookup failed:", error);
      return false;
    }
  }

  private async claimJob(
    job: OwnerCompletionFollowupJob,
    now: Date,
  ): Promise<OwnerCompletionFollowupJob | null> {
    const ref = this.jobsRef().doc(job.id);
    const leaseToken = randomBytes(16).toString("hex");
    return db.runTransaction(async (transaction) => {
      const snapshot = await transaction.get(ref);
      if (!snapshot.exists) return null;
      const current = snapshot.data() as OwnerCompletionFollowupJob;
      const staleClaim =
        current.status === "claimed" &&
        Boolean(current.leaseExpiresAt) &&
        Date.parse(String(current.leaseExpiresAt)) <= now.getTime();
      if (current.status !== "pending" && !staleClaim) return null;
      if (Date.parse(current.scheduledAt) > now.getTime() && !staleClaim) {
        return null;
      }
      const attempts = (current.attempts || 0) + 1;
      transaction.update(ref, {
        status: "claimed",
        leaseToken,
        leaseExpiresAt: new Date(now.getTime() + LEASE_MS).toISOString(),
        claimedAt: now.toISOString(),
        attempts,
        updatedAt: now.toISOString(),
      });
      return { ...current, status: "claimed", leaseToken, attempts };
    });
  }

  private async processJob(
    job: OwnerCompletionFollowupJob,
    now: Date,
    settings: OwnerCompletionFollowupSettings,
  ): Promise<"sent" | "failed" | "cancelled" | "skipped"> {
    if (!settings.enabledForOwners) return "skipped";
    if (!(await this.notificationSettingsAllowsOwnerFollowup())) {
      return "skipped";
    }
    const claimed = await this.claimJob(job, now);
    if (!claimed) return "skipped";
    const ref = this.jobsRef().doc(claimed.id);
    const property = await firebaseService.getPropertyByNumber(
      claimed.propertyNumber,
    );
    const evaluation = await this.evaluateProperty(property, settings, now);
    if (!evaluation.eligible) {
      if (evaluation.reason === "data_complete") {
        await this.cancelPendingForProperty(claimed.propertyNumber, "data_complete");
      } else {
        await ref.update({
          status: "cancelled",
          cancelledAt: isoNow(),
          providerError: evaluation.reason,
          updatedAt: isoNow(),
        });
      }
      return "cancelled";
    }
    const message = buildOwnerFollowupMessage({
      kind: claimed.kind,
      propertyName: property?.name || "",
      propertyNumber: claimed.propertyNumber,
      missingFields: evaluation.check?.missingFields || [],
      termsUrl: termsUrl(),
    });
    const result = await sendPropertyOwnerWhatsApp({
      ownerPhone: claimed.ownerPhone || property?.whatsappNumber || "",
      propertyNumber: claimed.propertyNumber,
      propertyName: property?.name,
      message,
      logType: "owner_completion_followup",
    }).catch((error) => ({
      success: false,
      error: error instanceof Error ? error.message : String(error),
    }));
    if (result.success) {
      await ref.update({
        status: "sent",
        sentAt: isoNow(),
        missingFields: evaluation.check?.missingFields || [],
        providerError: null,
        updatedAt: isoNow(),
      });
      return "sent";
    }
    const attempts = claimed.attempts || 1;
    if (attempts < MAX_ATTEMPTS) {
      await ref.update({
        status: "pending",
        scheduledAt: new Date(now.getTime() + RETRY_MS).toISOString(),
        providerError: result.error || "send_failed",
        updatedAt: isoNow(),
      });
    } else {
      await ref.update({
        status: "failed",
        failedAt: isoNow(),
        providerError: result.error || "send_failed",
        updatedAt: isoNow(),
      });
      return "failed";
    }
    return "failed";
  }

  async dispatchDue(now = new Date()): Promise<{
    sent: number;
    failed: number;
    cancelled: number;
    skipped: number;
  }> {
    const settings = await this.getSettings();
    if (!settings.enabled) {
      return { sent: 0, failed: 0, cancelled: 0, skipped: 0 };
    }
    const snapshot = await this.jobsRef()
      .where("status", "in", ["pending", "claimed"])
      .limit(500)
      .get();
    const due = snapshot.docs
      .map((doc) => doc.data() as OwnerCompletionFollowupJob)
      .filter((job) => {
        if (job.status === "pending") {
          return Date.parse(job.scheduledAt) <= now.getTime();
        }
        return (
          Boolean(job.leaseExpiresAt) &&
          Date.parse(String(job.leaseExpiresAt)) <= now.getTime()
        );
      })
      .sort((a, b) => Date.parse(a.scheduledAt) - Date.parse(b.scheduledAt))
      .slice(0, settings.dailyLimit);
    const result = { sent: 0, failed: 0, cancelled: 0, skipped: 0 };
    for (const job of due) {
      const outcome = await this.processJob(job, now, settings);
      result[outcome] += 1;
    }
    return result;
  }

  async run(now = new Date()): Promise<{
    scheduling: { scanned: number; scheduled: number };
    dispatch: { sent: number; failed: number; cancelled: number; skipped: number };
  }> {
    const scheduling = await this.ensureScheduledForRecentProperties(now);
    const dispatch = await this.dispatchDue(now);
    return { scheduling, dispatch };
  }

  private async propertyRow(
    property: Property,
    subscriptions: Subscription[],
    packages: Package[],
    payments: Payment[],
    jobs: OwnerCompletionFollowupJob[],
    now: Date,
  ): Promise<OwnerFollowupPropertyRow> {
    let imageCount: number | undefined;
    try {
      imageCount = await countR2ImagesStrict(property.propertyNumber);
    } catch {
      imageCount = undefined;
    }
    const completion = await checkPropertyDataComplete(property, imageCount);
    const subscription = selectCurrentSubscriptionForProperty(
      subscriptions,
      property.propertyNumber,
    );
    const pkg = subscription?.packageId
      ? packages.find((entry) => entry.id === subscription.packageId)
      : null;
    const propertyJobs = jobs.filter(
      (job) => job.propertyNumber === property.propertyNumber,
    );
    const sent = propertyJobs.filter((job) => job.status === "sent");
    const pending = propertyJobs.filter((job) => job.status === "pending");
    const lastJob = latestBy(sent, (job) => job.sentAt);
    const nextJob = earliestBy(pending, (job) => job.scheduledAt);
    const propertyPayments = payments.filter(
      (payment) => payment.propertyNumber === property.propertyNumber,
    );
    const latestPayment = latestBy(propertyPayments, (payment) => payment.createdAt);
    return {
      propertyNumber: property.propertyNumber,
      name: property.name || property.propertyNumber,
      createdAt: property.createdAt || null,
      daysSinceRegistration: property.createdAt
        ? daysBetween(property.createdAt, now)
        : null,
      verificationStatus: property.verificationStatus || null,
      publicVisible:
        property.verificationStatus === "approved" &&
        !hasActivePropertyHold(property),
      dataComplete: completion.isComplete,
      completionScore: completion.completionScore,
      missingFields: completion.missingFields,
      subscriptionStatus: subscription?.status || null,
      subscriptionEndDate: subscription?.endDate || null,
      packageId: subscription?.packageId || null,
      packageName: pkg?.name || null,
      paymentStatus: latestPayment?.status || null,
      lastMessageAt: lastJob?.sentAt || null,
      lastMessageKind: lastJob?.kind || null,
      nextMessageAt: nextJob?.scheduledAt || null,
      nextMessageKind: nextJob?.kind || null,
    };
  }

  async getDashboard(now = new Date()): Promise<OwnerFollowupDashboard> {
    const [
      accountsSnapshot,
      membershipsSnapshot,
      properties,
      subscriptions,
      packages,
      payments,
      jobsSnapshot,
      legacyOwnersSnapshot,
      settings,
    ] = await Promise.all([
      db.collection(OWNER_ACCOUNTS_COLLECTION).get(),
      db.collection(OWNER_MEMBERSHIPS_COLLECTION).get(),
      firebaseService.getProperties(),
      firebaseService.getSubscriptions(),
      firebaseService.getAllPackages(),
      firebaseService.getPayments(),
      this.jobsRef().get(),
      db.collection("owners").get(),
      this.getSettings(),
    ]);
    const { legalTermsService } = await import("./LegalTermsService");
    const terms = await legalTermsService.getStatus();
    const jobs = jobsSnapshot.docs.map(
      (doc) => doc.data() as OwnerCompletionFollowupJob,
    );
    const membershipsByOwner = new Map<string, string[]>();
    for (const doc of membershipsSnapshot.docs) {
      const data = doc.data() as Record<string, any>;
      if (data.status === "revoked") continue;
      const ownerId = String(data.ownerAccountId || "");
      if (!ownerId) continue;
      const list = membershipsByOwner.get(ownerId) || [];
      list.push(String(data.propertyNumber || doc.id));
      membershipsByOwner.set(ownerId, list);
    }
    const owners: OwnerFollowupOwnerRow[] = [];
    for (const accountDoc of accountsSnapshot.docs) {
      const account = accountDoc.data() as Record<string, any>;
      const propertyNumbers = membershipsByOwner.get(accountDoc.id) || [];
      const ownedProperties = properties.filter((property) =>
        propertyNumbers.includes(property.propertyNumber),
      );
      const rows: OwnerFollowupPropertyRow[] = [];
      for (const property of ownedProperties) {
        rows.push(
          await this.propertyRow(
            property,
            subscriptions,
            packages,
            payments,
            jobs,
            now,
          ),
        );
      }
      const ownerJobs = jobs.filter((job) =>
        propertyNumbers.includes(job.propertyNumber),
      );
      const lastJob = latestBy(
        ownerJobs.filter((job) => job.status === "sent"),
        (job) => job.sentAt,
      );
      const nextJob = earliestBy(
        ownerJobs.filter((job) => job.status === "pending"),
        (job) => job.scheduledAt,
      );
      owners.push({
        ownerAccountId: accountDoc.id,
        phone:
          ownedProperties.find((property) => property.whatsappNumber)
            ?.whatsappNumber || "",
        ownerStatus: String(account.status || "unknown"),
        ownerCreatedAt:
          typeof account.createdAt === "string" ? account.createdAt : null,
        properties: rows,
        lastMessageAt: lastJob?.sentAt || null,
        nextMessageAt: nextJob?.scheduledAt || null,
        followUpActive: ownerJobs.some((job) => job.status === "pending"),
      });
    }
    const linkedPropertyNumbers = new Set(
      Array.from(membershipsByOwner.values()).flat(),
    );
    for (const legacyDoc of legacyOwnersSnapshot.docs) {
      const propertyNumber = legacyDoc.id;
      if (linkedPropertyNumbers.has(propertyNumber)) continue;
      const property = properties.find(
        (entry) => entry.propertyNumber === propertyNumber,
      );
      if (!property) continue;
      const row = await this.propertyRow(
        property,
        subscriptions,
        packages,
        payments,
        jobs,
        now,
      );
      const propertyJobs = jobs.filter(
        (job) => job.propertyNumber === propertyNumber,
      );
      const lastJob = latestBy(
        propertyJobs.filter((job) => job.status === "sent"),
        (job) => job.sentAt,
      );
      const nextJob = earliestBy(
        propertyJobs.filter((job) => job.status === "pending"),
        (job) => job.scheduledAt,
      );
      owners.push({
        ownerAccountId: `legacy:${propertyNumber}`,
        phone: String(
          (legacyDoc.data() as Record<string, any>).phone ||
            property.whatsappNumber ||
            "",
        ),
        ownerStatus: "legacy",
        ownerCreatedAt: property.createdAt || null,
        properties: [row],
        lastMessageAt: lastJob?.sentAt || null,
        nextMessageAt: nextJob?.scheduledAt || null,
        followUpActive: propertyJobs.some((job) => job.status === "pending"),
      });
    }
    const allPropertyRows = owners.flatMap((owner) => owner.properties);
    const counts: OwnerFollowupCounts = {
      totalOwners: owners.length,
      ownersWithIncompleteData: owners.filter((owner) =>
        owner.properties.some((property) => !property.dataComplete),
      ).length,
      ownersWithIncompleteVerification: owners.filter(
        (owner) =>
          owner.ownerStatus !== "active" ||
          owner.properties.some(
            (property) => property.verificationStatus !== "approved",
          ),
      ).length,
      inactiveSubscriptions: allPropertyRows.filter(
        (property) =>
          !property.subscriptionStatus ||
          property.subscriptionStatus === "منتهي" ||
          property.subscriptionStatus === "expired" ||
          property.subscriptionStatus === "cancelled",
      ).length,
      pastTenDays: owners.filter((owner) =>
        owner.properties.some(
          (property) =>
            !property.dataComplete &&
            (property.daysSinceRegistration ?? 0) >= 10,
        ),
      ).length,
      hiddenProperties: allPropertyRows.filter(
        (property) => !property.publicVisible,
      ).length,
      eligibleProperties: allPropertyRows.filter(
        (property) => property.publicVisible,
      ).length,
      activeSubscriptions: allPropertyRows.filter((property) =>
        ["نشط", "ساري", "ينتهي قريباً", "نشط مجاني", "active"].includes(
          String(property.subscriptionStatus || ""),
        ),
      ).length,
      messagesSent: jobs.filter((job) => job.status === "sent").length,
      messagesFailed: jobs.filter((job) => job.status === "failed").length,
      followUpEnabled: settings.enabled && settings.enabledForOwners,
      termsVisible: terms.visible,
    };
    return {
      counts,
      owners,
      settings,
      terms: { ...terms, url: termsUrl() },
    };
  }

  async getOwnerDetail(
    ownerAccountId: string,
    now = new Date(),
  ): Promise<OwnerFollowupDetail | null> {
    const dashboard = await this.getDashboard(now);
    const owner = dashboard.owners.find(
      (entry) => entry.ownerAccountId === ownerAccountId,
    );
    if (!owner) return null;
    const jobsSnapshot = await this.jobsRef().get();
    const propertyNumbers = new Set(
      owner.properties.map((property) => property.propertyNumber),
    );
    const jobs = jobsSnapshot.docs
      .map((doc) => doc.data() as OwnerCompletionFollowupJob)
      .filter((job) => propertyNumbers.has(job.propertyNumber))
      .sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt));
    const auditSnapshot = await db.collection(AUDIT_COLLECTION).get();
    const audits = auditSnapshot.docs
      .map((doc) => doc.data() as Record<string, unknown>)
      .filter((entry) => propertyNumbers.has(String(entry.propertyNumber || "")))
      .sort(
        (a, b) =>
          Date.parse(String(b.createdAt || "")) -
          Date.parse(String(a.createdAt || "")),
      );
    return { ...owner, jobs, audits };
  }

  async manualResend(input: {
    propertyNumber: string;
    adminId: string;
    idempotencyKey: string;
    now?: Date;
  }): Promise<{ jobId: string; replayed: boolean }> {
    const now = input.now || new Date();
    const idempotencyKey = input.idempotencyKey.trim();
    if (idempotencyKey.length < 8) {
      throw new RangeError("idempotencyKey must be at least 8 characters");
    }
    const settings = await this.getSettings();
    if (!settings.enabled || !settings.enabledForOwners) {
      throw new Error("متابعة الملاك غير مفعلة.");
    }
    if (!(await this.notificationSettingsAllowsOwnerFollowup())) {
      throw new Error("إعدادات الإشعارات لا تسمح بإرسال رسائل المتابعة.");
    }
    const property = await firebaseService.getPropertyByNumber(
      input.propertyNumber,
    );
    const evaluation = await this.evaluateProperty(property, settings, now);
    if (!evaluation.eligible) {
      throw new Error(
        evaluation.reason === "data_complete"
          ? "بيانات العقار مكتملة، لا حاجة لإعادة الإرسال."
          : "العقار غير مؤهل للمتابعة.",
      );
    }
    const auditId = createHash("sha256")
      .update(`${input.propertyNumber}:${input.adminId}:${idempotencyKey}`)
      .digest("hex");
    const auditRef = db.collection(AUDIT_COLLECTION).doc(auditId);
    const dayStart = getStartOfDayRiyadh(now).getTime();
    return db.runTransaction(async (transaction) => {
      const existingAudit = await transaction.get(auditRef);
      if (existingAudit.exists) {
        const data = existingAudit.data() as Record<string, any>;
        return { jobId: String(data.jobId || ""), replayed: true };
      }
      const auditsSnapshot = await transaction.get(
        db.collection(AUDIT_COLLECTION).where(
          "propertyNumber",
          "==",
          input.propertyNumber,
        ),
      );
      const audits = auditsSnapshot.docs.map(
        (doc) => doc.data() as Record<string, any>,
      );
      const last = latestBy(audits, (entry) =>
        typeof entry.createdAt === "string" ? entry.createdAt : null,
      );
      if (
        last &&
        Date.parse(String(last.createdAt)) +
          settings.manualResendCooldownMinutes * 60 * 1000 >
          now.getTime()
      ) {
        throw new Error("إعادة الإرسال متاحة بعد انتهاء فترة الانتظار.");
      }
      const todayCount = audits.filter(
        (entry) => Date.parse(String(entry.createdAt || "")) >= dayStart,
      ).length;
      if (todayCount >= settings.dailyLimit) {
        throw new Error("تم الوصول إلى الحد اليومي لإعادة الإرسال.");
      }
      const id = `owner-completion-${input.propertyNumber}-manual-${Date.now()}`;
      const createdAt = now.toISOString();
      const job: OwnerCompletionFollowupJob = {
        id,
        propertyNumber: input.propertyNumber,
        ownerPhone: property?.whatsappNumber || "",
        kind: "manual",
        dayOffset: 0,
        scheduledAt: createdAt,
        status: "pending",
        attempts: 0,
        leaseToken: null,
        leaseExpiresAt: null,
        claimedAt: null,
        sentAt: null,
        failedAt: null,
        cancelledAt: null,
        providerError: null,
        missingFields: evaluation.check?.missingFields || [],
        manualResend: true,
        createdAt,
        updatedAt: createdAt,
      };
      transaction.set(
        this.jobsRef().doc(id),
        ownerCompletionFollowupJobSchema.parse(job),
      );
      transaction.set(auditRef, {
        id: auditId,
        propertyNumber: input.propertyNumber,
        adminId: input.adminId,
        idempotencyKey,
        jobId: id,
        createdAt,
        dayStart: new Date(dayStart).toISOString(),
      });
      return { jobId: id, replayed: false };
    });
  }
}

export const ownerCompletionFollowupService =
  new OwnerCompletionFollowupService();
